import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import { Wallet, getAddress } from "ethers";
import { authenticateChallenge, issueChallenge, verifySessionToken } from "../appwrite/auth.ts";
import { createAppwriteRestStore, createAppwriteWorkerDispatcher } from "../appwrite/client.ts";
import { DEFAULT_AUTHORITY_ADDRESS, DEFAULT_ESCROW_ADDRESS, DEFAULT_TOKEN_ADDRESS } from "../appwrite/env.ts";
import {
  AUTHORITY_NONCE_DOC_ID,
  AUTHORITY_TX_LOCK_ID,
  NONCE_PURPOSE_CONFIRMED,
  NONCE_PURPOSE_PENDING,
  createFencedAuthorityEscrowAdapter,
  type AuthorityBroadcastTx,
  type AuthorityTxBackend,
  type AuthorityTxReceipt,
  type AuthorityWriteAction,
} from "../appwrite/escrow-lock.ts";
import {
  RELEASED_LOCK_OWNER,
  RELEASED_LOCK_PURPOSE,
  acquireLock,
  isLockAlive,
  makeLockStateId,
  releaseLock,
  renewLock,
} from "../appwrite/locks.ts";
import {
  AppwriteHttpError,
  type AppwriteStore,
  type AtomicOperation,
  type CollectionDocMap,
  type CollectionName,
  type EscrowAdapter,
  type QuerySpec,
} from "../appwrite/types.ts";
import { SEPOLIA_CHAIN_ID } from "../server/escrow.ts";

const ALLOWED_ORIGIN = "https://ephirum.example";
const SESSION_SECRET = "b".repeat(64);

function createManualClock(startMs = 1_760_000_000_000) {
  let current = startMs;
  return {
    nowMs: () => current,
    advance(ms: number) {
      current += ms;
    },
  };
}

function createDeterministicRng(seed = 7): (size: number) => Uint8Array {
  let s = seed >>> 0;
  return (size: number) => {
    const out = new Uint8Array(size);
    for (let i = 0; i < size; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      out[i] = (s >>> 24) & 0xff;
    }
    return out;
  };
}

function matchesQuery(doc: Record<string, unknown>, q: QuerySpec): boolean {
  if (!q.attribute) return true;
  const val = doc[q.attribute];
  const values = q.values ?? [];
  switch (q.method) {
    case "equal":
      return values.some((v) => v === val);
    case "notEqual":
      return values.every((v) => v !== val);
    case "lessThan":
      return typeof val === "number" && typeof values[0] === "number" && val < values[0];
    case "lessThanEqual":
      return typeof val === "number" && typeof values[0] === "number" && val <= values[0];
    case "greaterThan":
      return typeof val === "number" && typeof values[0] === "number" && val > values[0];
    case "greaterThanEqual":
      return typeof val === "number" && typeof values[0] === "number" && val >= values[0];
    default:
      return true;
  }
}

interface MemoryStoreHooks {
  onBeforeAtomic?: (operations: readonly AtomicOperation[]) => Promise<void> | void;
  onAfterGet?: (collection: CollectionName, documentId: string) => Promise<void> | void;
}

