import { createHash, randomBytes } from "node:crypto";
import { ZeroAddress, getAddress, isAddress } from "ethers";
import { MAP_COUNT, getPracticeMap } from "../src/lib/map.ts";
import { HttpError, type AppwriteEnvConfig, type AppwriteRequest } from "./types.ts";

export const DEFAULT_DATABASE_ID = "ephirum";
export const DEFAULT_WORKER_FUNCTION_ID = "ephirum-worker";
export const DEFAULT_ESCROW_ADDRESS = "0xf9e9082826d2b651B5DBEFe1701e7ca070C26288";
export const DEFAULT_TOKEN_ADDRESS = "0xBf34AeADF055C84B823Fefd977f4Adb64a3fC64b";
export const DEFAULT_AUTHORITY_ADDRESS = "0xC73FDf88092f1fA622a73111B63C160457552dbE";

export const MAX_BODY_BYTES = 16 * 1024;
export const CHALLENGE_TTL_MS = 5 * 60 * 1000;
export const SESSION_TTL_MS = 6 * 60 * 60 * 1000;
export const MIN_ENTRY_DEADLINE_BUFFER_MS = 9 * 60 * 1000;
export const START_ENTRY_MIN_DEADLINE_MS = 8 * 60 * 1000;
export const MAX_MATCH_DURATION_MS = 5 * 60 * 1000;
export const WORKER_LEASE_TTL_MS = 30_000;
export const WORKER_DEAD_THRESHOLD_MS = 45_000;
export const TX_LOCK_TTL_MS = 30_000;
export const TX_LOCK_WAIT_TIMEOUT_MS = 60_000;

const MAX_UINT256 = (1n << 256n) - 1n;
const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 chars (5 bits/char)
const INVITE_CODE_LEN = 10;

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

/** Deterministic 32-hex document ID safe for Appwrite's 36-char ID limit. */
export function hashId(input: string): string {
  return sha256Hex(input).slice(0, 32);
}

export function makeEntryDocId(canonicalEntryId: string): string {
  return hashId(`entry:${canonicalEntryId}`);
}

export function makeSnapshotDocId(roomId: string, walletLower: string): string {
  return hashId(`snap:${roomId}:${walletLower.toLowerCase()}`);
}

export function makeWalletLockId(walletLower: string): string {
  return `wl_${hashId(`wallet:${walletLower.toLowerCase()}`)}`;
}

export function makeRoomLockId(roomId: string): string {
  return `rm_${roomId}`;
}

export function makeWorkerLockId(roomId: string): string {
  return `wk_${roomId}`;
}

export function makeQueueLockId(mapId: number): string {
  return `queue_map_${mapId}`;
}

export function makeRetryDebounceLockId(roomId: string): string {
  return `rs_${roomId}`;
}

export function makeChallengeDocId(nonce: string): string {
  return `ch_${nonce.slice(0, 32)}`;
}

export function makeUsedChallengeDocId(nonce: string): string {
  return `used_${nonce.slice(0, 31)}`;
}

export function toHex(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("hex");
}

export function makeRoomId(randBytesFn: (n: number) => Uint8Array = (n) => new Uint8Array(randomBytes(n))): string {
  return `r_${toHex(randBytesFn(12))}`;
}

export function makeActionId(
  nowMs: number,
  randBytesFn: (n: number) => Uint8Array = (n) => new Uint8Array(randomBytes(n)),
): string {
  return `a_${Math.max(0, Math.floor(nowMs)).toString(36)}_${toHex(randBytesFn(6))}`;
}

export function makeInviteCode(
  randBytesFn: (n: number) => Uint8Array = (n) => new Uint8Array(randomBytes(n)),
): string {
  const bytes = randBytesFn(INVITE_CODE_LEN);
  let code = "";
  for (let i = 0; i < INVITE_CODE_LEN; i++) {
    code += INVITE_ALPHABET[bytes[i] & 31];
  }
  return code;
}

export function validateOrigin(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "*") {
    throw new Error("MATCH_ALLOWED_ORIGIN must be an exact http(s) origin; wildcards are not permitted");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("MATCH_ALLOWED_ORIGIN is not a valid URL");
  }
  if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || parsed.origin !== trimmed) {
    throw new Error("MATCH_ALLOWED_ORIGIN must be an exact http(s) origin without path, query, or trailing slash");
  }
  return parsed.origin;
}

