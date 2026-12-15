import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getAddress, isAddress, verifyMessage } from "ethers";
import { SEPOLIA_CHAIN_ID } from "../server/escrow.ts";
import { Q } from "./client.ts";
import {
  CHALLENGE_TTL_MS,
  SESSION_TTL_MS,
  makeChallengeDocId,
  makeUsedChallengeDocId,
  sha256Hex,
  toHex,
} from "./env.ts";
import {
  AppwriteHttpError,
  HttpError,
  type AppwriteStore,
  type AuthSession,
} from "./types.ts";

const SESSION_VERSION = "v1";
const MAX_ACTIVE_CHALLENGES_PER_WALLET = 5;
const MAX_WALLET_CHALLENGE_SCAN = 25;
const MAX_EXPIRED_PRUNE_BATCH = 10;
const EXPIRED_USED_PRUNE_SKEW_MS = 60_000;

export interface AuthOptions {
  readonly store: AppwriteStore;
  readonly allowedOrigin: string;
  readonly sessionSecret: string;
  readonly nowMs: () => number;
  readonly challengeTtlMs?: number;
  readonly sessionTtlMs?: number;
  readonly randomBytesFn?: (size: number) => Uint8Array;
}

function buildChallengeMessage(params: {
  origin: string;
  checksumAddress: string;
  nonce: string;
  issuedAt: number;
  expiresAt: number;
}): string {
  return [
    `${new URL(params.origin).host} wants you to sign in with your Ethereum account:`,
    params.checksumAddress,
    "",
    "Sign in to Ephirum. This does not authorize token transfers or spending.",
    "",
    `URI: ${params.origin}`,
    "Version: 1",
    `Chain ID: ${SEPOLIA_CHAIN_ID}`,
    `Nonce: ${params.nonce}`,
    `Issued At: ${new Date(params.issuedAt).toISOString()}`,
    `Expiration Time: ${new Date(params.expiresAt).toISOString()}`,
  ].join("\n");
}

function extractNonceFromMessage(message: string): string | null {
  const match = /^Nonce: ([0-9a-f]{32})$/m.exec(message);
  return match ? match[1] : null;
}

function signSessionPayload(payloadB64: string, secret: string, origin: string): string {
  return createHmac("sha256", secret)
    .update(`${SESSION_VERSION}:${SEPOLIA_CHAIN_ID}:${origin}:${payloadB64}`, "utf8")
    .digest("hex");
}

/**
 * Issues a compact, opaque, unforgeable HMAC-SHA256 bearer session token bound to
 * wallet, origin, Sepolia chainId, and expiration. No private keys or signatures are included.
 */
