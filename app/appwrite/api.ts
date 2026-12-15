import { withScheduledExecutions, scheduleMaintenance } from "./schedule.ts";
import { randomBytes } from "node:crypto";
import { SEPOLIA_CHAIN_ID, sanitizeErrorMessage } from "../server/escrow.ts";
import { ACT_BOW, ACT_MOVE, ACT_POWER, ACT_SWORD, SYSTEM_CLOCK } from "../src/game/practice-rules.ts";
import { MATCH_SIZE, QUEUE_WAIT_MS } from "../src/lib/match/rules.ts";
import { authenticateBearerHeader, authenticateChallenge, issueChallenge } from "./auth.ts";
import { Q, createAppwriteRestStore, createAppwriteWorkerDispatcher } from "./client.ts";
import {
  START_ENTRY_MIN_DEADLINE_MS,
  MAX_BODY_BYTES,
  MIN_ENTRY_DEADLINE_BUFFER_MS,
  extractAppwriteApiKey,
  loadAppwriteEnvConfig,
  makeActionId,
  makeEntryDocId,
  makeInviteCode,
  makeQueueLockId,
  makeRoomId,
  makeRoomLockId,
  makeWalletLockId,
  parseEntryId,
  parseInviteCode,
  parseMapId,
  parsePlayerName,
  parseSkin,
  readHeader,
  validateOrigin,
} from "./env.ts";
import { createAppwriteEthersEscrowAdapter } from "./escrow-lock.ts";
import { makeLockOwner, withLock } from "./locks.ts";
import {
  findLatestEntryForWallet,
  buildStateForWallet,
  cancelOrRecoverSingleEntry,
  expireWaitingRoomIfStale,
  findActiveEntryForWallet,
  getEntryById,
  getNowMs,
  getStartDeadlineBufferMs,
  makeLockRt,
  parseHumans,
  verifyEntryOnChain,
} from "./match-core.ts";
import {
  AppwriteHttpError,
  HttpError,
  type AppwriteContext,
  type AppwriteRequest,
  type AuthSession,
  type EscrowIdentity,
  type MatchConfigResponse,
  type MatchState,
  type RoomDoc,
  type RoomHuman,
  type RuntimeDependencies,
} from "./types.ts";

const API_PREFIX = "/api/match";
const ALLOWED_ACTIONS = new Set<number>([ACT_MOVE, ACT_SWORD, ACT_BOW, ACT_POWER]);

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
    while (firstValid < list.length && list[firstValid] <= cutoff) firstValid++;
    if (firstValid > 0) list.splice(0, firstValid);
    if (list.length >= this.maxEvents) {
      this.buckets.set(key, list);
      return false;
    }
    list.push(nowMs);
    this.buckets.set(key, list);
    if (this.buckets.size > 5_000) this.buckets.clear();
    return true;
  }
}

function getPathname(req: AppwriteRequest): string {
  const raw = req.path ?? req.url ?? "/";
  try {
    const parsed = new URL(raw, "http://localhost");
    return parsed.pathname;
  } catch {
    throw new HttpError(400, "Malformed request URL");
  }
}

function parseJsonBody(req: AppwriteRequest): Record<string, unknown> {
  const contentType = readHeader(req, "content-type");
  if (typeof contentType !== "string" || !contentType.toLowerCase().startsWith("application/json")) {
    throw new HttpError(415, "Content-Type must be application/json");
  }

  const rawText =
    typeof req.bodyText === "string"
      ? req.bodyText
      : typeof req.bodyRaw === "string"
        ? req.bodyRaw
        : typeof req.body === "string"
          ? req.body
          : undefined;

  if (rawText !== undefined) {
    if (Buffer.byteLength(rawText, "utf8") > MAX_BODY_BYTES) {
      throw new HttpError(413, `Request body exceeds ${MAX_BODY_BYTES} bytes`);
    }
    const trimmed = rawText.trim();
    if (!trimmed) {
      throw new HttpError(400, "JSON request body is required");
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new HttpError(400, "Malformed JSON body");
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new HttpError(400, "JSON body must be an object");
    }
    return parsed as Record<string, unknown>;
  }

  const preParsed = req.bodyJson ?? req.body;
  if (preParsed && typeof preParsed === "object" && !Array.isArray(preParsed)) {
    const serialized = JSON.stringify(preParsed);
    if (Buffer.byteLength(serialized, "utf8") > MAX_BODY_BYTES) {
      throw new HttpError(413, `Request body exceeds ${MAX_BODY_BYTES} bytes`);
    }
    return preParsed as Record<string, unknown>;
  }

  throw new HttpError(400, "JSON request body is required");
}

function clientIp(req: AppwriteRequest): string {
  const xff = readHeader(req, "x-forwarded-for");
  if (xff && xff.trim()) return xff.split(",")[0].trim();
  const realIp = readHeader(req, "x-real-ip");
  if (realIp && realIp.trim()) return realIp.trim();
  return "unknown";
}

