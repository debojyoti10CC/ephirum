import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";
import { getAddress } from "ethers";
import { SEPOLIA_CHAIN_ID, type EscrowAdapter, type EscrowEntry, type EscrowIdentity } from "../server/escrow.ts";
import { createMatchHttpHandler, loadMatchServerEnv, startMatchHttpServer } from "../server/index.ts";
import { createMatchService } from "../server/service.ts";

const ALLOWED_ORIGIN = "https://ephirum.example";
const ESCROW_ADDR = getAddress("0x1111111111111111111111111111111111111111");
const TOKEN_ADDR = getAddress("0x2222222222222222222222222222222222222222");
const AUTHORITY_ADDR = getAddress("0x3333333333333333333333333333333333333333");
const SECRET_RPC = "https://sepolia.example/v2/SUPER_SECRET_RPC_TOKEN";
const SECRET_KEY = `0x${"ab".repeat(32)}`;

function baseEnv(overrides: Record<string, string | undefined> = {}): Record<string, string | undefined> {
  return {
    SEPOLIA_RPC_URL: SECRET_RPC,
    MATCH_ESCROW_ADDRESS: ESCROW_ADDR,
    MATCH_AUTHORITY_PRIVATE_KEY: SECRET_KEY,
    MATCH_DATABASE_PATH: "/tmp/matches.json",
    MATCH_ALLOWED_ORIGIN: ALLOWED_ORIGIN,
    ...overrides,
  };
}

function createStubEscrow(chainId = SEPOLIA_CHAIN_ID): EscrowAdapter {
  const emptyEntry: EscrowEntry = {
    player: "0x0000000000000000000000000000000000000000",
    confirmed: false,
    funded: false,
    started: false,
    settled: false,
    deadline: 0n,
  };
  return {
    async verifyBoot(): Promise<EscrowIdentity> {
      return {
        chainId,
        escrowAddress: ESCROW_ADDR,
        tokenAddress: TOKEN_ADDR,
        authorityAddress: AUTHORITY_ADDR,
      };
    },
    async getEntry() {
      return emptyEntry;
    },
    async getSettlement() {
      return { first: 0, last: 0, amount: 0 };
    },
    async startEntry() {
      return { txHash: `0x${"11".repeat(32)}` };
    },
    async settle() {
      return { txHash: `0x${"22".repeat(32)}` };
    },
    async cancelEntry() {
      return { txHash: `0x${"33".repeat(32)}` };
    },
    async activeEntry() {
      return "0";
    },
    async availableReserve() {
      return 600_000_000n;
    },
  };
}