function requireEnv(env: NodeJS.ProcessEnv, key: string): string {
  const value = env[key]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

export function loadAppwriteEnvConfig(env: NodeJS.ProcessEnv = process.env): AppwriteEnvConfig {
  const appwriteEndpoint = requireEnv(env, "APPWRITE_FUNCTION_API_ENDPOINT").replace(/\/$/, "");
  let parsedEndpoint: URL;
  try {
    parsedEndpoint = new URL(appwriteEndpoint);
  } catch {
    throw new Error("APPWRITE_FUNCTION_API_ENDPOINT must be a valid http(s) URL");
  }
  if (parsedEndpoint.protocol !== "http:" && parsedEndpoint.protocol !== "https:") {
    throw new Error("APPWRITE_FUNCTION_API_ENDPOINT must use http or https");
  }

  const appwriteProjectId = requireEnv(env, "APPWRITE_FUNCTION_PROJECT_ID");
  const databaseId = (env.APPWRITE_DATABASE_ID?.trim() || DEFAULT_DATABASE_ID);
  const workerFunctionId = (env.APPWRITE_WORKER_FUNCTION_ID?.trim() || DEFAULT_WORKER_FUNCTION_ID);

  const rpcUrl = requireEnv(env, "SEPOLIA_RPC_URL");
  let parsedRpc: URL;
  try {
    parsedRpc = new URL(rpcUrl);
  } catch {
    throw new Error("SEPOLIA_RPC_URL must be a valid http(s) URL");
  }
  if (parsedRpc.protocol !== "http:" && parsedRpc.protocol !== "https:") {
    throw new Error("SEPOLIA_RPC_URL must use http or https");
  }

  const rawEscrow = env.MATCH_ESCROW_ADDRESS?.trim() || DEFAULT_ESCROW_ADDRESS;
  if (!isAddress(rawEscrow) || getAddress(rawEscrow) === ZeroAddress) {
    throw new Error("MATCH_ESCROW_ADDRESS must be a non-zero Ethereum address");
  }
  const escrowAddress = getAddress(rawEscrow);

  const rawToken = env.MATCH_TOKEN_ADDRESS?.trim() || DEFAULT_TOKEN_ADDRESS;
  if (!isAddress(rawToken) || getAddress(rawToken) === ZeroAddress) {
    throw new Error("MATCH_TOKEN_ADDRESS must be a non-zero Ethereum address");
  }
  const tokenAddress = getAddress(rawToken);

  const authorityPrivateKey = requireEnv(env, "MATCH_AUTHORITY_PRIVATE_KEY");
  if (!/^(0x)?[0-9a-fA-F]{64}$/.test(authorityPrivateKey)) {
    throw new Error("MATCH_AUTHORITY_PRIVATE_KEY must be a 32-byte hex private key");
  }

  const allowedOrigin = validateOrigin(requireEnv(env, "MATCH_ALLOWED_ORIGIN"));

  const sessionSecret = requireEnv(env, "MATCH_SESSION_SECRET");
  if (sessionSecret.length < 32) {
    throw new Error("MATCH_SESSION_SECRET must be at least 32 characters of cryptographic entropy");
  }

  return {
    appwriteEndpoint,
    appwriteProjectId,
    databaseId,
    workerFunctionId,
    rpcUrl,
    escrowAddress,
    tokenAddress,
    authorityPrivateKey: authorityPrivateKey.startsWith("0x") ? authorityPrivateKey : `0x${authorityPrivateKey}`,
    allowedOrigin,
    sessionSecret,
  };
}

export function readHeader(req: AppwriteRequest, name: string): string | undefined {
  const headers = req.headers;
  if (!headers) return undefined;
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) {
      if (Array.isArray(v)) return v[0];
      return v;
    }
  }
  return undefined;
}

export function extractAppwriteApiKey(req: AppwriteRequest): string {
  const key = readHeader(req, "x-appwrite-key")?.trim();
  if (!key) {
    throw new Error("Missing ephemeral x-appwrite-key header; configure function API scopes");
  }
  return key;
}

export function parseEntryId(value: unknown): string {
  if (typeof value !== "string") {
    throw new HttpError(400, "entryId must be a decimal string");
  }
  const trimmed = value.trim();
  if (!/^[1-9]\d{0,77}$/.test(trimmed)) {
    throw new HttpError(400, "entryId must be a canonical positive integer string");
  }
  const asBigInt = BigInt(trimmed);
  if (asBigInt <= 0n || asBigInt > MAX_UINT256) {
    throw new HttpError(400, "entryId out of uint256 range");
  }
  return trimmed;
}

export function parseMapId(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value >= MAP_COUNT) {
    throw new HttpError(400, `Unsupported mapId; expected integer 0..${MAP_COUNT - 1}`);
  }
  const info = getPracticeMap(value);
  if (!info || info.index !== value) {
    throw new HttpError(400, "Unsupported mapId");
  }
  return value;
}

export function parsePlayerName(value: unknown): string {
  if (typeof value !== "string") {
    throw new HttpError(400, "name must be a string");
  }
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 24);
  return cleaned || "Player";
}

export function parseSkin(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 31) {
    throw new HttpError(400, "skin must be an integer between 0 and 31");
  }
  return value;
}

export function parseInviteCode(value: unknown): string {
  if (typeof value !== "string") {
    throw new HttpError(400, "code must be a string");
  }
  const normalized = value.trim().toUpperCase();
  if (normalized.length < 8 || normalized.length > 32 || !/^[A-Z0-9]+$/.test(normalized)) {
    throw new HttpError(400, "Invalid invite code format");
  }
  return normalized;
}
