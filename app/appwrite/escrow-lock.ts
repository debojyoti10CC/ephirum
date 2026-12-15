import { Contract, JsonRpcProvider, Wallet, ZeroAddress, getAddress, isAddress, keccak256 } from "ethers";
import {
  EPHIRUM_MATCH_ESCROW_ABI,
  SEPOLIA_CHAIN_ID,
  createEthersEscrowAdapter,
  sanitizeErrorMessage,
  type EscrowAdapter,
  type EscrowEntry,
  type EscrowIdentity,
  type EthersEscrowOptions,
} from "../server/escrow.ts";
import { TX_LOCK_TTL_MS, TX_LOCK_WAIT_TIMEOUT_MS } from "./env.ts";
import {
  acquireLock,
  isCasConflictError,
  makeLockOwner,
  makeLockStateId,
  releaseLock,
  renewLock,
  type LeaseHandle,
  type LockRuntimeOptions,
} from "./locks.ts";
import type { AppwriteStore, AtomicOperation } from "./types.ts";

export const AUTHORITY_TX_LOCK_ID = "tx_authority";
export const AUTHORITY_NONCE_DOC_ID = "authority_nonce";

export const NONCE_PURPOSE_PENDING = "nonce_pending";
export const NONCE_PURPOSE_FLOOR = "nonce_floor";
export const NONCE_PURPOSE_CONFIRMED = "nonce_confirmed";

export interface LockedEscrowOptions {
  readonly store: AppwriteStore;
  readonly rt: LockRuntimeOptions;
  readonly txLockTtlMs?: number;
  readonly txLockWaitTimeoutMs?: number;
  readonly txLockHeartbeatIntervalMs?: number;
}

export type AuthorityWriteAction =
  | { readonly kind: "start"; readonly entryId: string }
  | { readonly kind: "settle"; readonly entryId: string; readonly first: number; readonly last: number }
  | { readonly kind: "cancel"; readonly entryId: string };

export interface AuthorityTxReceipt {
  readonly status?: number | null;
  readonly hash?: string;
}

export interface AuthorityBroadcastTx {
  readonly hash: string;
  wait(confirmations?: number, timeoutMs?: number): Promise<AuthorityTxReceipt | null>;
}

export interface AuthorityTxBackend {
  readonly address: string;
  getTransactionCount(address: string, blockTag: "latest" | "pending"): Promise<number>;
  getTransactionReceipt(txHash: string): Promise<AuthorityTxReceipt | null>;
  prepareAndSign(
    action: AuthorityWriteAction,
    nonce: number,
  ): Promise<{ readonly signedTx: string; readonly txHash: string }>;
  broadcastTransaction(signedTx: string): Promise<AuthorityBroadcastTx>;
}

export interface FencedAuthorityOptions extends LockedEscrowOptions {
  readonly confirmations?: number;
  readonly txTimeoutMs?: number;
}

interface LeaseHeartbeat {
  runExclusive<T>(fn: () => Promise<T>): Promise<T>;
  stopAndDrain(): Promise<void>;
  isLost(): boolean;
}

function normalizeTxHashForOwner(txHash: string): string {
  const stripped = txHash.startsWith("0x") || txHash.startsWith("0X") ? txHash.slice(2) : txHash;
  const cleaned = stripped.toLowerCase().slice(0, 64);
  return cleaned || "unknown";
}

function ownerToTxHash(owner: string): string | null {
  if (/^[0-9a-fA-F]{64}$/.test(owner)) {
    return `0x${owner.toLowerCase()}`;
  }
  return null;
}

function computeHeartbeatIntervalMs(lockTtlMs: number, explicitMs?: number): number {
  if (explicitMs !== undefined) {
    return Math.max(20, explicitMs);
  }
  return Math.max(50, Math.min(15_000, Math.floor(lockTtlMs / 3)));
}

/**
 * Single-loop serialized background lease heartbeat.
 * All CAS operations on `lease` (`renewLock`, atomic fence+nonce commits, and final `releaseLock`
 * after `stopAndDrain`) are strictly serialized so two concurrent CAS renews never race on the
 * same `lease.fencingToken`.
 */