function createMemoryStore(hooks: MemoryStoreHooks = {}) {
  const tables: Record<CollectionName, Map<string, Record<string, unknown>>> = {
    auth_challenges: new Map(),
    entries: new Map(),
    rooms: new Map(),
    snapshots: new Map(),
    actions: new Map(),
    locks: new Map(),
  };

  let atomicAttempts = 0;
  let atomicRollbacks = 0;

  const store: AppwriteStore = {
    async createDocument<C extends CollectionName>(
      collection: C,
      documentId: string,
      data: Omit<CollectionDocMap[C], "$id" | "$createdAt" | "$updatedAt">,
    ): Promise<CollectionDocMap[C]> {
      const table = tables[collection];
      if (table.has(documentId)) {
        throw new AppwriteHttpError(409, `Document ${documentId} already exists`, "document_already_exists");
      }
      const doc = structuredClone({ ...(data as Record<string, unknown>), $id: documentId });
      table.set(documentId, doc);
      return structuredClone(doc) as unknown as CollectionDocMap[C];
    },

    async getDocument<C extends CollectionName>(
      collection: C,
      documentId: string,
    ): Promise<CollectionDocMap[C] | null> {
      const found = tables[collection].get(documentId);
      const copy = found ? (structuredClone(found) as unknown as CollectionDocMap[C]) : null;
      await hooks.onAfterGet?.(collection, documentId);
      return copy;
    },

    async updateDocument<C extends CollectionName>(
      collection: C,
      documentId: string,
      data: Partial<Omit<CollectionDocMap[C], "$id" | "$createdAt" | "$updatedAt">>,
    ): Promise<CollectionDocMap[C]> {
      const table = tables[collection];
      const existing = table.get(documentId);
      if (!existing) {
        throw new AppwriteHttpError(404, `Document ${documentId} not found`, "document_not_found");
      }
      const merged = structuredClone({ ...existing, ...(data as Record<string, unknown>), $id: documentId });
      table.set(documentId, merged);
      return structuredClone(merged) as unknown as CollectionDocMap[C];
    },

    async upsertDocument<C extends CollectionName>(
      collection: C,
      documentId: string,
      data: Omit<CollectionDocMap[C], "$id" | "$createdAt" | "$updatedAt">,
    ): Promise<CollectionDocMap[C]> {
      if (tables[collection].has(documentId)) {
        return this.updateDocument(collection, documentId, data);
      }
      return this.createDocument(collection, documentId, data);
    },

    async deleteDocument(collection: CollectionName, documentId: string): Promise<boolean> {
      return tables[collection].delete(documentId);
    },

    async listDocuments<C extends CollectionName>(
      collection: C,
      queries: readonly QuerySpec[] = [],
    ): Promise<CollectionDocMap[C][]> {
      let rows = [...tables[collection].values()];
      for (const q of queries) {
        if (q.method !== "orderAsc" && q.method !== "orderDesc" && q.method !== "limit") {
          rows = rows.filter((doc) => matchesQuery(doc, q));
        }
      }
      for (const q of queries) {
        if ((q.method === "orderAsc" || q.method === "orderDesc") && q.attribute) {
          const attr = q.attribute;
          const dir = q.method === "orderAsc" ? 1 : -1;
          rows.sort((a, b) => {
            const av = a[attr];
            const bv = b[attr];
            if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir;
            return String(av ?? "").localeCompare(String(bv ?? "")) * dir;
          });
        }
      }
      const limitQ = queries.find((q) => q.method === "limit");
      if (limitQ && typeof limitQ.values?.[0] === "number") {
        rows = rows.slice(0, limitQ.values[0]);
      }
      return rows.map((r) => structuredClone(r) as unknown as CollectionDocMap[C]);
    },

    async atomic(operations: readonly AtomicOperation[]): Promise<void> {
      if (operations.length === 0) return;
      atomicAttempts++;
      await hooks.onBeforeAtomic?.(operations);

      const staged: Record<CollectionName, Map<string, Record<string, unknown>>> = {
        auth_challenges: new Map([...tables.auth_challenges.entries()].map(([k, v]) => [k, structuredClone(v)])),
        entries: new Map([...tables.entries.entries()].map(([k, v]) => [k, structuredClone(v)])),
        rooms: new Map([...tables.rooms.entries()].map(([k, v]) => [k, structuredClone(v)])),
        snapshots: new Map([...tables.snapshots.entries()].map(([k, v]) => [k, structuredClone(v)])),
        actions: new Map([...tables.actions.entries()].map(([k, v]) => [k, structuredClone(v)])),
        locks: new Map([...tables.locks.entries()].map(([k, v]) => [k, structuredClone(v)])),
      };

      try {
        for (const op of operations) {
          const table = staged[op.collection];
          if (op.action === "create") {
            if (table.has(op.documentId)) {
              throw new AppwriteHttpError(409, `Document ${op.documentId} already exists`, "document_already_exists");
            }
            table.set(op.documentId, structuredClone({ ...(op.data as Record<string, unknown>), $id: op.documentId }));
          } else if (op.action === "update") {
            const existing = table.get(op.documentId);
            if (!existing) {
              throw new AppwriteHttpError(404, `Document ${op.documentId} not found`, "document_not_found");
            }
            table.set(op.documentId, structuredClone({ ...existing, ...(op.data as Record<string, unknown>), $id: op.documentId }));
          } else if (op.action === "delete") {
            if (!table.has(op.documentId)) {
              throw new AppwriteHttpError(404, `Document ${op.documentId} not found`, "document_not_found");
            }
            table.delete(op.documentId);
          }
        }
      } catch (err) {
        atomicRollbacks++;
        throw err;
      }

      for (const col of Object.keys(staged) as CollectionName[]) {
        tables[col] = staged[col];
      }
    },
  };

  return {
    store,
    tables,
    stats: () => ({ atomicAttempts, atomicRollbacks }),
  };
}