export function issueSessionToken(params: {
  wallet: string;
  checksumAddress: string;
  issuedAt: number;
  expiresAt: number;
  secret: string;
  origin: string;
  randBytesFn?: (size: number) => Uint8Array;
}): { token: string; session: AuthSession } {
  const rand = params.randBytesFn ?? ((n) => new Uint8Array(randomBytes(n)));
  const sid = toHex(rand(16));
  const payload = {
    v: 1,
    s: sid,
    w: params.wallet.toLowerCase(),
    c: params.checksumAddress,
    i: params.issuedAt,
    e: params.expiresAt,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const mac = signSessionPayload(payloadB64, params.secret, params.origin);
  return {
    token: `${SESSION_VERSION}.${payloadB64}.${mac}`,
    session: {
      sid,
      wallet: payload.w,
      checksumAddress: payload.c,
      issuedAt: payload.i,
      expiresAt: payload.e,
    },
  };
}

export function verifySessionToken(
  token: string,
  secret: string,
  origin: string,
  nowMs: number,
): AuthSession | null {
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== SESSION_VERSION) return null;
  const [, payloadB64, providedMac] = parts;
  if (!payloadB64 || !/^[0-9a-f]{64}$/.test(providedMac)) return null;

  const expectedMac = signSessionPayload(payloadB64, secret, origin);
  const a = Buffer.from(providedMac, "hex");
  const b = Buffer.from(expectedMac, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const p = parsed as Record<string, unknown>;
  if (
    p.v !== 1 ||
    typeof p.s !== "string" ||
    typeof p.w !== "string" ||
    typeof p.c !== "string" ||
    typeof p.i !== "number" ||
    typeof p.e !== "number" ||
    !isAddress(p.c) ||
    p.w !== p.c.toLowerCase()
  ) {
    return null;
  }
  if (p.e <= nowMs || p.i > nowMs + 60_000) {
    return null;
  }

  return {
    sid: p.s,
    wallet: p.w,
    checksumAddress: getAddress(p.c),
    issuedAt: p.i,
    expiresAt: p.e,
  };
}

export function authenticateBearerHeader(
  authorizationHeader: string | undefined,
  secret: string,
  origin: string,
  nowMs: number,
): AuthSession {
  if (typeof authorizationHeader !== "string") {
    throw new HttpError(401, "Missing Authorization header");
  }
  const match = /^Bearer\s+(\S+)$/.exec(authorizationHeader.trim());
  if (!match) {
    throw new HttpError(401, "Invalid Authorization header");
  }
  const session = verifySessionToken(match[1], secret, origin, nowMs);
  if (!session) {
    throw new HttpError(401, "Session expired or invalid");
  }
  return session;
}

/**
 * Issues a server-generated one-use challenge stored in Appwrite DB (`auth_challenges`).
 * Never stores signatures; bounds active challenges per wallet.
 */
export async function issueChallenge(
  addressRaw: unknown,
  options: AuthOptions,
): Promise<{ message: string }> {
  if (typeof addressRaw !== "string" || !isAddress(addressRaw)) {
    throw new HttpError(400, "Valid Ethereum address is required");
  }
  const checksumAddress = getAddress(addressRaw);
  const wallet = checksumAddress.toLowerCase();
  const now = options.nowMs();
  const challengeTtlMs = options.challengeTtlMs ?? CHALLENGE_TTL_MS;
  const rand = options.randomBytesFn ?? ((n) => new Uint8Array(randomBytes(n)));

  // Keep per-wallet active challenges bounded without rejecting with 429 (which would allow
  // an unauthenticated attacker to lock a victim's public wallet out of auth for 5 minutes).
  // Uses idx_wallet_kind_exp (wallet, kind, expiresAt ASC) to prune expired & oldest excess rows.
  const existingForWallet = await options.store.listDocuments("auth_challenges", [
    Q.equal("wallet", wallet),
    Q.equal("kind", "challenge"),
    Q.orderAsc("expiresAt"),
    Q.limit(MAX_WALLET_CHALLENGE_SCAN),
  ]);
  const expiredForWallet = existingForWallet.filter((doc) => doc.expiresAt <= now);
  const activeForWallet = existingForWallet
    .filter((doc) => doc.expiresAt > now)
    .sort((a, b) => a.expiresAt - b.expiresAt || a.createdAt - b.createdAt);

  const excessActiveCount = Math.max(0, activeForWallet.length - (MAX_ACTIVE_CHALLENGES_PER_WALLET - 1));
  const toPrune = [...expiredForWallet, ...activeForWallet.slice(0, excessActiveCount)];
  for (const stale of toPrune) {
    await options.store.deleteDocument("auth_challenges", stale.$id).catch(() => undefined);
  }

  // Opportunistically prune a small bounded batch of globally expired rows (with a 60s skew
  // guard so `used_` replay markers are never removed while a challenge could still be valid).
  const globalExpired = await options.store
    .listDocuments("auth_challenges", [
      Q.lessThanEqual("expiresAt", now - EXPIRED_USED_PRUNE_SKEW_MS),
      Q.orderAsc("expiresAt"),
      Q.limit(MAX_EXPIRED_PRUNE_BATCH),
    ])
    .catch(() => []);
  for (const stale of globalExpired) {
    await options.store.deleteDocument("auth_challenges", stale.$id).catch(() => undefined);
  }

  const nonce = toHex(rand(16));
  const expiresAt = now + challengeTtlMs;
  const message = buildChallengeMessage({
    origin: options.allowedOrigin,
    checksumAddress,
    nonce,
    issuedAt: now,
    expiresAt,
  });

  await options.store.createDocument("auth_challenges", makeChallengeDocId(nonce), {
    kind: "challenge",
    wallet,
    checksumAddress,
    nonce,
    messageHash: sha256Hex(message),
    expiresAt,
    createdAt: now,
  });

  return { message };
}

/**
 * Verifies a personal_sign challenge via ethers.verifyMessage and atomically consumes the
 * server-issued nonce via unique `used_<nonce>` document creation (HTTP 409 rejects concurrent replays).
 * Signatures are verified in memory and NEVER written to the database or logs.
 */
export async function authenticateChallenge(
  body: Record<string, unknown>,
  options: AuthOptions,
): Promise<{ session: string }> {
  if (
    typeof body.address !== "string" ||
    typeof body.message !== "string" ||
    typeof body.signature !== "string" ||
    !isAddress(body.address) ||
    !body.message ||
    !body.signature
  ) {
    throw new HttpError(400, "address, message, and signature are required");
  }

  const checksumAddress = getAddress(body.address);
  const wallet = checksumAddress.toLowerCase();
  const now = options.nowMs();

  const nonce = extractNonceFromMessage(body.message);
  if (!nonce) {
    throw new HttpError(401, "Invalid, expired, or already used challenge");
  }

  const challengeDocId = makeChallengeDocId(nonce);
  const challenge = await options.store.getDocument("auth_challenges", challengeDocId);
  const expectedHash = sha256Hex(body.message);

  if (
    !challenge ||
    challenge.kind !== "challenge" ||
    challenge.wallet !== wallet ||
    challenge.messageHash !== expectedHash ||
    challenge.expiresAt <= now
  ) {
    if (challenge && challenge.expiresAt <= now) {
      await options.store.deleteDocument("auth_challenges", challengeDocId).catch(() => undefined);
    }
    throw new HttpError(401, "Invalid, expired, or already used challenge");
  }

  // Verify origin + chainId binding explicitly in the signed message.
  if (
    !body.message.startsWith(`${new URL(options.allowedOrigin).host} wants you to sign in with your Ethereum account:\n${checksumAddress}\n`) ||
    !body.message.includes(`\nURI: ${options.allowedOrigin}\nVersion: 1\n`) ||
    !body.message.includes(`\nChain ID: ${SEPOLIA_CHAIN_ID}\n`)
  ) {
    throw new HttpError(401, "Challenge binding mismatch");
  }

  let recovered: string;
  try {
    recovered = getAddress(verifyMessage(body.message, body.signature));
  } catch {
    throw new HttpError(401, "Invalid wallet signature");
  }

  if (recovered.toLowerCase() !== wallet) {
    throw new HttpError(401, "Signature does not match wallet address");
  }

  // Atomically consume the challenge nonce using Appwrite's unique primary key ($id).
  // Parallel replays racing on the same nonce are guaranteed to fail with HTTP 409.
  try {
    await options.store.createDocument("auth_challenges", makeUsedChallengeDocId(nonce), {
      kind: "used",
      wallet,
      checksumAddress,
      nonce,
      messageHash: expectedHash,
      expiresAt: challenge.expiresAt,
      createdAt: now,
    });
  } catch (err) {
    if (err instanceof AppwriteHttpError && err.status === 409) {
      throw new HttpError(401, "Invalid, expired, or already used challenge");
    }
    throw err;
  }

  // Clean up original challenge document (best-effort; `used_` marker prevents any replay).
  await options.store.deleteDocument("auth_challenges", challengeDocId).catch(() => undefined);

  const sessionTtlMs = options.sessionTtlMs ?? SESSION_TTL_MS;
  const { token } = issueSessionToken({
    wallet,
    checksumAddress,
    issuedAt: now,
    expiresAt: now + sessionTtlMs,
    secret: options.sessionSecret,
    origin: options.allowedOrigin,
    randBytesFn: options.randomBytesFn,
  });

  return { session: token };
}