function createLeaseHeartbeat(
  store: AppwriteStore,
  lease: LeaseHandle,
  lockTtlMs: number,
  rt: LockRuntimeOptions,
  intervalMs: number,
): LeaseHeartbeat {
  let chain: Promise<void> = Promise.resolve();
  let stopped = false;
  let lost = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    const next = chain.then(() => fn());
    chain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  function scheduleNext(): void {
    if (stopped || lost) return;
    timer = setTimeout(() => {
      timer = null;
      if (stopped || lost) return;
      void runExclusive(async () => {
        if (stopped || lost) return;
        try {
          const ok = await renewLock(store, lease, lockTtlMs, rt);
          if (!ok) {
            lost = true;
          }
        } catch {
          // Transient DB error during background tick; next tick retries before TTL expires.
        }
      }).finally(() => {
        scheduleNext();
      });
    }, intervalMs);
    timer.unref?.();
  }

  scheduleNext();

  return {
    runExclusive,
    async stopAndDrain(): Promise<void> {
      stopped = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      await chain;
    },
    isLost(): boolean {
      return lost;
    },
  };
}

/**
 * Atomically renews the `tx_authority` CAS lease AND creates/updates the durable
 * `authority_nonce` floor document in a single Appwrite transaction.
 * Guarantees a stale/zombie container that lost its lease can NEVER mutate `authority_nonce`.
 */
async function commitLeaseWithNonceRecord(
  store: AppwriteStore,
  lease: LeaseHandle,
  lockTtlMs: number,
  rt: LockRuntimeOptions,
  record: {
    readonly exists: boolean;
    readonly txHash: string;
    readonly purpose: typeof NONCE_PURPOSE_PENDING | typeof NONCE_PURPOSE_FLOOR | typeof NONCE_PURPOSE_CONFIRMED;
    readonly nextNonceFloor: number;
  },
): Promise<boolean> {
  const preNow = rt.nowMs();
  if (lease.expiresAt <= preNow) {
    return false;
  }

  const lockDoc = await store.getDocument("locks", lease.lockId);
  const now = rt.nowMs();
  if (
    !lockDoc ||
    lockDoc.owner !== lease.owner ||
    lockDoc.fencingToken !== lease.fencingToken ||
    lockDoc.expiresAt <= now
  ) {
    return false;
  }

  const oldVersion = lease.fencingToken;
  const nextVersion = oldVersion + 1;
  const nextExpires = now + lockTtlMs;
  const nonceData = {
    owner: normalizeTxHashForOwner(record.txHash),
    purpose: record.purpose,
    expiresAt: 0,
    fencingToken: record.nextNonceFloor,
    heartbeatAt: now,
  };

  const ops: AtomicOperation[] = [
    {
      action: "delete",
      collection: "locks",
      documentId: makeLockStateId(lease.lockId, oldVersion),
    },
    {
      action: "create",
      collection: "locks",
      documentId: makeLockStateId(lease.lockId, nextVersion),
      data: {
        owner: lease.owner,
        purpose: "cas",
        expiresAt: nextExpires,
        fencingToken: nextVersion,
        heartbeatAt: now,
      },
    },
    {
      action: "update",
      collection: "locks",
      documentId: lease.lockId,
      data: {
        expiresAt: nextExpires,
        fencingToken: nextVersion,
        heartbeatAt: now,
      },
    },
    record.exists
      ? {
          action: "update",
          collection: "locks",
          documentId: AUTHORITY_NONCE_DOC_ID,
          data: nonceData,
        }
      : {
          action: "create",
          collection: "locks",
          documentId: AUTHORITY_NONCE_DOC_ID,
          data: nonceData,
        },
  ];

  try {
    await store.atomic(ops);
    lease.fencingToken = nextVersion;
    lease.expiresAt = nextExpires;
    return true;
  } catch (err) {
    if (isCasConflictError(err)) {
      return false;
    }
    throw err;
  }
}

/**
 * Wraps any EscrowAdapter so that every authority wallet write (startEntry, settle, cancelEntry)
 * is strictly serialized across all Appwrite API & Worker containers via the global `tx_authority`
 * distributed DB mutex with a serialized background lease heartbeat.
 */
