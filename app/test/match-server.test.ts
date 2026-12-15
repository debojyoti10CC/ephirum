import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { Wallet, getAddress } from "ethers";
import {
  ACT_MOVE,
  STATUS_ENDED,
  type MatchClock,
} from "../src/game/practice-rules.ts";
import { placement } from "../src/lib/match/rules.ts";
import {
  SEPOLIA_CHAIN_ID,
  sanitizeErrorMessage,
  type EscrowAdapter,
  type EscrowEntry,
  type EscrowIdentity,
} from "../server/escrow.ts";
import { loadMatchServerEnv } from "../server/index.ts";
import {
  createMatchService,
  type MatchConfigResponse,
  type MatchService,
  type MatchServiceOptions,
  type MatchState,
} from "../server/service.ts";

const ALLOWED_ORIGIN = "https://ephirum.example";
const ESCROW_ADDR = getAddress("0x1111111111111111111111111111111111111111");
const TOKEN_ADDR = getAddress("0x2222222222222222222222222222222222222222");
const AUTHORITY_ADDR = getAddress("0x3333333333333333333333333333333333333333");

class FakeClock implements MatchClock {
  private ms: number;
  constructor(initialMs = 1_800_000_000_000) {
    this.ms = initialMs;
  }
  nowMs(): number {
    return this.ms;
  }
  advance(deltaMs: number): void {
    this.ms += deltaMs;
  }
}

interface MockEntryRecord {
  player: string;
  confirmed: boolean;
  funded: boolean;
  started: boolean;
  settled: boolean;
  deadline: bigint;
}

class MockEscrowAdapter implements EscrowAdapter {
  chainId = SEPOLIA_CHAIN_ID;
  reserve = 600_000_000n;
  entries = new Map<string, MockEntryRecord>();
  startCalls: string[] = [];
  cancelCalls: string[] = [];
  settleCalls: Array<{ entryId: string; first: number; last: number }> = [];
  failStartFor = new Set<string>();
  failSettleOnce = new Set<string>();
  simulateAlreadySettledOnError = new Set<string>();
  getEntryDelayMs = 0;
  private txCounter = 1;
  private payouts = new Map<string, { first: number; last: number; amount: number }>();
  async getSettlement(entryId: string) { return this.payouts.get(entryId) ?? { first: 0, last: 0, amount: 0 }; }

  seedEntry(
    entryId: string,
    player: string,
    clock: FakeClock,
    overrides: Partial<MockEntryRecord> = {},
  ): void {
    const defaultDeadline = BigInt(Math.floor(clock.nowMs() / 1000) + 15 * 60);
    this.entries.set(entryId, {
      player: getAddress(player),
      confirmed: true,
      funded: true,
      started: false,
      settled: false,
      deadline: defaultDeadline,
      ...overrides,
    });
  }

  async verifyBoot(): Promise<EscrowIdentity> {
    return {
      chainId: this.chainId,
      escrowAddress: ESCROW_ADDR,
      tokenAddress: TOKEN_ADDR,
      authorityAddress: AUTHORITY_ADDR,
    };
  }

  async getEntry(entryId: string): Promise<EscrowEntry> {
    if (this.getEntryDelayMs > 0) {
      await new Promise((r) => setTimeout(r, this.getEntryDelayMs));
    }
    const rec = this.entries.get(entryId);
    if (!rec) {
      return {
        player: "0x0000000000000000000000000000000000000000",
        confirmed: false,
        funded: false,
        started: false,
        settled: false,
        deadline: 0n,
      };
    }
    return { ...rec };
  }

  async startEntry(entryId: string): Promise<{ txHash: string }> {
    this.startCalls.push(entryId);
    if (this.failStartFor.has(entryId)) {
      throw new Error(`Simulated startEntry revert for ${entryId}`);
    }
    const rec = this.entries.get(entryId);
    if (!rec) throw new Error("Missing entry");
    if (rec.started || rec.settled) throw new Error("Entry already started or settled");
    rec.started = true;
    return { txHash: `0x${(this.txCounter++).toString(16).padStart(64, "0")}` };
  }

  async settle(entryId: string, first: number, last: number): Promise<{ txHash: string }> {
    this.settleCalls.push({ entryId, first, last });
    const prizes = [30,18,9,3,0,0];
    const amount = Math.floor(prizes.slice(first-1,last).reduce((sum,n) => sum+n*1_000_000,0)/(last-first+1));
    const rec = this.entries.get(entryId);
    if (!rec) throw new Error("Missing entry");
    if (this.simulateAlreadySettledOnError.has(entryId)) {
      this.simulateAlreadySettledOnError.delete(entryId);
      rec.settled = true;
      this.payouts.set(entryId, { first, last, amount });
      throw new Error("Simulated RPC timeout after on-chain settlement");
    }
    if (this.failSettleOnce.has(entryId)) {
      this.failSettleOnce.delete(entryId);
      throw new Error("Simulated transient RPC failure");
    }
    if (!rec.started || rec.settled) throw new Error("Cannot settle entry");
    rec.settled = true;
    this.payouts.set(entryId, { first, last, amount });
    return { txHash: `0x${(this.txCounter++).toString(16).padStart(64, "a")}` };
  }

  async cancelEntry(entryId: string): Promise<{ txHash: string }> {
    this.cancelCalls.push(entryId);
    const rec = this.entries.get(entryId);
    if (!rec) throw new Error("Missing entry");
    if (rec.started || rec.settled) throw new Error("Cannot cancel started/settled entry");
    rec.settled = true;
    return { txHash: `0x${(this.txCounter++).toString(16).padStart(64, "c")}` };
  }

  async activeEntry(address: string): Promise<string> {
    const lower = address.toLowerCase();
    for (const [id, rec] of this.entries) {
      if (rec.player.toLowerCase() === lower && !rec.settled) return id;
    }
    return "0";
  }

  async availableReserve(): Promise<bigint> {
    return this.reserve;
  }
}

interface TestHarness {
  baseUrl: string;
  server: Server;
  service: MatchService;
  escrow: MockEscrowAdapter;
  clock: FakeClock;
  dbPath: string;
  cleanup: () => Promise<void>;
}