function makeDummyReader(): EscrowAdapter {
  return {
    async verifyBoot() {
      return {
        chainId: SEPOLIA_CHAIN_ID,
        escrowAddress: getAddress(DEFAULT_ESCROW_ADDRESS),
        tokenAddress: getAddress(DEFAULT_TOKEN_ADDRESS),
        authorityAddress: getAddress(DEFAULT_AUTHORITY_ADDRESS),
      };
    },
    async getEntry() {
      throw new Error("not used in unit test");
    },
    async getSettlement() {
      return { first: 0, last: 0, amount: 0 };
    },
    async activeEntry() {
      return "0";
    },
    async availableReserve() {
      return 0n;
    },
    async startEntry() {
      throw new Error("not used in unit test");
    },
    async settle() {
      throw new Error("not used in unit test");
    },
    async cancelEntry() {
      throw new Error("not used in unit test");
    },
  };
}

function makeHash(tag: string): string {
  return `0x${createHash("sha256").update(tag, "utf8").digest("hex")}`;
}

describe("Appwrite Transactions REST Client", () => {
  it("stages and commits atomic operations via /databases/transactions and rolls back on conflict", async () => {
    const calls: Array<{ url: string; method: string; body?: unknown }> = [];
    let failCommit = false;

    const fakeFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      calls.push({ url, method, body });

      if (url.endsWith("/databases/transactions") && method === "POST") {
        return new Response(JSON.stringify({ $id: "tx_abc123", status: "pending" }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/databases/transactions/tx_abc123/operations") && method === "POST") {
        return new Response(JSON.stringify({ operations: 3 }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/databases/transactions/tx_abc123") && method === "PATCH") {
        if ((body as { commit?: boolean })?.commit && failCommit) {
          return new Response(
            JSON.stringify({ message: "Transaction conflict", type: "transaction_conflict" }),
            { status: 409, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ $id: "tx_abc123", status: "committed" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ $id: "exec_1" }), { status: 200 });
    };

    const restStore = createAppwriteRestStore({
      endpoint: "https://sgp.cloud.appwrite.io/v1",
      projectId: "ephirum-game",
      apiKey: "ephemeral-key",
      databaseId: "ephirum",
      fetchFn: fakeFetch,
    });

    await restStore.atomic([
      { action: "delete", collection: "locks", documentId: "s_old" },
      {
        action: "create",
        collection: "locks",
        documentId: "s_new",
        data: { owner: "owner_1", purpose: "cas", expiresAt: 1000, fencingToken: 2, heartbeatAt: 500 },
      },
      {
        action: "update",
        collection: "locks",
        documentId: "tx_authority",
        data: { owner: "owner_1", fencingToken: 2 },
      },
    ]);

    assert.equal(calls.length, 3);
    assert.equal(calls[0].url, "https://sgp.cloud.appwrite.io/v1/databases/transactions");
    assert.deepEqual(calls[0].body, { ttl: 60 });

    assert.equal(calls[1].url, "https://sgp.cloud.appwrite.io/v1/databases/transactions/tx_abc123/operations");
    const stagedOps = (calls[1].body as { operations: Array<Record<string, unknown>> }).operations;
    assert.equal(stagedOps.length, 3);
    assert.deepEqual(stagedOps[0], {
      action: "delete",
      databaseId: "ephirum",
      collectionId: "locks",
      documentId: "s_old",
    });
    assert.equal("data" in stagedOps[0], false, "delete op should omit data");
    assert.equal(stagedOps[1].collectionId, "locks");
    assert.equal(stagedOps[1].documentId, "s_new");
    assert.equal(stagedOps[2].action, "update");

    assert.equal(calls[2].url, "https://sgp.cloud.appwrite.io/v1/databases/transactions/tx_abc123");
    assert.deepEqual(calls[2].body, { commit: true });

    // On commit conflict (409), client must issue rollback and surface original 409 error.
    calls.length = 0;
    failCommit = true;
    await assert.rejects(
      () =>
        restStore.atomic([
          { action: "delete", collection: "locks", documentId: "s_old" },
        ]),
      (err: unknown) => err instanceof AppwriteHttpError && err.status === 409 && err.appwriteType === "transaction_conflict",
    );
    assert.equal(calls.length, 4);
    assert.deepEqual(calls[3].body, { rollback: true });

    // Worker dispatcher includes content-type JSON header for bodyJson compatibility.
    calls.length = 0;
    const dispatcher = createAppwriteWorkerDispatcher({
      endpoint: "https://sgp.cloud.appwrite.io/v1",
      projectId: "ephirum-game",
      apiKey: "ephemeral-key",
      workerFunctionId: "ephirum-worker",
      fetchFn: fakeFetch,
    });
    await dispatcher.dispatch({ action: "run_room", roomId: "r_123" });
    assert.deepEqual((calls[0].body as { headers?: Record<string, string> }).headers, {
      "content-type": "application/json",
    });
  });
});

describe("Atomic CAS Distributed Locks", () => {
  it("computes deterministic <=36-char state guard IDs matching s_<sha256('state:'+lockId+':'+v).slice(0,32)>", () => {
    const id = makeLockStateId("tx_authority", 7);
    const expected = `s_${createHash("sha256").update("state:tx_authority:7", "utf8").digest("hex").slice(0, 32)}`;
    assert.equal(id, expected);
    assert.equal(id.length, 34);
    assert.ok(id.length <= 36);
  });

  it("enforces single winner on parallel initial acquire with zero partial state on rollback", async () => {
    const clock = createManualClock();
    const mem = createMemoryStore();
    const rt = { nowMs: () => clock.nowMs() };

    const contenders = Array.from({ length: 8 }, (_, i) => `owner_${i}`);
    const results = await Promise.all(
      contenders.map((owner) => acquireLock(mem.store, "queue_map_0", owner, "queue", 10_000, 0, rt)),
    );

    const winners = results.filter((r) => r !== null);
    assert.equal(winners.length, 1, "Strictly one contender must win parallel initial acquire");
    assert.equal(winners[0].fencingToken, 1);
    assert.equal(mem.tables.locks.size, 2, "Only lock doc + 1 version guard doc may exist");
    assert.ok(mem.tables.locks.has("queue_map_0"));
    assert.ok(mem.tables.locks.has(makeLockStateId("queue_map_0", 1)));
    assert.ok(mem.stats().atomicRollbacks >= 7);
  });

  it("enforces single winner on expired takeover race with zero orphan takeover claims", async () => {
    const clock = createManualClock();
    const mem = createMemoryStore();
    const rt = { nowMs: () => clock.nowMs() };

    const initial = await acquireLock(mem.store, "wk_room1", "owner_dead", "worker", 5_000, 0, rt);
    assert.ok(initial);
    assert.equal(initial.fencingToken, 1);

    clock.advance(6_000);
    assert.equal(await isLockAlive(mem.store, "wk_room1", clock.nowMs()), null);

    // 6 contenders race to take over expired lock simultaneously
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        acquireLock(mem.store, "wk_room1", `contender_${i}`, "worker", 10_000, 0, rt),
      ),
    );
    const winners = results.filter((r) => r !== null);
    assert.equal(winners.length, 1, "Strictly one contender must win expired takeover");
    assert.equal(winners[0].fencingToken, 2);
    assert.equal(mem.tables.locks.size, 2, "Old guard deleted, only new guard + lock doc remain");
    assert.equal(mem.tables.locks.has(makeLockStateId("wk_room1", 1)), false);
    assert.equal(mem.tables.locks.has(makeLockStateId("wk_room1", 2)), true);
  });

  it("prevents paused stale-release from deleting or clobbering a taken-over lock", async () => {
    const clock = createManualClock();
    let pauseOwnerARelease: (() => void) | null = null;
    let ownerAReadDone: (() => void) | null = null;
    const ownerAReadReady = new Promise<void>((r) => {
      ownerAReadDone = r;
    });
    const releasePause = new Promise<void>((r) => {
      pauseOwnerARelease = r;
    });
    let armed = false;

    const mem = createMemoryStore({
      onAfterGet: async (_col, docId) => {
        if (armed && docId === "wk_pause") {
          armed = false;
          ownerAReadDone?.();
          await releasePause;
        }
      },
    });
    const rt = { nowMs: () => clock.nowMs() };

    const leaseA = await acquireLock(mem.store, "wk_pause", "owner_A", "worker", 5_000, 0, rt);
    assert.ok(leaseA);

    // Owner A starts releaseLock while unexpired, reads lock doc, then stalls past expiry.
    armed = true;
    const releaseAPromise = releaseLock(mem.store, leaseA, rt);
    await ownerAReadReady;

    // While Owner A is paused, lease expires and Owner B takes over atomically (v=2).
    clock.advance(6_000);
    const leaseB = await acquireLock(mem.store, "wk_pause", "owner_B", "worker", 10_000, 0, rt);
    assert.ok(leaseB);
    assert.equal(leaseB.fencingToken, 2);

    // Owner A resumes its atomic release (attempting delete state(1) -> 404 rollback).
    pauseOwnerARelease!();
    const releasedA = await releaseAPromise;
    assert.equal(releasedA, false, "Stale paused Owner A release MUST fail CAS and roll back");

    const liveDoc = await mem.store.getDocument("locks", "wk_pause");
    assert.ok(liveDoc);
    assert.equal(liveDoc.owner, "owner_B");
    assert.equal(liveDoc.fencingToken, 2);
    assert.ok(mem.tables.locks.has(makeLockStateId("wk_pause", 2)));
  });

  it("prevents renew vs takeover split-brain and updates lease.fencingToken on every renew", async () => {
    const clock = createManualClock();
    let pauseRenew: (() => void) | null = null;
    let renewReadDone: (() => void) | null = null;
    const renewReadReady = new Promise<void>((r) => {
      renewReadDone = r;
    });
    const renewGate = new Promise<void>((r) => {
      pauseRenew = r;
    });
    let armRenewPause = false;

    const mem = createMemoryStore({
      onAfterGet: async (_col, docId) => {
        if (armRenewPause && docId === "wk_renew") {
          armRenewPause = false;
          renewReadDone?.();
          await renewGate;
        }
      },
    });
    const rt = { nowMs: () => clock.nowMs() };

    const leaseA = await acquireLock(mem.store, "wk_renew", "owner_A", "worker", 5_000, 0, rt);
    assert.ok(leaseA);
    assert.equal(leaseA.fencingToken, 1);

    // Normal renew strictly increments leaseA.fencingToken (1 -> 2)
    clock.advance(2_000);
    assert.equal(await renewLock(mem.store, leaseA, 5_000, rt), true);
    assert.equal(leaseA.fencingToken, 2);
    assert.equal(leaseA.expiresAt, clock.nowMs() + 5_000);

    // Now Owner A starts a renew while alive, pauses, expires, and Owner B takes over (2 -> 3)
    armRenewPause = true;
    const renewAPromise = renewLock(mem.store, leaseA, 5_000, rt);
    await renewReadReady;

    clock.advance(6_000);
    const leaseB = await acquireLock(mem.store, "wk_renew", "owner_B", "worker", 10_000, 0, rt);
    assert.ok(leaseB);
    assert.equal(leaseB.fencingToken, 3);

    pauseRenew!();
    const renewedA = await renewAPromise;
    assert.equal(renewedA, false, "Stale renew racing against takeover must fail CAS cleanly");
    assert.equal(leaseA.fencingToken, 2, "Failed renew must not mutate stale lease fencingToken");

    const doc = await mem.store.getDocument("locks", "wk_renew");
    assert.equal(doc?.owner, "owner_B");
    assert.equal(doc?.fencingToken, 3);
  });

  it("never deletes lock doc on release and never resets fencingToken across release/re-acquire cycles", async () => {
    const clock = createManualClock();
    const mem = createMemoryStore();
    const rt = { nowMs: () => clock.nowMs() };

    const l1 = await acquireLock(mem.store, "rm_cycle", "owner_1", "room", 10_000, 0, rt);
    assert.ok(l1);
    assert.equal(l1.fencingToken, 1);

    assert.equal(await renewLock(mem.store, l1, 10_000, rt), true);
    assert.equal(l1.fencingToken, 2);

    assert.equal(await releaseLock(mem.store, l1, rt), true);
    assert.equal(l1.fencingToken, 3);
    const releasedDoc = await mem.store.getDocument("locks", "rm_cycle");
    assert.ok(releasedDoc, "Lock doc must NEVER be deleted on release");
    assert.equal(releasedDoc.owner, RELEASED_LOCK_OWNER);
    assert.equal(releasedDoc.purpose, RELEASED_LOCK_PURPOSE);
    assert.equal(releasedDoc.expiresAt, 0);
    assert.equal(releasedDoc.fencingToken, 3);
    assert.equal(await isLockAlive(mem.store, "rm_cycle", clock.nowMs()), null);

    // Re-acquiring a released lock advances fencingToken strictly (3 -> 4), never back to 1
    const l2 = await acquireLock(mem.store, "rm_cycle", "owner_2", "room", 10_000, 0, rt);
    assert.ok(l2);
    assert.equal(l2.fencingToken, 4);
    assert.equal(mem.tables.locks.size, 2, "Storage strictly bounded at 2 docs per lock");
  });

  it("rolls back all prior operations inside MemoryStore.atomic when a later operation conflicts", async () => {
    const mem = createMemoryStore();
    await mem.store.createDocument("locks", "doc_a", {
      owner: "init",
      purpose: "cas",
      expiresAt: 100,
      fencingToken: 1,
      heartbeatAt: 50,
    });
    await mem.store.createDocument("locks", "doc_existing", {
      owner: "init",
      purpose: "cas",
      expiresAt: 100,
      fencingToken: 1,
      heartbeatAt: 50,
    });

    await assert.rejects(
      () =>
        mem.store.atomic([
          { action: "delete", collection: "locks", documentId: "doc_a" },
          {
            action: "create",
            collection: "locks",
            documentId: "doc_existing",
            data: { owner: "boom", purpose: "cas", expiresAt: 200, fencingToken: 2, heartbeatAt: 60 },
          },
        ]),
      (err: unknown) => err instanceof AppwriteHttpError && err.status === 409,
    );

    // doc_a MUST still exist because the delete was rolled back
    assert.ok(await mem.store.getDocument("locks", "doc_a"));
    assert.equal((await mem.store.getDocument("locks", "doc_existing"))?.owner, "init");
  });
});

describe("Authority Escrow Nonce Floor & Serialized Heartbeat", () => {
  it("fails closed when pendingNonce !== latestNonce (zero pending txs allowed)", async () => {
    const clock = createManualClock();
    const mem = createMemoryStore();
    let prepared = 0;
    let broadcast = 0;

    const backend: AuthorityTxBackend = {
      address: DEFAULT_AUTHORITY_ADDRESS,
      async getTransactionCount(_addr, tag) {
        return tag === "latest" ? 10 : 11;
      },
      async getTransactionReceipt() {
        return null;
      },
      async prepareAndSign() {
        prepared++;
        return { signedTx: "0xdead", txHash: makeHash("never") };
      },
      async broadcastTransaction() {
        broadcast++;
        throw new Error("should not broadcast");
      },
    };

    const adapter = createFencedAuthorityEscrowAdapter(makeDummyReader(), backend, {
      store: mem.store,
      rt: { nowMs: () => clock.nowMs() },
    });

    await assert.rejects(() => adapter.startEntry("101"), /pending nonce/i);
    assert.equal(prepared, 0);
    assert.equal(broadcast, 0);
    assert.equal(await isLockAlive(mem.store, AUTHORITY_TX_LOCK_ID, clock.nowMs()), null);
  });

  it("persists durable nonce floor, blocks lagging RPC reuse, and recovers once RPC catches up", async () => {
    const clock = createManualClock();
    const mem = createMemoryStore();
    let latestNonce = 10;
    let pendingNonce = 10;
    let rpcCaughtUpAfterReceiptCheck = false;
    const receipts = new Map<string, AuthorityTxReceipt>();
    const broadcastNonces: number[] = [];

    const backend: AuthorityTxBackend = {
      address: DEFAULT_AUTHORITY_ADDRESS,
      async getTransactionCount(_addr, tag) {
        return tag === "latest" ? latestNonce : pendingNonce;
      },
      async getTransactionReceipt(txHash) {
        const r = receipts.get(txHash.toLowerCase()) ?? null;
        if (r && rpcCaughtUpAfterReceiptCheck) {
          latestNonce = 11;
          pendingNonce = 11;
        }
        return r;
      },
      async prepareAndSign(action, nonce) {
        const txHash = makeHash(`${action.kind}:${action.entryId}:${nonce}`);
        return { signedTx: JSON.stringify({ nonce, txHash }), txHash };
      },
      async broadcastTransaction(signedTx): Promise<AuthorityBroadcastTx> {
        const parsed = JSON.parse(signedTx) as { nonce: number; txHash: string };
        broadcastNonces.push(parsed.nonce);
        return {
          hash: parsed.txHash,
          async wait() {
            const receipt: AuthorityTxReceipt = { status: 1, hash: parsed.txHash };
            receipts.set(parsed.txHash.toLowerCase(), receipt);
            return receipt;
          },
        };
      },
    };

    const adapter = createFencedAuthorityEscrowAdapter(makeDummyReader(), backend, {
      store: mem.store,
      rt: { nowMs: () => clock.nowMs() },
    });

    // Tx #1 broadcasts at nonce 10 -> floor becomes 11
    const res1 = await adapter.startEntry("101");
    assert.equal(broadcastNonces[0], 10);
    const floor1 = await mem.store.getDocument("locks", AUTHORITY_NONCE_DOC_ID);
    assert.ok(floor1);
    assert.equal(floor1.fencingToken, 11);
    assert.equal(floor1.owner, res1.txHash.slice(2));
    assert.equal(floor1.owner.length, 64);
    assert.equal(floor1.purpose, NONCE_PURPOSE_CONFIRMED);
    assert.equal(floor1.expiresAt, 0);

    // Simulate lagging RPC still returning latest=10, pending=10 even though receipt exists
    await assert.rejects(() => adapter.startEntry("102"), /behind durable floor/i);
    assert.equal(broadcastNonces.length, 1, "Must NEVER reuse nonce 10 on lagging RPC");

    // Simulate lagging RPC returning receipt=null (unconfirmed / lagging node)
    receipts.clear();
    await assert.rejects(() => adapter.startEntry("102"), /behind durable floor/i);
    assert.equal(broadcastNonces.length, 1);

    // Once receipt is visible AND RPC catches up to 11, next tx uses nonce 11 cleanly
    receipts.set(res1.txHash.toLowerCase(), { status: 1, hash: res1.txHash });
    rpcCaughtUpAfterReceiptCheck = true;
    const res2 = await adapter.settle("101", 1, 1);
    assert.equal(broadcastNonces[1], 11);
    const floor2 = await mem.store.getDocument("locks", AUTHORITY_NONCE_DOC_ID);
    assert.equal(floor2?.fencingToken, 12);
    assert.equal(floor2?.owner, res2.txHash.slice(2));
  });

  it("persists pre-broadcast nonce_pending intent to close crash gap, while keeping estimateGas reverts clean", async () => {
    const clock = createManualClock();
    const mem = createMemoryStore();
    let mode: "revert_estimate" | "crash_broadcast" = "revert_estimate";

    const backend: AuthorityTxBackend = {
      address: DEFAULT_AUTHORITY_ADDRESS,
      async getTransactionCount() {
        return 5;
      },
      async getTransactionReceipt() {
        return null;
      },
      async prepareAndSign(action, nonce) {
        if (mode === "revert_estimate") {
          throw new Error("CALL_EXCEPTION: EntryAlreadyStarted");
        }
        return { signedTx: `signed_${nonce}`, txHash: makeHash(`${action.entryId}:${nonce}`) };
      },
      async broadcastTransaction() {
        throw new Error("socket hang up after sending raw tx");
      },
    };

    const adapter = createFencedAuthorityEscrowAdapter(makeDummyReader(), backend, {
      store: mem.store,
      rt: { nowMs: () => clock.nowMs() },
    });

    // 1. Pre-broadcast estimateGas revert must NOT write authority_nonce floor
    await assert.rejects(() => adapter.startEntry("201"), /EntryAlreadyStarted/);
    assert.equal(await mem.store.getDocument("locks", AUTHORITY_NONCE_DOC_ID), null);

    // 2. Uncertain crash/timeout during broadcast MUST leave durable nonce_pending floor=6
    mode = "crash_broadcast";
    await assert.rejects(() => adapter.startEntry("201"), /socket hang up/);
    const pendingDoc = await mem.store.getDocument("locks", AUTHORITY_NONCE_DOC_ID);
    assert.ok(pendingDoc);
    assert.equal(pendingDoc.fencingToken, 6);
    assert.equal(pendingDoc.purpose, NONCE_PURPOSE_PENDING);
    assert.equal(pendingDoc.owner, makeHash("201:5").slice(2));

    // 3. Subsequent attempt while RPC still shows nonce 5 must fail closed rather than blind-resending
    await assert.rejects(() => adapter.startEntry("202"), /behind durable floor/i);
  });

  it("keeps tx_authority lease alive via serialized background heartbeat during slow tx.wait and drains cleanly", async () => {
    const mem = createMemoryStore();
    const waitMs = 340;
    const ttlMs = 150;
    const heartbeatIntervalMs = 45;
    let fencingAtBroadcast = 0;
    let fencingDuringWait = 0;

    const backend: AuthorityTxBackend = {
      address: DEFAULT_AUTHORITY_ADDRESS,
      async getTransactionCount() {
        return 1;
      },
      async getTransactionReceipt() {
        return null;
      },
      async prepareAndSign(_action, nonce) {
        return { signedTx: "0xsigned", txHash: makeHash(`hb:${nonce}`) };
      },
      async broadcastTransaction(): Promise<AuthorityBroadcastTx> {
        const doc = await mem.store.getDocument("locks", AUTHORITY_TX_LOCK_ID);
        fencingAtBroadcast = doc?.fencingToken ?? 0;
        return {
          hash: makeHash("hb:1"),
          async wait() {
            await new Promise((r) => setTimeout(r, waitMs));
            const midDoc = await mem.store.getDocument("locks", AUTHORITY_TX_LOCK_ID);
            fencingDuringWait = midDoc?.fencingToken ?? 0;
            assert.ok(midDoc && midDoc.expiresAt > Date.now(), "Lease must stay alive past initial TTL via heartbeat");
            return { status: 1, hash: makeHash("hb:1") };
          },
        };
      },
    };

    const adapter = createFencedAuthorityEscrowAdapter(makeDummyReader(), backend, {
      store: mem.store,
      rt: { nowMs: () => Date.now() },
      txLockTtlMs: ttlMs,
      txLockHeartbeatIntervalMs: heartbeatIntervalMs,
    });

    const res = await adapter.startEntry("301");
    assert.equal(res.txHash, makeHash("hb:1"));
    assert.ok(
      fencingDuringWait > fencingAtBroadcast + 2,
      `Expected multiple serialized heartbeat renewals (${fencingAtBroadcast} -> ${fencingDuringWait})`,
    );
    assert.equal(mem.stats().atomicRollbacks, 0, "Serialized heartbeat must cause zero self-CAS conflicts");

    // Lock cleanly drained and released to sentinel __released__
    const finalLock = await mem.store.getDocument("locks", AUTHORITY_TX_LOCK_ID);
    assert.equal(finalLock?.owner, RELEASED_LOCK_OWNER);
    assert.equal(finalLock?.purpose, RELEASED_LOCK_PURPOSE);
    assert.ok((finalLock?.fencingToken ?? 0) > fencingDuringWait);
  });
});

describe("Auth Challenge Targeted Wallet DoS Hardening", () => {
  it("prunes oldest active challenges instead of locking out a targeted wallet with 429", async () => {
    const clock = createManualClock();
    const mem = createMemoryStore();
    const rng = createDeterministicRng(99);
    const victim = Wallet.createRandom();
    const authOpts = {
      store: mem.store,
      allowedOrigin: ALLOWED_ORIGIN,
      sessionSecret: SESSION_SECRET,
      nowMs: () => clock.nowMs(),
      randomBytesFn: rng,
    };

    // Attacker floods 12 challenge requests for victim's public wallet
    const messages: string[] = [];
    for (let i = 0; i < 12; i++) {
      clock.advance(100);
      const { message } = await issueChallenge(victim.address, authOpts);
      messages.push(message);
    }

    // Active challenge docs for victim must stay strictly bounded at <= 5
    const storedActive = [...mem.tables.auth_challenges.values()].filter(
      (d) => d.wallet === victim.address.toLowerCase() && d.kind === "challenge",
    );
    assert.equal(storedActive.length, 5, "Per-wallet active challenges must be bounded at 5");

    // Oldest evicted challenge (messages[0]) must fail authentication
    const evictedSig = await victim.signMessage(messages[0]);
    await assert.rejects(
      () =>
        authenticateChallenge(
          { address: victim.address, message: messages[0], signature: evictedSig },
          authOpts,
        ),
      /Invalid, expired, or already used challenge/,
    );

    // Legitimate user requests fresh challenge #13 and authenticates cleanly without 5-min lockout!
    clock.advance(100);
    const fresh = await issueChallenge(victim.address, authOpts);
    const freshSig = await victim.signMessage(fresh.message);
    const [r1, r2] = await Promise.allSettled([
      authenticateChallenge({ address: victim.address, message: fresh.message, signature: freshSig }, authOpts),
      authenticateChallenge({ address: victim.address, message: fresh.message, signature: freshSig }, authOpts),
    ]);
    const fulfilled = [r1, r2].filter((r) => r.status === "fulfilled");
    const rejected = [r1, r2].filter((r) => r.status === "rejected");
    assert.equal(fulfilled.length, 1, "One-use replay guard must still allow strictly one session");
    assert.equal(rejected.length, 1);

    const token = (fulfilled[0] as PromiseFulfilledResult<{ session: string }>).value.session;
    const session = verifySessionToken(token, SESSION_SECRET, ALLOWED_ORIGIN, clock.nowMs());
    assert.equal(session?.wallet, victim.address.toLowerCase());

    // Zero signatures persisted anywhere
    for (const doc of mem.tables.auth_challenges.values()) {
      assert.equal(JSON.stringify(doc).includes(freshSig), false);
    }

    // Advance past challenge TTL + 60s skew guard -> next issuance opportunistically prunes expired rows
    clock.advance(6 * 60 * 1000 + 5_000);
    await issueChallenge(victim.address, authOpts);
    const remainingAfterPrune = [...mem.tables.auth_challenges.values()];
    assert.equal(remainingAfterPrune.length, 1, "Expired challenge and used markers should be pruned cleanly");
  });
});