export function createLockedEscrowAdapter(inner: EscrowAdapter, options: LockedEscrowOptions): EscrowAdapter {
  const lockTtlMs = options.txLockTtlMs ?? TX_LOCK_TTL_MS;
  const waitTimeoutMs = options.txLockWaitTimeoutMs ?? TX_LOCK_WAIT_TIMEOUT_MS;
  const heartbeatIntervalMs = computeHeartbeatIntervalMs(lockTtlMs, options.txLockHeartbeatIntervalMs);

  async function runSerializedWrite<T>(label: string, task: () => Promise<T>): Promise<T> {
    const owner = makeLockOwner(`tx_${label}`, options.rt.randomBytesFn);
    const lease = await acquireLock(
      options.store,
      AUTHORITY_TX_LOCK_ID,
      owner,
      "tx",
      lockTtlMs,
      waitTimeoutMs,
      options.rt,
    );
    if (!lease) {
      throw new Error(`Authority transaction lock busy (${label}); failing closed without broadcast`);
    }
    const heartbeat = createLeaseHeartbeat(options.store, lease, lockTtlMs, options.rt, heartbeatIntervalMs);
    try {
      const stillOwned = await heartbeat.runExclusive(() =>
        renewLock(options.store, lease, lockTtlMs, options.rt),
      );
      if (!stillOwned) {
        throw new Error(`Authority transaction lease lost before broadcast (${label}); failing closed`);
      }
      return await task();
    } finally {
      await heartbeat.stopAndDrain();
      await releaseLock(options.store, lease, options.rt).catch(() => undefined);
    }
  }

  return {
    verifyBoot: () => inner.verifyBoot(),
    getEntry: (entryId: string) => inner.getEntry(entryId),
    getSettlement: (entryId: string) => inner.getSettlement(entryId),
    activeEntry: (address: string) => inner.activeEntry(address),
    availableReserve: () => inner.availableReserve(),
    startEntry: (entryId: string) => runSerializedWrite("start", () => inner.startEntry(entryId)),
    settle: (entryId: string, first: number, last: number) =>
      runSerializedWrite("settle", () => inner.settle(entryId, first, last)),
    cancelEntry: (entryId: string) => runSerializedWrite("cancel", () => inner.cancelEntry(entryId)),
  };
}

/**
 * Core fenced authority escrow adapter coordinating:
 * 1. Global atomic CAS `tx_authority` lease with serialized background heartbeat (drained on exit).
 * 2. Strict zero-pending-tx check (`pendingNonce !== latestNonce` fails closed).
 * 3. Durable monotonic `authority_nonce` floor (`fencingToken = nonce + 1`, `owner = txHash.slice(2)`):
 *    - Before broadcast: if `pendingNonce < floor`, verifies recorded tx receipt / re-checks mined
 *      nonce and fails closed if RPC is lagging or prior tx state is unknown (never reuses a nonce).
 *    - Offline `prepareAndSign` runs gas estimation before writing `authority_nonce`, so contract
 *      reverts never poison the floor, while giving the exact deterministic `txHash` pre-broadcast.
 *    - Atomically persists `nonce_pending` intent together with a lease CAS check BEFORE broadcast,
 *      eliminating any crash gap between send and persistence, then updates to `nonce_floor` after
 *      broadcast and `nonce_confirmed` after receipt confirmation.
 */
