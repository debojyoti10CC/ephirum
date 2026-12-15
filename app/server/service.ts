import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { getAddress, isAddress, verifyMessage } from "ethers";
import { BOT_NAMES, PracticeBot } from "../src/game/bot.ts";
import {
  ACT_BOW,
  ACT_MOVE,
  ACT_POWER,
  ACT_SWORD,
  OfflineArenaEngine,
  STATUS_ENDED,
  SYSTEM_CLOCK,
  isAlive,
  type MatchClock,
} from "../src/game/practice-rules.ts";
import { MAP_COUNT, getPracticeMap } from "../src/lib/map.ts";
import type { MatchState } from "../src/lib/match/remote-engine.ts";
import { MATCH_SIZE, QUEUE_WAIT_MS, placement } from "../src/lib/match/rules.ts";
import {
  SEPOLIA_CHAIN_ID,
  sanitizeErrorMessage,
  type EscrowAdapter,
  type EscrowEntry,
  type EscrowIdentity,
} from "./escrow.ts";
import { PersistentMatchStore, type PersistedEntryRecord } from "./store.ts";

export type { EscrowAdapter, EscrowEntry, EscrowIdentity } from "./escrow.ts";
export { SEPOLIA_CHAIN_ID } from "./escrow.ts";
export type { MatchState } from "../src/lib/match/remote-engine.ts";

const API_PREFIX = "/api/match";
const MAX_BODY_BYTES = 16 * 1024;
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const SESSION_TTL_MS = 6 * 60 * 60 * 1000;
const MIN_ENTRY_DEADLINE_BUFFER_MS = 9 * 60 * 1000;
const START_ENTRY_MIN_DEADLINE_MS = 8 * 60 * 1000;
const MAX_MATCH_DURATION_MS = 5 * 60 * 1000;
const MAX_SESSIONS_PER_WALLET = 5;
const MAX_UINT256 = (1n << 256n) - 1n;
const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 chars (5 bits/char)
const INVITE_CODE_LEN = 10;
const ALLOWED_ACTIONS = new Set<number>([ACT_MOVE, ACT_SWORD, ACT_BOW, ACT_POWER]);

export interface MatchConfigResponse {
  chainId: number;
  escrowAddress: string;
  tokenAddress: string;
  authorityAddress: string;
  availableReserve: string;
  queueWaitMs: number;
}

export interface MatchServiceRateLimits {
  readonly ipGeneralPerSec?: number;
  readonly ipAuthPerMin?: number;
  readonly maxChallengesPerWallet?: number;
  readonly maxOutstandingChallenges?: number;
  readonly playerActionsPerSec?: number;
  readonly playerMutationsPerMin?: number;
}

export interface MatchServiceOptions {
  readonly escrow: EscrowAdapter;
  readonly databasePath: string;
  readonly allowedOrigin: string;
  readonly clock?: MatchClock;
  readonly queueWaitMs?: number;
  readonly maxMatchDurationMs?: number;
  readonly minEntryDeadlineBufferMs?: number;
  readonly sessionTtlMs?: number;
  readonly challengeTtlMs?: number;
  readonly reserveCacheMs?: number;
  readonly manualTimers?: boolean;
  readonly trustProxy?: boolean;
  readonly randomBytesFn?: (size: number) => Uint8Array;
  readonly rateLimits?: MatchServiceRateLimits;
}

export interface MatchService {
  start(): Promise<EscrowIdentity>;
  close(): Promise<void>;
  handleRequest(req: IncomingMessage, res: ServerResponse): void;
  /** Advances queue timers, active game ticks, hang detection, and due settlement retries. */
  pump(): Promise<void>;
  /** Executes one decision step for every active bot (used by deterministic tests). */
  stepBots(): void;
  getVerifiedIdentity(): EscrowIdentity | null;
}

interface IssuedChallenge {
  readonly nonce: string;
  readonly wallet: string;
  readonly checksumAddress: string;
  readonly message: string;
  readonly expiresAt: number;
  used: boolean;
}

interface AuthSession {
  readonly token: string;
  readonly wallet: string;
  readonly checksumAddress: string;
  readonly createdAt: number;
  readonly expiresAt: number;
}

interface RoomHuman {
  readonly wallet: string;
  readonly checksumAddress: string;
  readonly entryId: string;
  readonly name: string;
  readonly skin: number;
  readonly joinedAt: number;
  readonly deadline: number;
  slot: number;
}

interface RoomSeat {
  readonly slot: number;
  readonly name: string;
  readonly skin: number;
  readonly bot: boolean;
  readonly wallet?: string;
  readonly entryId?: string;
}

interface MatchRoom {
  readonly id: string;
  readonly mode: "play" | "friends";
  readonly code?: string;
  readonly mapId: number;
  readonly createdAt: number;
  readonly expiresAt: number;
  hostWallet?: string;
  phase: "waiting" | "playing" | "finished" | "recovery";
  starting: boolean;
  startedAt?: number;
  humans: RoomHuman[];
  seats: RoomSeat[];
  engine?: OfflineArenaEngine;
  bots: PracticeBot[];
  tickTimer?: ReturnType<typeof setInterval>;
  error?: string;
}

class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

class SlidingWindowLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly maxEvents: number;
  private readonly windowMs: number;

  constructor(maxEvents: number, windowMs: number) {
    this.maxEvents = maxEvents;
    this.windowMs = windowMs;
  }

  allow(key: string, nowMs: number): boolean {
    const cutoff = nowMs - this.windowMs;
    const list = this.buckets.get(key) ?? [];
    let firstValid = 0;
    while (firstValid < list.length && list[firstValid] <= cutoff) {
      firstValid++;
    }
    if (firstValid > 0) list.splice(0, firstValid);
    if (list.length >= this.maxEvents) {
      this.buckets.set(key, list);
      return false;
    }
    list.push(nowMs);
    this.buckets.set(key, list);
    if (this.buckets.size > 10_000) {
      this.prune(nowMs);
    }
    return true;
  }

  prune(nowMs: number): void {
    const cutoff = nowMs - this.windowMs;
    for (const [key, list] of this.buckets) {
      let i = 0;
      while (i < list.length && list[i] <= cutoff) i++;
      if (i >= list.length) {
        this.buckets.delete(key);
      } else if (i > 0) {
        list.splice(0, i);
      }
    }
  }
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

function parseEntryId(value: unknown): string {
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

function parseMapId(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value >= MAP_COUNT) {
    throw new HttpError(400, `Unsupported mapId; expected integer 0..${MAP_COUNT - 1}`);
  }
  const info = getPracticeMap(value);
  if (!info || info.index !== value) {
    throw new HttpError(400, "Unsupported mapId");
  }
  return value;
}

function parsePlayerName(value: unknown): string {
  if (typeof value !== "string") {
    throw new HttpError(400, "name must be a string");
  }
  // Strip ASCII control characters and enforce engine max length.
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 24);
  return cleaned || "Player";
}

function parseSkin(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 31) {
    throw new HttpError(400, "skin must be an integer between 0 and 31");
  }
  return value;
}

function parseInviteCode(value: unknown): string {
  if (typeof value !== "string") {
    throw new HttpError(400, "code must be a string");
  }
  const normalized = value.trim().toUpperCase();
  if (normalized.length < 8 || normalized.length > 32 || !/^[A-Z0-9]+$/.test(normalized)) {
    throw new HttpError(400, "Invalid invite code format");
  }
  return normalized;
}