describe("Match server Railway hosting configuration", () => {
  it("resolves PORT for Railway, preserves MATCH_PORT override, and keeps loopback default host", () => {
    const localDefault = loadMatchServerEnv(baseEnv());
    assert.equal(localDefault.port, 8787);
    assert.equal(localDefault.host, "127.0.0.1");

    const fromRailwayPort = loadMatchServerEnv(baseEnv({ PORT: "3000", MATCH_HOST: "0.0.0.0" }));
    assert.equal(fromRailwayPort.port, 3000);
    assert.equal(fromRailwayPort.host, "0.0.0.0");

    const matchPortOverride = loadMatchServerEnv(baseEnv({ PORT: "3000", MATCH_PORT: "9090" }));
    assert.equal(matchPortOverride.port, 9090);

    assert.throws(() => loadMatchServerEnv(baseEnv({ PORT: "not-a-port" })), /PORT must be an integer/);
    assert.throws(() => loadMatchServerEnv(baseEnv({ PORT: "0" })), /PORT must be an integer/);
    assert.throws(() => loadMatchServerEnv(baseEnv({ MATCH_PORT: "70000" })), /MATCH_PORT must be an integer/);
  });

  it("exposes /health returning 503 until verified startup, 200 when ready, 503 after close, without secret leaks", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "ephirum-health-"));
    const dbPath = join(tmpDir, "matches.json");
    let ready = false;
    const service = createMatchService({
      escrow: createStubEscrow(),
      databasePath: dbPath,
      allowedOrigin: ALLOWED_ORIGIN,
      manualTimers: true,
    });

    const server = createServer(createMatchHttpHandler(service, { isReady: () => ready }));
    await new Promise<void>((res) => server.listen(0, "127.0.0.1", () => res()));
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // Before service.start(), /health must fail closed with 503.
      const beforeStart = await fetch(`${baseUrl}/health`);
      assert.equal(beforeStart.status, 503);
      assert.deepEqual(await beforeStart.json(), { ok: false, status: "unavailable" });

      // Start verified service, then mark handler ready.
      await service.start();
      ready = true;

      const healthy = await fetch(`${baseUrl}/health`);
      assert.equal(healthy.status, 200);
      const rawHealthText = await healthy.text();
      assert.ok(!rawHealthText.includes("SUPER_SECRET_RPC_TOKEN"));
      assert.ok(!rawHealthText.includes(SECRET_KEY));
      assert.ok(!rawHealthText.includes(dbPath));
      assert.deepEqual(JSON.parse(rawHealthText), {
        ok: true,
        status: "ready",
        chainId: SEPOLIA_CHAIN_ID,
      });

      const headHealth = await fetch(`${baseUrl}/health`, { method: "HEAD" });
      assert.equal(headHealth.status, 200);

      const postHealth = await fetch(`${baseUrl}/health`, { method: "POST" });
      assert.equal(postHealth.status, 405);
      assert.equal(postHealth.headers.get("allow"), "GET, HEAD");

      // Existing /api/match/config route remains intact.
      const cfg = await fetch(`${baseUrl}/api/match/config`, {
        headers: { Origin: ALLOWED_ORIGIN },
      });
      assert.equal(cfg.status, 200);
      const cfgBody = (await cfg.json()) as { chainId: number; escrowAddress: string };
      assert.equal(cfgBody.chainId, SEPOLIA_CHAIN_ID);
      assert.equal(cfgBody.escrowAddress, ESCROW_ADDR);

      // Closing service flips /health back to 503.
      ready = false;
      await service.close();
      const afterClose = await fetch(`${baseUrl}/health`);
      assert.equal(afterClose.status, 503);
      assert.deepEqual(await afterClose.json(), { ok: false, status: "unavailable" });
    } finally {
      await service.close();
      await new Promise<void>((res) => server.close(() => res()));
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("boots startMatchHttpServer with PORT, serves /health & /api/match/config, and preserves exclusive lock fail-closed", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "ephirum-start-"));
    const dbPath = join(tmpDir, "matches.json");
    const lockPath = `${dbPath}.lock`;

    // Find a free ephemeral port first.
    const probe = createServer();
    await new Promise<void>((res) => probe.listen(0, "127.0.0.1", () => res()));
    const freePort = (probe.address() as AddressInfo).port;
    await new Promise<void>((res) => probe.close(() => res()));

    const { server, service, config } = await startMatchHttpServer(
      baseEnv({
        PORT: String(freePort),
        MATCH_DATABASE_PATH: dbPath,
      }),
      { escrow: createStubEscrow(), manualTimers: true },
    );

    try {
      assert.equal(config.port, freePort);
      assert.equal(config.host, "127.0.0.1");
      assert.equal(existsSync(lockPath), true);

      const healthRes = await fetch(`http://127.0.0.1:${freePort}/health`);
      assert.equal(healthRes.status, 200);
      assert.deepEqual(await healthRes.json(), {
        ok: true,
        status: "ready",
        chainId: SEPOLIA_CHAIN_ID,
      });

      const cfgRes = await fetch(`http://127.0.0.1:${freePort}/api/match/config`);
      assert.equal(cfgRes.status, 200);

      await service.close();
      assert.equal(existsSync(lockPath), false);

      // After service.close(), /health must immediately return 503 while server socket drains.
      const drainingHealth = await fetch(`http://127.0.0.1:${freePort}/health`);
      assert.equal(drainingHealth.status, 503);
    } finally {
      await service.close();
      await new Promise<void>((res) => server.close(() => res()));
    }

    // Stale lock file must still fail closed (never silently removed).
    try {
      writeFileSync(lockPath, "999999:stale-lock-token", { mode: 0o600 });
      await assert.rejects(
        () =>
          startMatchHttpServer(
            baseEnv({
              PORT: String(freePort),
              MATCH_DATABASE_PATH: dbPath,
            }),
            { escrow: createStubEscrow(), manualTimers: true },
          ),
        /locked or unwritable/i,
      );
      assert.equal(existsSync(lockPath), true);
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("ships valid Railway single-instance config and secret-excluding .dockerignore", () => {
    const repoRoot = resolve(import.meta.dirname, "..", "..");
    const railwayJson = JSON.parse(readFileSync(join(repoRoot, "deploy", "railway.json"), "utf8")) as {
      build: { builder: string; dockerfilePath: string };
      deploy: { healthcheckPath: string; restartPolicyType: string; numReplicas: number };
    };
    assert.equal(railwayJson.build.builder, "DOCKERFILE");
    assert.equal(railwayJson.build.dockerfilePath, "deploy/match-server.Dockerfile");
    assert.equal(railwayJson.deploy.healthcheckPath, "/health");
    assert.equal(railwayJson.deploy.restartPolicyType, "ON_FAILURE");
    assert.equal(railwayJson.deploy.numReplicas, 1);

    const dockerignore = readFileSync(join(repoRoot, ".dockerignore"), "utf8");
    for (const pattern of [".env", ".env.*", ".vercel", ".git", "node_modules", "dist"]) {
      assert.ok(dockerignore.includes(pattern), `Missing .dockerignore pattern: ${pattern}`);
    }
  });
});