export function createFencedAuthorityEscrowAdapter(
  reader: EscrowAdapter,
  backend: AuthorityTxBackend,
  options: FencedAuthorityOptions,
): EscrowAdapter {
  const confirmations = options.confirmations ?? 1;
  const txTimeoutMs = options.txTimeoutMs ?? 90_000;
  const lockTtlMs = options.txLockTtlMs ?? TX_LOCK_TTL_MS;
  const waitTimeoutMs = options.txLockWaitTimeoutMs ?? TX_LOCK_WAIT_TIMEOUT_MS;
  const heartbeatIntervalMs = computeHeartbeatIntervalMs(lockTtlMs, options.txLockHeartbeatIntervalMs);

  async function sendFencedTx(action: AuthorityWriteAction): Promise<{ txHash: string }> {
    const label = action.kind;
    const owner = makeLockOwner(`tx_${label}`, options.rt.randomBytesFn);
    const lease = await acquireLock(
      options.store,
      AUTHORITY_TX_LOCK_ID,
      owner,
      "tx",
      lockTtlMs,
      waitTimeoutMs,
      options.rt,
    );
    if (!lease) {
      throw new Error(`Authority transaction lock busy (${label}); failing closed without broadcast`);
    }

    const heartbeat = createLeaseHeartbeat(options.store, lease, lockTtlMs, options.rt, heartbeatIntervalMs);

    try {
      const fenced = await heartbeat.runExclusive(() =>
        renewLock(options.store, lease, lockTtlMs, options.rt),
      );
      if (!fenced) {
        throw new Error(`Authority transaction lease lost before broadcast (${label}); failing closed`);
      }

      // Strictly require zero pending/in-flight authority txs before signing a new one.
      const [latestNonce, pendingNonce] = await Promise.all([
        backend.getTransactionCount(backend.address, "latest"),
        backend.getTransactionCount(backend.address, "pending"),
      ]);
      if (pendingNonce !== latestNonce) {
        throw new Error(
          `Authority wallet has unconfirmed or inconsistent pending nonce (latest=${latestNonce}, pending=${pendingNonce}); failing closed`,
        );
      }

      // Verify RPC nonce has not regressed behind our durable monotonic floor.
      const floorDoc = await options.store.getDocument("locks", AUTHORITY_NONCE_DOC_ID);
      let nonceToUse = pendingNonce;

      if (floorDoc && nonceToUse < floorDoc.fencingToken) {
        const recordedHash = ownerToTxHash(floorDoc.owner);
        if (recordedHash) {
          const prevReceipt = await backend.getTransactionReceipt(recordedHash).catch(() => null);
          if (prevReceipt) {
            // Prior tx is mined; re-read RPC nonce once in case replica caught up, else fail closed.
            const [latest2, pending2] = await Promise.all([
              backend.getTransactionCount(backend.address, "latest"),
              backend.getTransactionCount(backend.address, "pending"),
            ]);
            if (pending2 === latest2 && pending2 >= floorDoc.fencingToken) {
              nonceToUse = pending2;
            } else {
              throw new Error(
                `Authority RPC nonce (${pending2}) is behind durable floor (${floorDoc.fencingToken}) despite mined tx ${recordedHash.slice(0, 10)}; failing closed`,
              );
            }
          } else {
            throw new Error(
              `Authority RPC nonce (${nonceToUse}) is behind durable floor (${floorDoc.fencingToken}) and prior tx ${recordedHash.slice(0, 10)} (${floorDoc.purpose}) is unconfirmed; failing closed`,
            );
          }
        } else {
          throw new Error(
            `Authority RPC nonce (${nonceToUse}) is behind durable floor (${floorDoc.fencingToken}) with unknown prior tx (${floorDoc.purpose}); failing closed`,
          );
        }
      }

      // Populate (estimateGas + feeData) and sign offline BEFORE mutating `authority_nonce`
      // so normal contract reverts never advance the durable floor while giving exact txHash.
      const { signedTx, txHash: predictedHash } = await backend.prepareAndSign(action, nonceToUse);
      const nextNonceFloor = nonceToUse + 1;

      // Atomically prove lease ownership AND persist pre-broadcast intent (`nonce_pending`).
      // Eliminates the crash window between broadcast and floor persistence.
      const intentCommitted = await heartbeat.runExclusive(() => {
        if (heartbeat.isLost()) return Promise.resolve(false);
        return commitLeaseWithNonceRecord(options.store, lease, lockTtlMs, options.rt, {
          exists: floorDoc !== null,
          txHash: predictedHash,
          purpose: NONCE_PURPOSE_PENDING,
          nextNonceFloor,
        });
      });
      if (!intentCommitted) {
        throw new Error(`Authority transaction fence lost before broadcast (${label}); failing closed`);
      }

      const tx = await backend.broadcastTransaction(signedTx);
      const broadcastHash = tx.hash || predictedHash;

      // Best-effort fenced upgrade from `nonce_pending` -> `nonce_floor` (floor is already durable).
      await heartbeat
        .runExclusive(async () => {
          if (heartbeat.isLost()) return;
          await commitLeaseWithNonceRecord(options.store, lease, lockTtlMs, options.rt, {
            exists: true,
            txHash: broadcastHash,
            purpose: NONCE_PURPOSE_FLOOR,
            nextNonceFloor,
          });
        })
        .catch(() => undefined);

      const receipt = await tx.wait(confirmations, txTimeoutMs);
      if (!receipt || receipt.status !== 1) {
        throw new Error("Transaction reverted or failed to confirm");
      }
      const finalHash = receipt.hash ?? broadcastHash;

      // Best-effort fenced upgrade from `nonce_floor` -> `nonce_confirmed`.
      await heartbeat
        .runExclusive(async () => {
          if (heartbeat.isLost()) return;
          await commitLeaseWithNonceRecord(options.store, lease, lockTtlMs, options.rt, {
            exists: true,
            txHash: finalHash,
            purpose: NONCE_PURPOSE_CONFIRMED,
            nextNonceFloor,
          });
        })
        .catch(() => undefined);

      return { txHash: finalHash };
    } catch (err) {
      throw new Error(sanitizeErrorMessage(err));
    } finally {
      await heartbeat.stopAndDrain();
      await releaseLock(options.store, lease, options.rt).catch(() => undefined);
    }
  }

  return {
    verifyBoot: (): Promise<EscrowIdentity> => reader.verifyBoot(),
    getEntry: (entryId: string): Promise<EscrowEntry> => reader.getEntry(entryId),
    getSettlement: (entryId: string) => reader.getSettlement(entryId),
    activeEntry: (address: string) => reader.activeEntry(address),
    availableReserve: () => reader.availableReserve(),

    startEntry(entryId: string): Promise<{ txHash: string }> {
      return sendFencedTx({ kind: "start", entryId });
    },

    settle(entryId: string, first: number, last: number): Promise<{ txHash: string }> {
      return sendFencedTx({ kind: "settle", entryId, first, last });
    },

    cancelEntry(entryId: string): Promise<{ txHash: string }> {
      return sendFencedTx({ kind: "cancel", entryId });
    },
  };
}

