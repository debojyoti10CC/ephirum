import { withScheduledExecutions, scheduleMaintenance } from "./schedule.ts";
import { randomBytes } from "node:crypto";
import { SEPOLIA_CHAIN_ID, sanitizeErrorMessage } from "../server/escrow.ts";
import { BOT_NAMES, PracticeBot } from "../src/game/bot.ts";
import {
  OfflineArenaEngine,
  STATUS_ENDED,
  SYSTEM_CLOCK,
  isAlive,
  type MatchClock,
} from "../src/game/practice-rules.ts";
import { MATCH_SIZE, placement } from "../src/lib/match/rules.ts";
import { Q, createAppwriteRestStore } from "./client.ts";
import {
  MAX_MATCH_DURATION_MS,
  WORKER_LEASE_TTL_MS,
  extractAppwriteApiKey,
  loadAppwriteEnvConfig,
  makeEntryDocId,
  makeRoomLockId,
  makeSnapshotDocId,
  makeWorkerLockId,
} from "./env.ts";
import { createAppwriteEthersEscrowAdapter } from "./escrow-lock.ts";
import {
  acquireLock,
  makeLockOwner,
  releaseLock,
  renewLock,
  withLock,
  type LeaseHandle,
} from "./locks.ts";
import {
  recoverCrashedRoomIfDead,
  expireWaitingRoomIfStale,
  cancelOrRecoverSingleEntry,
  getNowMs,
  getStartDeadlineBufferMs,
  makeLockRt,
  parseHumans,
  resolveAmbiguousStartFailure,
  settleEntryOnce,
  verifyEntryOnChain,
} from "./match-core.ts";
import {
  type AppwriteContext,
  type AppwriteRequest,
  type PersistedSettlementResult,
  type RoomDoc,
  type RoomHuman,
  type RoomSeat,
  type RuntimeDependencies,
  type WorkerPayload,
} from "./types.ts";

const DEFAULT_SLEEP = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const MAX_ACTIONS_PER_WALLET_PER_TICK = 4;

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

function parseWorkerPayload(req: AppwriteRequest): WorkerPayload {
  const raw =
    typeof req.bodyText === "string"
      ? req.bodyText
      : typeof req.bodyRaw === "string"
        ? req.bodyRaw
        : typeof req.body === "string"
          ? req.body
          : undefined;

  let obj: unknown;
  if (raw !== undefined && raw.trim()) {
    try {
      obj = JSON.parse(raw);
    } catch {
      throw new Error("Invalid worker JSON payload");
    }
  } else {
    obj = req.bodyJson ?? req.body;
  }

  if ((obj === undefined || obj === null || obj === "") && (!raw || !raw.trim())) return { action: "retry_settlements" };
  if (obj && typeof obj === "object" && !Array.isArray(obj) && Object.keys(obj).length === 0) return { action: "retry_settlements" };
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    throw new Error("Worker payload must be a JSON object");
  }
  const rec = obj as Record<string, unknown>;
  if (rec.action === "run_room" && typeof rec.roomId === "string" && /^r_[0-9a-f]{24}$/.test(rec.roomId)) {
    return { action: "run_room", roomId: rec.roomId };
  }
  if (rec.action === "retry_settlements") {
    const roomId = typeof rec.roomId === "string" && /^r_[0-9a-f]{24}$/.test(rec.roomId) ? rec.roomId : undefined;
    return { action: "retry_settlements", roomId };
  }
  throw new Error("Unsupported worker payload action");
}

export interface WorkerRunResult {
  readonly ok: boolean;
  readonly action: string;
  readonly roomId?: string;
  readonly status: string;
  readonly settledCount?: number;
  readonly error?: string;
}

