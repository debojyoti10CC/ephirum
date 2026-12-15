import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { pathToFileURL } from "node:url";
import { ZeroAddress, getAddress, isAddress } from "ethers";
import {
  SEPOLIA_CHAIN_ID,
  createEthersEscrowAdapter,
  sanitizeErrorMessage,
  type EscrowAdapter,
} from "./escrow.ts";
import { createMatchService, validateOrigin, type MatchService } from "./service.ts";

export interface MatchServerEnvConfig {
  readonly rpcUrl: string;
  readonly escrowAddress: string;
  readonly authorityPrivateKey: string;
  readonly databasePath: string;
  readonly allowedOrigin: string;
  readonly port: number;
  readonly host: string;
  readonly expectedTokenAddress?: string;
}

function requireEnv(env: Record<string, string | undefined>, name: string): string {
  const value = env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

/**
 * Validates all required CLI environment variables and fails closed on missing or invalid config.
 * Enforces Sepolia (11155111) only and exact CORS origin without wildcards.
 */
export function loadMatchServerEnv(env: Record<string, string | undefined> = process.env): MatchServerEnvConfig {
  const rpcUrl = requireEnv(env, "SEPOLIA_RPC_URL");
  let parsedRpc: URL;
  try {
    parsedRpc = new URL(rpcUrl);
  } catch {
    throw new Error("SEPOLIA_RPC_URL must be a valid http(s) URL");
  }
  if (parsedRpc.protocol !== "http:" && parsedRpc.protocol !== "https:") {
    throw new Error("SEPOLIA_RPC_URL must use http:// or https://");
  }

  const rawEscrow = requireEnv(env, "MATCH_ESCROW_ADDRESS");
  if (!isAddress(rawEscrow) || getAddress(rawEscrow) === ZeroAddress) {
    throw new Error("MATCH_ESCROW_ADDRESS must be a valid non-zero EVM address");
  }
  const escrowAddress = getAddress(rawEscrow);

  const rawKey = requireEnv(env, "MATCH_AUTHORITY_PRIVATE_KEY");
  if (!/^(0x)?[0-9a-fA-F]{64}$/.test(rawKey)) {
    throw new Error("MATCH_AUTHORITY_PRIVATE_KEY must be a 32-byte hex private key");
  }
  const authorityPrivateKey = rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`;

  const databasePath = requireEnv(env, "MATCH_DATABASE_PATH");
  const allowedOrigin = validateOrigin(requireEnv(env, "MATCH_ALLOWED_ORIGIN"));

  const rawChainId = env.MATCH_CHAIN_ID?.trim();
  if (rawChainId && Number(rawChainId) !== SEPOLIA_CHAIN_ID) {
    throw new Error(`Unsupported MATCH_CHAIN_ID; only Sepolia (${SEPOLIA_CHAIN_ID}) is supported`);
  }

  let expectedTokenAddress: string | undefined;
  const rawToken = env.MATCH_TOKEN_ADDRESS?.trim();
  if (rawToken) {
    if (!isAddress(rawToken) || getAddress(rawToken) === ZeroAddress) {
      throw new Error("MATCH_TOKEN_ADDRESS must be a valid non-zero EVM address");
    }
    expectedTokenAddress = getAddress(rawToken);
  }

  const rawMatchPort = env.MATCH_PORT?.trim();
  const rawPlatformPort = env.PORT?.trim();
  const portSource = rawMatchPort ? "MATCH_PORT" : rawPlatformPort ? "PORT" : null;
  const rawPort = rawMatchPort || rawPlatformPort;
  let port = 8787;
  if (rawPort) {
    if (!/^\d+$/.test(rawPort)) {
      throw new Error(`${portSource} must be an integer between 1 and 65535`);
    }
    port = Number(rawPort);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error(`${portSource} must be an integer between 1 and 65535`);
    }
  }

  const host = env.MATCH_HOST?.trim() || "127.0.0.1";

  return {
    rpcUrl,
    escrowAddress,
    authorityPrivateKey,
    databasePath,
    allowedOrigin,
    port,
    host,
    expectedTokenAddress,
  };
}

export interface MatchHttpHandlerOptions {
  readonly isReady?: () => boolean;
}

export interface StartMatchHttpServerOptions {
  readonly escrow?: EscrowAdapter;
  readonly manualTimers?: boolean;
}

/**
 * Wraps MatchService HTTP routing with a non-sensitive /health readiness/liveness probe.
 * Returns 200 only after the service has completed verified chain/store startup and is not closing.
 */
export function createMatchHttpHandler(
  service: MatchService,
  options: MatchHttpHandlerOptions = {},
): (req: IncomingMessage, res: ServerResponse) => void {
  return (req, res) => {
    let pathname: string | null = null;
    try {
      pathname = new URL(req.url ?? "/", "http://localhost").pathname;
    } catch {
      pathname = null;
    }

    if (pathname === "/health") {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "no-store");

      const method = (req.method ?? "GET").toUpperCase();
      if (method !== "GET" && method !== "HEAD") {
        const body = JSON.stringify({ error: "Method not allowed" });
        res.statusCode = 405;
        res.setHeader("Allow", "GET, HEAD");
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Content-Length", Buffer.byteLength(body, "utf8"));
        res.end(body);
        return;
      }

      const identity = service.getVerifiedIdentity();
      const ready = Boolean(identity) && (options.isReady ? options.isReady() : true);
      const status = ready ? 200 : 503;
      const body = JSON.stringify(
        ready && identity
          ? { ok: true, status: "ready", chainId: identity.chainId }
          : { ok: false, status: "unavailable" },
      );
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Content-Length", Buffer.byteLength(body, "utf8"));
      res.end(method === "HEAD" ? undefined : body);
      return;
    }

    service.handleRequest(req, res);
  };
}

export async function startMatchHttpServer(
  env: Record<string, string | undefined> = process.env,
  options: StartMatchHttpServerOptions = {},
): Promise<{ server: Server; service: MatchService; config: MatchServerEnvConfig }> {
  const config = loadMatchServerEnv(env);
  const escrow =
    options.escrow ??
    createEthersEscrowAdapter({
      rpcUrl: config.rpcUrl,
      escrowAddress: config.escrowAddress,
      authorityPrivateKey: config.authorityPrivateKey,
      expectedTokenAddress: config.expectedTokenAddress,
    });

  const rawService = createMatchService({
    escrow,
    databasePath: config.databasePath,
    allowedOrigin: config.allowedOrigin,
    manualTimers: options.manualTimers,
  });

  let ready = false;
  const service: MatchService = {
    ...rawService,
    async start() {
      const verified = await rawService.start();
      ready = true;
      return verified;
    },
    async close() {
      ready = false;
      await rawService.close();
    },
  };

  const identity = await service.start();
  const server = createServer(createMatchHttpHandler(service, { isReady: () => ready }));

  try {
    await new Promise<void>((resolveListen, rejectListen) => {
      server.once("error", rejectListen);
      server.listen(config.port, config.host, () => {
        server.off("error", rejectListen);
        resolveListen();
      });
    });
  } catch (err) {
    await service.close();
    throw err;
  }

  // Log only non-sensitive public configuration (never RPC URL, private key, or signatures).
  console.log(
    JSON.stringify({
      event: "match_server_started",
      host: config.host,
      port: config.port,
      chainId: identity.chainId,
      escrowAddress: identity.escrowAddress,
      tokenAddress: identity.tokenAddress,
      authorityAddress: identity.authorityAddress,
      allowedOrigin: config.allowedOrigin,
      databasePath: config.databasePath,
      note: "Gameplay and results are server-authoritative; ERC7984 token transfers on Sepolia are confidential.",
    }),
  );

  return { server, service, config };
}

async function main(): Promise<void> {
  try {
    const { server, service } = await startMatchHttpServer(process.env);

    let shuttingDown = false;
    const shutdown = (signal: string) => {
      if (shuttingDown) return;
      shuttingDown = true;
      console.log(JSON.stringify({ event: "match_server_stopping", signal }));
      const serverClosed = new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
      server.closeIdleConnections();
      void service.close().finally(() => {
        server.closeIdleConnections();
        const forceExit = setTimeout(() => process.exit(0), 2_000);
        forceExit.unref();
        void serverClosed.then(() => process.exit(0));
      });
    };

    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
  } catch (err) {
    console.error(`Match server failed to start: ${sanitizeErrorMessage(err)}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main();
}