/**
 * Production Sepolia Appwrite EscrowAdapter.
 *
 * - Reuses `createEthersEscrowAdapter` for `verifyBoot` and all read calls (`getEntry`,
 *   `getSettlement`, `activeEntry`, `availableReserve`).
 * - For writes (`startEntry`, `settle`, `cancelEntry`), runs `createFencedAuthorityEscrowAdapter`
 *   with global atomic CAS `tx_authority` lease, serialized background heartbeat, strict
 *   `pendingNonce === latestNonce` gate, durable `authority_nonce` floor, and offline signing.
 */
export function createAppwriteEthersEscrowAdapter(
  ethersOptions: EthersEscrowOptions,
  lockOptions: LockedEscrowOptions,
): EscrowAdapter {
  if (!isAddress(ethersOptions.escrowAddress) || getAddress(ethersOptions.escrowAddress) === ZeroAddress) {
    throw new Error("Invalid MATCH_ESCROW_ADDRESS");
  }
  const escrowAddress = getAddress(ethersOptions.escrowAddress);
  const reader = createEthersEscrowAdapter(ethersOptions);
  const provider = new JsonRpcProvider(ethersOptions.rpcUrl, SEPOLIA_CHAIN_ID, { staticNetwork: false });
  const wallet = new Wallet(ethersOptions.authorityPrivateKey, provider);
  const writeContract = new Contract(escrowAddress, EPHIRUM_MATCH_ESCROW_ABI, wallet);

  const backend: AuthorityTxBackend = {
    address: wallet.address,
    getTransactionCount: (address, blockTag) => provider.getTransactionCount(address, blockTag),
    getTransactionReceipt: (txHash) => provider.getTransactionReceipt(txHash),
    async prepareAndSign(action, nonce) {
      const id = BigInt(action.entryId);
      const txReq =
        action.kind === "start"
          ? await writeContract.startEntry.populateTransaction(id, { nonce })
          : action.kind === "settle"
            ? await writeContract.settle.populateTransaction(id, action.first, action.last, { nonce })
            : await writeContract.cancelEntry.populateTransaction(id, { nonce });
      const populated = await wallet.populateTransaction(txReq);
      populated.nonce = nonce;
      const signedTx = await wallet.signTransaction(populated);
      return { signedTx, txHash: keccak256(signedTx) };
    },
    broadcastTransaction: (signedTx) => provider.broadcastTransaction(signedTx),
  };

  return createFencedAuthorityEscrowAdapter(reader, backend, {
    ...lockOptions,
    confirmations: ethersOptions.confirmations,
    txTimeoutMs: ethersOptions.txTimeoutMs,
  });
}