export function createWorkerHandler(
  resolveDeps: (context: AppwriteContext) => Promise<RuntimeDependencies> | RuntimeDependencies,
): (context: AppwriteContext) => Promise<unknown> {
  async function verifyWorkerBoot(deps: RuntimeDependencies): Promise<void> {
    const verified = await deps.escrow.verifyBoot();
    if (verified.chainId !== SEPOLIA_CHAIN_ID) {
      throw new Error(`Worker only supports Sepolia (${SEPOLIA_CHAIN_ID}), got ${verified.chainId}`);
    }
    if (
      verified.escrowAddress.toLowerCase() !== deps.env.escrowAddress.toLowerCase() ||
      verified.tokenAddress.toLowerCase() !== deps.env.tokenAddress.toLowerCase()
    ) {
      throw new Error("Worker escrow/token address mismatch");
    }
  }

  async function retryDueSettlements(deps: RuntimeDependencies, roomId?: string): Promise<number> {
    const now = getNowMs(deps);
    if (!roomId) {
      const cancelling = await deps.store.listDocuments("entries", [Q.equal("status", "cancelling"), Q.limit(25)]);
      for (const entry of cancelling) await cancelOrRecoverSingleEntry(deps, entry.entryId, "Queued entry refund requested.");
      const waiting = await deps.store.listDocuments("rooms", [Q.equal("phase", "waiting"), Q.limit(25)]);
      for (const room of waiting) await expireWaitingRoomIfStale(deps, room);
      const active = await deps.store.listDocuments("rooms", [Q.equal("phase", ["starting", "playing"]), Q.limit(25)]);
      for (const room of active) await recoverCrashedRoomIfDead(deps, room);
    }
    const queries = [
      Q.equal("status", "finished"),
      Q.equal("settlementStatus", ["pending", "failed"]),
      Q.limit(25),
    ];
    if (roomId) {
      queries.unshift(Q.equal("roomId", roomId));
    }
    const candidates = await deps.store.listDocuments("entries", queries);
    let processed = 0;
    for (const rec of candidates) {
      if (rec.nextRetryAt > 0 && rec.nextRetryAt > now) continue;
      if (rec.settlementStatus === "failed" && rec.nextRetryAt === 0) continue; // permanent failure (e.g. refunded/expired)
      await settleEntryOnce(deps, rec.entryId);
      processed++;
    }
    const remaining = await deps.store.listDocuments("entries", [Q.equal("status", "finished"), Q.equal("settlementStatus", ["pending", "failed"]), ...(roomId ? [Q.equal("roomId", roomId)] : []), Q.limit(25)]);
    if (remaining.some(e => e.settlementStatus === "pending" || e.nextRetryAt > 0)) {
      await scheduleMaintenance(deps, getNowMs(deps) + 30_000, roomId).catch(() => undefined);
    }
    return processed;
  }

  async function publishOwnVisionSnapshots(
    deps: RuntimeDependencies,
    roomId: string,
    humans: readonly RoomHuman[],
    engine: OfflineArenaEngine,
    phase: "playing" | "finished",
    tickSeq: number,
  ): Promise<void> {
    const arena = engine.getArena();
    const arenaJson = JSON.stringify(arena);
    const broadcastJsonFull = JSON.stringify(engine.getBroadcast());
    const worldJson = phase === "finished" ? JSON.stringify(engine.revealWorld()) : null;
    const now = getNowMs(deps);

    await Promise.all(
      humans.map((human) => {
        const vision = engine.getVision(human.slot);
        const alive = isAlive(arena, human.slot);
        // Living players NEVER receive delayed broadcast or live world!
        const broadcastJson = phase === "finished" || !alive ? broadcastJsonFull : null;
        return deps.store.upsertDocument("snapshots", makeSnapshotDocId(roomId, human.wallet), {
          roomId,
          wallet: human.wallet,
          entryId: human.entryId,
          slot: human.slot,
          phase,
          tickSeq,
          serverNow: now,
          arenaJson,
          visionJson: JSON.stringify(vision),
          broadcastJson,
          worldJson,
          updatedAt: now,
        });
      }),
    );
  }

  async function runRoom(deps: RuntimeDependencies, roomId: string, log?: (msg: string) => void): Promise<WorkerRunResult> {
    const clock: MatchClock = deps.clock ?? SYSTEM_CLOCK;
    const sleep = deps.sleepFn ?? DEFAULT_SLEEP;
    const randBytes = deps.randomBytesFn ?? ((n: number) => new Uint8Array(randomBytes(n)));
    const rt = makeLockRt(deps);
    const leaseTtlMs = deps.workerLeaseTtlMs ?? WORKER_LEASE_TTL_MS;
    const maxMatchDurationMs = deps.maxMatchDurationMs ?? MAX_MATCH_DURATION_MS;
    const startDeadlineBufferMs = getStartDeadlineBufferMs(deps);
    const waitPollMs = deps.workerWaitPollMs ?? 250;
    const tickMs = deps.workerTickMs ?? 100;

    const workerOwner = makeLockOwner("wk", randBytes);
    const workerLockId = makeWorkerLockId(roomId);

    // Non-blocking atomic claim: ONLY ONE worker execution may own a room at a time.
    const workerLease: LeaseHandle | null = await acquireLock(
      deps.store,
      workerLockId,
      workerOwner,
      "worker",
      leaseTtlMs,
      0,
      rt,
    );
    if (!workerLease) {
      return { ok: true, action: "run_room", roomId, status: "already_owned" };
    }

    let lastLeaseRenewAt = getNowMs(deps);
    let renewal: Promise<boolean> | null = null;
    let leaseLost = false;
    const renewOnce = async (force = false): Promise<boolean> => {
      const now = getNowMs(deps);
      if (!force && now - lastLeaseRenewAt < Math.max(1_000, Math.floor(leaseTtlMs / 4))) {
        return true;
      }
      const ok = await renewLock(deps.store, workerLease, leaseTtlMs, rt);
      if (ok) {
        lastLeaseRenewAt = now;
        await deps.store.updateDocument("rooms", roomId, {
          workerHeartbeatAt: now,
          updatedAt: now,
        }).catch(() => undefined);
      }
      if (!ok) leaseLost = true;
      return ok;
    };
    const ensureLeaseHealthy = (force = false): Promise<boolean> => {
      if (leaseLost) return Promise.resolve(false);
      if (renewal) return renewal;
      renewal = renewOnce(force).finally(() => { renewal = null; });
      return renewal;
    };
    const heartbeat = setInterval(() => { void ensureLeaseHealthy(true).catch(() => { leaseLost = true; }); }, Math.min(5_000, Math.max(250, Math.floor(leaseTtlMs / 3))));
    heartbeat.unref();

    try {
      let room = await deps.store.getDocument("rooms", roomId);
      if (!room) {
        return { ok: true, action: "run_room", roomId, status: "not_found" };
      }
      if (room.phase === "closed" || room.phase === "recovery") {
        return { ok: true, action: "run_room", roomId, status: `skipped_${room.phase}` };
      }
      if (room.phase === "finished") {
        const settledCount = await retryDueSettlements(deps, roomId);
        return { ok: true, action: "run_room", roomId, status: "settlements_retried", settledCount };
      }

      // If a previous worker crashed while playing, never launch a 2nd game or invent a rank.
      if (room.phase === "playing") {
        const humans = parseHumans(room);
        const reason =
          "Match worker stopped unexpectedly; no rank was invented. Refund is available from escrow after expiry.";
        for (const h of humans) {
          await deps.store.updateDocument("entries", makeEntryDocId(h.entryId), {
            status: "recovery",
            recoveryReason: reason,
            updatedAt: getNowMs(deps),
          }).catch(() => undefined);
        }
        await deps.store.updateDocument("rooms", roomId, {
          phase: "recovery",
          code: "",
          error: reason,
          updatedAt: getNowMs(deps),
        });
        return { ok: true, action: "run_room", roomId, status: "recovered_after_crash" };
      }

      // 1. Public waiting phase: wait up to 30s from first join, or start immediately when 6 humans join.
      if (room.phase === "waiting" && room.mode === "play") {
        while (true) {
          if (!(await ensureLeaseHealthy())) {
            return { ok: false, action: "run_room", roomId, status: "lease_lost_waiting" };
          }
          room = await deps.store.getDocument("rooms", roomId);
          if (!room || room.phase !== "waiting") break;

          const humans = parseHumans(room);
          if (humans.length === 0) {
            await deps.store.updateDocument("rooms", roomId, {
              phase: "closed",
              code: "",
              updatedAt: getNowMs(deps),
            });
            return { ok: true, action: "run_room", roomId, status: "empty_closed" };
          }

          const now = getNowMs(deps);
          if (humans.some((h) => h.deadline - now < startDeadlineBufferMs)) {
            break; // Proceed to start-lock & clean cancellation.
          }
          if (humans.length >= MATCH_SIZE) {
            break; // Full 6 humans -> start immediately!
          }
          if (room.expiresAt > 0 && now >= room.expiresAt) {
            break; // 30s queue wait elapsed -> fill remaining seats with bots!
          }

          const waitRemaining = room.expiresAt > 0 ? Math.max(10, room.expiresAt - now) : waitPollMs;
          await sleep(Math.min(waitPollMs, waitRemaining));
        }
      }

      // Friends room must ONLY be started after host calls /friends/start (which sets phase="starting").
      if (room && room.mode === "friends" && room.phase === "waiting") {
        return { ok: true, action: "run_room", roomId, status: "friends_waiting_for_host" };
      }

      // 2. Atomically claim room start under room mutation lock (`rm_<roomId>`).
      let lockedRoom: RoomDoc | null = null;
      let fillBots = true;
      let crashDuringStart = false;

      await withLock(deps.store, makeRoomLockId(roomId), makeLockOwner("ws", randBytes), "room", 20_000, 5_000, rt, async () => {
        const fresh = await deps.store.getDocument("rooms", roomId);
        if (!fresh) return;
        if (fresh.phase === "waiting") {
          const humans = parseHumans(fresh);
          if (humans.length === 0) {
            await deps.store.updateDocument("rooms", roomId, {
              phase: "closed",
              code: "",
              updatedAt: getNowMs(deps),
            });
            return;
          }
          fillBots = fresh.mode === "play" ? humans.length < MATCH_SIZE : fresh.fillBots;
          const now = getNowMs(deps);
          lockedRoom = await deps.store.updateDocument("rooms", roomId, {
            phase: "starting",
            fillBots,
            code: "",
            workerOwner,
            workerHeartbeatAt: now,
            updatedAt: now,
          });
        } else if (fresh.phase === "starting") {
          if (fresh.workerOwner && fresh.workerOwner !== workerOwner) {
            // Another worker already started calling chain writes and crashed; fail closed into recovery.
            crashDuringStart = true;
            lockedRoom = fresh;
            return;
          }
          fillBots = fresh.fillBots;
          const now = getNowMs(deps);
          lockedRoom = await deps.store.updateDocument("rooms", roomId, {
            code: "",
            workerOwner,
            workerHeartbeatAt: now,
            updatedAt: now,
          });
        }
      });

      if (!lockedRoom) {
        return { ok: true, action: "run_room", roomId, status: "nothing_to_start" };
      }

      const activeRoom = lockedRoom as RoomDoc;
      const humansSnapshot = parseHumans(activeRoom);

      if (crashDuringStart) {
        for (const human of humansSnapshot) {
          await resolveAmbiguousStartFailure(deps, human.entryId, "Previous worker stopped during start");
        }
        await deps.store.updateDocument("rooms", roomId, {
          phase: "recovery",
          code: "",
          error: "Previous worker stopped during room start; unstarted entries cancelled and started entries require expiry refund.",
          updatedAt: getNowMs(deps),
        });
        return { ok: true, action: "run_room", roomId, status: "recovered_from_start_crash" };
      }

      if (humansSnapshot.length === 0) {
        await deps.store.updateDocument("rooms", roomId, {
          phase: "closed",
          code: "",
          updatedAt: getNowMs(deps),
        });
        return { ok: true, action: "run_room", roomId, status: "empty_closed" };
      }

      if (!fillBots && humansSnapshot.length < MATCH_SIZE) {
        for (const human of humansSnapshot) {
          await cancelOrRecoverSingleEntry(deps, human.entryId, "Match required 6 humans without bots.");
        }
        await deps.store.updateDocument("rooms", roomId, {
          phase: "recovery",
          error: "All 6 human players are required when Fill with bots is disabled.",
          updatedAt: getNowMs(deps),
        });
        return { ok: false, action: "run_room", roomId, status: "insufficient_humans" };
      }

      // 3. Preflight ALL tickets >= 8 min remaining BEFORE starting ANY ticket!
      try {
        for (const human of humansSnapshot) {
          await verifyEntryOnChain(deps.escrow, human.entryId, human.wallet, startDeadlineBufferMs, getNowMs(deps));
        }
      } catch {
        for (const human of humansSnapshot) {
          await cancelOrRecoverSingleEntry(
            deps,
            human.entryId,
            "Room could not start safely; unstarted entry refund requested.",
          );
        }
        await deps.store.updateDocument("rooms", roomId, {
          phase: "recovery",
          error: "Room could not start with enough time for payouts. Unstarted entries were refunded where possible.",
          updatedAt: getNowMs(deps),
        });
        return { ok: true, action: "run_room", roomId, status: "preflight_aborted" };
      }

      // 4. Sequentially start every human entry on-chain; persist consumed "starting" BEFORE chain write!
      const startedHumans: RoomHuman[] = [];
      let failedIndex = -1;
      let failureMessage = "";

      for (let i = 0; i < humansSnapshot.length; i++) {
        const human = humansSnapshot[i];
        if (!(await ensureLeaseHealthy(true))) {
          failedIndex = i;
          failureMessage = "Worker lease lost before startEntry";
          await cancelOrRecoverSingleEntry(deps, human.entryId, failureMessage);
          break;
        }

        try {
          await verifyEntryOnChain(
            deps.escrow,
            human.entryId,
            human.wallet,
            maxMatchDurationMs + 120_000,
            getNowMs(deps),
          );
        } catch (err) {
          failedIndex = i;
          failureMessage = err instanceof Error ? err.message : "Entry verification failed before start";
          await cancelOrRecoverSingleEntry(deps, human.entryId, `Match aborted before start: ${failureMessage}`);
          break;
        }

        // Durable consumed state persisted BEFORE calling escrow.startEntry!
        await deps.store.updateDocument("entries", makeEntryDocId(human.entryId), {
          status: "starting",
          updatedAt: getNowMs(deps),
        });

        try {
          const { txHash } = await deps.escrow.startEntry(human.entryId);
          await deps.store.updateDocument("entries", makeEntryDocId(human.entryId), {
            status: "started",
            startTxHash: txHash,
            updatedAt: getNowMs(deps),
          });
          startedHumans.push(human);
        } catch (err) {
          failedIndex = i;
          failureMessage = sanitizeErrorMessage(err);
          await resolveAmbiguousStartFailure(deps, human.entryId, failureMessage);
          break;
        }
      }

      if (failedIndex >= 0) {
        // NEVER launch a game if any human failed startEntry!
        for (const startedHuman of startedHumans) {
          await deps.store.updateDocument("entries", makeEntryDocId(startedHuman.entryId), {
            status: "recovery",
            recoveryReason:
              "Match failed to start for all players after your entry was started on-chain. Refund is available from escrow after expiry.",
            updatedAt: getNowMs(deps),
          });
        }
        for (let j = failedIndex + 1; j < humansSnapshot.length; j++) {
          await cancelOrRecoverSingleEntry(
            deps,
            humansSnapshot[j].entryId,
            "Match failed to start before your entry was started; automatic cancel attempted.",
          );
        }
        await deps.store.updateDocument("rooms", roomId, {
          phase: "recovery",
          error: `Match failed to start (${failureMessage}). Unstarted entries were cancelled; started entries require escrow expiry refund.`.slice(0, 512),
          updatedAt: getNowMs(deps),
        });
        return { ok: true, action: "run_room", roomId, status: "start_failed_recovery" };
      }

      // 5. All human entries confirmed started on-chain. Build randomized seats, bots & OfflineArenaEngine!
      const botCount = MATCH_SIZE - humansSnapshot.length;
      const rawParticipants: Array<
        | { bot: false; human: RoomHuman }
        | { bot: true; name: string; skin: number }
      > = humansSnapshot.map((human) => ({ bot: false, human }));

      const usedSkins = new Set(humansSnapshot.map((h) => h.skin));
      let botSkinCursor = 0;
      for (let i = 0; i < botCount; i++) {
        while (usedSkins.has(botSkinCursor) && botSkinCursor < 12) botSkinCursor++;
        const skin = botSkinCursor % 6;
        usedSkins.add(skin);
        botSkinCursor++;
        rawParticipants.push({
          bot: true,
          name: BOT_NAMES[i % BOT_NAMES.length],
          skin,
        });
      }

      cryptoShuffle(rawParticipants, randBytes);

      const names: string[] = [];
      const skins: number[] = [];
      const seats: RoomSeat[] = [];
      const launchNow = getNowMs(deps);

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
          await deps.store.updateDocument("entries", makeEntryDocId(p.human.entryId), {
            slot,
            updatedAt: launchNow,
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
        mapId: activeRoom.mapId,
        names,
        skins,
        seed,
        clock,
      });

      const botRunners: Array<{ bot: PracticeBot; rng: () => number; nextStepAt: number }> = [];
      for (const seat of seats) {
        if (!seat.bot) continue;
        const botSlot = seat.slot;
        const botRng = createBotPrng(randBytes(4));
        const scheduleRng = createBotPrng(randBytes(4));
        const bot = new PracticeBot({
          slot: botSlot,
          mapId: activeRoom.mapId,
          difficulty: "normal",
          clock,
          rng: botRng,
          readVision: () => engine.getVision(botSlot),
          submitAct: (action, dir) => engine.act(botSlot, action, dir),
        });
        botRunners.push({
          bot,
          rng: scheduleRng,
          nextStepAt: launchNow + 430 + scheduleRng() * 160,
        });
      }

      const humanByWallet = new Map<string, RoomHuman>();
      for (const h of humansSnapshot) humanByWallet.set(h.wallet, h);

      let tickSeq = 1;
      await publishOwnVisionSnapshots(deps, roomId, humansSnapshot, engine, "playing", tickSeq);

      await deps.store.updateDocument("rooms", roomId, {
        phase: "playing",
        humansJson: JSON.stringify(humansSnapshot),
        seatsJson: JSON.stringify(seats),
        startedAt: launchNow,
        workerHeartbeatAt: launchNow,
        updatedAt: launchNow,
      });

      log?.(`[ephirum-worker] Match live room=${roomId} humans=${humansSnapshot.length} bots=${botCount}`);

      // 6. Authoritative simulation loop (continues bots, border & settlement even if all browsers disconnect).
      let lastEngineTickAt = launchNow;
      let lastSnapshotAt = launchNow;
      let timedOut = false;

      while (engine.getArena().status < STATUS_ENDED) {
        if (!(await ensureLeaseHealthy())) {
          for (const b of botRunners) b.bot.dispose();
          return { ok: false, action: "run_room", roomId, status: "lease_lost_playing" };
        }

        const loopNow = getNowMs(deps);
        let dirty = false;

        // 6a. Drain queued human actions from Appwrite DB.
        const pendingActions = await deps.store.listDocuments("actions", [
          Q.equal("roomId", roomId),
          Q.equal("processed", false),
          Q.orderAsc("seq"),
          Q.limit(40),
        ]);

        if (pendingActions.length > 0) {
          const perWalletCount = new Map<string, number>();
          for (const actDoc of pendingActions) {
            const human = humanByWallet.get(actDoc.wallet);
            const count = perWalletCount.get(actDoc.wallet) ?? 0;
            if (human && count < MAX_ACTIONS_PER_WALLET_PER_TICK && engine.getArena().status < STATUS_ENDED) {
              perWalletCount.set(actDoc.wallet, count + 1);
              // Always apply to authoritative human.slot (never trust arbitrary doc fields).
              engine.act(human.slot, actDoc.action, actDoc.dir);
              dirty = true;
            }
            // Delete processed action doc to keep collection clean.
            await deps.store.deleteDocument("actions", actDoc.$id).catch(() => undefined);
          }
        }

        // 6b. Step normal-difficulty bots on their exact cadence.
        for (const runner of botRunners) {
          if (engine.getArena().status >= STATUS_ENDED) break;
          const stepNow = getNowMs(deps);
          if (stepNow >= runner.nextStepAt) {
            runner.bot.step();
            runner.nextStepAt = stepNow + 430 + runner.rng() * 160;
            dirty = true;
          }
        }

        // 6c. Advance engine border/zone timers even without actions.
        const tickNow = getNowMs(deps);
        if (tickNow - lastEngineTickAt >= 250 || dirty) {
          engine.tick();
          lastEngineTickAt = tickNow;
          dirty = true;
        }

        if (engine.getArena().status >= STATUS_ENDED) {
          break;
        }

        // 6d. Enforce 5-minute ceiling — never invent a rank!
        if (tickNow - launchNow >= maxMatchDurationMs) {
          timedOut = true;
          break;
        }

        // 6e. Publish per-wallet own-vision snapshots.
        if (dirty && tickNow - lastSnapshotAt >= Math.min(120, tickMs)) {
          tickSeq++;
          await publishOwnVisionSnapshots(deps, roomId, humansSnapshot, engine, "playing", tickSeq);
          lastSnapshotAt = tickNow;
        }

        await sleep(tickMs);
      }

      for (const b of botRunners) b.bot.dispose();

      // 7a. Handle 5-minute hang -> recovery (never invent rank!).
      if (timedOut) {
        const reason =
          "Match exceeded maximum duration without natural completion; no rank was invented. Refund is available from escrow after expiry.";
        const recNow = getNowMs(deps);
        for (const human of humansSnapshot) {
          await deps.store.updateDocument("entries", makeEntryDocId(human.entryId), {
            status: "recovery",
            recoveryReason: reason,
            updatedAt: recNow,
          });
          await deps.store.updateDocument("snapshots", makeSnapshotDocId(roomId, human.wallet), {
            phase: "recovery",
            updatedAt: recNow,
          }).catch(() => undefined);
        }
        await deps.store.updateDocument("rooms", roomId, {
          phase: "recovery",
          error: reason,
          updatedAt: recNow,
        });
        return { ok: true, action: "run_room", roomId, status: "timeout_recovery" };
      }

      // 7b. Natural completion -> persist authoritative placement for EVERY human BEFORE chain settlement!
      const finalArena = engine.getArena();
      const finalWorld = engine.revealWorld();
      const finishNow = getNowMs(deps);

      for (const human of humansSnapshot) {
        const p = placement(finalArena, human.slot);
        const initialResult: PersistedSettlementResult = {
          first: p.first,
          last: p.last,
          amount: p.amount,
          settlement: "pending",
          attempts: 0,
          nextRetryAt: finishNow,
        };
        await deps.store.updateDocument("entries", makeEntryDocId(human.entryId), {
          status: "finished",
          slot: human.slot,
          resultJson: JSON.stringify(initialResult),
          settlementStatus: "pending",
          nextRetryAt: finishNow,
          updatedAt: finishNow,
        });
      }

      tickSeq++;
      await publishOwnVisionSnapshots(deps, roomId, humansSnapshot, engine, "finished", tickSeq);

      await deps.store.updateDocument("rooms", roomId, {
        phase: "finished",
        worldJson: JSON.stringify(finalWorld),
        finishedAt: finishNow,
        workerHeartbeatAt: finishNow,
        updatedAt: finishNow,
      });

      // 8. Automatically relay settlement for ALL human entries (including 0-payout losers).
      for (const human of humansSnapshot) {
        if (!(await ensureLeaseHealthy(true))) break;
        await settleEntryOnce(deps, human.entryId);
      }

      // 9. Brief in-worker retry loop for transient settlement failures (bounded so we stay well inside 900s).
      const retryDeadline = getNowMs(deps) + 90_000;
      for (let retryIter = 0; retryIter < 40 && getNowMs(deps) < retryDeadline; retryIter++) {
        const pending = await deps.store.listDocuments("entries", [
          Q.equal("roomId", roomId),
          Q.equal("status", "finished"),
          Q.equal("settlementStatus", ["pending", "failed"]),
          Q.limit(MATCH_SIZE),
        ]);
        const retryable = pending.filter((e) => e.settlementStatus === "pending" || e.nextRetryAt > 0);
        if (retryable.length === 0) break;

        const now = getNowMs(deps);
        let earliestNext = retryDeadline;
        let didWork = false;
        for (const e of retryable) {
          if (e.nextRetryAt <= now) {
            if (!(await ensureLeaseHealthy(true))) break;
            await settleEntryOnce(deps, e.entryId);
            didWork = true;
          } else if (e.nextRetryAt < earliestNext) {
            earliestNext = e.nextRetryAt;
          }
        }
        if (!didWork) {
          const beforeSleep = getNowMs(deps);
          const waitMs = Math.min(2_500, Math.max(50, earliestNext - beforeSleep));
          if (beforeSleep + waitMs >= retryDeadline) break;
          await sleep(waitMs);
          if (getNowMs(deps) <= beforeSleep) {
            // Non-advancing test clock: exit retry loop cleanly so caller can advance clock & invoke retry_settlements.
            break;
          }
        }
      }

      return { ok: true, action: "run_room", roomId, status: "finished", settledCount: humansSnapshot.length };
    } finally {
      clearInterval(heartbeat);
      if (renewal) await renewal.catch(() => false);
      await releaseLock(deps.store, workerLease, rt).catch(() => undefined);
    }
  }

  return async function handleWorkerRequest(context: AppwriteContext): Promise<unknown> {
    try {
      // Private executions perform chain writes directly; only HTTP invocations defer them.
      const deps = { ...(await resolveDeps(context)), dispatcher: undefined };
      await verifyWorkerBoot(deps);
      const payload = parseWorkerPayload(context.req);

      if (payload.action === "run_room") {
        const result = await runRoom(deps, payload.roomId, context.log);
        if (result.status === "finished" || result.status === "settlements_retried") await retryDueSettlements(deps, payload.roomId);
        return context.res.json(result, result.ok ? 200 : 500);
      }

      const settledCount = await retryDueSettlements(deps, payload.roomId);
      return context.res.json(
        {
          ok: true,
          action: "retry_settlements",
          roomId: payload.roomId,
          status: "completed",
          settledCount,
        },
        200,
      );
    } catch (err) {
      const safe = sanitizeErrorMessage(err);
      context.error?.(`[ephirum-worker] Error: ${safe}`);
      return context.res.json({ ok: false, error: safe }, 500);
    }
  };
}

const defaultWorkerHandler = createWorkerHandler((context) => {
  const env = loadAppwriteEnvConfig(process.env);
  const apiKey = extractAppwriteApiKey(context.req);
  const store = createAppwriteRestStore({
    endpoint: env.appwriteEndpoint,
    projectId: env.appwriteProjectId,
    apiKey,
    databaseId: env.databaseId,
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
  return withScheduledExecutions({ store, escrow, env, clock: SYSTEM_CLOCK }, env, apiKey);
});

export async function worker(context: AppwriteContext): Promise<unknown> {
  return defaultWorkerHandler(context);
}

export default worker;