function createBotPrng(seedBytes: Uint8Array): () => number {
  let state =
    ((seedBytes[0] ?? 1) |
      ((seedBytes[1] ?? 2) << 8) |
      ((seedBytes[2] ?? 3) << 16) |
      ((seedBytes[3] ?? 4) << 24)) >>>
    0;
  if (state === 0) state = 0x6d2b79f5;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cryptoShuffle<T>(items: T[], randBytes: (n: number) => Uint8Array): void {
  for (let i = items.length - 1; i > 0; i--) {
    const bytes = randBytes(4);
    const val = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
    const j = val % (i + 1);
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const contentType = req.headers["content-type"];
  if (typeof contentType !== "string" || !contentType.toLowerCase().startsWith("application/json")) {
    return Promise.reject(new HttpError(415, "Content-Type must be application/json"));
  }

  return new Promise<Record<string, unknown>>((resolveBody, rejectBody) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    const fail = (err: HttpError) => {
      if (settled) return;
      settled = true;
      rejectBody(err);
    };

    req.on("data", (chunk: Buffer | string) => {
      if (settled) return;
      const buf = typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk;
      total += buf.length;
      if (total > MAX_BODY_BYTES) {
        req.pause();
        fail(new HttpError(413, `Request body exceeds ${MAX_BODY_BYTES} bytes`));
        return;
      }
      chunks.push(buf);
    });

    req.on("end", () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        rejectBody(new HttpError(400, "JSON request body is required"));
        return;
      }
      try {
        const parsed: unknown = JSON.parse(raw);
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
          rejectBody(new HttpError(400, "JSON body must be an object"));
          return;
        }
        resolveBody(parsed as Record<string, unknown>);
      } catch {
        rejectBody(new HttpError(400, "Malformed JSON body"));
      }
    });

    req.on("error", () => {
      fail(new HttpError(400, "Failed to read request body"));
    });
  });
}

function toHex(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("hex");
}

/**
 * Authoritative six-player match service for Ephirum Play (public matchmaking) and Play with Friends.
 *
 * Security model:
 * - Gameplay simulation, vision isolation, bot execution, and placement calculation are server-authoritative
 *   (trusted server; NOT FHE or trustless gameplay).
 * - ERC7984 token movements on Sepolia EphirumMatchEscrow are confidential on-chain.
 */
