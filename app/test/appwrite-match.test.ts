import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Wallet, getAddress } from "ethers";
import { createApiHandler } from "../appwrite/api.ts";
import { createAppwriteRestStore, createAppwriteWorkerDispatcher } from "../appwrite/client.ts";
import {
  DEFAULT_AUTHORITY_ADDRESS,
  DEFAULT_ESCROW_ADDRESS,
  DEFAULT_TOKEN_ADDRESS,
  makeEntryDocId,
  makeSnapshotDocId,
  makeWorkerLockId,
} from "../appwrite/env.ts";
import { createLockedEscrowAdapter } from "../appwrite/escrow-lock.ts";
import { acquireLock, releaseLock } from "../appwrite/locks.ts";
import { settleEntryOnce } from "../appwrite/match-core.ts";
import {
  AppwriteHttpError,
  type AppwriteContext,
  type AppwriteEnvConfig,
  type AppwriteStore,
  type AtomicOperation,
  type CollectionDocMap,
  type CollectionName,
  type EscrowAdapter,
  type EscrowEntry,
  type EscrowIdentity,
  type MatchState,
  type QuerySpec,
  type RuntimeDependencies,
  type WorkerDispatcher,
  type WorkerPayload,
} from "../appwrite/types.ts";
import { createWorkerHandler, type WorkerRunResult } from "../appwrite/worker.ts";
import { SEPOLIA_CHAIN_ID } from "../server/escrow.ts";
import { ACT_MOVE, type MatchClock } from "../src/game/practice-rules.ts";
import { PAYOUTS, TOKEN_UNIT } from "../src/lib/match/rules.ts";

const ALLOWED_ORIGIN = "https://ephirum.example";
const SESSION_SECRET = "a".repeat(64);
const TEST_ENV: AppwriteEnvConfig = {
  appwriteEndpoint: "https://sgp.cloud.appwrite.io/v1",
  appwriteProjectId: "ephirum-game",
  databaseId: "ephirum",
  workerFunctionId: "ephirum-worker",
  rpcUrl: "https://sepolia.example.invalid/rpc-secret-key",
  escrowAddress: DEFAULT_ESCROW_ADDRESS,
  tokenAddress: DEFAULT_TOKEN_ADDRESS,
  authorityPrivateKey: "0x" + "11".repeat(32),
  allowedOrigin: ALLOWED_ORIGIN,
  sessionSecret: SESSION_SECRET,
};

function createManualClock(startMs = 1_760_000_000_000): MatchClock & { advance(ms: number): void; set(ms: number): void } {
  let current = startMs;
  return {
    nowMs: () => current,
    advance(ms: number) {
      current += ms;
    },
    set(ms: number) {
      current = ms;
    },
  };
}