async function createHarness(
  overrides: Partial<MatchServiceOptions> & { escrow?: MockEscrowAdapter; clock?: FakeClock; dbPath?: string } = {},
): Promise<TestHarness> {
  const tmpDir = overrides.dbPath ? null : mkdtempSync(join(tmpdir(), "ephirum-match-test-"));
  const dbPath = overrides.dbPath ?? join(tmpDir!, "match-state.json");
  const clock = overrides.clock ?? new FakeClock();
  const escrow = overrides.escrow ?? new MockEscrowAdapter();

  const service = createMatchService({
    escrow,
    databasePath: dbPath,
    allowedOrigin: ALLOWED_ORIGIN,
    clock,
    manualTimers: true,
    reserveCacheMs: 0,
    ...overrides,
  });

  await service.start();
  const server = createServer((req, res) => service.handleRequest(req, res));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    server,
    service,
    escrow,
    clock,
    dbPath,
    cleanup: async () => {
      await service.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      if (tmpDir) rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

async function apiJson<T = Record<string, unknown>>(
  baseUrl: string,
  path: string,
  init: {
    method?: string;
    token?: string;
    body?: unknown;
    origin?: string;
    contentType?: string;
    rawBody?: string;
  } = {},
): Promise<{ status: number; headers: Headers; data: T }> {
  const headers: Record<string, string> = {};
  if (init.origin !== undefined) headers.Origin = init.origin;
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  const method = init.method ?? (init.body !== undefined || init.rawBody !== undefined ? "POST" : "GET");
  let payload: string | undefined;
  if (init.rawBody !== undefined) {
    payload = init.rawBody;
    headers["Content-Type"] = init.contentType ?? "application/json";
  } else if (init.body !== undefined) {
    payload = JSON.stringify(init.body);
    headers["Content-Type"] = init.contentType ?? "application/json";
  } else if (method === "POST") {
    payload = "{}";
    headers["Content-Type"] = init.contentType ?? "application/json";
  }

  const res = await fetch(`${baseUrl}${path}`, { method, headers, body: payload });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as T) : ({} as T);
  return { status: res.status, headers: res.headers, data };
}

async function authenticateWallet(baseUrl: string, wallet: Wallet): Promise<{ token: string; challenge: string }> {
  const chRes = await apiJson<{ message: string }>(baseUrl, "/api/match/challenge", {
    body: { address: wallet.address },
    origin: ALLOWED_ORIGIN,
  });
  assert.equal(chRes.status, 200);
  const signature = await wallet.signMessage(chRes.data.message);
  const authRes = await apiJson<{ session: string }>(baseUrl, "/api/match/authenticate", {
    body: { address: wallet.address, message: chRes.data.message, signature },
    origin: ALLOWED_ORIGIN,
  });
  assert.equal(authRes.status, 200);
  assert.match(authRes.data.session, /^[0-9a-f]{64}$/);
  return { token: authRes.data.session, challenge: chRes.data.message };
}

function makeWallets(count: number): Wallet[] {
  return Array.from({ length: count }, (_, i) => {
    const key = `0x${(i + 101).toString(16).padStart(64, "1")}`;
    return new Wallet(key);
  });
}

describe("Authoritative Match Server", () => {
  it("fails closed on missing/invalid CLI env and sanitizes provider secrets", () => {
    assert.throws(() => loadMatchServerEnv({}), /SEPOLIA_RPC_URL/);
    assert.throws(
      () =>
        loadMatchServerEnv({
          SEPOLIA_RPC_URL: "https://sepolia.example/v2/secret-key",
          MATCH_ESCROW_ADDRESS: ESCROW_ADDR,
          MATCH_AUTHORITY_PRIVATE_KEY: `0x${"ab".repeat(32)}`,
          MATCH_DATABASE_PATH: "/tmp/db.json",
          MATCH_ALLOWED_ORIGIN: "*",
        }),
      /wildcards/i,
    );
    assert.throws(
      () =>
        loadMatchServerEnv({
          SEPOLIA_RPC_URL: "https://sepolia.example/v2/secret-key",
          MATCH_ESCROW_ADDRESS: ESCROW_ADDR,
          MATCH_AUTHORITY_PRIVATE_KEY: `0x${"ab".repeat(32)}`,
          MATCH_DATABASE_PATH: "/tmp/db.json",
          MATCH_ALLOWED_ORIGIN: ALLOWED_ORIGIN,
          MATCH_CHAIN_ID: "1",
        }),
      /11155111/,
    );

    const valid = loadMatchServerEnv({
      SEPOLIA_RPC_URL: "https://sepolia.example/v2/secret-key",
      MATCH_ESCROW_ADDRESS: ESCROW_ADDR,
      MATCH_AUTHORITY_PRIVATE_KEY: `0x${"ab".repeat(32)}`,
      MATCH_DATABASE_PATH: "/tmp/db.json",
      MATCH_ALLOWED_ORIGIN: ALLOWED_ORIGIN,
    });
    assert.equal(valid.port, 8787);
    assert.equal(valid.allowedOrigin, ALLOWED_ORIGIN);

    const leaked = sanitizeErrorMessage(
      new Error(`provider failed at https://eth-sepolia.g.alchemy.com/v2/MY_SECRET with key ${"cd".repeat(32)}`),
    );
    assert.ok(!leaked.includes("MY_SECRET"));
    assert.ok(!leaked.includes("cd".repeat(32)));
    assert.ok(leaked.includes("[redacted-url]"));
  });

  it("enforces Sepolia chain verification, CORS exact origin, content-type, and 16KB body cap", async () => {
    const badEscrow = new MockEscrowAdapter();
    badEscrow.chainId = 1;
    const tmpDir = mkdtempSync(join(tmpdir(), "ephirum-bad-chain-"));
    try {
      const svc = createMatchService({
        escrow: badEscrow,
        databasePath: join(tmpDir, "db.json"),
        allowedOrigin: ALLOWED_ORIGIN,
        manualTimers: true,
      });
      await assert.rejects(() => svc.start(), /11155111/);
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }

    const h = await createHarness();
    try {
      const cfg = await apiJson<MatchConfigResponse>(h.baseUrl, "/api/match/config", { origin: ALLOWED_ORIGIN });
      assert.equal(cfg.status, 200);
      assert.equal(cfg.headers.get("access-control-allow-origin"), ALLOWED_ORIGIN);
      assert.deepEqual(cfg.data, {
        chainId: 11155111,
        escrowAddress: ESCROW_ADDR,
        tokenAddress: TOKEN_ADDR,
        authorityAddress: AUTHORITY_ADDR,
        availableReserve: "600000000",
        queueWaitMs: 30_000,
      });

      const preflight = await fetch(`${h.baseUrl}/api/match/queue`, {
        method: "OPTIONS",
        headers: { Origin: ALLOWED_ORIGIN },
      });
      assert.equal(preflight.status, 204);
      assert.equal(preflight.headers.get("access-control-allow-origin"), ALLOWED_ORIGIN);

      const badOrigin = await apiJson(h.baseUrl, "/api/match/config", { origin: "https://evil.example" });
      assert.equal(badOrigin.status, 403);
      assert.equal(badOrigin.headers.get("access-control-allow-origin"), null);

      const badContentType = await apiJson(h.baseUrl, "/api/match/challenge", {
        rawBody: JSON.stringify({ address: ESCROW_ADDR }),
        contentType: "text/plain",
      });
      assert.equal(badContentType.status, 415);

      const hugeBody = await apiJson(h.baseUrl, "/api/match/challenge", {
        rawBody: JSON.stringify({ address: ESCROW_ADDR, pad: "x".repeat(17 * 1024) }),
      });
      assert.equal(hugeBody.status, 413);

      const badMethod = await apiJson(h.baseUrl, "/api/match/state", { method: "POST", body: {} });
      assert.equal(badMethod.status, 405);
    } finally {
      await h.cleanup();
    }
  });

  it("blocks wallet proof replay, arbitrary signed strings, expired challenges, and supports reconnect", async () => {
    const h = await createHarness();
    const [alice, bob] = makeWallets(2);
    try {
      // Arbitrary signed string not issued by server must be rejected.
      const fakeMsg = `Ephirum arbitrary login ${alice.address}`;
      const fakeSig = await alice.signMessage(fakeMsg);
      const fakeRes = await apiJson(h.baseUrl, "/api/match/authenticate", {
        body: { address: alice.address, message: fakeMsg, signature: fakeSig },
      });
      assert.equal(fakeRes.status, 401);

      // Valid challenge bound to exact wallet, origin, chainId, nonce.
      const chRes = await apiJson<{ message: string }>(h.baseUrl, "/api/match/challenge", {
        body: { address: alice.address },
      });
      assert.equal(chRes.status, 200);
      assert.ok(chRes.data.message.includes(`URI: ${ALLOWED_ORIGIN}\nVersion: 1\n`));
      assert.ok(chRes.data.message.includes(`Chain ID: ${SEPOLIA_CHAIN_ID}`));
      assert.ok(chRes.data.message.startsWith(`${new URL(ALLOWED_ORIGIN).host} wants you to sign in with your Ethereum account:\n${alice.address}\n`));

      // Bob signing Alice's challenge must fail.
      const bobSig = await bob.signMessage(chRes.data.message);
      const wrongSigner = await apiJson(h.baseUrl, "/api/match/authenticate", {
        body: { address: alice.address, message: chRes.data.message, signature: bobSig },
      });
      assert.equal(wrongSigner.status, 401);

      // Alice authenticates once -> succeeds.
      const aliceSig = await alice.signMessage(chRes.data.message);
      const auth1 = await apiJson<{ session: string }>(h.baseUrl, "/api/match/authenticate", {
        body: { address: alice.address, message: chRes.data.message, signature: aliceSig },
      });
      assert.equal(auth1.status, 200);

      // Replay of the same signed challenge must be rejected.
      const replay = await apiJson(h.baseUrl, "/api/match/authenticate", {
        body: { address: alice.address, message: chRes.data.message, signature: aliceSig },
      });
      assert.equal(replay.status, 401);

      // Expired challenge (>5 min) must be rejected.
      const chExp = await apiJson<{ message: string }>(h.baseUrl, "/api/match/challenge", {
        body: { address: alice.address },
      });
      h.clock.advance(5 * 60 * 1000 + 1);
      const expSig = await alice.signMessage(chExp.data.message);
      const expRes = await apiJson(h.baseUrl, "/api/match/authenticate", {
        body: { address: alice.address, message: chExp.data.message, signature: expSig },
      });
      assert.equal(expRes.status, 401);

      // Re-authenticating restores the wallet's existing room on GET /state.
      h.escrow.seedEntry("10", alice.address, h.clock);
      const q = await apiJson<MatchState>(h.baseUrl, "/api/match/queue", {
        token: auth1.data.session,
        body: { entryId: "10", mapId: 4, name: "Alice", skin: 1 },
      });
      assert.equal(q.status, 200);
      assert.equal(q.data.phase, "waiting");

      const { token: newSession } = await authenticateWallet(h.baseUrl, alice);
      const restored = await apiJson<MatchState>(h.baseUrl, "/api/match/state", { token: newSession });
      assert.equal(restored.status, 200);
      assert.equal(restored.data.phase, "waiting");
      assert.equal(restored.data.entryId, "10");
    } finally {
      await h.cleanup();
    }
  });

  it("public queue fills bots after 30s and auto-starts immediately at 6 humans", async () => {
    const h = await createHarness();
    const wallets = makeWallets(7);
    try {
      // Scenario A: 1 human queues on map 4 -> waits 30s -> fills 5 normal bots.
      const p0 = await authenticateWallet(h.baseUrl, wallets[0]);
      h.escrow.seedEntry("100", wallets[0].address, h.clock);
      const q0 = await apiJson<MatchState>(h.baseUrl, "/api/match/queue", {
        token: p0.token,
        body: { entryId: "100", mapId: 4, name: "Solo", skin: 0 },
      });
      assert.equal(q0.status, 200);
      assert.equal(q0.data.phase, "waiting");
      assert.equal(q0.data.remainingMs, 30_000);
      assert.equal(h.escrow.startCalls.length, 0, "startEntry must NOT be called while queued");

      h.clock.advance(15_000);
      await h.service.pump();
      const midState = await apiJson<MatchState>(h.baseUrl, "/api/match/state", { token: p0.token });
      assert.equal(midState.data.phase, "waiting");
      assert.equal(midState.data.remainingMs, 15_000);
      assert.equal(h.escrow.startCalls.length, 0);

      h.clock.advance(15_000);
      await h.service.pump();
      assert.deepEqual(h.escrow.startCalls, ["100"]);
      const live0 = await apiJson<MatchState>(h.baseUrl, "/api/match/state", { token: p0.token });
      assert.equal(live0.data.phase, "playing");
      assert.equal(live0.data.players?.length, 6);
      assert.equal(live0.data.players?.filter((p) => p.bot).length, 5);
      assert.equal(live0.data.players?.filter((p) => !p.bot).length, 1);

      // Scenario B: 6 humans queue on map 3 -> auto-starts immediately on 6th join with 0 bots.
      const tokens: string[] = [];
      for (let i = 1; i <= 6; i++) {
        const auth = await authenticateWallet(h.baseUrl, wallets[i]);
        tokens.push(auth.token);
        const entryId = String(200 + i);
        h.escrow.seedEntry(entryId, wallets[i].address, h.clock);
        const res = await apiJson<MatchState>(h.baseUrl, "/api/match/queue", {
          token: auth.token,
          body: { entryId, mapId: 3, name: `Human${i}`, skin: i % 6 },
        });
        assert.equal(res.status, 200);
        if (i < 6) {
          assert.equal(res.data.phase, "waiting");
        } else {
          assert.equal(res.data.phase, "playing");
          assert.equal(res.data.players?.length, 6);
          assert.equal(res.data.players?.filter((p) => p.bot).length, 0);
        }
      }
      assert.equal(h.escrow.startCalls.length, 7);
    } finally {
      await h.cleanup();
    }
  });

  it("Play with Friends enforces host-only start, fillBots false gate, fillBots true, and non-consuming rejected joins", async () => {
    const h = await createHarness();
    const wallets = makeWallets(8);
    try {
      const auths = await Promise.all(wallets.map((w) => authenticateWallet(h.baseUrl, w)));
      wallets.forEach((w, i) => h.escrow.seedEntry(String(300 + i), w.address, h.clock));

      // Host creates private room on map 2.
      const created = await apiJson<MatchState>(h.baseUrl, "/api/match/friends/create", {
        token: auths[0].token,
        body: { entryId: "300", mapId: 2, name: "Host", skin: 0 },
      });
      assert.equal(created.status, 200);
      assert.equal(created.data.phase, "waiting");
      assert.equal(created.data.host, true);
      assert.equal(created.data.mode, "friends");
      assert.ok(created.data.code && created.data.code.length >= 8);
      const code = created.data.code;

      // Guest joins using invite code; inherits host mapId (2).
      const joined = await apiJson<MatchState>(h.baseUrl, "/api/match/friends/join", {
        token: auths[1].token,
        body: { entryId: "301", name: "Guest", skin: 1, code },
      });
      assert.equal(joined.status, 200);
      assert.equal(joined.data.host, false);
      assert.equal(joined.data.mapId, 2);
      assert.equal(joined.data.players?.length, 2);

      // Private room must be excluded from public queue (public queue on map 2 creates its own room).
      const pubRes = await apiJson<MatchState>(h.baseUrl, "/api/match/queue", {
        token: auths[7].token,
        body: { entryId: "307", mapId: 2, name: "PublicPlayer", skin: 2 },
      });
      assert.equal(pubRes.status, 200);
      assert.equal(pubRes.data.players?.length, 1);

      // Unauthorized non-host cannot start.
      const unauthStart = await apiJson(h.baseUrl, "/api/match/friends/start", {
        token: auths[1].token,
        body: { fillBots: true },
      });
      assert.equal(unauthStart.status, 403);

      // fillBots: false requires all 6 humans.
      const rejectedFalse = await apiJson(h.baseUrl, "/api/match/friends/start", {
        token: auths[0].token,
        body: { fillBots: false },
      });
      assert.equal(rejectedFalse.status, 400);
      assert.equal(h.escrow.startCalls.length, 0);

      // Host starts with fillBots: true -> starts with 2 humans + 4 bots.
      const started = await apiJson<MatchState>(h.baseUrl, "/api/match/friends/start", {
        token: auths[0].token,
        body: { fillBots: true },
      });
      assert.equal(started.status, 200);
      assert.equal(started.data.phase, "playing");
      assert.equal(started.data.players?.length, 6);
      assert.equal(started.data.players?.filter((p) => p.bot).length, 4);
      assert.deepEqual(h.escrow.startCalls, ["300", "301"]);

      // Joining an already-started room or invalid code MUST NOT consume entry 302.
      const badCodeJoin = await apiJson(h.baseUrl, "/api/match/friends/join", {
        token: auths[2].token,
        body: { entryId: "302", name: "Late", skin: 2, code: "ZZZZZZZZZZ" },
      });
      assert.equal(badCodeJoin.status, 404);

      const startedJoin = await apiJson(h.baseUrl, "/api/match/friends/join", {
        token: auths[2].token,
        body: { entryId: "302", name: "Late", skin: 2, code },
      });
      assert.equal(startedJoin.status, 404);

      // Prove entry 302 was NOT consumed: wallet 2 can still create a new room with entry 302!
      const created2 = await apiJson<MatchState>(h.baseUrl, "/api/match/friends/create", {
        token: auths[2].token,
        body: { entryId: "302", mapId: 1, name: "Host2", skin: 0 },
      });
      assert.equal(created2.status, 200);
      const code2 = created2.data.code!;

      // Fill room2 to 6 humans using wallets 2..6 plus a fresh 8th wallet.
      const extraWallet = new Wallet(`0x${"99".repeat(32)}`);
      const extraAuth = await authenticateWallet(h.baseUrl, extraWallet);
      h.escrow.seedEntry("399", extraWallet.address, h.clock);

      for (const [idx, eid] of [
        [3, "303"],
        [4, "304"],
        [5, "305"],
        [6, "306"],
      ] as const) {
        const j = await apiJson<MatchState>(h.baseUrl, "/api/match/friends/join", {
          token: auths[idx].token,
          body: { entryId: eid, name: `F${idx}`, skin: idx % 6, code: code2 },
        });
        assert.equal(j.status, 200);
      }
      const j6 = await apiJson<MatchState>(h.baseUrl, "/api/match/friends/join", {
        token: extraAuth.token,
        body: { entryId: "399", name: "F6", skin: 5, code: code2 },
      });
      assert.equal(j6.status, 200);

      // 7th player rejected as full WITHOUT consuming entry 400.
      const overflowWallet = new Wallet(`0x${"88".repeat(32)}`);
      const overflowAuth = await authenticateWallet(h.baseUrl, overflowWallet);
      h.escrow.seedEntry("400", overflowWallet.address, h.clock);
      const fullRes = await apiJson(h.baseUrl, "/api/match/friends/join", {
        token: overflowAuth.token,
        body: { entryId: "400", name: "TooMany", skin: 0, code: code2 },
      });
      assert.equal(fullRes.status, 409);

      // Host2 starts with fillBots: false now that 6 humans are present -> succeeds with 0 bots!
      const startSix = await apiJson<MatchState>(h.baseUrl, "/api/match/friends/start", {
        token: auths[2].token,
        body: { fillBots: false },
      });
      assert.equal(startSix.status, 200);
      assert.equal(startSix.data.phase, "playing");
      assert.equal(startSix.data.players?.filter((p) => p.bot).length, 0);

      // Overflow player's unconsumed entry 400 still works for public queue!
      const okQueue = await apiJson<MatchState>(h.baseUrl, "/api/match/queue", {
        token: overflowAuth.token,
        body: { entryId: "400", mapId: 1, name: "OverflowOk", skin: 0 },
      });
      assert.equal(okQueue.status, 200);
    } finally {
      await h.cleanup();
    }
  });

  it("prevents duplicate entry races, invalid entries, and safely rolls back partial startEntry failures", async () => {
    const h = await createHarness();
    const [w1, w2, w3] = makeWallets(3);
    try {
      const [a1, a2, a3] = await Promise.all([
        authenticateWallet(h.baseUrl, w1),
        authenticateWallet(h.baseUrl, w2),
        authenticateWallet(h.baseUrl, w3),
      ]);

      // Reject near-expiry (< 5 min) entry without consuming.
      h.escrow.seedEntry("500", w1.address, h.clock, {
        deadline: BigInt(Math.floor(h.clock.nowMs() / 1000) + 120),
      });
      const expiringRes = await apiJson(h.baseUrl, "/api/match/queue", {
        token: a1.token,
        body: { entryId: "500", mapId: 4, name: "Expiring", skin: 0 },
      });
      assert.equal(expiringRes.status, 400);

      // Parallel duplicate submission of the exact same entryId -> only 1 succeeds, 1 gets 409.
      h.escrow.getEntryDelayMs = 25;
      h.escrow.seedEntry("501", w1.address, h.clock);
      const [r1, r2] = await Promise.all([
        apiJson<MatchState>(h.baseUrl, "/api/match/friends/create", {
          token: a1.token,
          body: { entryId: "501", mapId: 4, name: "Race1", skin: 0 },
        }),
        apiJson<MatchState>(h.baseUrl, "/api/match/queue", {
          token: a1.token,
          body: { entryId: "501", mapId: 4, name: "Race2", skin: 0 },
        }),
      ]);
      h.escrow.getEntryDelayMs = 0;
      const statuses = [r1.status, r2.status].sort();
      assert.deepEqual(statuses, [200, 409]);

      // Same wallet cannot join a second active room with another entry.
      h.escrow.seedEntry("502", w1.address, h.clock);
      const secondRoom = await apiJson(h.baseUrl, "/api/match/queue", {
        token: a1.token,
        body: { entryId: "502", mapId: 1, name: "Double", skin: 0 },
      });
      assert.equal(secondRoom.status, 409);

      // Partial start failure rollback: create room with w2, w3; let w1 leave first so w1 can join cleanly.
      const winner = r1.status === 200 ? r1 : r2;
      if (winner.data.mode === "play") {
        await apiJson(h.baseUrl, "/api/match/leave", { token: a1.token, body: {} });
      } else {
        await apiJson(h.baseUrl, "/api/match/leave", { token: a1.token, body: {} });
      }
      // Entry 501 is now cancelled; cannot be reused.
      const reuseCancelled = await apiJson(h.baseUrl, "/api/match/queue", {
        token: a1.token,
        body: { entryId: "501", mapId: 4, name: "Reuse", skin: 0 },
      });
      assert.equal(reuseCancelled.status, 409);

      // Now test partial startEntry failure across 3 humans (w1 starts, w2 fails startEntry, w3 unstarted).
      h.escrow.seedEntry("510", w1.address, h.clock);
      h.escrow.seedEntry("511", w2.address, h.clock);
      h.escrow.seedEntry("512", w3.address, h.clock);
      h.escrow.failStartFor.add("511");

      const hostRoom = await apiJson<MatchState>(h.baseUrl, "/api/match/friends/create", {
        token: a1.token,
        body: { entryId: "510", mapId: 4, name: "P1", skin: 0 },
      });
      const code = hostRoom.data.code!;
      await apiJson(h.baseUrl, "/api/match/friends/join", {
        token: a2.token,
        body: { entryId: "511", name: "P2", skin: 1, code },
      });
      await apiJson(h.baseUrl, "/api/match/friends/join", {
        token: a3.token,
        body: { entryId: "512", name: "P3", skin: 2, code },
      });

      const failedStart = await apiJson<MatchState>(h.baseUrl, "/api/match/friends/start", {
        token: a1.token,
        body: { fillBots: true },
      });
      assert.equal(failedStart.status, 200);
      assert.equal(failedStart.data.phase, "recovery");
      assert.equal(failedStart.data.world, undefined);
      assert.equal(failedStart.data.arena, undefined, "Game must NOT launch when any startEntry fails");
      // Entry 512 was never started and must have been automatically cancelled/refunded.
      assert.ok(h.escrow.cancelCalls.includes("512"));
      assert.ok(!h.escrow.cancelCalls.includes("510"), "Already-started entry 510 cannot be cancelled");
    } finally {
      await h.cleanup();
    }
  });

  it("enforces own vision/slot, hides world before end, rejects unsupported actions, and limits action rate <= 20/sec", async () => {
    const h = await createHarness();
    const [w1, w2] = makeWallets(2);
    try {
      const [a1, a2] = await Promise.all([
        authenticateWallet(h.baseUrl, w1),
        authenticateWallet(h.baseUrl, w2),
      ]);
      h.escrow.seedEntry("600", w1.address, h.clock);
      h.escrow.seedEntry("601", w2.address, h.clock);

      // Client tries to spoof slot/seed/difficulty in payload; server must ignore them.
      const created = await apiJson<MatchState>(h.baseUrl, "/api/match/friends/create", {
        token: a1.token,
        body: { entryId: "600", mapId: 4, name: "Alpha", skin: 0, slot: 5, seed: 1, difficulty: "easy" },
      });
      const code = created.data.code!;
      await apiJson(h.baseUrl, "/api/match/friends/join", {
        token: a2.token,
        body: { entryId: "601", name: "Beta", skin: 1, code },
      });
      await apiJson(h.baseUrl, "/api/match/friends/start", {
        token: a1.token,
        body: { fillBots: true },
      });

      const s1 = await apiJson<MatchState>(h.baseUrl, "/api/match/state", { token: a1.token });
      const s2 = await apiJson<MatchState>(h.baseUrl, "/api/match/state", { token: a2.token });
      assert.equal(s1.data.phase, "playing");
      assert.equal(s2.data.phase, "playing");
      assert.notEqual(s1.data.slot, s2.data.slot);
      assert.equal(s1.data.vision?.slot, s1.data.slot);
      assert.equal(s2.data.vision?.slot, s2.data.slot);
      assert.equal(s1.data.world, undefined, "Live world must NEVER be exposed before match end");
      assert.equal(s1.data.broadcast, undefined, "Living player must not receive broadcast positions");

      // Unsupported actions and directions must be rejected with 400.
      for (const badBody of [
        { action: 99, dir: 0 },
        { action: -1, dir: 0 },
        { action: 1.5, dir: 0 },
        { action: "0", dir: 0 },
        { action: ACT_MOVE, dir: 4 },
        { action: ACT_MOVE, dir: -1 },
        { action: ACT_MOVE, dir: 0.5 },
      ]) {
        const bad = await apiJson<{ ok: boolean; error?: string }>(h.baseUrl, "/api/match/action", {
          token: a1.token,
          body: badBody,
        });
        assert.equal(bad.status, 400);
        assert.equal(bad.data.ok, false);
      }

      // Leaving an active match must be rejected with 409.
      const activeLeave = await apiJson(h.baseUrl, "/api/match/leave", { token: a1.token, body: {} });
      assert.equal(activeLeave.status, 409);

      // Start a fresh 1-second window before testing the exact 20 actions/sec boundary.
      h.clock.advance(1_001);

      // Action rate limit <= 20 events/sec + engine 125ms move cooldown:
      // 1st move succeeds (ok: true), immediate subsequent moves hit engine Cooldown (200, ok: false),
      // and the 21st event within 1 second is rate-limited (429).
      for (let i = 0; i < 20; i++) {
        const res = await apiJson<{ ok: boolean; error?: string }>(h.baseUrl, "/api/match/action", {
          token: a1.token,
          body: { action: ACT_MOVE, dir: i % 4, slot: s2.data.slot },
        });
        assert.equal(res.status, 200);
        if (i === 0) {
          assert.equal(res.data.ok, true);
        } else {
          assert.equal(res.data.ok, false);
          assert.equal(res.data.error, "Cooldown");
        }
      }
      const limited = await apiJson<{ ok: boolean; error?: string }>(h.baseUrl, "/api/match/action", {
        token: a1.token,
        body: { action: ACT_MOVE, dir: 0 },
      });
      assert.equal(limited.status, 429);
      assert.equal(limited.data.ok, false);

      // After 1 second, actions are allowed again (both rate limit and 125ms cooldown reset).
      h.clock.advance(1_001);
      const afterWindow = await apiJson<{ ok: boolean }>(h.baseUrl, "/api/match/action", {
        token: a1.token,
        body: { action: ACT_MOVE, dir: 1 },
      });
      assert.equal(afterWindow.status, 200);
      assert.equal(afterWindow.data.ok, true);
    } finally {
      await h.cleanup();
    }
  });

  it("handles queue leave refund and friends host transfer", async () => {
    const h = await createHarness();
    const [w1, w2] = makeWallets(2);
    try {
      const [a1, a2] = await Promise.all([
        authenticateWallet(h.baseUrl, w1),
        authenticateWallet(h.baseUrl, w2),
      ]);
      h.escrow.seedEntry("700", w1.address, h.clock);
      h.escrow.seedEntry("701", w2.address, h.clock);

      const created = await apiJson<MatchState>(h.baseUrl, "/api/match/friends/create", {
        token: a1.token,
        body: { entryId: "700", mapId: 3, name: "Host", skin: 0 },
      });
      const code = created.data.code!;
      await apiJson(h.baseUrl, "/api/match/friends/join", {
        token: a2.token,
        body: { entryId: "701", name: "Guest", skin: 1, code },
      });

      // Host leaves queued room -> authority cancels host's receipt and transfers host to Guest.
      const left = await apiJson<MatchState>(h.baseUrl, "/api/match/leave", { token: a1.token, body: {} });
      assert.equal(left.status, 200);
      assert.equal(left.data.phase, "idle");
      assert.deepEqual(h.escrow.cancelCalls, ["700"]);

      const guestState = await apiJson<MatchState>(h.baseUrl, "/api/match/state", { token: a2.token });
      assert.equal(guestState.data.phase, "waiting");
      assert.equal(guestState.data.host, true);
      assert.equal(guestState.data.players?.length, 1);

      // New host can now start the room!
      const started = await apiJson<MatchState>(h.baseUrl, "/api/match/friends/start", {
        token: a2.token,
        body: { fillBots: true },
      });
      assert.equal(started.status, 200);
      assert.equal(started.data.phase, "playing");
      assert.deepEqual(h.escrow.startCalls, ["701"]);
    } finally {
      await h.cleanup();
    }
  });

  it("relays settlement automatically on match end, retries failures without double-pay, and reveals world only after end", async () => {
    const h = await createHarness();
    const [w1] = makeWallets(1);
    try {
      const a1 = await authenticateWallet(h.baseUrl, w1);
      h.escrow.seedEntry("800", w1.address, h.clock);
      // Force first settle call to fail transiently, then verify retry succeeds.
      h.escrow.failSettleOnce.add("800");

      await apiJson(h.baseUrl, "/api/match/queue", {
        token: a1.token,
        body: { entryId: "800", mapId: 4, name: "AFKHuman", skin: 0 },
      });

      h.clock.advance(30_000);
      await h.service.pump();

      // Advance match deterministically with bots + border ticks until natural completion (< 5 min).
      let state = (await apiJson<MatchState>(h.baseUrl, "/api/match/state", { token: a1.token })).data;
      assert.equal(state.phase, "playing");

      for (let step = 0; step < 500 && state.phase === "playing"; step++) {
        h.clock.advance(500);
        h.service.stepBots();
        await h.service.pump();
        if (step % 4 === 0) {
          state = (await apiJson<MatchState>(h.baseUrl, "/api/match/state", { token: a1.token })).data;
        }
      }
      state = (await apiJson<MatchState>(h.baseUrl, "/api/match/state", { token: a1.token })).data;

      assert.equal(state.phase, "finished", "Match should conclude naturally via combat/border within 5 min");
      assert.equal(state.arena?.status, STATUS_ENDED);
      assert.ok(state.world, "World must be revealed after match ends");
      assert.ok(state.result, "Authoritative placement result must be present");

      const expected = placement(state.arena!, state.slot!);
      assert.equal(state.result.first, expected.first);
      assert.equal(state.result.last, expected.last);
      assert.equal(state.result.amount, expected.amount);

      // First settlement failed transiently -> state must visibly report settlement: 'failed'.
      assert.equal(state.result.settlement, "failed");
      assert.ok(state.error);
      assert.equal(h.escrow.settleCalls.length, 1);

      // Advance past retry backoff (2s) -> retry confirms settlement cleanly.
      h.clock.advance(3_000);
      await h.service.pump();
      const confirmed = (await apiJson<MatchState>(h.baseUrl, "/api/match/state", { token: a1.token })).data;
      assert.equal(confirmed.result?.settlement, "confirmed");
      assert.ok(confirmed.result?.txHash);
      assert.equal(h.escrow.settleCalls.length, 2);

      // Verify no double-pay when tx actually landed despite RPC timeout:
      const [w2] = makeWallets(2).slice(1);
      const a2 = await authenticateWallet(h.baseUrl, w2);
      h.escrow.seedEntry("801", w2.address, h.clock);
      h.escrow.simulateAlreadySettledOnError.add("801");
      await apiJson(h.baseUrl, "/api/match/queue", {
        token: a2.token,
        body: { entryId: "801", mapId: 3, name: "TimeoutCase", skin: 1 },
      });
      h.clock.advance(30_000);
      await h.service.pump();
      let st2 = (await apiJson<MatchState>(h.baseUrl, "/api/match/state", { token: a2.token })).data;
      for (let step = 0; step < 500 && st2.phase === "playing"; step++) {
        h.clock.advance(500);
        h.service.stepBots();
        await h.service.pump();
        if (step % 4 === 0) {
          st2 = (await apiJson<MatchState>(h.baseUrl, "/api/match/state", { token: a2.token })).data;
        }
      }
      st2 = (await apiJson<MatchState>(h.baseUrl, "/api/match/state", { token: a2.token })).data;
      assert.equal(st2.phase, "finished");
      assert.equal(st2.result?.settlement, "failed");
      const callsBeforeRetry = h.escrow.settleCalls.filter((c) => c.entryId === "801").length;
      assert.equal(callsBeforeRetry, 1);

      // Retry must inspect getEntry("801").settled === true and confirm WITHOUT calling settle again!
      h.clock.advance(3_000);
      await h.service.pump();
      const st2After = (await apiJson<MatchState>(h.baseUrl, "/api/match/state", { token: a2.token })).data;
      assert.equal(st2After.result?.settlement, "confirmed");
      assert.equal(
        h.escrow.settleCalls.filter((c) => c.entryId === "801").length,
        1,
        "Retry must never double-pay an already-settled entry",
      );

      // A closed escrow ticket might be an expiry refund, not a match payout.
      h.escrow.seedEntry("802", w2.address, h.clock);
      h.escrow.failSettleOnce.add("802");
      await apiJson(h.baseUrl, "/api/match/queue", { token: a2.token, body: { entryId: "802", mapId: 3, name: "Refunded", skin: 1 } });
      h.clock.advance(30_000); await h.service.pump();
      let refundedState = (await apiJson<MatchState>(h.baseUrl, "/api/match/state", { token: a2.token })).data;
      for (let step = 0; step < 500 && refundedState.phase === "playing"; step++) {
        h.clock.advance(500); h.service.stepBots(); await h.service.pump();
        if (step % 4 === 0) refundedState = (await apiJson<MatchState>(h.baseUrl, "/api/match/state", { token: a2.token })).data;
      }
      h.escrow.entries.get("802")!.settled = true; // Simulate the contract's expiry-refund path.
      h.clock.advance(3_000); await h.service.pump();
      refundedState = (await apiJson<MatchState>(h.baseUrl, "/api/match/state", { token: a2.token })).data;
      assert.equal(refundedState.result?.settlement, "failed");
      assert.match(refundedState.error ?? "", /refunded/);

    } finally {
      await h.cleanup();
    }
  });

  it("enters recovery without inventing rank on match hang > 5 min and on server restart", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "ephirum-restart-test-"));
    const dbPath = join(tmpDir, "state.json");
    const clock = new FakeClock();
    const escrow = new MockEscrowAdapter();
    const [w1, w2] = makeWallets(2);

    try {
      // Part 1: Server restart while w1 is in a live match and w2 is queued (unstarted).
      const h1 = await createHarness({ dbPath, clock, escrow });
      const a1 = await authenticateWallet(h1.baseUrl, w1);
      const a2 = await authenticateWallet(h1.baseUrl, w2);
      escrow.seedEntry("900", w1.address, clock);
      escrow.seedEntry("901", w2.address, clock);

      // w1 starts a match on map 4.
      const room1 = await apiJson<MatchState>(h1.baseUrl, "/api/match/friends/create", {
        token: a1.token,
        body: { entryId: "900", mapId: 4, name: "Running", skin: 0 },
      });
      assert.equal(room1.status, 200);
      await apiJson(h1.baseUrl, "/api/match/friends/start", {
        token: a1.token,
        body: { fillBots: true },
      });

      // w2 stays queued (not started) on map 1.
      await apiJson(h1.baseUrl, "/api/match/queue", {
        token: a2.token,
        body: { entryId: "901", mapId: 1, name: "Queued", skin: 1 },
      });

      // Simulate abrupt server restart (close h1, boot fresh h2 on the same durable dbPath).
      await h1.service.close();
      await new Promise<void>((r) => h1.server.close(() => r()));

      const h2 = await createHarness({ dbPath, clock, escrow });
      try {
        // Queued unstarted entry 901 must have been safely cancelled on boot.
        assert.ok(escrow.cancelCalls.includes("901"));

        // Started entry 900 must report recovery on reconnect and NEVER be reusable!
        const a1Re = await authenticateWallet(h2.baseUrl, w1);
        const recState = await apiJson<MatchState>(h2.baseUrl, "/api/match/state", { token: a1Re.token });
        assert.equal(recState.data.phase, "recovery");
        assert.equal(recState.data.entryId, "900");
        assert.ok(recState.data.error);
        assert.equal(recState.data.result, undefined, "Must never invent a rank in recovery");

        const reuseAttempt = await apiJson(h2.baseUrl, "/api/match/queue", {
          token: a1Re.token,
          body: { entryId: "900", mapId: 4, name: "ReusePaid", skin: 0 },
        });
        assert.equal(reuseAttempt.status, 409);

        // Part 2: Match hang exceeding maxMatchDurationMs enters recovery without calling settle().
        const h3 = await createHarness({
          clock,
          escrow,
          maxMatchDurationMs: 10_000,
        });
        try {
          const a2New = await authenticateWallet(h3.baseUrl, w2);
          escrow.seedEntry("902", w2.address, clock);
          await apiJson(h3.baseUrl, "/api/match/friends/create", {
            token: a2New.token,
            body: { entryId: "902", mapId: 4, name: "HangTest", skin: 0 },
          });
          await apiJson(h3.baseUrl, "/api/match/friends/start", {
            token: a2New.token,
            body: { fillBots: true },
          });

          // Jump clock past maxMatchDurationMs without stepping bots so match cannot finish naturally.
          clock.advance(11_000);
          await h3.service.pump();

          const hung = await apiJson<MatchState>(h3.baseUrl, "/api/match/state", { token: a2New.token });
          assert.equal(hung.data.phase, "recovery");
          assert.equal(hung.data.result, undefined);
          assert.equal(
            escrow.settleCalls.filter((c) => c.entryId === "902").length,
            0,
            "Must never settle or invent rank on hung match",
          );
        } finally {
          await h3.cleanup();
        }
      } finally {
        await h2.service.close();
        await new Promise<void>((r) => h2.server.close(() => r()));
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
  it("refunds aging friends rooms and verifies every ticket before starting any player", async () => {
    const h = await createHarness();
    const [w1, w2] = makeWallets(2);
    try {
      const a1 = await authenticateWallet(h.baseUrl, w1), a2 = await authenticateWallet(h.baseUrl, w2);
      h.escrow.seedEntry("910", w1.address, h.clock);
      await apiJson(h.baseUrl, "/api/match/friends/create", { token: a1.token, body: { entryId: "910", mapId: 3, name: "Host", skin: 0 } });
      h.clock.advance(8 * 60_000); await h.service.pump();
      assert.deepEqual(h.escrow.startCalls, []);
      assert.ok(h.escrow.cancelCalls.includes("910"));
      h.escrow.seedEntry("911", w1.address, h.clock); h.escrow.seedEntry("912", w2.address, h.clock);
      const room = await apiJson<MatchState>(h.baseUrl, "/api/match/friends/create", { token: a1.token, body: { entryId: "911", mapId: 3, name: "Host", skin: 0 } });
      await apiJson(h.baseUrl, "/api/match/friends/join", { token: a2.token, body: { entryId: "912", name: "Friend", skin: 1, code: room.data.code } });
      h.escrow.entries.get("912")!.deadline = BigInt(Math.floor(h.clock.nowMs()/1000) + 60);
      await apiJson(h.baseUrl, "/api/match/friends/start", { token: a1.token, body: { fillBots: true } });
      assert.deepEqual(h.escrow.startCalls, [], "Invalid final ticket must not strand an earlier player on-chain");
      assert.ok(h.escrow.cancelCalls.includes("911")); assert.ok(h.escrow.cancelCalls.includes("912"));
    } finally { await h.cleanup(); }
  });

});