export function createMatchService(options: MatchServiceOptions): MatchService {
  const allowedOrigin = validateOrigin(options.allowedOrigin);
  const clock: MatchClock = options.clock ?? SYSTEM_CLOCK;
  const queueWaitMs = options.queueWaitMs ?? QUEUE_WAIT_MS;
  const maxMatchDurationMs = options.maxMatchDurationMs ?? MAX_MATCH_DURATION_MS;
  const startDeadlineBufferMs = Math.max(START_ENTRY_MIN_DEADLINE_MS, maxMatchDurationMs + 180_000);
  const minEntryDeadlineBufferMs = Math.max(options.minEntryDeadlineBufferMs ?? MIN_ENTRY_DEADLINE_BUFFER_MS, startDeadlineBufferMs + queueWaitMs);
  const sessionTtlMs = options.sessionTtlMs ?? SESSION_TTL_MS;
  const challengeTtlMs = options.challengeTtlMs ?? CHALLENGE_TTL_MS;
  const reserveCacheMs = options.reserveCacheMs ?? 3_000;
  const manualTimers = options.manualTimers ?? false;
  const trustProxy = options.trustProxy ?? false;
  const randBytes = options.randomBytesFn ?? ((size: number) => new Uint8Array(randomBytes(size)));

  const rl = options.rateLimits ?? {};
  const ipGeneralLimiter = new SlidingWindowLimiter(rl.ipGeneralPerSec ?? 250, 1_000);
  const ipAuthLimiter = new SlidingWindowLimiter(rl.ipAuthPerMin ?? 20, 60_000);
  const playerActionLimiter = new SlidingWindowLimiter(rl.playerActionsPerSec ?? 20, 1_000);
  const playerMutationLimiter = new SlidingWindowLimiter(rl.playerMutationsPerMin ?? 60, 60_000);
  const maxChallengesPerWallet = rl.maxChallengesPerWallet ?? 5;
  const maxOutstandingChallenges = rl.maxOutstandingChallenges ?? 10_000;

  // Fail closed immediately if persistent disk storage cannot be initialized and written.
  const store = new PersistentMatchStore(options.databasePath);

  let identity: EscrowIdentity | null = null;
  let started = false;
  let closed = false;
  let maintenanceTimer: ReturnType<typeof setInterval> | null = null;

  let cachedReserve: { value: bigint; fetchedAt: number } | null = null;

  const challengesByMessage = new Map<string, IssuedChallenge>();
  const sessionsByToken = new Map<string, AuthSession>();
  const rooms = new Map<string, MatchRoom>();
  const inviteCodeToRoomId = new Map<string, string>();
  const walletToRoomId = new Map<string, string>();

  const inFlightEntries = new Set<string>();
  const inFlightWallets = new Set<string>();
  const inFlightSettlements = new Set<string>();
  let settlementTail: Promise<void> = Promise.resolve();

  function enqueueSettlement(entryId: string): Promise<void> {
    const next = settlementTail.then(
      () => settleEntryOnce(entryId),
      () => settleEntryOnce(entryId),
    );
    settlementTail = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  function nowMs(): number {
    return clock.nowMs();
  }

  function clientIp(req: IncomingMessage): string {
    if (trustProxy) {
      const xff = req.headers["x-forwarded-for"];
      if (typeof xff === "string" && xff.trim()) {
        return xff.split(",")[0].trim();
      }
    }
    return req.socket.remoteAddress ?? "unknown";
  }

  function generateRoomId(): string {
    return `room_${toHex(randBytes(12))}`;
  }

  function generateInviteCode(): string {
    for (let attempt = 0; attempt < 16; attempt++) {
      const bytes = randBytes(INVITE_CODE_LEN);
      let code = "";
      for (let i = 0; i < INVITE_CODE_LEN; i++) {
        code += INVITE_ALPHABET[bytes[i] & 31];
      }
      if (!inviteCodeToRoomId.has(code)) return code;
    }
    throw new HttpError(500, "Failed to allocate unique invite code");
  }

  function pruneExpiredChallenges(): void {
    const now = nowMs();
    for (const [msg, ch] of challengesByMessage) {
      if (ch.used || ch.expiresAt <= now) {
        challengesByMessage.delete(msg);
      }
    }
  }

  function pruneExpiredSessions(): void {
    const now = nowMs();
    for (const [token, sess] of sessionsByToken) {
      if (sess.expiresAt <= now) {
        sessionsByToken.delete(token);
      }
    }
  }

  function authenticateRequest(req: IncomingMessage): AuthSession {
    const header = req.headers.authorization;
    if (typeof header !== "string") {
      throw new HttpError(401, "Missing Authorization header");
    }
    const match = /^Bearer ([0-9a-f]{64})$/.exec(header.trim());
    if (!match) {
      throw new HttpError(401, "Invalid Authorization header");
    }
    const session = sessionsByToken.get(match[1]);
    if (!session || session.expiresAt <= nowMs()) {
      if (session) sessionsByToken.delete(match[1]);
      throw new HttpError(401, "Session expired or invalid");
    }
    return session;
  }

  function getActiveRoomForWallet(wallet: string): MatchRoom | undefined {
    const roomId = walletToRoomId.get(wallet);
    if (!roomId) return undefined;
    return rooms.get(roomId);
  }

  function disposeRoomRuntime(room: MatchRoom): void {
    if (room.tickTimer) {
      clearInterval(room.tickTimer);
      room.tickTimer = undefined;
    }
    for (const bot of room.bots) {
      bot.dispose();
    }
    room.bots = [];
  }

  function detachRoomFromWaiting(room: MatchRoom): void {
    if (room.code && inviteCodeToRoomId.get(room.code) === room.id) {
      inviteCodeToRoomId.delete(room.code);
    }
  }

  async function verifyEntryOnChain(entryId: string, wallet: string, minDeadlineMs: number): Promise<EscrowEntry> {
    let entry: EscrowEntry;
    try {
      entry = await options.escrow.getEntry(entryId);
    } catch (err) {
      throw new HttpError(502, `Failed to verify entry on escrow: ${sanitizeErrorMessage(err)}`);
    }

    if (entry.player.toLowerCase() !== wallet) {
      throw new HttpError(403, "Escrow entry does not belong to authenticated wallet");
    }
    if (!entry.confirmed) {
      throw new HttpError(400, "Escrow entry is not confirmed");
    }
    if (!entry.funded) {
      throw new HttpError(400, "Escrow entry is not funded");
    }
    if (entry.started) {
      throw new HttpError(409, "Escrow entry has already been started");
    }
    if (entry.settled) {
      throw new HttpError(409, "Escrow entry is already settled");
    }
    const deadlineMs = Number(entry.deadline) * 1000;
    if (!Number.isFinite(deadlineMs) || deadlineMs < nowMs() + minDeadlineMs) {
      throw new HttpError(400, "Escrow entry deadline is too close to expiry");
    }
    return entry;
  }

  function ensureWalletCanJoin(wallet: string, entryId: string): void {
    if (inFlightEntries.has(entryId)) {
      throw new HttpError(409, "Entry admission is already in progress");
    }
    if (inFlightWallets.has(wallet)) {
      throw new HttpError(409, "Wallet already has a room operation in progress");
    }
    if (store.hasEntry(entryId)) {
      throw new HttpError(409, "Entry ID has already been consumed");
    }
    const activePersisted = store.activeEntryForWallet(wallet);
    if (activePersisted) {
      throw new HttpError(409, "Wallet already has an active entry");
    }
    const existingRoom = getActiveRoomForWallet(wallet);
    if (existingRoom && (existingRoom.phase === "waiting" || existingRoom.phase === "playing" || existingRoom.starting)) {
      throw new HttpError(409, "Wallet is already in an active room");
    }
  }

  function launchGame(room: MatchRoom, fillBots: boolean): void {
    const humanCount = room.humans.length;
    if (humanCount === 0) return;
    if (!fillBots && humanCount < MATCH_SIZE) {
      throw new Error("Cannot launch game with fewer than 6 humans when fillBots is false");
    }

    const botCount = MATCH_SIZE - humanCount;
    const rawParticipants: Array<
      | { bot: false; human: RoomHuman }
      | { bot: true; name: string; skin: number }
    > = room.humans.map((human) => ({ bot: false, human }));

    const usedSkins = new Set(room.humans.map((h) => h.skin));
    let botSkinCursor = 0;
    for (let i = 0; i < botCount; i++) {
      while (usedSkins.has(botSkinCursor) && botSkinCursor < 12) {
        botSkinCursor++;
      }
      const skin = botSkinCursor % 6;
      usedSkins.add(skin);
      botSkinCursor++;
      rawParticipants.push({
        bot: true,
        name: BOT_NAMES[i % BOT_NAMES.length],
        skin,
      });
    }

    // Server-assigned randomized slots using cryptographic randomness; no client slot selection.
    cryptoShuffle(rawParticipants, randBytes);

    const names: string[] = [];
    const skins: number[] = [];
    const seats: RoomSeat[] = [];
    const now = nowMs();

    for (let slot = 0; slot < MATCH_SIZE; slot++) {
      const p = rawParticipants[slot];
      if (!p.bot) {
        p.human.slot = slot;
        names.push(p.human.name);
        skins.push(p.human.skin);
        seats.push({
          slot,
          name: p.human.name,
          skin: p.human.skin,
          bot: false,
          wallet: p.human.wallet,
          entryId: p.human.entryId,
        });
        store.mutateEntry(p.human.entryId, (rec) => {
          rec.slot = slot;
          rec.updatedAt = now;
        });
      } else {
        names.push(p.name);
        skins.push(p.skin);
        seats.push({
          slot,
          name: p.name,
          skin: p.skin,
          bot: true,
        });
      }
    }

    const seed = randBytes(32);
    const engine = new OfflineArenaEngine({
      playerCount: MATCH_SIZE,
      mapId: room.mapId,
      names,
      skins,
      seed,
      clock,
    });

    const bots: PracticeBot[] = [];
    for (const seat of seats) {
      if (!seat.bot) continue;
      const botSlot = seat.slot;
      const botRng = createBotPrng(randBytes(4));
      const bot = new PracticeBot({
        slot: botSlot,
        mapId: room.mapId,
        difficulty: "normal",
        clock,
        rng: botRng,
        readVision: () => engine.getVision(botSlot),
        submitAct: (action, dir) => {
          const result = engine.act(botSlot, action, dir);
          checkRoomEnded(room);
          return result;
        },
      });
      bots.push(bot);
    }

    room.seats = seats;
    room.engine = engine;
    room.bots = bots;
    room.startedAt = now;
    room.phase = "playing";
    room.starting = false;
    detachRoomFromWaiting(room);

    if (!manualTimers && !closed) {
      for (const bot of bots) {
        bot.start();
      }
      room.tickTimer = setInterval(() => {
        tickPlayingRoom(room);
      }, 500);
    }
  }

  async function startRoom(room: MatchRoom, fillBots: boolean): Promise<void> {
    if (room.phase !== "waiting" || room.starting) return;
    if (room.humans.length === 0) {
      detachRoomFromWaiting(room);
      rooms.delete(room.id);
      return;
    }
    if (!fillBots && room.humans.length < MATCH_SIZE) {
      throw new HttpError(400, "All 6 human players are required when Fill with bots is disabled");
    }

    // Lock room immediately so no joins or leaves can race with chain startEntry calls.
    room.starting = true;
    detachRoomFromWaiting(room);

    const humansSnapshot = [...room.humans];
    try {
      for (const human of humansSnapshot) await verifyEntryOnChain(human.entryId, human.wallet, startDeadlineBufferMs);
    } catch {
      for (const human of humansSnapshot) await cancelOrRecoverSingleEntry(human.entryId, "Room could not start safely; unstarted entry refund requested.");
      room.phase = "recovery"; room.starting = false;
      room.error = "Room could not start with enough time for payouts. Unstarted entries were refunded where possible.";
      return;
    }
    const startedHumans: RoomHuman[] = [];
    let failedIndex = -1;
    let failureMessage = "";

    for (let i = 0; i < humansSnapshot.length; i++) {
      const human = humansSnapshot[i];
      const now = nowMs();

      // Re-verify entry is still valid immediately before marking consumed & starting on-chain.
      try {
        await verifyEntryOnChain(human.entryId, human.wallet, maxMatchDurationMs + 120_000);
      } catch (err) {
        failedIndex = i;
        failureMessage = err instanceof Error ? err.message : "Entry verification failed before start";
        // Entry was NOT started by us; attempt safe cancel if unstarted, else mark recovery.
        await cancelOrRecoverSingleEntry(human.entryId, `Match aborted before start: ${failureMessage}`);
        break;
      }

      // Durable consumed record MUST be flushed to disk BEFORE calling escrow.startEntry!
      store.mutateEntry(human.entryId, (rec) => {
        rec.status = "starting";
        rec.updatedAt = now;
      });

      try {
        const { txHash } = await options.escrow.startEntry(human.entryId);
        store.mutateEntry(human.entryId, (rec) => {
          rec.status = "started";
          rec.startTxHash = txHash;
          rec.updatedAt = nowMs();
        });
        startedHumans.push(human);
      } catch (err) {
        failedIndex = i;
        failureMessage = sanitizeErrorMessage(err);
        await resolveAmbiguousStartFailure(human.entryId, failureMessage);
        break;
      }
    }

    if (failedIndex >= 0) {
      // NEVER launch a game if any human failed startEntry!
      // 1. Already-started humans cannot be cancelled via cancelEntry; move to recovery for 15-min refund.
      for (const startedHuman of startedHumans) {
        store.mutateEntry(startedHuman.entryId, (rec) => {
          rec.status = "recovery";
          rec.recoveryReason =
            "Match failed to start for all players after your entry was started on-chain. Refund is available from escrow after expiry.";
          rec.updatedAt = nowMs();
        });
      }

      // 2. Remaining unstarted humans: safely cancel on-chain so their receipts are refunded.
      for (let j = failedIndex + 1; j < humansSnapshot.length; j++) {
        const unstarted = humansSnapshot[j];
        await cancelOrRecoverSingleEntry(
          unstarted.entryId,
          "Match failed to start before your entry was started; automatic cancel attempted.",
        );
      }

      room.phase = "recovery";
      room.starting = false;
      room.error = `Match failed to start (${failureMessage}). Unstarted entries were cancelled; started entries require escrow expiry refund.`;
      return;
    }

    // All human entries are confirmed started on-chain. Launch the authoritative match!
    launchGame(room, fillBots);
  }

  async function resolveAmbiguousStartFailure(entryId: string, reason: string): Promise<void> {
    try {
      const onChain = await options.escrow.getEntry(entryId);
      if (onChain.started) {
        store.mutateEntry(entryId, (rec) => {
          rec.status = "recovery";
          rec.recoveryReason = `Entry started on-chain despite start error (${reason}). Match aborted; refund available after escrow expiry.`;
          rec.updatedAt = nowMs();
        });
        return;
      }
      if (onChain.settled) {
        store.mutateEntry(entryId, (rec) => {
          rec.status = "cancelled";
          rec.updatedAt = nowMs();
        });
        return;
      }
      await cancelOrRecoverSingleEntry(entryId, `startEntry failed (${reason})`);
    } catch {
      // Cannot verify on-chain state — fail closed into recovery and never reuse this ticket.
      store.mutateEntry(entryId, (rec) => {
        rec.status = "recovery";
        rec.recoveryReason = `startEntry failed with unverified chain state (${reason}). Refund available after escrow expiry.`;
        rec.updatedAt = nowMs();
      });
    }
  }

  async function cancelOrRecoverSingleEntry(entryId: string, contextReason: string): Promise<void> {
    store.mutateEntry(entryId, (rec) => {
      rec.status = "cancelling";
      rec.updatedAt = nowMs();
    });

    try {
      const onChain = await options.escrow.getEntry(entryId);
      if (onChain.settled) {
        store.mutateEntry(entryId, (rec) => {
          rec.status = "cancelled";
          rec.updatedAt = nowMs();
        });
        return;
      }
      if (onChain.started) {
        store.mutateEntry(entryId, (rec) => {
          rec.status = "recovery";
          rec.recoveryReason = `${contextReason} Entry was already started on-chain; refund available after escrow expiry.`;
          rec.updatedAt = nowMs();
        });
        return;
      }
      const { txHash } = await options.escrow.cancelEntry(entryId);
      store.mutateEntry(entryId, (rec) => {
        rec.status = "cancelled";
        rec.cancelTxHash = txHash;
        rec.updatedAt = nowMs();
      });
    } catch (err) {
      store.mutateEntry(entryId, (rec) => {
        rec.status = "recovery";
        rec.recoveryReason = `${contextReason} Automatic cancel failed (${sanitizeErrorMessage(err)}); refund available after escrow expiry.`;
        rec.updatedAt = nowMs();
      });
    }
  }

  function checkRoomEnded(room: MatchRoom): void {
    if (room.phase !== "playing" || !room.engine) return;
    const arena = room.engine.getArena();
    if (arena.status >= STATUS_ENDED) {
      finalizeMatch(room);
    }
  }

  function tickPlayingRoom(room: MatchRoom): void {
    if (room.phase !== "playing" || !room.engine) return;
    room.engine.tick();
    const arena = room.engine.getArena();
    if (arena.status >= STATUS_ENDED) {
      finalizeMatch(room);
      return;
    }
    if (room.startedAt !== undefined && nowMs() - room.startedAt >= maxMatchDurationMs) {
      // Never invent a rank if a match hangs past the 5-minute ceiling; enter recovery for escrow refund.
      disposeRoomRuntime(room);
      const reason =
        "Match exceeded maximum duration without natural completion; no rank was invented. Refund is available from escrow after expiry.";
      room.phase = "recovery";
      room.error = reason;
      const now = nowMs();
      for (const human of room.humans) {
        store.mutateEntry(human.entryId, (rec) => {
          rec.status = "recovery";
          rec.recoveryReason = reason;
          rec.updatedAt = now;
        });
      }
    }
  }

  function finalizeMatch(room: MatchRoom): void {
    if (room.phase !== "playing" || !room.engine) return;
    const arena = room.engine.getArena();
    if (arena.status < STATUS_ENDED) return;

    disposeRoomRuntime(room);
    room.phase = "finished";

    const now = nowMs();
    const entriesToSettle: string[] = [];

    // Persist authoritative placements for every human BEFORE attempting any chain settlement.
    for (const human of room.humans) {
      const p = placement(arena, human.slot);
      store.mutateEntry(human.entryId, (rec) => {
        rec.status = "finished";
        rec.slot = human.slot;
        rec.updatedAt = now;
        rec.result = {
          first: p.first,
          last: p.last,
          amount: p.amount,
          settlement: "pending",
          attempts: 0,
          nextRetryAt: now,
        };
      });
      entriesToSettle.push(human.entryId);
    }

    // Automatically relay settlement for all human entries (including 0-payout losers).
    for (const entryId of entriesToSettle) {
      void enqueueSettlement(entryId);
    }
  }

  async function settleEntryOnce(entryId: string): Promise<void> {
    if (inFlightSettlements.has(entryId)) return;
    const rec = store.getEntry(entryId);
    if (!rec || rec.status !== "finished" || !rec.result || rec.result.settlement === "confirmed") {
      return;
    }

    inFlightSettlements.add(entryId);
    try {
      // Always check on-chain settled flag before calling settle so retries never double-pay.
      const onChain = await options.escrow.getEntry(entryId);
      if (onChain.settled) {
        const paid = await options.escrow.getSettlement(entryId);
        const matches = paid.first === rec.result.first && paid.last === rec.result.last && paid.amount === rec.result.amount;
        store.mutateEntry(entryId, (r) => {
          if (!r.result) return;
          r.result.settlement = matches ? "confirmed" : "failed";
          r.result.lastError = matches ? undefined : "Escrow entry closed without this match payout; it may have been refunded after expiry.";
          r.result.nextRetryAt = undefined;
          r.updatedAt = nowMs();
        });
        return;
      }
      if (!onChain.started) {
        store.mutateEntry(entryId, (r) => {
          if (!r.result) return;
          r.result.settlement = "failed";
          r.result.lastError = "Escrow entry is not started on-chain";
          r.result.nextRetryAt = undefined;
          r.updatedAt = nowMs();
        });
        return;
      }
      if (Number(onChain.deadline) * 1000 <= nowMs()) {
        store.mutateEntry(entryId, (r) => {
          if (!r.result) return;
          r.result.settlement = "failed";
          r.result.lastError = "Escrow entry expired before settlement; refundExpired is available on-chain";
          r.result.nextRetryAt = undefined;
          r.updatedAt = nowMs();
        });
        return;
      }

      const { txHash } = await options.escrow.settle(entryId, rec.result.first, rec.result.last);
      store.mutateEntry(entryId, (r) => {
        if (!r.result) return;
        r.result.settlement = "confirmed";
        r.result.txHash = txHash;
        r.result.lastError = undefined;
        r.result.nextRetryAt = undefined;
        r.updatedAt = nowMs();
      });
    } catch (err) {
      const msg = sanitizeErrorMessage(err);
      const now = nowMs();
      store.mutateEntry(entryId, (r) => {
        if (!r.result) return;
        r.result.attempts += 1;
        r.result.settlement = "failed";
        r.result.lastError = msg;
        const backoffMs = Math.min(60_000, 2_000 * 2 ** Math.min(r.result.attempts - 1, 5));
        r.result.nextRetryAt = now + backoffMs;
        r.updatedAt = now;
      });
    } finally {
      inFlightSettlements.delete(entryId);
    }
  }

  async function processDueSettlements(): Promise<void> {
    await settlementTail;
    const now = nowMs();
    for (const rec of store.allEntries()) {
      if (rec.status !== "finished" || !rec.result || rec.result.settlement === "confirmed") continue;
      if (rec.result.nextRetryAt !== undefined && rec.result.nextRetryAt <= now) {
        await enqueueSettlement(rec.entryId);
      }
    }
    await settlementTail;
  }

  function pruneOldRooms(): void {
    const cutoff = nowMs() - 60 * 60 * 1000;
    const referenced = new Set(walletToRoomId.values());
    for (const [id, room] of rooms) {
      if ((room.phase === "finished" || room.phase === "recovery") && !referenced.has(id) && room.createdAt < cutoff) {
        rooms.delete(id);
      }
    }
  }

  async function recoverOnBoot(): Promise<void> {
    const entries = store.allEntries();
    for (const rec of entries) {
      if (rec.status === "starting" || rec.status === "started") {
        // Active room state is gone on restart; never reuse paid started tickets.
        store.mutateEntry(rec.entryId, (r) => {
          r.status = "recovery";
          r.recoveryReason =
            "Server restarted while match was active; paid ticket cannot be reused. Refund is available from escrow after expiry.";
          r.updatedAt = nowMs();
        });
      } else if (rec.status === "queued" || rec.status === "cancelling") {
        // Unstarted queued entry: safely cancel on-chain if still unstarted, else recovery.
        await cancelOrRecoverSingleEntry(rec.entryId, "Server restarted while entry was queued.");
      } else if (rec.status === "finished" && rec.result && rec.result.settlement !== "confirmed") {
        // Resume unfinished settlement with getEntry.settled check.
        await settleEntryOnce(rec.entryId);
      }
    }
  }

  function buildStateForWallet(wallet: string): MatchState {
    const now = nowMs();
    const room = getActiveRoomForWallet(wallet);

    if (room) {
      const human = room.humans.find((h) => h.wallet === wallet);
      if (human) {
        const persisted = store.getEntry(human.entryId);

        if (room.phase === "waiting") {
          return {
            phase: "waiting",
            mode: room.mode,
            ...(room.mode === "friends" && room.code ? { code: room.code, host: room.hostWallet === wallet } : {}),
            mapId: room.mapId,
            players: room.humans.map((h) => ({ name: h.name, bot: false })),
            ...(room.mode === "play" ? { remainingMs: Math.max(0, room.expiresAt - now) } : {}),
            entryId: human.entryId,
            serverNow: now,
          };
        }

        if (room.phase === "playing" && room.engine) {
          // Ensure engine ticks reflect current authoritative clock even between interval ticks.
          tickPlayingRoom(room);
          if (room.phase === "playing") {
            const arena = room.engine.getArena();
            const vision = room.engine.getVision(human.slot);
            const playerAlive = isAlive(arena, human.slot);
            return {
              phase: "playing",
              mode: room.mode,
              ...(room.mode === "friends" && room.code ? { code: room.code, host: room.hostWallet === wallet } : {}),
              mapId: room.mapId,
              players: room.seats.map((s) => ({ name: s.name, bot: s.bot })),
              entryId: human.entryId,
              slot: human.slot,
              arena,
              vision,
              // Delayed broadcast is withheld while alive so living players never receive extra positions.
              ...(playerAlive ? {} : { broadcast: room.engine.getBroadcast() }),
              serverNow: now,
            };
          }
        }

        if (room.phase === "finished" && room.engine) {
          const arena = room.engine.getArena();
          const vision = room.engine.getVision(human.slot);
          const world = room.engine.revealWorld();
          const res = persisted?.result;
          return {
            phase: "finished",
            mode: room.mode,
            ...(room.mode === "friends" && room.code ? { code: room.code, host: room.hostWallet === wallet } : {}),
            mapId: room.mapId,
            players: room.seats.map((s) => ({ name: s.name, bot: s.bot })),
            entryId: human.entryId,
            slot: human.slot,
            arena,
            vision,
            broadcast: room.engine.getBroadcast(),
            world,
            serverNow: now,
            ...(res
              ? {
                  result: {
                    first: res.first,
                    last: res.last,
                    amount: res.amount,
                    settlement: res.settlement,
                    ...(res.txHash ? { txHash: res.txHash } : {}),
                  },
                }
              : {}),
            ...(res?.settlement === "failed" && res.lastError ? { error: res.lastError } : {}),
          };
        }

        if (room.phase === "recovery") {
          const recoveryError = persisted?.recoveryReason ?? room.error ?? "Match entered recovery state";
          return {
            phase: "recovery",
            mode: room.mode,
            mapId: room.mapId,
            entryId: human.entryId,
            ...(human.slot >= 0 ? { slot: human.slot } : {}),
            serverNow: now,
            error: recoveryError,
          };
        }
      }
    }

    // No in-memory room; inspect durable store for post-restart recovery or persisted finish state.
    const latest: PersistedEntryRecord | undefined = store.latestEntryForWallet(wallet);
    if (latest) {
      if (latest.status === "recovery") {
        return {
          phase: "recovery",
          mode: latest.mode,
          mapId: latest.mapId,
          entryId: latest.entryId,
          ...(latest.slot !== undefined ? { slot: latest.slot } : {}),
          serverNow: now,
          error: latest.recoveryReason ?? "Match entered recovery state; refund available after escrow expiry.",
        };
      }
      if (latest.status === "finished" && latest.result) {
        return {
          phase: "finished",
          mode: latest.mode,
          mapId: latest.mapId,
          entryId: latest.entryId,
          ...(latest.slot !== undefined ? { slot: latest.slot } : {}),
          serverNow: now,
          result: {
            first: latest.result.first,
            last: latest.result.last,
            amount: latest.result.amount,
            settlement: latest.result.settlement,
            ...(latest.result.txHash ? { txHash: latest.result.txHash } : {}),
          },
          ...(latest.result.settlement === "failed" && latest.result.lastError
            ? { error: latest.result.lastError }
            : {}),
        };
      }
    }

    return {
      phase: "idle",
      serverNow: now,
    };
  }

  // ───────────── Route Handlers ─────────────

  async function handleGetConfig(): Promise<MatchConfigResponse> {
    if (!identity) {
      throw new HttpError(503, "Match service is not initialized");
    }
    const now = nowMs();
    if (!cachedReserve || now - cachedReserve.fetchedAt >= reserveCacheMs) {
      try {
        const value = await options.escrow.availableReserve();
        cachedReserve = { value, fetchedAt: now };
      } catch (err) {
        if (!cachedReserve) {
          throw new HttpError(503, `Escrow reserve unavailable: ${sanitizeErrorMessage(err)}`);
        }
      }
    }
    return {
      chainId: identity.chainId,
      escrowAddress: identity.escrowAddress,
      tokenAddress: identity.tokenAddress,
      authorityAddress: identity.authorityAddress,
      availableReserve: cachedReserve.value.toString(),
      queueWaitMs,
    };
  }

  function handlePostChallenge(body: Record<string, unknown>, ip: string): { message: string } {
    const now = nowMs();
    if (!ipAuthLimiter.allow(`challenge:${ip}`, now)) {
      throw new HttpError(429, "Rate limit exceeded");
    }
    if (typeof body.address !== "string" || !isAddress(body.address)) {
      throw new HttpError(400, "Valid Ethereum address is required");
    }
    const checksumAddress = getAddress(body.address);
    const wallet = checksumAddress.toLowerCase();

    pruneExpiredChallenges();
    if (challengesByMessage.size >= maxOutstandingChallenges) {
      throw new HttpError(503, "Too many outstanding authentication challenges");
    }

    let walletCount = 0;
    for (const ch of challengesByMessage.values()) {
      if (ch.wallet === wallet) walletCount++;
    }
    if (walletCount >= maxChallengesPerWallet) {
      throw new HttpError(429, "Too many active challenges for this wallet");
    }

    const nonce = toHex(randBytes(16));
    const expiresAt = now + challengeTtlMs;
    const message = [
      `${new URL(allowedOrigin).host} wants you to sign in with your Ethereum account:`,
      checksumAddress,
      "",
      "Sign in to Ephirum. This does not authorize token transfers or spending.",
      "",
      `URI: ${allowedOrigin}`,
      "Version: 1",
      `Chain ID: ${SEPOLIA_CHAIN_ID}`,
      `Nonce: ${nonce}`,
      `Issued At: ${new Date(now).toISOString()}`,
      `Expiration Time: ${new Date(expiresAt).toISOString()}`,
    ].join("\n");

    challengesByMessage.set(message, {
      nonce,
      wallet,
      checksumAddress,
      message,
      expiresAt,
      used: false,
    });

    return { message };
  }

  function handlePostAuthenticate(body: Record<string, unknown>, ip: string): { session: string } {
    const now = nowMs();
    if (!ipAuthLimiter.allow(`auth:${ip}`, now)) {
      throw new HttpError(429, "Rate limit exceeded");
    }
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

    // Only accept exact server-issued one-use challenges; reject arbitrary signed strings and replays.
    const challenge = challengesByMessage.get(body.message);
    if (!challenge || challenge.used || challenge.wallet !== wallet || challenge.expiresAt <= now) {
      if (challenge && (challenge.used || challenge.expiresAt <= now)) {
        challengesByMessage.delete(body.message);
      }
      throw new HttpError(401, "Invalid, expired, or already used challenge");
    }

    let recovered: string;
    try {
      recovered = getAddress(verifyMessage(body.message, body.signature));
    } catch {
      // Never log signatures.
      throw new HttpError(401, "Invalid wallet signature");
    }

    if (recovered.toLowerCase() !== wallet) {
      throw new HttpError(401, "Signature does not match wallet address");
    }

    // Consume challenge immediately so it cannot be replayed.
    challenge.used = true;
    challengesByMessage.delete(body.message);

    pruneExpiredSessions();
    // Bound concurrent sessions per wallet (evict oldest if needed).
    const existingForWallet: AuthSession[] = [];
    for (const s of sessionsByToken.values()) {
      if (s.wallet === wallet) existingForWallet.push(s);
    }
    if (existingForWallet.length >= MAX_SESSIONS_PER_WALLET) {
      existingForWallet.sort((a, b) => a.createdAt - b.createdAt);
      for (let i = 0; i <= existingForWallet.length - MAX_SESSIONS_PER_WALLET; i++) {
        sessionsByToken.delete(existingForWallet[i].token);
      }
    }

    const token = toHex(randBytes(32)); // 256-bit cryptographic bearer token
    sessionsByToken.set(token, {
      token,
      wallet,
      checksumAddress,
      createdAt: now,
      expiresAt: now + sessionTtlMs,
    });

    return { session: token };
  }

  async function handlePostQueue(session: AuthSession, body: Record<string, unknown>): Promise<MatchState> {
    if (!playerMutationLimiter.allow(session.wallet, nowMs())) {
      throw new HttpError(429, "Rate limit exceeded");
    }
    const entryId = parseEntryId(body.entryId);
    const mapId = parseMapId(body.mapId);
    const name = parsePlayerName(body.name);
    const skin = parseSkin(body.skin);

    ensureWalletCanJoin(session.wallet, entryId);
    inFlightEntries.add(entryId);
    inFlightWallets.add(session.wallet);

    try {
      const verifiedEntry = await verifyEntryOnChain(entryId, session.wallet, minEntryDeadlineBufferMs);

      const now = nowMs();
      let targetRoom: MatchRoom | undefined;
      for (const candidate of rooms.values()) {
        if (
          candidate.mode === "play" &&
          candidate.phase === "waiting" &&
          !candidate.starting &&
          candidate.mapId === mapId &&
          candidate.humans.length < MATCH_SIZE
        ) {
          targetRoom = candidate;
          break;
        }
      }

      if (!targetRoom) {
        const roomId = generateRoomId();
        targetRoom = {
          id: roomId,
          mode: "play",
          mapId,
          createdAt: now,
          expiresAt: now + queueWaitMs,
          phase: "waiting",
          starting: false,
          humans: [],
          seats: [],
          bots: [],
        };
        rooms.set(roomId, targetRoom);
      }

      const human: RoomHuman = {
        wallet: session.wallet,
        checksumAddress: session.checksumAddress,
        entryId,
        name,
        skin,
        joinedAt: now,
        deadline: Number(verifiedEntry.deadline) * 1000,
        slot: -1,
      };
      targetRoom.humans.push(human);
      walletToRoomId.set(session.wallet, targetRoom.id);

      store.upsertEntry({
        entryId,
        wallet: session.wallet,
        roomId: targetRoom.id,
        mode: "play",
        mapId,
        status: "queued",
        createdAt: now,
        updatedAt: now,
      });

      if (targetRoom.humans.length === MATCH_SIZE) {
        await startRoom(targetRoom, false);
      }

      return buildStateForWallet(session.wallet);
    } finally {
      inFlightEntries.delete(entryId);
      inFlightWallets.delete(session.wallet);
    }
  }

  async function handlePostFriendsCreate(session: AuthSession, body: Record<string, unknown>): Promise<MatchState> {
    if (!playerMutationLimiter.allow(session.wallet, nowMs())) {
      throw new HttpError(429, "Rate limit exceeded");
    }
    const entryId = parseEntryId(body.entryId);
    const mapId = parseMapId(body.mapId);
    const name = parsePlayerName(body.name);
    const skin = parseSkin(body.skin);

    ensureWalletCanJoin(session.wallet, entryId);
    inFlightEntries.add(entryId);
    inFlightWallets.add(session.wallet);

    try {
      const verifiedEntry = await verifyEntryOnChain(entryId, session.wallet, minEntryDeadlineBufferMs);

      const now = nowMs();
      const roomId = generateRoomId();
      const code = generateInviteCode();
      const room: MatchRoom = {
        id: roomId,
        mode: "friends",
        code,
        mapId,
        createdAt: now,
        expiresAt: Number.POSITIVE_INFINITY,
        hostWallet: session.wallet,
        phase: "waiting",
        starting: false,
        humans: [
          {
            wallet: session.wallet,
            checksumAddress: session.checksumAddress,
            entryId,
            name,
            skin,
            joinedAt: now,
        deadline: Number(verifiedEntry.deadline) * 1000,
            slot: -1,
          },
        ],
        seats: [],
        bots: [],
      };

      rooms.set(roomId, room);
      inviteCodeToRoomId.set(code, roomId);
      walletToRoomId.set(session.wallet, roomId);

      store.upsertEntry({
        entryId,
        wallet: session.wallet,
        roomId,
        mode: "friends",
        mapId,
        status: "queued",
        createdAt: now,
        updatedAt: now,
      });

      return buildStateForWallet(session.wallet);
    } finally {
      inFlightEntries.delete(entryId);
      inFlightWallets.delete(session.wallet);
    }
  }

  async function handlePostFriendsJoin(session: AuthSession, body: Record<string, unknown>): Promise<MatchState> {
    if (!playerMutationLimiter.allow(session.wallet, nowMs())) {
      throw new HttpError(429, "Rate limit exceeded");
    }
    const entryId = parseEntryId(body.entryId);
    const name = parsePlayerName(body.name);
    const skin = parseSkin(body.skin);
    const code = parseInviteCode(body.code);

    ensureWalletCanJoin(session.wallet, entryId);

    // Pre-check room availability BEFORE verifying/consuming entry so invalid/full/running rooms never consume entryId.
    const checkRoom = (): MatchRoom => {
      const roomId = inviteCodeToRoomId.get(code);
      if (!roomId) {
        throw new HttpError(404, "Invite room not found or already started");
      }
      const room = rooms.get(roomId);
      if (!room || room.mode !== "friends") {
        throw new HttpError(404, "Invite room not found");
      }
      if (room.phase !== "waiting" || room.starting) {
        throw new HttpError(409, "Match has already started");
      }
      if (room.humans.length >= MATCH_SIZE) {
        throw new HttpError(409, "Invite room is full");
      }
      return room;
    };

    checkRoom();

    inFlightEntries.add(entryId);
    inFlightWallets.add(session.wallet);
    try {
      const verifiedEntry = await verifyEntryOnChain(entryId, session.wallet, minEntryDeadlineBufferMs);

      // Re-check room availability after async chain verification; still reject without consuming entryId!
      const room = checkRoom();
      const now = nowMs();

      room.humans.push({
        wallet: session.wallet,
        checksumAddress: session.checksumAddress,
        entryId,
        name,
        skin,
        joinedAt: now,
        deadline: Number(verifiedEntry.deadline) * 1000,
        slot: -1,
      });
      walletToRoomId.set(session.wallet, room.id);

      store.upsertEntry({
        entryId,
        wallet: session.wallet,
        roomId: room.id,
        mode: "friends",
        mapId: room.mapId,
        status: "queued",
        createdAt: now,
        updatedAt: now,
      });

      return buildStateForWallet(session.wallet);
    } finally {
      inFlightEntries.delete(entryId);
      inFlightWallets.delete(session.wallet);
    }
  }

  async function handlePostFriendsStart(session: AuthSession, body: Record<string, unknown>): Promise<MatchState> {
    if (!playerMutationLimiter.allow(session.wallet, nowMs())) {
      throw new HttpError(429, "Rate limit exceeded");
    }
    if (typeof body.fillBots !== "boolean") {
      throw new HttpError(400, "fillBots boolean is required");
    }

    const room = getActiveRoomForWallet(session.wallet);
    if (!room || room.mode !== "friends") {
      throw new HttpError(404, "Not in a Play with Friends room");
    }
    if (room.hostWallet !== session.wallet) {
      throw new HttpError(403, "Only the room host can start the match");
    }
    if (room.phase !== "waiting" || room.starting) {
      throw new HttpError(409, "Room is not in waiting state");
    }
    if (!body.fillBots && room.humans.length < MATCH_SIZE) {
      throw new HttpError(400, "All 6 human players are required when Fill with bots is disabled");
    }

    await startRoom(room, body.fillBots);
    return buildStateForWallet(session.wallet);
  }

  async function handlePostLeave(session: AuthSession): Promise<MatchState> {
    if (!playerMutationLimiter.allow(session.wallet, nowMs())) {
      throw new HttpError(429, "Rate limit exceeded");
    }
    if (inFlightWallets.has(session.wallet)) {
      throw new HttpError(409, "Wallet already has a room operation in progress");
    }

    const room = getActiveRoomForWallet(session.wallet);
    if (!room) {
      throw new HttpError(400, "Not currently in a queue");
    }
    if (room.phase === "playing" || room.starting) {
      throw new HttpError(409, "Cannot leave an active or starting match");
    }
    if (room.phase !== "waiting") {
      throw new HttpError(400, "Can only leave while queued");
    }

    const idx = room.humans.findIndex((h) => h.wallet === session.wallet);
    if (idx < 0) {
      throw new HttpError(400, "Not currently in a queue");
    }

    inFlightWallets.add(session.wallet);
    try {
      const [leaving] = room.humans.splice(idx, 1);
      walletToRoomId.delete(session.wallet);

      if (room.humans.length === 0) {
        detachRoomFromWaiting(room);
        rooms.delete(room.id);
      } else if (room.mode === "friends" && room.hostWallet === session.wallet) {
        // Transfer host to the next earliest waiting human.
        room.hostWallet = room.humans[0].wallet;
      }

      await cancelOrRecoverSingleEntry(leaving.entryId, "Player left queue before match start.");
      return buildStateForWallet(session.wallet);
    } finally {
      inFlightWallets.delete(session.wallet);
    }
  }

  function handlePostAction(session: AuthSession, body: Record<string, unknown>): { ok: boolean; error?: string } {
    const now = nowMs();
    if (!playerActionLimiter.allow(session.wallet, now)) {
      throw new HttpError(429, "Rate limit exceeded");
    }

    const room = getActiveRoomForWallet(session.wallet);
    if (!room || room.phase !== "playing" || !room.engine) {
      throw new HttpError(409, "Not in an active match");
    }

    const human = room.humans.find((h) => h.wallet === session.wallet);
    if (!human || human.slot < 0) {
      throw new HttpError(403, "No assigned slot in this match");
    }

    const action = body.action;
    const dir = body.dir;
    if (typeof action !== "number" || !Number.isInteger(action) || !ALLOWED_ACTIONS.has(action)) {
      throw new HttpError(400, "Invalid action; must be integer ACT_MOVE(0), ACT_SWORD(1), ACT_BOW(2), or ACT_POWER(3)");
    }
    if (typeof dir !== "number" || !Number.isInteger(dir) || dir < 0 || dir > 3) {
      throw new HttpError(400, "Invalid direction; must be integer 0..3");
    }

    // Never read any client-supplied slot or playerId; always execute on own server-assigned slot.
    const result = room.engine.act(human.slot, action, dir);
    checkRoomEnded(room);
    return result;
  }

  // ───────────── HTTP Plumbing ─────────────

  function applyCorsHeaders(req: IncomingMessage, res: ServerResponse): boolean {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Vary", "Origin");

    const origin = req.headers.origin;
    if (origin === undefined) {
      return true;
    }
    if (origin !== allowedOrigin) {
      return false;
    }
    res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
    res.setHeader("Access-Control-Max-Age", "600");
    return true;
  }

  function sendJson(res: ServerResponse, status: number, payload: unknown, extraHeaders?: Record<string, string>): void {
    if (res.writableEnded) return;
    if (extraHeaders) {
      for (const [k, v] of Object.entries(extraHeaders)) {
        res.setHeader(k, v);
      }
    }
    const body = JSON.stringify(payload);
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Length", Buffer.byteLength(body, "utf8"));
    res.end(body);
  }

  async function routeRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const corsOk = applyCorsHeaders(req, res);
    if (!corsOk) {
      sendJson(res, 403, { error: "Origin not allowed" });
      return;
    }

    const method = (req.method ?? "GET").toUpperCase();
    if (method === "OPTIONS") {
      res.statusCode = 204;
      res.end();
      return;
    }

    const ip = clientIp(req);
    if (!ipGeneralLimiter.allow(ip, nowMs())) {
      sendJson(res, 429, { error: "Rate limit exceeded" });
      return;
    }

    if (!started || closed) {
      sendJson(res, 503, { error: "Match service unavailable" });
      return;
    }

    let pathname: string;
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      pathname = url.pathname;
    } catch {
      sendJson(res, 400, { error: "Malformed request URL" });
      return;
    }

    if (!pathname.startsWith(`${API_PREFIX}/`)) {
      sendJson(res, 404, { error: "Not found" });
      return;
    }

    const subPath = pathname.slice(API_PREFIX.length);

    if (subPath === "/config") {
      if (method !== "GET") {
        sendJson(res, 405, { error: "Method not allowed" }, { Allow: "GET, OPTIONS" });
        return;
      }
      const config = await handleGetConfig();
      sendJson(res, 200, config);
      return;
    }

    if (subPath === "/challenge") {
      if (method !== "POST") {
        sendJson(res, 405, { error: "Method not allowed" }, { Allow: "POST, OPTIONS" });
        return;
      }
      const body = await readJsonBody(req);
      sendJson(res, 200, handlePostChallenge(body, ip));
      return;
    }

    if (subPath === "/authenticate") {
      if (method !== "POST") {
        sendJson(res, 405, { error: "Method not allowed" }, { Allow: "POST, OPTIONS" });
        return;
      }
      const body = await readJsonBody(req);
      sendJson(res, 200, handlePostAuthenticate(body, ip));
      return;
    }

    if (subPath === "/state") {
      if (method !== "GET") {
        sendJson(res, 405, { error: "Method not allowed" }, { Allow: "GET, OPTIONS" });
        return;
      }
      const session = authenticateRequest(req);
      sendJson(res, 200, buildStateForWallet(session.wallet));
      return;
    }

    if (subPath === "/queue") {
      if (method !== "POST") {
        sendJson(res, 405, { error: "Method not allowed" }, { Allow: "POST, OPTIONS" });
        return;
      }
      const session = authenticateRequest(req);
      const body = await readJsonBody(req);
      sendJson(res, 200, await handlePostQueue(session, body));
      return;
    }

    if (subPath === "/friends/create") {
      if (method !== "POST") {
        sendJson(res, 405, { error: "Method not allowed" }, { Allow: "POST, OPTIONS" });
        return;
      }
      const session = authenticateRequest(req);
      const body = await readJsonBody(req);
      sendJson(res, 200, await handlePostFriendsCreate(session, body));
      return;
    }

    if (subPath === "/friends/join") {
      if (method !== "POST") {
        sendJson(res, 405, { error: "Method not allowed" }, { Allow: "POST, OPTIONS" });
        return;
      }
      const session = authenticateRequest(req);
      const body = await readJsonBody(req);
      sendJson(res, 200, await handlePostFriendsJoin(session, body));
      return;
    }

    if (subPath === "/friends/start") {
      if (method !== "POST") {
        sendJson(res, 405, { error: "Method not allowed" }, { Allow: "POST, OPTIONS" });
        return;
      }
      const session = authenticateRequest(req);
      const body = await readJsonBody(req);
      sendJson(res, 200, await handlePostFriendsStart(session, body));
      return;
    }

    if (subPath === "/leave") {
      if (method !== "POST") {
        sendJson(res, 405, { error: "Method not allowed" }, { Allow: "POST, OPTIONS" });
        return;
      }
      const session = authenticateRequest(req);
      await readJsonBody(req);
      sendJson(res, 200, await handlePostLeave(session));
      return;
    }

    if (subPath === "/action") {
      if (method !== "POST") {
        sendJson(res, 405, { error: "Method not allowed" }, { Allow: "POST, OPTIONS" });
        return;
      }
      const session = authenticateRequest(req);
      const body = await readJsonBody(req);
      sendJson(res, 200, handlePostAction(session, body));
      return;
    }

    sendJson(res, 404, { error: "Not found" });
  }

  async function pump(): Promise<void> {
    if (!started || closed) return;
    const now = nowMs();

    // Refund waiting rooms before any member loses the settlement time buffer.
    for (const room of [...rooms.values()]) {
      if (room.phase === "waiting" && !room.starting && room.humans.some(h => h.deadline - now < startDeadlineBufferMs)) {
        room.starting = true; detachRoomFromWaiting(room);
        for (const human of room.humans) await cancelOrRecoverSingleEntry(human.entryId, "Waiting room expired; entry refund requested.");
        room.phase = "recovery"; room.starting = false;
        room.error = "The waiting room expired before start. Unstarted entries were refunded where possible; create a new room to play.";
      }
    }
    // 1. Start public rooms whose 30-second wait window has elapsed.
    for (const room of [...rooms.values()]) {
      if (room.mode === "play" && room.phase === "waiting" && !room.starting && now >= room.expiresAt) {
        await startRoom(room, true);
      }
    }

    // 2. Advance border/timers on all live rooms (independent of client polling).
    for (const room of [...rooms.values()]) {
      if (room.phase === "playing") {
        tickPlayingRoom(room);
      }
    }

    // 3. Retry pending/failed settlements durably.
    await processDueSettlements();

    // 4. Prune stale auth state and unreferenced old rooms.
    pruneExpiredChallenges();
    pruneExpiredSessions();
    pruneOldRooms();
  }

  return {
    async start(): Promise<EscrowIdentity> {
      if (closed) throw new Error("MatchService has already been closed");
      if (started && identity) return identity;

      let verified: EscrowIdentity;
      try { verified = await options.escrow.verifyBoot(); }
      catch (error) { store.close(); closed = true; throw error; }
      if (verified.chainId !== SEPOLIA_CHAIN_ID) {
        store.close(); closed = true;
        throw new Error(`MatchService only supports Sepolia (${SEPOLIA_CHAIN_ID}), got ${verified.chainId}`);
      }
      identity = verified;
      started = true;

      await recoverOnBoot();

      if (!manualTimers) {
        maintenanceTimer = setInterval(() => {
          void pump().catch(() => {
            /* Individual step errors are persisted on entry records; keep loop alive. */
          });
        }, 250);
      }

      return verified;
    },

    async close(): Promise<void> {
      closed = true;
      started = false;
      if (maintenanceTimer) {
        clearInterval(maintenanceTimer);
        maintenanceTimer = null;
      }
      for (const room of rooms.values()) {
        disposeRoomRuntime(room);
      }
      await settlementTail;
      store.close();
    },

    handleRequest(req: IncomingMessage, res: ServerResponse): void {
      void routeRequest(req, res).catch((err: unknown) => {
        if (err instanceof HttpError) {
          const isAction = (req.url ?? "").startsWith(`${API_PREFIX}/action`);
          sendJson(res, err.status, isAction ? { ok: false, error: err.message } : { error: err.message });
          return;
        }
        sendJson(res, 500, { error: "Internal server error" });
      });
    },

    pump,

    stepBots(): void {
      for (const room of rooms.values()) {
        if (room.phase !== "playing") continue;
        for (const bot of room.bots) {
          if (room.phase !== "playing") break;
          bot.step();
        }
      }
    },

    getVerifiedIdentity(): EscrowIdentity | null {
      return identity;
    },
  };
}