function buildCorsHeaders(req: AppwriteRequest, allowedOrigin: string): { ok: boolean; headers: Record<string, string> } {
  const headers: Record<string, string> = {
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
    Vary: "Origin",
  };
  const origin = readHeader(req, "origin");
  if (origin === undefined) {
    return { ok: true, headers };
  }
  if (origin !== allowedOrigin) {
    return { ok: false, headers };
  }
  headers["Access-Control-Allow-Origin"] = allowedOrigin;
  headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
  headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type";
  headers["Access-Control-Max-Age"] = "600";
  return { ok: true, headers };
}

export interface ApiHandlerOptions {
  readonly ipGeneralPerSec?: number;
  readonly ipAuthPerMin?: number;
  readonly playerActionsPerSec?: number;
  readonly playerMutationsPerMin?: number;
}

export function createApiHandler(
  resolveDeps: (context: AppwriteContext) => Promise<RuntimeDependencies> | RuntimeDependencies,
  handlerOptions: ApiHandlerOptions = {},
): (context: AppwriteContext) => Promise<unknown> {
  const ipGeneralLimiter = new SlidingWindowLimiter(handlerOptions.ipGeneralPerSec ?? 250, 1_000);
  const ipAuthLimiter = new SlidingWindowLimiter(handlerOptions.ipAuthPerMin ?? 20, 60_000);
  const playerActionLimiter = new SlidingWindowLimiter(handlerOptions.playerActionsPerSec ?? 20, 1_000);
  const playerMutationLimiter = new SlidingWindowLimiter(handlerOptions.playerMutationsPerMin ?? 60, 60_000);

  // Warm-container read-only caches (verified contract identity & short-TTL reserve).
  // No mutable room/session/match state is ever kept in process memory.
  let cachedIdentity: { key: string; value: EscrowIdentity } | null = null;
  let cachedReserve: { key: string; value: bigint; fetchedAt: number } | null = null;

  async function ensureVerifiedIdentity(deps: RuntimeDependencies): Promise<EscrowIdentity> {
    const cacheKey = `${deps.env.escrowAddress}:${deps.env.tokenAddress}`;
    if (cachedIdentity && cachedIdentity.key === cacheKey) {
      return cachedIdentity.value;
    }
    let verified: EscrowIdentity;
    try {
      verified = await deps.escrow.verifyBoot();
    } catch (err) {
      throw new HttpError(503, `Match contract verification failed: ${sanitizeErrorMessage(err)}`);
    }
    if (verified.chainId !== SEPOLIA_CHAIN_ID) {
      throw new HttpError(503, `Match service only supports Sepolia (${SEPOLIA_CHAIN_ID})`);
    }
    if (
      verified.escrowAddress.toLowerCase() !== deps.env.escrowAddress.toLowerCase() ||
      verified.tokenAddress.toLowerCase() !== deps.env.tokenAddress.toLowerCase()
    ) {
      throw new HttpError(503, "Escrow or token binding mismatch");
    }
    cachedIdentity = { key: cacheKey, value: verified };
    return verified;
  }

  async function handleGetConfig(deps: RuntimeDependencies): Promise<MatchConfigResponse> {
    const identity = await ensureVerifiedIdentity(deps);
    const now = getNowMs(deps);
    const reserveCacheMs = deps.reserveCacheMs ?? 3_000;
    const cacheKey = `${deps.env.escrowAddress}:${deps.env.tokenAddress}`;

    if (!cachedReserve || cachedReserve.key !== cacheKey || now - cachedReserve.fetchedAt >= reserveCacheMs) {
      try {
        const value = await deps.escrow.availableReserve();
        cachedReserve = { key: cacheKey, value, fetchedAt: now };
      } catch (err) {
        if (!cachedReserve || cachedReserve.key !== cacheKey) {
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
      queueWaitMs: deps.queueWaitMs ?? QUEUE_WAIT_MS,
    };
  }

  async function ensureWalletAndEntryAvailable(deps: RuntimeDependencies, wallet: string, entryId: string): Promise<void> {
    const existingEntry = await getEntryById(deps.store, entryId);
    if (existingEntry) {
      throw new HttpError(409, "Entry ID has already been consumed");
    }
    const activeForWallet = await findActiveEntryForWallet(deps.store, wallet);
    if (activeForWallet) {
      throw new HttpError(409, "Wallet already has an active entry");
    }
  }

  async function handlePostQueue(
    deps: RuntimeDependencies,
    session: AuthSession,
    body: Record<string, unknown>,
  ): Promise<MatchState> {
    const now = getNowMs(deps);
    if (!playerMutationLimiter.allow(session.wallet, now)) {
      throw new HttpError(429, "Rate limit exceeded");
    }
    const entryId = parseEntryId(body.entryId);
    const mapId = parseMapId(body.mapId);
    const name = parsePlayerName(body.name);
    const skin = parseSkin(body.skin);

    const queueWaitMs = deps.queueWaitMs ?? QUEUE_WAIT_MS;
    const startBufferMs = getStartDeadlineBufferMs(deps);
    const minAdmissionBufferMs = Math.max(
      deps.minEntryDeadlineBufferMs ?? MIN_ENTRY_DEADLINE_BUFFER_MS,
      startBufferMs + queueWaitMs,
    );

    const rt = makeLockRt(deps);
    const walletOwner = makeLockOwner("jq", deps.randomBytesFn);

    let triggerRoomId: string | null = null;

    await withLock(deps.store, makeWalletLockId(session.wallet), walletOwner, "wallet", 20_000, 3_000, rt, async () => {
      await ensureWalletAndEntryAvailable(deps, session.wallet, entryId);

      const verifiedEntry = await verifyEntryOnChain(
        deps.escrow,
        entryId,
        session.wallet,
        minAdmissionBufferMs,
        getNowMs(deps),
      );
      const entryDeadlineMs = Number(verifiedEntry.deadline) * 1000;

      const queueOwner = makeLockOwner("qm", deps.randomBytesFn);
      await withLock(deps.store, makeQueueLockId(mapId), queueOwner, "queue", 15_000, 5_000, rt, async () => {
        const joinNow = getNowMs(deps);
        const candidates = await deps.store.listDocuments("rooms", [
          Q.equal("mode", "play"),
          Q.equal("phase", "waiting"),
          Q.equal("mapId", mapId),
          Q.orderAsc("createdAt"),
          Q.limit(10),
        ]);

        let targetRoom: RoomDoc | null = null;
        for (const cand of candidates) {
          if (cand.humanCount >= MATCH_SIZE) continue;
          if (cand.expiresAt > 0 && cand.expiresAt <= joinNow) continue;
          const fresh = await expireWaitingRoomIfStale(deps, cand);
          if (fresh.phase === "waiting" && fresh.humanCount < MATCH_SIZE) {
            targetRoom = fresh;
            break;
          }
        }

        const isNewRoom = !targetRoom;
        const roomId = targetRoom ? targetRoom.$id : makeRoomId(deps.randomBytesFn);
        const human: RoomHuman = {
          wallet: session.wallet,
          checksumAddress: session.checksumAddress,
          entryId,
          name,
          skin,
          joinedAt: joinNow,
          deadline: entryDeadlineMs,
          slot: -1,
        };

        // Persist unique consumed entry document BEFORE mutating room or dispatching worker.
        const entryDocId = makeEntryDocId(entryId);
        try {
          await deps.store.createDocument("entries", entryDocId, {
            entryId,
            wallet: session.wallet,
            roomId,
            mode: "play",
            mapId,
            status: "queued",
            slot: -1,
            deadline: entryDeadlineMs,
            startTxHash: null,
            cancelTxHash: null,
            recoveryReason: null,
            resultJson: null,
            settlementStatus: "none",
            nextRetryAt: 0,
            createdAt: joinNow,
            updatedAt: joinNow,
          });
        } catch (err) {
          if (err instanceof AppwriteHttpError && err.status === 409) {
            throw new HttpError(409, "Entry ID has already been consumed");
          }
          throw err;
        }

        try {
          if (isNewRoom) {
            await deps.store.createDocument("rooms", roomId, {
              mode: "play",
              code: "",
              mapId,
              phase: "waiting",
              hostWallet: "",
              fillBots: true,
              humanCount: 1,
              humansJson: JSON.stringify([human]),
              seatsJson: "[]",
              worldJson: null,
              workerOwner: "",
              workerHeartbeatAt: joinNow,
              createdAt: joinNow,
              expiresAt: joinNow + queueWaitMs,
              startedAt: 0,
              finishedAt: 0,
              updatedAt: joinNow,
              error: null,
            });
            triggerRoomId = roomId;
          } else {
            const roomLockOwner = makeLockOwner("rq", deps.randomBytesFn);
            await withLock(deps.store, makeRoomLockId(roomId), roomLockOwner, "room", 15_000, 3_000, rt, async () => {
              const freshRoom = await deps.store.getDocument("rooms", roomId);
              if (!freshRoom || freshRoom.phase !== "waiting" || freshRoom.humanCount >= MATCH_SIZE) {
                throw new HttpError(409, "Match room filled concurrently; please retry");
              }
              const humans = parseHumans(freshRoom);
              if (humans.some((h) => h.wallet === session.wallet)) {
                throw new HttpError(409, "Wallet is already in this room");
              }
              humans.push(human);
              await deps.store.updateDocument("rooms", roomId, {
                humanCount: humans.length,
                humansJson: JSON.stringify(humans),
                updatedAt: getNowMs(deps),
              });
              if (humans.length === MATCH_SIZE) {
                triggerRoomId = roomId;
              }
            });
          }
        } catch (err) {
          // Roll back queued entry doc because no chain write occurred and room join failed.
          await deps.store.deleteDocument("entries", entryDocId).catch(() => undefined);
          throw err;
        }
      });
    });

    if (triggerRoomId && deps.dispatcher) {
      await deps.dispatcher.dispatch({ action: "run_room", roomId: triggerRoomId }).catch(() => undefined);
    }

    return buildStateForWallet(deps, session.wallet);
  }

  async function handlePostFriendsCreate(
    deps: RuntimeDependencies,
    session: AuthSession,
    body: Record<string, unknown>,
  ): Promise<MatchState> {
    const now = getNowMs(deps);
    if (!playerMutationLimiter.allow(session.wallet, now)) {
      throw new HttpError(429, "Rate limit exceeded");
    }
    const entryId = parseEntryId(body.entryId);
    const mapId = parseMapId(body.mapId);
    const name = parsePlayerName(body.name);
    const skin = parseSkin(body.skin);

    const queueWaitMs = deps.queueWaitMs ?? QUEUE_WAIT_MS;
    const startBufferMs = getStartDeadlineBufferMs(deps);
    const minAdmissionBufferMs = Math.max(
      deps.minEntryDeadlineBufferMs ?? MIN_ENTRY_DEADLINE_BUFFER_MS,
      startBufferMs + queueWaitMs,
    );

    const rt = makeLockRt(deps);
    const walletOwner = makeLockOwner("fc", deps.randomBytesFn);

    await withLock(deps.store, makeWalletLockId(session.wallet), walletOwner, "wallet", 20_000, 3_000, rt, async () => {
      await ensureWalletAndEntryAvailable(deps, session.wallet, entryId);

      const verifiedEntry = await verifyEntryOnChain(
        deps.escrow,
        entryId,
        session.wallet,
        minAdmissionBufferMs,
        getNowMs(deps),
      );
      const entryDeadlineMs = Number(verifiedEntry.deadline) * 1000;

      // Allocate a unique invite code not used by any waiting room.
      let code = "";
      for (let attempt = 0; attempt < 16; attempt++) {
        const candidate = makeInviteCode(deps.randomBytesFn);
        const matches = await deps.store.listDocuments("rooms", [
          Q.equal("code", candidate),
          Q.equal("phase", "waiting"),
          Q.limit(1),
        ]);
        if (matches.length === 0) {
          code = candidate;
          break;
        }
      }
      if (!code) {
        throw new HttpError(500, "Failed to allocate unique invite code");
      }

      const createNow = getNowMs(deps);
      const roomId = makeRoomId(deps.randomBytesFn);
      const entryDocId = makeEntryDocId(entryId);
      const human: RoomHuman = {
        wallet: session.wallet,
        checksumAddress: session.checksumAddress,
        entryId,
        name,
        skin,
        joinedAt: createNow,
        deadline: entryDeadlineMs,
        slot: -1,
      };

      try {
        await deps.store.createDocument("entries", entryDocId, {
          entryId,
          wallet: session.wallet,
          roomId,
          mode: "friends",
          mapId,
          status: "queued",
          slot: -1,
          deadline: entryDeadlineMs,
          startTxHash: null,
          cancelTxHash: null,
          recoveryReason: null,
          resultJson: null,
          settlementStatus: "none",
          nextRetryAt: 0,
          createdAt: createNow,
          updatedAt: createNow,
        });
      } catch (err) {
        if (err instanceof AppwriteHttpError && err.status === 409) {
          throw new HttpError(409, "Entry ID has already been consumed");
        }
        throw err;
      }

      try {
        await deps.store.createDocument("rooms", roomId, {
          mode: "friends",
          code,
          mapId,
          phase: "waiting",
          hostWallet: session.wallet,
          fillBots: true,
          humanCount: 1,
          humansJson: JSON.stringify([human]),
          seatsJson: "[]",
          worldJson: null,
          workerOwner: "",
          workerHeartbeatAt: createNow,
          createdAt: createNow,
          expiresAt: 0,
          startedAt: 0,
          finishedAt: 0,
          updatedAt: createNow,
          error: null,
        });
      } catch (err) {
        await deps.store.deleteDocument("entries", entryDocId).catch(() => undefined);
        throw err;
      }
    });

    // Friends room NEVER triggers worker on create; only host /friends/start triggers worker.
    const roomState = await buildStateForWallet(deps, session.wallet);
    const ownEntry = await findLatestEntryForWallet(deps.store, session.wallet);
    if (ownEntry) await scheduleMaintenance(deps, ownEntry.deadline - START_ENTRY_MIN_DEADLINE_MS + 2_000).catch(() => undefined);
    return roomState;
  }

  async function handlePostFriendsJoin(
    deps: RuntimeDependencies,
    session: AuthSession,
    body: Record<string, unknown>,
  ): Promise<MatchState> {
    const now = getNowMs(deps);
    if (!playerMutationLimiter.allow(session.wallet, now)) {
      throw new HttpError(429, "Rate limit exceeded");
    }
    const entryId = parseEntryId(body.entryId);
    const name = parsePlayerName(body.name);
    const skin = parseSkin(body.skin);
    const code = parseInviteCode(body.code);

    const queueWaitMs = deps.queueWaitMs ?? QUEUE_WAIT_MS;
    const startBufferMs = getStartDeadlineBufferMs(deps);
    const minAdmissionBufferMs = Math.max(
      deps.minEntryDeadlineBufferMs ?? MIN_ENTRY_DEADLINE_BUFFER_MS,
      startBufferMs + queueWaitMs,
    );

    const rt = makeLockRt(deps);
    const walletOwner = makeLockOwner("fj", deps.randomBytesFn);

    await withLock(deps.store, makeWalletLockId(session.wallet), walletOwner, "wallet", 20_000, 3_000, rt, async () => {
      await ensureWalletAndEntryAvailable(deps, session.wallet, entryId);

      // Pre-check room existence & capacity BEFORE verifying or consuming entryId.
      const findRoom = async (): Promise<RoomDoc> => {
        const matches = await deps.store.listDocuments("rooms", [
          Q.equal("code", code),
          Q.equal("phase", "waiting"),
          Q.limit(1),
        ]);
        const found = matches[0];
        if (!found || found.mode !== "friends") {
          throw new HttpError(404, "Invite room not found or already started");
        }
        if (found.phase !== "waiting") {
          throw new HttpError(409, "Match has already started");
        }
        if (found.humanCount >= MATCH_SIZE) {
          throw new HttpError(409, "Invite room is full");
        }
        return found;
      };

      const precheckedRoom = await findRoom();

      const verifiedEntry = await verifyEntryOnChain(
        deps.escrow,
        entryId,
        session.wallet,
        minAdmissionBufferMs,
        getNowMs(deps),
      );
      const entryDeadlineMs = Number(verifiedEntry.deadline) * 1000;

      const roomOwner = makeLockOwner("rfj", deps.randomBytesFn);
      await withLock(deps.store, makeRoomLockId(precheckedRoom.$id), roomOwner, "room", 15_000, 3_000, rt, async () => {
        const fresh = await deps.store.getDocument("rooms", precheckedRoom.$id);
        if (!fresh || fresh.mode !== "friends" || fresh.code !== code) {
          throw new HttpError(404, "Invite room not found or already started");
        }
        if (fresh.phase !== "waiting") {
          throw new HttpError(409, "Match has already started");
        }
        const humans = parseHumans(fresh);
        if (humans.length >= MATCH_SIZE) {
          throw new HttpError(409, "Invite room is full");
        }
        if (humans.some((h) => h.wallet === session.wallet)) {
          throw new HttpError(409, "Wallet is already in this room");
        }

        const joinNow = getNowMs(deps);
        const entryDocId = makeEntryDocId(entryId);
        try {
          await deps.store.createDocument("entries", entryDocId, {
            entryId,
            wallet: session.wallet,
            roomId: fresh.$id,
            mode: "friends",
            mapId: fresh.mapId,
            status: "queued",
            slot: -1,
            deadline: entryDeadlineMs,
            startTxHash: null,
            cancelTxHash: null,
            recoveryReason: null,
            resultJson: null,
            settlementStatus: "none",
            nextRetryAt: 0,
            createdAt: joinNow,
            updatedAt: joinNow,
          });
        } catch (err) {
          if (err instanceof AppwriteHttpError && err.status === 409) {
            throw new HttpError(409, "Entry ID has already been consumed");
          }
          throw err;
        }

        try {
          humans.push({
            wallet: session.wallet,
            checksumAddress: session.checksumAddress,
            entryId,
            name,
            skin,
            joinedAt: joinNow,
            deadline: entryDeadlineMs,
            slot: -1,
          });
          await deps.store.updateDocument("rooms", fresh.$id, {
            humanCount: humans.length,
            humansJson: JSON.stringify(humans),
            updatedAt: joinNow,
          });
        } catch (err) {
          await deps.store.deleteDocument("entries", entryDocId).catch(() => undefined);
          throw err;
        }
      });
    });

    // Friends join NEVER triggers worker; only host /friends/start triggers worker.
    return buildStateForWallet(deps, session.wallet);
  }

  async function handlePostFriendsStart(
    deps: RuntimeDependencies,
    session: AuthSession,
    body: Record<string, unknown>,
  ): Promise<MatchState> {
    const now = getNowMs(deps);
    if (!playerMutationLimiter.allow(session.wallet, now)) {
      throw new HttpError(429, "Rate limit exceeded");
    }
    if (typeof body.fillBots !== "boolean") {
      throw new HttpError(400, "fillBots boolean is required");
    }
    const fillBots = body.fillBots;

    const active = await findActiveEntryForWallet(deps.store, session.wallet);
    if (!active || active.mode !== "friends") {
      throw new HttpError(404, "Not in a Play with Friends room");
    }

    const rt = makeLockRt(deps);
    const roomOwner = makeLockOwner("fs", deps.randomBytesFn);
    let roomIdToRun: string | null = null;
    let previousCode = "";

    await withLock(deps.store, makeRoomLockId(active.roomId), roomOwner, "room", 20_000, 3_000, rt, async () => {
      const room = await deps.store.getDocument("rooms", active.roomId);
      if (!room || room.mode !== "friends") {
        throw new HttpError(404, "Not in a Play with Friends room");
      }
      if (room.hostWallet !== session.wallet) {
        throw new HttpError(403, "Only the room host can start the match");
      }
      if (room.phase !== "waiting") {
        throw new HttpError(409, "Room is not in waiting state");
      }
      const humans = parseHumans(room);
      if (!fillBots && humans.length < MATCH_SIZE) {
        throw new HttpError(400, "All 6 human players are required when Fill with bots is disabled");
      }

      previousCode = room.code ?? "";
      const startNow = getNowMs(deps);
      await deps.store.updateDocument("rooms", room.$id, {
        phase: "starting",
        fillBots,
        code: "",
        workerHeartbeatAt: startNow,
        updatedAt: startNow,
      });
      roomIdToRun = room.$id;
    });

    if (roomIdToRun && deps.dispatcher) {
      try {
        await deps.dispatcher.dispatch({ action: "run_room", roomId: roomIdToRun });
      } catch (err) {
        // Restore waiting state if worker dispatch failed before any worker claimed it.
        await withLock(deps.store, makeRoomLockId(roomIdToRun), makeLockOwner("fsr", deps.randomBytesFn), "room", 10_000, 2_000, rt, async () => {
          const fresh = await deps.store.getDocument("rooms", roomIdToRun!);
          if (fresh && fresh.phase === "starting" && !fresh.workerOwner) {
            await deps.store.updateDocument("rooms", roomIdToRun!, {
              phase: "waiting",
              code: previousCode,
              updatedAt: getNowMs(deps),
            });
          }
        }).catch(() => undefined);
        throw new HttpError(503, `Failed to start match worker: ${sanitizeErrorMessage(err)}`);
      }
    }

    return buildStateForWallet(deps, session.wallet);
  }

  async function handlePostLeave(deps: RuntimeDependencies, session: AuthSession): Promise<MatchState> {
    const now = getNowMs(deps);
    if (!playerMutationLimiter.allow(session.wallet, now)) {
      throw new HttpError(429, "Rate limit exceeded");
    }

    const rt = makeLockRt(deps);
    const walletOwner = makeLockOwner("lv", deps.randomBytesFn);
    let leavingEntryId: string | null = null;

    await withLock(deps.store, makeWalletLockId(session.wallet), walletOwner, "wallet", 30_000, 3_000, rt, async () => {
      const active = await findActiveEntryForWallet(deps.store, session.wallet);
      if (!active) {
        throw new HttpError(400, "Not currently in a queue");
      }
      if (active.status !== "queued") {
        throw new HttpError(409, "Cannot leave an active or starting match");
      }

      const roomOwner = makeLockOwner("rlv", deps.randomBytesFn);
      await withLock(deps.store, makeRoomLockId(active.roomId), roomOwner, "room", 20_000, 3_000, rt, async () => {
        const room = await deps.store.getDocument("rooms", active.roomId);
        if (!room) {
          throw new HttpError(400, "Not currently in a queue");
        }
        if (room.phase === "playing" || room.phase === "starting") {
          throw new HttpError(409, "Cannot leave an active or starting match");
        }
        if (room.phase !== "waiting") {
          throw new HttpError(400, "Can only leave while queued");
        }
        const humans = parseHumans(room);
        const idx = humans.findIndex((h) => h.wallet === session.wallet);
        if (idx < 0) {
          throw new HttpError(400, "Not currently in a queue");
        }

        const [leaving] = humans.splice(idx, 1);
        leavingEntryId = leaving.entryId;

        const leaveNow = getNowMs(deps);
        if (humans.length === 0) {
          await deps.store.updateDocument("rooms", room.$id, {
            phase: "closed",
            code: "",
            humanCount: 0,
            humansJson: "[]",
            updatedAt: leaveNow,
          });
        } else {
          const nextHost =
            room.mode === "friends" && room.hostWallet === session.wallet
              ? humans[0].wallet
              : room.hostWallet ?? "";
          await deps.store.updateDocument("rooms", room.$id, {
            hostWallet: nextHost,
            humanCount: humans.length,
            humansJson: JSON.stringify(humans),
            updatedAt: leaveNow,
          });
        }
      });

      if (leavingEntryId) {
        await cancelOrRecoverSingleEntry(deps, leavingEntryId, "Player left queue before match start.");
      }
    });

    return buildStateForWallet(deps, session.wallet);
  }

  async function handlePostAction(
    deps: RuntimeDependencies,
    session: AuthSession,
    body: Record<string, unknown>,
  ): Promise<{ ok: boolean; error?: string }> {
    const now = getNowMs(deps);
    if (!playerActionLimiter.allow(session.wallet, now)) {
      throw new HttpError(429, "Rate limit exceeded");
    }

    const action = body.action;
    const dir = body.dir;
    if (typeof action !== "number" || !Number.isInteger(action) || !ALLOWED_ACTIONS.has(action)) {
      throw new HttpError(400, "Invalid action; must be integer ACT_MOVE(0), ACT_SWORD(1), ACT_BOW(2), or ACT_POWER(3)");
    }
    if (typeof dir !== "number" || !Number.isInteger(dir) || dir < 0 || dir > 3) {
      throw new HttpError(400, "Invalid direction; must be integer 0..3");
    }

    const active = await findActiveEntryForWallet(deps.store, session.wallet);
    if (!active || active.status !== "started" || active.slot < 0) {
      throw new HttpError(409, "Not in an active match");
    }

    const room = await deps.store.getDocument("rooms", active.roomId);
    if (!room || room.phase !== "playing") {
      throw new HttpError(409, "Not in an active match");
    }

    // Never accept any client-supplied slot or playerId; always use authoritative server-assigned slot.
    const seqRand = deps.randomBytesFn ? deps.randomBytesFn(2) : new Uint8Array(randomBytes(2));
    const tieBits = ((seqRand[0] << 8) | seqRand[1]) & 0x3ff;
    const seq = now * 1024 + tieBits;

    await deps.store.createDocument("actions", makeActionId(now, deps.randomBytesFn), {
      roomId: room.$id,
      wallet: session.wallet,
      slot: active.slot,
      action,
      dir,
      seq,
      processed: false,
      createdAt: now,
    });

    return { ok: true };
  }

  return async function handleApiRequest(context: AppwriteContext): Promise<unknown> {
    let corsHeaders: Record<string, string> = {
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
      Vary: "Origin",
    };
    let isActionRoute = false;

    try {
      const deps = await resolveDeps(context);
      const allowedOrigin = validateOrigin(deps.env.allowedOrigin);
      const cors = buildCorsHeaders(context.req, allowedOrigin);
      corsHeaders = cors.headers;

      if (!cors.ok) {
        return context.res.json({ error: "Origin not allowed" }, 403, corsHeaders);
      }

      const method = (context.req.method ?? "GET").toUpperCase();
      if (method === "OPTIONS") {
        return context.res.text("", 204, corsHeaders);
      }

      const now = getNowMs(deps);
      const ip = clientIp(context.req);
      if (!ipGeneralLimiter.allow(ip, now)) {
        return context.res.json({ error: "Rate limit exceeded" }, 429, corsHeaders);
      }

      const pathname = getPathname(context.req);
      if (!pathname.startsWith(`${API_PREFIX}/`)) {
        return context.res.json({ error: "Not found" }, 404, corsHeaders);
      }
      const subPath = pathname.slice(API_PREFIX.length);
      isActionRoute = subPath === "/action";

      if (subPath === "/config") {
        if (method !== "GET") {
          return context.res.json({ error: "Method not allowed" }, 405, { ...corsHeaders, Allow: "GET, OPTIONS" });
        }
        return context.res.json(await handleGetConfig(deps), 200, corsHeaders);
      }

      if (subPath === "/challenge") {
        if (method !== "POST") {
          return context.res.json({ error: "Method not allowed" }, 405, { ...corsHeaders, Allow: "POST, OPTIONS" });
        }
        if (!ipAuthLimiter.allow(`challenge:${ip}`, now)) {
          return context.res.json({ error: "Rate limit exceeded" }, 429, corsHeaders);
        }
        const body = parseJsonBody(context.req);
        const result = await issueChallenge(body.address, {
          store: deps.store,
          allowedOrigin,
          sessionSecret: deps.env.sessionSecret,
          nowMs: () => getNowMs(deps),
          challengeTtlMs: deps.challengeTtlMs,
          sessionTtlMs: deps.sessionTtlMs,
          randomBytesFn: deps.randomBytesFn,
        });
        return context.res.json(result, 200, corsHeaders);
      }

      if (subPath === "/authenticate") {
        if (method !== "POST") {
          return context.res.json({ error: "Method not allowed" }, 405, { ...corsHeaders, Allow: "POST, OPTIONS" });
        }
        if (!ipAuthLimiter.allow(`auth:${ip}`, now)) {
          return context.res.json({ error: "Rate limit exceeded" }, 429, corsHeaders);
        }
        const body = parseJsonBody(context.req);
        const result = await authenticateChallenge(body, {
          store: deps.store,
          allowedOrigin,
          sessionSecret: deps.env.sessionSecret,
          nowMs: () => getNowMs(deps),
          challengeTtlMs: deps.challengeTtlMs,
          sessionTtlMs: deps.sessionTtlMs,
          randomBytesFn: deps.randomBytesFn,
        });
        return context.res.json(result, 200, corsHeaders);
      }

      // All remaining endpoints require a valid signed Bearer session token.
      const session = authenticateBearerHeader(
        readHeader(context.req, "authorization"),
        deps.env.sessionSecret,
        allowedOrigin,
        now,
      );

      if (subPath === "/state") {
        if (method !== "GET") {
          return context.res.json({ error: "Method not allowed" }, 405, { ...corsHeaders, Allow: "GET, OPTIONS" });
        }
        return context.res.json(await buildStateForWallet(deps, session.wallet), 200, corsHeaders);
      }

      if (subPath === "/queue") {
        if (method !== "POST") {
          return context.res.json({ error: "Method not allowed" }, 405, { ...corsHeaders, Allow: "POST, OPTIONS" });
        }
        await ensureVerifiedIdentity(deps);
        const body = parseJsonBody(context.req);
        return context.res.json(await handlePostQueue(deps, session, body), 200, corsHeaders);
      }

      if (subPath === "/friends/create") {
        if (method !== "POST") {
          return context.res.json({ error: "Method not allowed" }, 405, { ...corsHeaders, Allow: "POST, OPTIONS" });
        }
        await ensureVerifiedIdentity(deps);
        const body = parseJsonBody(context.req);
        return context.res.json(await handlePostFriendsCreate(deps, session, body), 200, corsHeaders);
      }

      if (subPath === "/friends/join") {
        if (method !== "POST") {
          return context.res.json({ error: "Method not allowed" }, 405, { ...corsHeaders, Allow: "POST, OPTIONS" });
        }
        await ensureVerifiedIdentity(deps);
        const body = parseJsonBody(context.req);
        return context.res.json(await handlePostFriendsJoin(deps, session, body), 200, corsHeaders);
      }

      if (subPath === "/friends/start") {
        if (method !== "POST") {
          return context.res.json({ error: "Method not allowed" }, 405, { ...corsHeaders, Allow: "POST, OPTIONS" });
        }
        await ensureVerifiedIdentity(deps);
        const body = parseJsonBody(context.req);
        return context.res.json(await handlePostFriendsStart(deps, session, body), 200, corsHeaders);
      }

      if (subPath === "/leave") {
        if (method !== "POST") {
          return context.res.json({ error: "Method not allowed" }, 405, { ...corsHeaders, Allow: "POST, OPTIONS" });
        }
        await ensureVerifiedIdentity(deps);
        parseJsonBody(context.req);
        return context.res.json(await handlePostLeave(deps, session), 200, corsHeaders);
      }

      if (subPath === "/action") {
        if (method !== "POST") {
          return context.res.json({ ok: false, error: "Method not allowed" }, 405, { ...corsHeaders, Allow: "POST, OPTIONS" });
        }
        const body = parseJsonBody(context.req);
        return context.res.json(await handlePostAction(deps, session, body), 200, corsHeaders);
      }

      return context.res.json({ error: "Not found" }, 404, corsHeaders);
    } catch (err) {
      if (err instanceof HttpError) {
        return context.res.json(
          isActionRoute ? { ok: false, error: err.message } : { error: err.message },
          err.status,
          corsHeaders,
        );
      }
      const safeMsg = sanitizeErrorMessage(err);
      context.error?.(`[ephirum-api] Unhandled error: ${safeMsg}`);
      return context.res.json(
        isActionRoute ? { ok: false, error: "Internal server error" } : { error: "Internal server error" },
        500,
        corsHeaders,
      );
    }
  };
}

const defaultApiHandler = createApiHandler((context) => {
  const env = loadAppwriteEnvConfig(process.env);
  const apiKey = extractAppwriteApiKey(context.req);
  const store = createAppwriteRestStore({
    endpoint: env.appwriteEndpoint,
    projectId: env.appwriteProjectId,
    apiKey,
    databaseId: env.databaseId,
  });
  const dispatcher = createAppwriteWorkerDispatcher({
    endpoint: env.appwriteEndpoint,
    projectId: env.appwriteProjectId,
    apiKey,
    workerFunctionId: env.workerFunctionId,
  });
  const escrow = createAppwriteEthersEscrowAdapter(
    {
      rpcUrl: env.rpcUrl,
      escrowAddress: env.escrowAddress,
      authorityPrivateKey: env.authorityPrivateKey,
      expectedTokenAddress: env.tokenAddress,
    },
    {
      store,
      rt: { nowMs: () => SYSTEM_CLOCK.nowMs() },
    },
  );
  return withScheduledExecutions({ store, dispatcher, escrow, env, clock: SYSTEM_CLOCK }, env, apiKey);
});

export async function api(context: AppwriteContext): Promise<unknown> {
  return defaultApiHandler(context);
}

export default api;
