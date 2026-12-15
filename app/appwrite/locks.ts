import { randomBytes } from "node:crypto";
import { hashId, toHex } from "./env.ts";
import { AppwriteHttpError, type AppwriteStore, type LockDoc } from "./types.ts";

export const RELEASED_LOCK_OWNER = "__released__";
export const RELEASED_LOCK_PURPOSE = "released";

export interface LeaseHandle {
  readonly lockId: string;
  readonly owner: string;
  readonly purpose: string;
  fencingToken: number;
  expiresAt: number;
}

export interface LockRuntimeOptions {
  readonly nowMs: () => number;
  readonly sleepFn?: (ms: number) => Promise<void>;
  readonly randomBytesFn?: (size: number) => Uint8Array;
}

const DEFAULT_SLEEP = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const MAX_IMMEDIATE_CAS_RETRIES = 4;

export function makeLockOwner(
  prefix: string,
  randBytesFn: (size: number) => Uint8Array = (n) => new Uint8Array(randomBytes(n)),
): string {
  return `${prefix}_${toHex(randBytesFn(12))}`;
}

/**
 * Deterministic 34-char version-guard document ID (`<= 36` Appwrite $id limit) paired 1:1
 * with `lockId` at version `fencingToken`.
 */
export function makeLockStateId(lockId: string, version: number): string {
  return `s_${hashId(`state:${lockId}:${version}`)}`;
}

export function isCasConflictError(err: unknown): boolean {
  return err instanceof AppwriteHttpError && (err.status === 404 || err.status === 409);
}

/**
 * Acquires a distributed DB lease lock using optimistic CAS backed by Appwrite atomic
 * transactions and a paired version-guard document (`s_<32hex>`).
 *
 * - Initial acquire atomically creates `lockId` (v=1) + `stateId(lockId, 1)`.
 * - Re-acquire of a released lock or takeover of an expired lock atomically deletes
 *   `stateId(lockId, v)`, creates `stateId(lockId, v + 1)`, and updates `lockId` to `v + 1`.
 * - `lockId` is NEVER deleted on release; released locks carry sentinel owner `"__released__"`
 *   so `fencingToken` is strictly monotonic forever and immune to ABA / crash-claim deadlocks.
 */
export async function acquireLock(
  store: AppwriteStore,
  lockId: string,
  owner: string,
  purpose: string,
  ttlMs: number,
  waitTimeoutMs: number,
  rt: LockRuntimeOptions,
): Promise<LeaseHandle | null> {
  const sleep = rt.sleepFn ?? DEFAULT_SLEEP;
  const deadline = rt.nowMs() + Math.max(0, waitTimeoutMs);
  let pastDeadlineCasRetries = 0;

  while (true) {
    const existing = await store.getDocument("locks", lockId);

    if (!existing) {
      const now = rt.nowMs();
      const expiresAt = now + ttlMs;
      try {
        await store.atomic([
          {
            action: "create",
            collection: "locks",
            documentId: lockId,
            data: {
              owner,
              purpose,
              expiresAt,
              fencingToken: 1,
              heartbeatAt: now,
            },
          },
          {
            action: "create",
            collection: "locks",
            documentId: makeLockStateId(lockId, 1),
            data: {
              owner,
              purpose: "cas",
              expiresAt,
              fencingToken: 1,
              heartbeatAt: now,
            },
          },
        ]);
        return { lockId, owner, purpose, fencingToken: 1, expiresAt };
      } catch (err) {
        if (!isCasConflictError(err)) {
          throw err;
        }
        // Lost initial-create race; refetch immediately to inspect winner/release state.
        if (rt.nowMs() < deadline) {
          continue;
        }
        if (pastDeadlineCasRetries < MAX_IMMEDIATE_CAS_RETRIES) {
          pastDeadlineCasRetries++;
          continue;
        }
        return null;
      }
    }

    const inspectNow = rt.nowMs();
    const isReleased = existing.owner === RELEASED_LOCK_OWNER;
    const isExpired = existing.expiresAt <= inspectNow;

    if (isReleased || isExpired) {
      const oldVersion = existing.fencingToken;
      const nextVersion = oldVersion + 1;
      const nextExpires = inspectNow + ttlMs;
      try {
        await store.atomic([
          {
            action: "delete",
            collection: "locks",
            documentId: makeLockStateId(lockId, oldVersion),
          },
          {
            action: "create",
            collection: "locks",
            documentId: makeLockStateId(lockId, nextVersion),
            data: {
              owner,
              purpose: "cas",
              expiresAt: nextExpires,
              fencingToken: nextVersion,
              heartbeatAt: inspectNow,
            },
          },
          {
            action: "update",
            collection: "locks",
            documentId: lockId,
            data: {
              owner,
              purpose,
              expiresAt: nextExpires,
              fencingToken: nextVersion,
              heartbeatAt: inspectNow,
            },
          },
        ]);
        return { lockId, owner, purpose, fencingToken: nextVersion, expiresAt: nextExpires };
      } catch (err) {
        if (!isCasConflictError(err)) {
          throw err;
        }
        // Lost CAS transition (another contender acquired/renewed/released oldVersion); refetch.
        if (rt.nowMs() < deadline) {
          continue;
        }
        if (pastDeadlineCasRetries < MAX_IMMEDIATE_CAS_RETRIES) {
          pastDeadlineCasRetries++;
          continue;
        }
        return null;
      }
    }

    if (rt.nowMs() >= deadline) {
      return null;
    }
    const remaining = Math.max(0, deadline - rt.nowMs());
    await sleep(Math.min(120, Math.max(25, remaining)));
  }
}