function createDeterministicRng(seed = 1): (size: number) => Uint8Array {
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

/**
 * Faithful in-memory Appwrite Databases mock enforcing unique $id primary keys (HTTP 409),
 * 404 on missing docs, unique entryId index, and Appwrite QuerySpec filtering/sorting.
 */
function createMockAppwriteStore() {
  const tables: Record<CollectionName, Map<string, Record<string, unknown>>> = {
    auth_challenges: new Map(),
    entries: new Map(),
    rooms: new Map(),
    snapshots: new Map(),
    actions: new Map(),
    locks: new Map(),
  };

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
      if (collection === "entries") {
        const entryId = (data as Record<string, unknown>).entryId;
        for (const existing of table.values()) {
          if (existing.entryId === entryId) {
            throw new AppwriteHttpError(409, "Unique entryId violation", "document_already_exists");
          }
        }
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
      return found ? (structuredClone(found) as unknown as CollectionDocMap[C]) : null;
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
      // Stage into a full snapshot copy so any 404/409 rolls back all operations atomically.
      const staged: Record<CollectionName, Map<string, Record<string, unknown>>> = {
        auth_challenges: new Map([...tables.auth_challenges.entries()].map(([k, v]) => [k, structuredClone(v)])),
        entries: new Map([...tables.entries.entries()].map(([k, v]) => [k, structuredClone(v)])),
        rooms: new Map([...tables.rooms.entries()].map(([k, v]) => [k, structuredClone(v)])),
        snapshots: new Map([...tables.snapshots.entries()].map(([k, v]) => [k, structuredClone(v)])),
        actions: new Map([...tables.actions.entries()].map(([k, v]) => [k, structuredClone(v)])),
        locks: new Map([...tables.locks.entries()].map(([k, v]) => [k, structuredClone(v)])),
      };

      for (const op of operations) {
        const table = staged[op.collection];
        if (op.action === "create") {
          if (table.has(op.documentId)) {
            throw new AppwriteHttpError(409, `Document ${op.documentId} already exists`, "document_already_exists");
          }
          if (op.collection === "entries") {
            const entryId = (op.data as Record<string, unknown>).entryId;
            for (const existing of table.values()) {
              if (existing.entryId === entryId) {
                throw new AppwriteHttpError(409, "Unique entryId violation", "document_already_exists");
              }
            }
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

      for (const col of Object.keys(staged) as CollectionName[]) {
        tables[col] = staged[col];
      }
    },
  };

  return { store, tables };
}

type SignerLike = { readonly address: string; signMessage(message: string): Promise<string> };

interface MockChainEntry {
  player: string;
  confirmed: boolean;
  funded: boolean;
  started: boolean;
  settled: boolean;
  deadline: bigint;
  settlement?: { first: number; last: number; amount: number };
}

function createMockEscrow(clock: MatchClock) {
  const entries = new Map<string, MockChainEntry>();
  const activeByWallet = new Map<string, string>();
  const startedCalls: string[] = [];
  const cancelledCalls: string[] = [];
  const settledCalls: Array<{ entryId: string; first: number; last: number }> = [];
  let txCounter = 0;
  let concurrentWrites = 0;
  let maxConcurrentWrites = 0;
  let writeDelayMs = 0;
  let failSettleOnceIds = new Set<string>();
  let beforeStartHook: ((entryId: string) => Promise<void> | void) | undefined;
  let beforeSettleHook: ((entryId: string) => Promise<void> | void) | undefined;

  const identity: EscrowIdentity = {
    chainId: SEPOLIA_CHAIN_ID,
    escrowAddress: getAddress(DEFAULT_ESCROW_ADDRESS),
    tokenAddress: getAddress(DEFAULT_TOKEN_ADDRESS),
    authorityAddress: getAddress(DEFAULT_AUTHORITY_ADDRESS),
  };

  const trackWrite = async <T>(fn: () => Promise<T>): Promise<T> => {
    concurrentWrites++;
    if (concurrentWrites > maxConcurrentWrites) maxConcurrentWrites = concurrentWrites;
    try {
      if (writeDelayMs > 0) {
        await new Promise((r) => setTimeout(r, writeDelayMs));
      }
      return await fn();
    } finally {
      concurrentWrites--;
    }
  };

  const adapter: EscrowAdapter = {
    async verifyBoot() {
      return identity;
    },
    async getEntry(entryId: string) {
      const e = entries.get(entryId);
      if (!e) throw new Error(`Unknown entry ${entryId}`);
      return {
        player: e.player,
        confirmed: e.confirmed,
        funded: e.funded,
        started: e.started,
        settled: e.settled,
        deadline: e.deadline,
      };
    },
    async getSettlement(entryId: string) {
      const e = entries.get(entryId);
      return e?.settlement ?? { first: 0, last: 0, amount: 0 };
    },
    async startEntry(entryId: string) {
      return trackWrite(async () => {
        await beforeStartHook?.(entryId);
        const e = entries.get(entryId);
        if (!e || !e.funded || e.started || e.settled) throw new Error("startEntry reverted");
        e.started = true;
        startedCalls.push(entryId);
        return { txHash: `0xstart${(++txCounter).toString(16).padStart(60, "0")}` };
      });
    },
    async settle(entryId: string, first: number, last: number) {
      return trackWrite(async () => {
        await beforeSettleHook?.(entryId);
        if (failSettleOnceIds.has(entryId)) {
          failSettleOnceIds.delete(entryId);
          throw new Error("RPC temporary timeout https://secret-rpc.example/key123");
        }
        const e = entries.get(entryId);
        if (!e || !e.started || e.settled) throw new Error("settle reverted");
        const tied = last - first + 1;
        const amount = Math.floor(
          PAYOUTS.slice(first - 1, last).reduce<number>((sum, n) => sum + n * TOKEN_UNIT, 0) / tied,
        );
        e.settled = true;
        e.settlement = { first, last, amount };
        activeByWallet.delete(e.player.toLowerCase());
        settledCalls.push({ entryId, first, last });
        return { txHash: `0xsettl${(++txCounter).toString(16).padStart(60, "0")}` };
      });
    },
    async cancelEntry(entryId: string) {
      return trackWrite(async () => {
        const e = entries.get(entryId);
        if (!e || e.started || e.settled) throw new Error("cancelEntry reverted");
        e.settled = true;
        e.settlement = { first: 0, last: 0, amount: 0 };
        activeByWallet.delete(e.player.toLowerCase());
        cancelledCalls.push(entryId);
        return { txHash: `0xcanc${(++txCounter).toString(16).padStart(60, "0")}` };
      });
    },
    async activeEntry(address: string) {
      return activeByWallet.get(address.toLowerCase()) ?? "0";
    },
    async availableReserve() {
      return 600_000_000n;
    },
  };

  let nextId = 100;
  function fundWallet(
    wallet: SignerLike,
    overrides: Partial<MockChainEntry> & { setActive?: boolean; deadlineOffsetSec?: number } = {},
  ): string {
    const id = String(++nextId);
    const deadlineSec = BigInt(Math.floor(clock.nowMs() / 1000) + (overrides.deadlineOffsetSec ?? 15 * 60));
    entries.set(id, {
      player: getAddress(wallet.address),
      confirmed: overrides.confirmed ?? true,
      funded: overrides.funded ?? true,
      started: overrides.started ?? false,
      settled: overrides.settled ?? false,
      deadline: overrides.deadline ?? deadlineSec,
      settlement: overrides.settlement,
    });
    if (overrides.setActive !== false) {
      activeByWallet.set(wallet.address.toLowerCase(), id);
    }
    return id;
  }

  return {
    adapter,
    entries,
    activeByWallet,
    startedCalls,
    cancelledCalls,
    settledCalls,
    fundWallet,
    getMaxConcurrentWrites: () => maxConcurrentWrites,
    setWriteDelayMs: (ms: number) => {
      writeDelayMs = ms;
    },
    failSettleOnce: (entryId: string) => {
      failSettleOnceIds.add(entryId);
    },
    setBeforeStartHook: (fn: ((entryId: string) => Promise<void> | void) | undefined) => {
      beforeStartHook = fn;
    },
    setBeforeSettleHook: (fn: ((entryId: string) => Promise<void> | void) | undefined) => {
      beforeSettleHook = fn;
    },
  };
}

interface HttpCallResult {
  status: number;
  headers: Record<string, string>;
  body: unknown;
}

function makeMockRes(): { res: AppwriteContext["res"]; result: () => HttpCallResult } {
  let captured: HttpCallResult = { status: 200, headers: {}, body: null };
  return {
    res: {
      json(data, statusCode = 200, headers = {}) {
        captured = { status: statusCode, headers, body: data };
        return captured;
      },
      text(body, statusCode = 200, headers = {}) {
        captured = { status: statusCode, headers, body };
        return captured;
      },
      empty() {
        captured = { status: 204, headers: {}, body: "" };
        return captured;
      },
    },
    result: () => captured,
  };
}

function createHarness(opts: { clockAdvancePerSleepMs?: number; maxMatchDurationMs?: number } = {}) {
  const clock = createManualClock();
  const mockDb = createMockAppwriteStore();
  const mockEscrow = createMockEscrow(clock);
  const rng = createDeterministicRng(42);
  const dispatches: WorkerPayload[] = [];
  const advancePerSleep = opts.clockAdvancePerSleepMs ?? 0;

  const sleepFn = async (ms: number) => {
    if (advancePerSleep > 0) {
      clock.advance(Math.max(ms, advancePerSleep));
    }
    await Promise.resolve();
  };

  const lockedEscrow = createLockedEscrowAdapter(mockEscrow.adapter, {
    store: mockDb.store,
    rt: { nowMs: () => clock.nowMs(), sleepFn, randomBytesFn: rng },
  });

  const dispatcher: WorkerDispatcher = {
    async dispatch(payload: WorkerPayload) {
      dispatches.push(payload);
      return { executionId: `exec_${dispatches.length}` };
    },
  };

  const deps: RuntimeDependencies = {
    store: mockDb.store,
    escrow: lockedEscrow,
    dispatcher,
    env: TEST_ENV,
    clock,
    randomBytesFn: rng,
    sleepFn,
    workerTickMs: 100,
    workerWaitPollMs: 500,
    maxMatchDurationMs: opts.maxMatchDurationMs,
  };

  const apiHandler = createApiHandler(() => deps);
  const workerHandler = createWorkerHandler(() => deps);

  async function callApi(
    method: string,
    path: string,
    options: { body?: unknown; bearer?: string; origin?: string; headers?: Record<string, string> } = {},
  ): Promise<HttpCallResult> {
    const headers: Record<string, string> = { ...(options.headers ?? {}) };
    if (options.origin !== undefined) headers.origin = options.origin;
    if (options.bearer) headers.authorization = `Bearer ${options.bearer}`;
    let bodyText: string | undefined;
    if (options.body !== undefined) {
      headers["content-type"] = "application/json";
      bodyText = JSON.stringify(options.body);
    }
    const { res, result } = makeMockRes();
    await apiHandler({
      req: { method, path, headers, bodyText },
      res,
    });
    return result();
  }

  async function runWorker(payload: WorkerPayload): Promise<WorkerRunResult> {
    const { res, result } = makeMockRes();
    await workerHandler({
      req: { method: "POST", path: "/run", bodyText: JSON.stringify(payload) },
      res,
    });
    return result().body as WorkerRunResult;
  }

  async function authenticateWallet(wallet: SignerLike): Promise<string> {
    const ch = await callApi("POST", "/api/match/challenge", {
      body: { address: wallet.address },
      origin: ALLOWED_ORIGIN,
    });
    assert.equal(ch.status, 200);
    const msg = (ch.body as { message: string }).message;
    const signature = await wallet.signMessage(msg);
    const auth = await callApi("POST", "/api/match/authenticate", {
      body: { address: wallet.address, message: msg, signature },
      origin: ALLOWED_ORIGIN,
    });
    assert.equal(auth.status, 200);
    return (auth.body as { session: string }).session;
  }

  return { clock, mockDb, mockEscrow, deps, dispatches, callApi, runWorker, authenticateWallet };
}

describe("Appwrite Match Adapter", () => {
  it("enforces CORS, verifies Sepolia config, and enforces atomic one-use auth without storing signatures", async () => {
    const h = createHarness();
    const wallet = Wallet.createRandom();

    // Disallowed origin rejected
    const badOrigin = await h.callApi("GET", "/api/match/config", { origin: "https://evil.example" });
    assert.equal(badOrigin.status, 403);

    // CORS preflight OPTIONS returns 204 with exact origin
    const preflight = await h.callApi("OPTIONS", "/api/match/queue", { origin: ALLOWED_ORIGIN });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers["Access-Control-Allow-Origin"], ALLOWED_ORIGIN);

    // GET /config returns Sepolia identity + reserve
    const cfg = await h.callApi("GET", "/api/match/config", { origin: ALLOWED_ORIGIN });
    assert.equal(cfg.status, 200);
    assert.equal((cfg.body as { chainId: number }).chainId, SEPOLIA_CHAIN_ID);
    assert.equal((cfg.body as { escrowAddress: string }).escrowAddress, DEFAULT_ESCROW_ADDRESS);
    assert.equal((cfg.body as { tokenAddress: string }).tokenAddress, DEFAULT_TOKEN_ADDRESS);

    // Challenge -> parallel replay attack -> ONLY ONE succeeds!
    const ch = await h.callApi("POST", "/api/match/challenge", {
      body: { address: wallet.address },
      origin: ALLOWED_ORIGIN,
    });
    assert.equal(ch.status, 200);
    const message = (ch.body as { message: string }).message;
    assert.ok(message.startsWith(`${new URL(ALLOWED_ORIGIN).host} wants you to sign in with your Ethereum account:\n`));
    assert.ok(message.includes(`URI: ${ALLOWED_ORIGIN}\nVersion: 1\n`));
    assert.ok(message.includes("Expiration Time:"));
    assert.ok(message.includes(`Chain ID: ${SEPOLIA_CHAIN_ID}`));

    const signature = await wallet.signMessage(message);
    const [r1, r2] = await Promise.all([
      h.callApi("POST", "/api/match/authenticate", { body: { address: wallet.address, message, signature } }),
      h.callApi("POST", "/api/match/authenticate", { body: { address: wallet.address, message, signature } }),
    ]);
    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [200, 401], "Parallel replay of one-use challenge must allow at most one session");

    // Verify zero signatures are stored anywhere in auth_challenges
    for (const doc of h.mockDb.tables.auth_challenges.values()) {
      assert.ok(!JSON.stringify(doc).includes(signature), "Signature must never be persisted in DB");
    }

    // Forged / tampered bearer token rejected
    const validToken = (r1.status === 200 ? r1.body : r2.body) as { session: string };
    const tampered = validToken.session.slice(0, -2) + (validToken.session.endsWith("aa") ? "bb" : "aa");
    const badBearer = await h.callApi("GET", "/api/match/state", { bearer: tampered });
    assert.equal(badBearer.status, 401);

    // Expired challenge rejected after 5 min
    const ch2 = await h.callApi("POST", "/api/match/challenge", { body: { address: wallet.address } });
    const msg2 = (ch2.body as { message: string }).message;
    const sig2 = await wallet.signMessage(msg2);
    h.clock.advance(5 * 60 * 1000 + 1);
    const expiredAuth = await h.callApi("POST", "/api/match/authenticate", {
      body: { address: wallet.address, message: msg2, signature: sig2 },
    });
    assert.equal(expiredAuth.status, 401);
  });

  it("enforces admission checks, activeEntry binding, duplicate prevention, and preflight >=8min BEFORE starting ANY ticket", async () => {
    const h = createHarness();
    const w1 = Wallet.createRandom();
    const w2 = Wallet.createRandom();
    const s1 = await h.authenticateWallet(w1);
    const s2 = await h.authenticateWallet(w2);

    // Unbound activeEntry rejected
    const unboundId = h.mockEscrow.fundWallet(w1, { setActive: false });
    const resUnbound = await h.callApi("POST", "/api/match/queue", {
      bearer: s1,
      body: { entryId: unboundId, mapId: 0, name: "Alice", skin: 0 },
    });
    assert.equal(resUnbound.status, 409);

    // Entry with <9 min remaining rejected on admission
    const shortId = h.mockEscrow.fundWallet(w1, { deadlineOffsetSec: 8 * 60 + 30 });
    const resShort = await h.callApi("POST", "/api/match/queue", {
      bearer: s1,
      body: { entryId: shortId, mapId: 0, name: "Alice", skin: 0 },
    });
    assert.equal(resShort.status, 400);

    // Valid admission for w1 and w2 into public queue
    const e1 = h.mockEscrow.fundWallet(w1, { deadlineOffsetSec: 10 * 60 });
    const e2 = h.mockEscrow.fundWallet(w2, { deadlineOffsetSec: 12 * 60 });

    const q1 = await h.callApi("POST", "/api/match/queue", {
      bearer: s1,
      body: { entryId: e1, mapId: 0, name: "Alice", skin: 0 },
    });
    assert.equal(q1.status, 200);
    assert.equal((q1.body as MatchState).phase, "waiting");

    // Duplicate wallet or entry admission into 2nd room rejected with 409
    const dup = await h.callApi("POST", "/api/match/queue", {
      bearer: s1,
      body: { entryId: e1, mapId: 1, name: "Alice", skin: 0 },
    });
    assert.equal(dup.status, 409);

    const q2 = await h.callApi("POST", "/api/match/queue", {
      bearer: s2,
      body: { entryId: e2, mapId: 0, name: "Bob", skin: 1 },
    });
    assert.equal(q2.status, 200);
    assert.equal((q2.body as MatchState).players?.length, 2);

    // Advance time so w1 drops below 8 min (<8m remaining) before worker starts ANY ticket
    h.clock.advance(2 * 60 * 1000 + 5_000);
    const roomId = h.dispatches[0].action === "run_room" ? h.dispatches[0].roomId : "";
    assert.ok(roomId);
    const runRes = await h.runWorker({ action: "run_room", roomId });
    assert.equal(runRes.status, "preflight_aborted");

    // Verify ZERO startEntry calls occurred and both unstarted entries were cancelled!
    assert.equal(h.mockEscrow.startedCalls.length, 0);
    assert.deepEqual(h.mockEscrow.cancelledCalls.sort(), [e1, e2].sort());
  });

  it("supports Play with Friends fillBots toggle, host transfer on leave, and never consumes entries on invalid/full rooms", async () => {
    const h = createHarness({ clockAdvancePerSleepMs: 400 });
    const wallets = Array.from({ length: 7 }, () => Wallet.createRandom());
    const sessions = await Promise.all(wallets.map((w) => h.authenticateWallet(w)));
    const entryIds = wallets.map((w) => h.mockEscrow.fundWallet(w));

    // Invalid invite code does NOT consume entryId
    const badJoin = await h.callApi("POST", "/api/match/friends/join", {
      bearer: sessions[1],
      body: { entryId: entryIds[1], code: "NOTAREAL99", name: "P2", skin: 1 },
    });
    assert.equal(badJoin.status, 404);
    assert.equal(await h.mockDb.store.getDocument("entries", makeEntryDocId(entryIds[1])), null);

    // Host creates Friends room (must NOT trigger worker yet)
    const created = await h.callApi("POST", "/api/match/friends/create", {
      bearer: sessions[0],
      body: { entryId: entryIds[0], mapId: 0, name: "Host1", skin: 0 },
    });
    assert.equal(created.status, 200);
    const state0 = created.body as MatchState;
    assert.equal(state0.phase, "waiting");
    assert.equal(state0.host, true);
    assert.ok(state0.code);
    assert.equal(h.dispatches.length, 0, "Friends create must not trigger worker");

    // P2 joins using the SAME entryId that failed invalid-code join earlier
    const joined2 = await h.callApi("POST", "/api/match/friends/join", {
      bearer: sessions[1],
      body: { entryId: entryIds[1], code: state0.code, name: "P2", skin: 1 },
    });
    assert.equal(joined2.status, 200);
    assert.equal((joined2.body as MatchState).host, false);
    assert.equal(h.dispatches.length, 0, "Friends join must not trigger worker");

    // Non-host cannot start
    const nonHostStart = await h.callApi("POST", "/api/match/friends/start", {
      bearer: sessions[1],
      body: { fillBots: true },
    });
    assert.equal(nonHostStart.status, 403);

    // Host cannot start with fillBots: false when <6 humans
    const tooFewStart = await h.callApi("POST", "/api/match/friends/start", {
      bearer: sessions[0],
      body: { fillBots: false },
    });
    assert.equal(tooFewStart.status, 400);

    // Original host leaves -> refund via cancelEntry + host transfers to P2
    const left = await h.callApi("POST", "/api/match/leave", { bearer: sessions[0], body: {} });
    assert.equal(left.status, 200);
    assert.equal((left.body as MatchState).phase, "recovery", "HTTP returns promptly while the private worker confirms the refund");
    assert.deepEqual(h.mockEscrow.cancelledCalls, []);
    await h.runWorker({ action: "retry_settlements" });
    assert.deepEqual(h.mockEscrow.cancelledCalls, [entryIds[0]]);
    const refunded = await h.callApi("GET", "/api/match/state", { bearer: sessions[0] });
    assert.equal((refunded.body as MatchState).phase, "idle");

    const p2State = await h.callApi("GET", "/api/match/state", { bearer: sessions[1] });
    assert.equal((p2State.body as MatchState).host, true, "Host role must transfer to next waiting player");

    // Fill remaining 5 seats up to 6 humans, then 7th player rejected WITHOUT consuming entryId
    for (let i = 2; i <= 6; i++) {
      const r = await h.callApi("POST", "/api/match/friends/join", {
        bearer: sessions[i],
        body: { entryId: entryIds[i], code: state0.code, name: `P${i + 1}`, skin: i % 6 },
      });
      assert.equal(r.status, 200);
    }

    const extraWallet = Wallet.createRandom();
    const extraSession = await h.authenticateWallet(extraWallet);
    const extraEntry = h.mockEscrow.fundWallet(extraWallet);
    const fullReject = await h.callApi("POST", "/api/match/friends/join", {
      bearer: extraSession,
      body: { entryId: extraEntry, code: state0.code, name: "Extra", skin: 0 },
    });
    assert.equal(fullReject.status, 409);
    assert.equal(await h.mockDb.store.getDocument("entries", makeEntryDocId(extraEntry)), null, "Full room must not consume entryId");

    // New host P2 starts full 6-human match with fillBots: false -> worker triggered ONCE
    const started = await h.callApi("POST", "/api/match/friends/start", {
      bearer: sessions[1],
      body: { fillBots: false },
    });
    assert.equal(started.status, 200);
    assert.equal(h.dispatches.filter(p => p.action === "run_room").length, 1, "Only one game worker should be launched; refund maintenance is separate");
  });

  it("runs public queue + bots to natural finish with strict own-vision isolation, single-worker lock, persisted consumption before chain write, and full settlement including 0-payout losers", async () => {
    const h = createHarness({ clockAdvancePerSleepMs: 350 });
    const w1 = Wallet.createRandom();
    const w2 = Wallet.createRandom();
    const s1 = await h.authenticateWallet(w1);
    const s2 = await h.authenticateWallet(w2);
    const e1 = h.mockEscrow.fundWallet(w1);
    const e2 = h.mockEscrow.fundWallet(w2);

    // Track that DB status === "starting" BEFORE escrow.startEntry runs
    const statusAtStartEntry = new Map<string, string>();
    h.mockEscrow.setBeforeStartHook(async (entryId) => {
      const doc = await h.mockDb.store.getDocument("entries", makeEntryDocId(entryId));
      statusAtStartEntry.set(entryId, doc?.status ?? "missing");
    });

    // Track that authoritative placement result is persisted BEFORE escrow.settle runs
    const statusAtSettle = new Map<string, string>();
    h.mockEscrow.setBeforeSettleHook(async (entryId) => {
      const doc = await h.mockDb.store.getDocument("entries", makeEntryDocId(entryId));
      statusAtSettle.set(entryId, `${doc?.status}:${doc?.resultJson ? "hasResult" : "noResult"}`);
    });

    await h.callApi("POST", "/api/match/queue", {
      bearer: s1,
      body: { entryId: e1, mapId: 0, name: "Alpha", skin: 0 },
    });
    await h.callApi("POST", "/api/match/queue", {
      bearer: s2,
      body: { entryId: e2, mapId: 0, name: "Bravo", skin: 1 },
    });

    assert.equal(h.dispatches.length, 1);
    const roomId = h.dispatches[0].action === "run_room" ? h.dispatches[0].roomId : "";
    assert.ok(roomId);

    // Launch TWO concurrent workers for the same room -> ONLY ONE owns engine, second skips cleanly!
    const [wRes1, wRes2] = await Promise.all([
      h.runWorker({ action: "run_room", roomId }),
      h.runWorker({ action: "run_room", roomId }),
    ]);
    const workerStatuses = [wRes1.status, wRes2.status].sort();
    assert.deepEqual(workerStatuses, ["already_owned", "finished"]);

    // Verify consumed status persisted BEFORE startEntry
    assert.equal(statusAtStartEntry.get(e1), "starting");
    assert.equal(statusAtStartEntry.get(e2), "starting");
    assert.equal(h.mockEscrow.startedCalls.length, 2);

    // Verify authoritative payout persisted BEFORE settle
    assert.equal(statusAtSettle.get(e1), "finished:hasResult");
    assert.equal(statusAtSettle.get(e2), "finished:hasResult");

    // Verify BOTH humans were automatically settled on-chain (even if one placed 5th/6th with 0 payout!)
    assert.deepEqual(h.mockEscrow.settledCalls.map((c) => c.entryId).sort(), [e1, e2].sort());

    const st1 = (await h.callApi("GET", "/api/match/state", { bearer: s1 })).body as MatchState;
    const st2 = (await h.callApi("GET", "/api/match/state", { bearer: s2 })).body as MatchState;
    assert.equal(st1.phase, "finished");
    assert.equal(st2.phase, "finished");
    assert.ok(st1.world && st2.world, "Final world should be revealed after finish");
    assert.equal(st1.players?.length, 6);
    assert.equal(st1.players?.filter((p) => p.bot).length, 4);
    assert.equal(st1.result?.settlement, "confirmed");
    assert.equal(st2.result?.settlement, "confirmed");
    assert.notEqual(st1.slot, st2.slot);

    // Rematch with fresh funded entry works cleanly without quiet single-match limit
    const e1Rematch = h.mockEscrow.fundWallet(w1);
    const rematch = await h.callApi("POST", "/api/match/queue", {
      bearer: s1,
      body: { entryId: e1Rematch, mapId: 0, name: "Alpha", skin: 0 },
    });
    assert.equal(rematch.status, 200);
    assert.equal((rematch.body as MatchState).phase, "waiting");
  });

  it("enforces strict own-vision isolation while playing and ignores client-supplied slot on /action", async () => {
    const h = createHarness();
    const w1 = Wallet.createRandom();
    const w2 = Wallet.createRandom();
    const s1 = await h.authenticateWallet(w1);
    const s2 = await h.authenticateWallet(w2);
    const e1 = h.mockEscrow.fundWallet(w1);
    const e2 = h.mockEscrow.fundWallet(w2);

    await h.callApi("POST", "/api/match/queue", {
      bearer: s1,
      body: { entryId: e1, mapId: 0, name: "P1", skin: 0 },
    });
    await h.callApi("POST", "/api/match/queue", {
      bearer: s2,
      body: { entryId: e2, mapId: 0, name: "P2", skin: 1 },
    });

    const roomId = h.dispatches[0].action === "run_room" ? h.dispatches[0].roomId : "";
    const room = await h.mockDb.store.getDocument("rooms", roomId);
    assert.ok(room);

    // Simulate live match snapshots written by worker for slot 0 (w1) and slot 3 (w2)
    const now = h.clock.nowMs();
    await h.mockDb.store.updateDocument("entries", makeEntryDocId(e1), { status: "started", slot: 0, updatedAt: now });
    await h.mockDb.store.updateDocument("entries", makeEntryDocId(e2), { status: "started", slot: 3, updatedAt: now });
    await h.mockDb.store.updateDocument("rooms", roomId, {
      phase: "playing",
      startedAt: now,
      workerHeartbeatAt: now,
      seatsJson: JSON.stringify([
        { slot: 0, name: "P1", skin: 0, bot: false, wallet: w1.address.toLowerCase(), entryId: e1 },
        { slot: 1, name: "Bot1", skin: 2, bot: true },
        { slot: 2, name: "Bot2", skin: 3, bot: true },
        { slot: 3, name: "P2", skin: 1, bot: false, wallet: w2.address.toLowerCase(), entryId: e2 },
        { slot: 4, name: "Bot3", skin: 4, bot: true },
        { slot: 5, name: "Bot4", skin: 5, bot: true },
      ]),
      updatedAt: now,
    });
    await h.mockDb.store.upsertDocument("snapshots", makeSnapshotDocId(roomId, w1.address.toLowerCase()), {
      roomId,
      wallet: w1.address.toLowerCase(),
      entryId: e1,
      slot: 0,
      phase: "playing",
      tickSeq: 1,
      serverNow: now,
      arenaJson: JSON.stringify({ status: 2, playerCount: 6, alive: 0b111111 }),
      visionJson: JSON.stringify({ viewer: 0, me: [4, 4, 20, 0, 0, 3, 1, 0, 0, 0] }),
      broadcastJson: null,
      worldJson: null,
      updatedAt: now,
    });
    await h.mockDb.store.upsertDocument("snapshots", makeSnapshotDocId(roomId, w2.address.toLowerCase()), {
      roomId,
      wallet: w2.address.toLowerCase(),
      entryId: e2,
      slot: 3,
      phase: "playing",
      tickSeq: 1,
      serverNow: now,
      arenaJson: JSON.stringify({ status: 2, playerCount: 6, alive: 0b111111 }),
      visionJson: JSON.stringify({ viewer: 3, me: [18, 18, 20, 0, 0, 3, 1, 0, 0, 0] }),
      broadcastJson: null,
      worldJson: null,
      updatedAt: now,
    });

    const st1 = (await h.callApi("GET", "/api/match/state", { bearer: s1 })).body as MatchState;
    const st2 = (await h.callApi("GET", "/api/match/state", { bearer: s2 })).body as MatchState;
    assert.equal(st1.slot, 0);
    assert.equal(st2.slot, 3);
    assert.equal((st1.vision as unknown as { viewer: number }).viewer, 0);
    assert.equal((st2.vision as unknown as { viewer: number }).viewer, 3);
    assert.equal(st1.broadcast, undefined, "Living player must NEVER receive delayed broadcast");
    assert.equal(st1.world, undefined, "Live world must NEVER be returned while playing");

    // Client attempts to spoof slot: 3 in /action while authenticated as w1 (slot 0)
    const actRes = await h.callApi("POST", "/api/match/action", {
      bearer: s1,
      body: { slot: 3, action: ACT_MOVE, dir: 1 },
    });
    assert.equal(actRes.status, 200);
    const queuedActions = [...h.mockDb.tables.actions.values()];
    assert.equal(queuedActions.length, 1);
    assert.equal(queuedActions[0].slot, 0, "Queued action must always use server-assigned slot");
    assert.equal(queuedActions[0].wallet, w1.address.toLowerCase());
  });

  it("handles worker crash recovery without inventing rank, retries failed settlement, and never confuses refund with payout", async () => {
    const h = createHarness();
    const w1 = Wallet.createRandom();
    const s1 = await h.authenticateWallet(w1);
    const e1 = h.mockEscrow.fundWallet(w1);

    await h.callApi("POST", "/api/match/queue", {
      bearer: s1,
      body: { entryId: e1, mapId: 0, name: "CrashTest", skin: 0 },
    });
    const roomId = h.dispatches[0].action === "run_room" ? h.dispatches[0].roomId : "";

    // Simulate a running match whose worker died and lock expired
    const startAt = h.clock.nowMs();
    await h.mockEscrow.adapter.startEntry(e1);
    await h.mockDb.store.updateDocument("entries", makeEntryDocId(e1), {
      status: "started",
      slot: 0,
      updatedAt: startAt,
    });
    await h.mockDb.store.updateDocument("rooms", roomId, {
      phase: "playing",
      startedAt: startAt,
      workerOwner: "wk_dead",
      workerHeartbeatAt: startAt,
      updatedAt: startAt,
    });

    // Advance past WORKER_DEAD_THRESHOLD_MS (45s) with no active worker lock
    h.clock.advance(50_000);
    const crashedState = (await h.callApi("GET", "/api/match/state", { bearer: s1 })).body as MatchState;
    assert.equal(crashedState.phase, "recovery", "Crashed worker must transition room to recovery, never invent rank");
    assert.equal(crashedState.result, undefined);

    // Test settlement retry AND refund-vs-payout disambiguation
    const w2 = Wallet.createRandom();
    const e2 = h.mockEscrow.fundWallet(w2);
    await h.mockEscrow.adapter.startEntry(e2);
    await h.mockDb.store.createDocument("entries", makeEntryDocId(e2), {
      entryId: e2,
      wallet: w2.address.toLowerCase(),
      roomId: "r_000000000000000000000002",
      mode: "play",
      mapId: 0,
      status: "finished",
      slot: 0,
      deadline: h.clock.nowMs() + 600_000,
      startTxHash: "0x1",
      cancelTxHash: null,
      recoveryReason: null,
      resultJson: JSON.stringify({
        first: 1,
        last: 1,
        amount: 30 * TOKEN_UNIT,
        settlement: "pending",
        attempts: 0,
        nextRetryAt: h.clock.nowMs(),
      }),
      settlementStatus: "pending",
      nextRetryAt: h.clock.nowMs(),
      createdAt: h.clock.nowMs(),
      updatedAt: h.clock.nowMs(),
    });

    // First settle attempt fails transiently (and sanitizes RPC URL from error!)
    h.mockEscrow.failSettleOnce(e2);
    await settleEntryOnce(h.deps, e2);
    const afterFail = await h.mockDb.store.getDocument("entries", makeEntryDocId(e2));
    assert.equal(afterFail?.settlementStatus, "failed");
    assert.ok(!afterFail?.resultJson?.includes("secret-rpc.example"), "RPC URL must be redacted in persisted error");

    // Advance past backoff and run retry_settlements worker -> confirms!
    h.clock.advance(5_000);
    const retryRes = await h.runWorker({ action: "retry_settlements" });
    assert.equal(retryRes.ok, true);
    const afterRetry = await h.mockDb.store.getDocument("entries", makeEntryDocId(e2));
    assert.equal(afterRetry?.settlementStatus, "confirmed");

    // Refund-vs-payout check: entry closed on-chain via refundExpired (settled=true, getSettlement=0/0/0)
    const w3 = Wallet.createRandom();
    const e3 = h.mockEscrow.fundWallet(w3);
    await h.mockEscrow.adapter.startEntry(e3);
    // Simulate user calling refundExpired on-chain directly: settled=true, settlement={0,0,0}
    const chainE3 = h.mockEscrow.entries.get(e3)!;
    chainE3.settled = true;
    chainE3.settlement = { first: 0, last: 0, amount: 0 };

    await h.mockDb.store.createDocument("entries", makeEntryDocId(e3), {
      entryId: e3,
      wallet: w3.address.toLowerCase(),
      roomId: "r_000000000000000000000003",
      mode: "play",
      mapId: 0,
      status: "finished",
      slot: 0,
      deadline: h.clock.nowMs() + 600_000,
      startTxHash: "0x2",
      cancelTxHash: null,
      recoveryReason: null,
      resultJson: JSON.stringify({
        first: 1,
        last: 1,
        amount: 30 * TOKEN_UNIT,
        settlement: "pending",
        attempts: 0,
        nextRetryAt: h.clock.nowMs(),
      }),
      settlementStatus: "pending",
      nextRetryAt: h.clock.nowMs(),
      createdAt: h.clock.nowMs(),
      updatedAt: h.clock.nowMs(),
    });

    await settleEntryOnce(h.deps, e3);
    const afterRefundCheck = await h.mockDb.store.getDocument("entries", makeEntryDocId(e3));
    assert.equal(afterRefundCheck?.settlementStatus, "failed", "Must NEVER mark an expiry refund as confirmed payout");
    assert.equal(afterRefundCheck?.nextRetryAt, 0);
  });

  it("serializes cross-worker authority writes via global DB mutex and prevents stale owners from deleting another owner's lock", async () => {
    const clock = createManualClock();
    const mockDb = createMockAppwriteStore();
    const mockEscrow = createMockEscrow(clock);
    mockEscrow.setWriteDelayMs(15);

    const w1 = Wallet.createRandom();
    const w2 = Wallet.createRandom();
    const e1 = mockEscrow.fundWallet(w1);
    const e2 = mockEscrow.fundWallet(w2);

    const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
    const adapterA = createLockedEscrowAdapter(mockEscrow.adapter, {
      store: mockDb.store,
      rt: { nowMs: () => clock.nowMs(), sleepFn: realSleep },
    });
    const adapterB = createLockedEscrowAdapter(mockEscrow.adapter, {
      store: mockDb.store,
      rt: { nowMs: () => clock.nowMs(), sleepFn: realSleep },
    });

    // Two independent worker adapters attempting concurrent authority writes must strictly serialize!
    await Promise.all([adapterA.startEntry(e1), adapterB.startEntry(e2)]);
    assert.equal(mockEscrow.getMaxConcurrentWrites(), 1, "Global DB mutex must prevent parallel authority nonce writes");

    // Verify lease owner check: expired Owner A takes lock, expires, Owner B takes over -> Owner A release must NOT delete Owner B's lock!
    const rt = { nowMs: () => clock.nowMs(), sleepFn: realSleep };
    const lockId = makeWorkerLockId("r_000000000000000000000099");
    const leaseA = await acquireLock(mockDb.store, lockId, "owner_A", "worker", 1_000, 0, rt);
    assert.ok(leaseA);
    assert.equal(leaseA.fencingToken, 1);

    clock.advance(2_000);
    const leaseB = await acquireLock(mockDb.store, lockId, "owner_B", "worker", 10_000, 0, rt);
    assert.ok(leaseB);
    assert.equal(leaseB.fencingToken, 2);

    const releasedA = await releaseLock(mockDb.store, leaseA, rt);
    assert.equal(releasedA, false, "Stale owner A must NOT delete owner B's lock");
    const stillHeld = await mockDb.store.getDocument("locks", lockId);
    assert.equal(stillHeld?.owner, "owner_B");
    assert.equal(stillHeld?.fencingToken, 2);
  });

  it("formats Appwrite REST requests and worker executions cleanly via native fetch", async () => {
    const seen: Array<{ url: string; method: string; headers: Record<string, string>; body?: string }> = [];
    const fakeFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const headers = (init?.headers ?? {}) as Record<string, string>;
      seen.push({
        url,
        method: init?.method ?? "GET",
        headers,
        body: typeof init?.body === "string" ? init.body : undefined,
      });
      return new Response(JSON.stringify({ $id: "exec_1", documents: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const restStore = createAppwriteRestStore({
      endpoint: "https://sgp.cloud.appwrite.io/v1",
      projectId: "ephirum-game",
      apiKey: "ephemeral-key-123",
      databaseId: "ephirum",
      fetchFn: fakeFetch,
    });
    const dispatcher = createAppwriteWorkerDispatcher({
      endpoint: "https://sgp.cloud.appwrite.io/v1",
      projectId: "ephirum-game",
      apiKey: "ephemeral-key-123",
      workerFunctionId: "ephirum-worker",
      fetchFn: fakeFetch,
    });

    await restStore.listDocuments("rooms", [{ method: "equal", attribute: "phase", values: ["waiting"] }]);
    await dispatcher.dispatch({ action: "run_room", roomId: "r_0123456789abcdef01234567" });

    assert.equal(seen.length, 2);
    assert.ok(seen[0].url.startsWith("https://sgp.cloud.appwrite.io/v1/databases/ephirum/collections/rooms/documents?queries[]="));
    assert.equal(seen[0].headers["X-Appwrite-Key"], "ephemeral-key-123");
    assert.equal(seen[0].headers["X-Appwrite-Project"], "ephirum-game");

    assert.equal(seen[1].url, "https://sgp.cloud.appwrite.io/v1/functions/ephirum-worker/executions");
    assert.equal(seen[1].method, "POST");
    const execBody = JSON.parse(seen[1].body!);
    assert.equal(execBody.async, true);
    assert.equal(JSON.parse(execBody.body).roomId, "r_0123456789abcdef01234567");
  });

  it("starts a full 6-human public room immediately without waiting 30s and with 0 bots", async () => {
    const h = createHarness({ clockAdvancePerSleepMs: 350 });
    const wallets = Array.from({ length: 6 }, () => Wallet.createRandom());
    const sessions = await Promise.all(wallets.map((w) => h.authenticateWallet(w)));
    const entryIds = wallets.map((w) => h.mockEscrow.fundWallet(w));

    const t0 = h.clock.nowMs();
    for (let i = 0; i < 6; i++) {
      const r = await h.callApi("POST", "/api/match/queue", {
        bearer: sessions[i],
        body: { entryId: entryIds[i], mapId: 0, name: `Human${i + 1}`, skin: i },
      });
      assert.equal(r.status, 200);
    }

    // Dispatched on 1st join and again on 6th join for immediate start
    assert.equal(h.dispatches.length, 2);
    const roomId = h.dispatches[0].action === "run_room" ? h.dispatches[0].roomId : "";
    assert.ok(roomId);

    // Run worker while clock is still at t0 (30s wait NOT elapsed) -> starts immediately!
    const runRes = await h.runWorker({ action: "run_room", roomId });
    assert.equal(runRes.status, "finished");
    assert.equal(h.mockEscrow.startedCalls.length, 6);
    assert.equal(h.mockEscrow.settledCalls.length, 6);

    const roomDoc = await h.mockDb.store.getDocument("rooms", roomId);
    assert.ok(roomDoc);
    assert.equal(roomDoc.startedAt, t0, "Full 6-human public room must start immediately at t0 without 30s wait");
    const seats = JSON.parse(roomDoc.seatsJson) as Array<{ bot: boolean }>;
    assert.equal(seats.length, 6);
    assert.equal(seats.filter((s) => s.bot).length, 0);
  });
});