/**
 * Atomically renews a lease ONLY if this caller still holds the exact `fencingToken` guard
 * and the lease has not expired. Strictly advances `lease.fencingToken` and `lease.expiresAt`
 * on success; returns false on ownership loss or CAS conflict without clobbering a takeover.
 */
export async function renewLock(
  store: AppwriteStore,
  lease: LeaseHandle,
  ttlMs: number,
  rt: LockRuntimeOptions,
): Promise<boolean> {
  const preNow = rt.nowMs();
  if (lease.expiresAt <= preNow) {
    return false;
  }

  const doc = await store.getDocument("locks", lease.lockId);
  const now = rt.nowMs();
  if (
    !doc ||
    doc.owner !== lease.owner ||
    doc.fencingToken !== lease.fencingToken ||
    doc.expiresAt <= now
  ) {
    return false;
  }

  const oldVersion = lease.fencingToken;
  const nextVersion = oldVersion + 1;
  const nextExpires = now + ttlMs;
  try {
    await store.atomic([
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
    ]);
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
 * Atomically releases a lease ONLY if this caller still owns the exact `fencingToken` guard
 * and the lease is unexpired. Never deletes `lockId`; transitions it to sentinel `"__released__"`
 * with strictly incremented `fencingToken` so stale owners can never clobber a newer lease.
 */
export async function releaseLock(
  store: AppwriteStore,
  lease: LeaseHandle,
  rt: LockRuntimeOptions,
): Promise<boolean> {
  const doc = await store.getDocument("locks", lease.lockId);
  const now = rt.nowMs();
  if (
    !doc ||
    doc.owner !== lease.owner ||
    doc.fencingToken !== lease.fencingToken ||
    doc.expiresAt <= now
  ) {
    return false;
  }

  const oldVersion = lease.fencingToken;
  const nextVersion = oldVersion + 1;
  try {
    await store.atomic([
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
          owner: RELEASED_LOCK_OWNER,
          purpose: "cas_free",
          expiresAt: 0,
          fencingToken: nextVersion,
          heartbeatAt: now,
        },
      },
      {
        action: "update",
        collection: "locks",
        documentId: lease.lockId,
        data: {
          owner: RELEASED_LOCK_OWNER,
          purpose: RELEASED_LOCK_PURPOSE,
          expiresAt: 0,
          fencingToken: nextVersion,
          heartbeatAt: now,
        },
      },
    ]);
    lease.fencingToken = nextVersion;
    lease.expiresAt = 0;
    return true;
  } catch (err) {
    if (isCasConflictError(err)) {
      return false;
    }
    throw err;
  }
}

export async function isLockAlive(
  store: AppwriteStore,
  lockId: string,
  nowMs: number,
): Promise<LockDoc | null> {
  const doc = await store.getDocument("locks", lockId);
  if (!doc || doc.owner === RELEASED_LOCK_OWNER || doc.expiresAt <= nowMs) return null;
  return doc;
}

export async function withLock<T>(
  store: AppwriteStore,
  lockId: string,
  owner: string,
  purpose: string,
  ttlMs: number,
  waitTimeoutMs: number,
  rt: LockRuntimeOptions,
  fn: (lease: LeaseHandle) => Promise<T>,
): Promise<T> {
  const lease = await acquireLock(store, lockId, owner, purpose, ttlMs, waitTimeoutMs, rt);
  if (!lease) {
    throw new Error(`Could not acquire distributed lock ${lockId}`);
  }
  try {
    return await fn(lease);
  } finally {
    await releaseLock(store, lease, rt).catch(() => undefined);
  }
}
