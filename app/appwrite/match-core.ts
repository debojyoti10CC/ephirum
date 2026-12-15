import { sanitizeErrorMessage, type EscrowAdapter, type EscrowEntry } from "../server/escrow.ts";
import { SYSTEM_CLOCK } from "../src/game/practice-rules.ts";
import { Q } from "./client.ts";
import {
  MAX_MATCH_DURATION_MS,
  START_ENTRY_MIN_DEADLINE_MS,
  WORKER_DEAD_THRESHOLD_MS,
  makeEntryDocId,
  makeRetryDebounceLockId,
  makeRoomLockId,
  makeSnapshotDocId,
  makeWorkerLockId,
} from "./env.ts";
import { acquireLock, isLockAlive, makeLockOwner, releaseLock, withLock, type LockRuntimeOptions } from "./locks.ts";
import {
  HttpError,
  type AppwriteStore,
  type Arena,
  type Broadcast,
  type EntryDoc,
  type EntryLifecycleStatus,
  type MatchState,
  type PersistedSettlementResult,
  type RevealedWorld,
  type RoomDoc,
  type RoomHuman,
  type RoomSeat,
  type RuntimeDependencies,
  type Vision,
} from "./types.ts";

export const ACTIVE_ENTRY_STATUSES: readonly EntryLifecycleStatus[] = [
  "queued",
  "starting",
  "started",
  "cancelling",
];

export function makeLockRt(deps: RuntimeDependencies): LockRuntimeOptions {
  const clock = deps.clock ?? SYSTEM_CLOCK;
  return {
    nowMs: () => clock.nowMs(),
    sleepFn: deps.sleepFn,
    randomBytesFn: deps.randomBytesFn,
  };
}

export function getNowMs(deps: RuntimeDependencies): number {
  return (deps.clock ?? SYSTEM_CLOCK).nowMs();
}

export function getStartDeadlineBufferMs(deps: RuntimeDependencies): number {
  const maxMatch = deps.maxMatchDurationMs ?? MAX_MATCH_DURATION_MS;
  const configured = deps.startEntryMinDeadlineMs ?? START_ENTRY_MIN_DEADLINE_MS;
  return Math.max(configured, maxMatch + 180_000);
}

export function parseHumans(room: RoomDoc): RoomHuman[] {
  try {
    const parsed = JSON.parse(room.humansJson);
    return Array.isArray(parsed) ? (parsed as RoomHuman[]) : [];
  } catch {
    return [];
  }
}

export function parseSeats(room: RoomDoc): RoomSeat[] {
  try {
    const parsed = JSON.parse(room.seatsJson);
    return Array.isArray(parsed) ? (parsed as RoomSeat[]) : [];
  } catch {
    return [];
  }
}

export function parseSettlementResult(entry: EntryDoc): PersistedSettlementResult | undefined {
  if (!entry.resultJson) return undefined;
  try {
    const parsed = JSON.parse(entry.resultJson);
    if (parsed && typeof parsed === "object") {
      return parsed as PersistedSettlementResult;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export async function getEntryById(store: AppwriteStore, entryId: string): Promise<EntryDoc | null> {
  return store.getDocument("entries", makeEntryDocId(entryId));
}

export async function findActiveEntryForWallet(store: AppwriteStore, walletLower: string): Promise<EntryDoc | null> {
  const docs = await store.listDocuments("entries", [
    Q.equal("wallet", walletLower),
    Q.equal("status", ACTIVE_ENTRY_STATUSES),
    Q.limit(5),
  ]);
  if (docs.length === 0) return null;
  docs.sort((a, b) => b.updatedAt - a.updatedAt);
  return docs[0];
}

export async function findLatestEntryForWallet(store: AppwriteStore, walletLower: string): Promise<EntryDoc | null> {
  const active = await findActiveEntryForWallet(store, walletLower);
  if (active) return active;

  const docs = await store.listDocuments("entries", [
    Q.equal("wallet", walletLower),
    Q.orderDesc("updatedAt"),
    Q.limit(1),
  ]);
  return docs[0] ?? null;
}

/**
 * Verifies on-chain escrow ownership, activeEntry binding, confirmed/funded/unstarted/unsettled
 * flags, and minimum remaining lifetime buffer.
 */
export async function verifyEntryOnChain(
  escrow: EscrowAdapter,
  entryId: string,
  walletLower: string,
  minDeadlineMs: number,
  nowMs: number,
): Promise<EscrowEntry> {
  let entry: EscrowEntry;
  let activeId: string;
  try {
    [entry, activeId] = await Promise.all([
      escrow.getEntry(entryId),
      escrow.activeEntry(walletLower),
    ]);
  } catch (err) {
    throw new HttpError(502, `Failed to verify entry on escrow: ${sanitizeErrorMessage(err)}`);
  }

  if (entry.player.toLowerCase() !== walletLower) {
    throw new HttpError(403, "Escrow entry does not belong to authenticated wallet");
  }
  if (activeId !== entryId) {
    throw new HttpError(409, "Escrow entry does not match wallet active entry");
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
  if (!Number.isFinite(deadlineMs) || deadlineMs < nowMs + minDeadlineMs) {
    throw new HttpError(400, "Escrow entry deadline is too close to expiry");
  }
  return entry;
}

export async function cancelOrRecoverSingleEntry(
  deps: RuntimeDependencies,
  entryId: string,
  contextReason: string,
): Promise<void> {
  const docId = makeEntryDocId(entryId);
  if (deps.dispatcher) {
    const current = await deps.store.getDocument("entries", docId);
    if (!current || current.status === "cancelled" || current.status === "finished") return;
    await deps.store.updateDocument("entries", docId, { status: "cancelling", recoveryReason: contextReason.slice(0,512), updatedAt: getNowMs(deps) });
    await deps.dispatcher.dispatch({ action: "retry_settlements" });
    return;
  }
  const rt = makeLockRt(deps);
  const lease = await acquireLock(deps.store, `cn_${docId}`, makeLockOwner("cn", deps.randomBytesFn), "cancel", 240_000, 0, rt);
  if (!lease) return;
  try { await cancelReceiptInWorker(deps, entryId, contextReason); }
  finally { await releaseLock(deps.store, lease, rt).catch(() => undefined); }
}

async function cancelReceiptInWorker(deps: RuntimeDependencies, entryId: string, contextReason: string): Promise<void> {
  const docId = makeEntryDocId(entryId);
  const now = getNowMs(deps);

  await deps.store.updateDocument("entries", docId, {
    status: "cancelling",
    updatedAt: now,
  }).catch(() => undefined);

  try {
    const onChain = await deps.escrow.getEntry(entryId);
    if (onChain.settled) {
      await deps.store.updateDocument("entries", docId, {
        status: "cancelled",
        updatedAt: getNowMs(deps),
      });
      return;
    }
    if (onChain.started) {
      await deps.store.updateDocument("entries", docId, {
        status: "recovery",
        recoveryReason: `${contextReason} Entry was already started on-chain; refund available after escrow expiry.`.slice(0, 512),
        updatedAt: getNowMs(deps),
      });
      return;
    }

    const { txHash } = await deps.escrow.cancelEntry(entryId);
    await deps.store.updateDocument("entries", docId, {
      status: "cancelled",
      cancelTxHash: txHash,
      updatedAt: getNowMs(deps),
    });
  } catch (err) {
    await deps.store.updateDocument("entries", docId, {
      status: "recovery",
      recoveryReason: `${contextReason} Automatic cancel failed (${sanitizeErrorMessage(err)}); refund available after escrow expiry.`.slice(0, 512),
      updatedAt: getNowMs(deps),
    }).catch(() => undefined);
  }
}

export async function resolveAmbiguousStartFailure(
  deps: RuntimeDependencies,
  entryId: string,
  reason: string,
): Promise<void> {
  const docId = makeEntryDocId(entryId);
  try {
    const onChain = await deps.escrow.getEntry(entryId);
    if (onChain.started) {
      await deps.store.updateDocument("entries", docId, {
        status: "recovery",
        recoveryReason: `Entry started on-chain despite start error (${reason}). Match aborted; refund available after escrow expiry.`.slice(0, 512),
        updatedAt: getNowMs(deps),
      });
      return;
    }
    if (onChain.settled) {
      await deps.store.updateDocument("entries", docId, {
        status: "cancelled",
        updatedAt: getNowMs(deps),
      });
      return;
    }
    await cancelOrRecoverSingleEntry(deps, entryId, `startEntry failed (${reason})`);
  } catch {
    // Cannot verify on-chain state — fail closed into recovery and never reuse this ticket.
    await deps.store.updateDocument("entries", docId, {
      status: "recovery",
      recoveryReason: `startEntry failed with unverified chain state (${reason}). Refund available after escrow expiry.`.slice(0, 512),
      updatedAt: getNowMs(deps),
    }).catch(() => undefined);
  }
}

/**
 * Relays settlement for one finished entry (including 0-payout losers).
 * Checks on-chain `getEntry(id)` and `getSettlement(id)` before broadcasting so retries
 * never double-pay and NEVER confuse an expiry refund with an authoritative payout.
 */
export async function settleEntryOnce(deps: RuntimeDependencies, entryId: string): Promise<void> {
  const docId = makeEntryDocId(entryId);
  const rt = makeLockRt(deps);
  const settleLockId = `st_${docId}`;
  const owner = makeLockOwner("st", deps.randomBytesFn);

  const lease = await acquireLock(deps.store, settleLockId, owner, "settle", 240_000, 0, rt);
  if (!lease) {
    // Another worker is already actively settling this entry.
    return;
  }

  try {
    const rec = await deps.store.getDocument("entries", docId);
    if (!rec || rec.status !== "finished") return;
    const result = parseSettlementResult(rec);
    if (!result || result.settlement === "confirmed") return;

    try {
      const onChain = await deps.escrow.getEntry(entryId);
      if (onChain.settled) {
        const paid = await deps.escrow.getSettlement(entryId);
        const matches =
          paid.first === result.first &&
          paid.last === result.last &&
          paid.amount === result.amount;

        const updatedResult: PersistedSettlementResult = {
          ...result,
          settlement: matches ? "confirmed" : "failed",
          lastError: matches
            ? undefined
            : "Escrow entry closed without this match payout; it may have been refunded after expiry.",
          nextRetryAt: undefined,
        };
        await deps.store.updateDocument("entries", docId, {
          resultJson: JSON.stringify(updatedResult),
          settlementStatus: updatedResult.settlement,
          nextRetryAt: 0,
          updatedAt: getNowMs(deps),
        });
        return;
      }

      if (!onChain.started) {
        const updatedResult: PersistedSettlementResult = {
          ...result,
          settlement: "failed",
          lastError: "Escrow entry is not started on-chain",
          nextRetryAt: undefined,
        };
        await deps.store.updateDocument("entries", docId, {
          resultJson: JSON.stringify(updatedResult),
          settlementStatus: "failed",
          nextRetryAt: 0,
          updatedAt: getNowMs(deps),
        });
        return;
      }

      if (Number(onChain.deadline) * 1000 <= getNowMs(deps)) {
        const updatedResult: PersistedSettlementResult = {
          ...result,
          settlement: "failed",
          lastError: "Escrow entry expired before settlement; refundExpired is available on-chain",
          nextRetryAt: undefined,
        };
        await deps.store.updateDocument("entries", docId, {
          resultJson: JSON.stringify(updatedResult),
          settlementStatus: "failed",
          nextRetryAt: 0,
          updatedAt: getNowMs(deps),
        });
        return;
      }

      const { txHash } = await deps.escrow.settle(entryId, result.first, result.last);
      const confirmedResult: PersistedSettlementResult = {
        ...result,
        settlement: "confirmed",
        txHash,
        lastError: undefined,
        nextRetryAt: undefined,
      };
      await deps.store.updateDocument("entries", docId, {
        resultJson: JSON.stringify(confirmedResult),
        settlementStatus: "confirmed",
        nextRetryAt: 0,
        updatedAt: getNowMs(deps),
      });
    } catch (err) {
      const msg = sanitizeErrorMessage(err);
      const now = getNowMs(deps);
      const attempts = result.attempts + 1;
      const backoffMs = Math.min(60_000, 2_000 * 2 ** Math.min(attempts - 1, 5));
      const failedResult: PersistedSettlementResult = {
        ...result,
        attempts,
        settlement: "failed",
        lastError: msg,
        nextRetryAt: now + backoffMs,
      };
      await deps.store.updateDocument("entries", docId, {
        resultJson: JSON.stringify(failedResult),
        settlementStatus: "failed",
        nextRetryAt: now + backoffMs,
        updatedAt: now,
      });
    }
  } finally {
    await releaseLock(deps.store, lease, rt).catch(() => undefined);
  }
}

/**
 * Transitions a room whose worker died mid-start or mid-match into durable `recovery`
 * so players can use contract expiry refunds. NEVER invents a rank.
 */
export async function recoverCrashedRoomIfDead(deps: RuntimeDependencies, room: RoomDoc): Promise<RoomDoc> {
  if (room.phase !== "playing" && room.phase !== "starting") return room;

  const now = getNowMs(deps);
  const deadThresholdMs = deps.workerDeadThresholdMs ?? WORKER_DEAD_THRESHOLD_MS;
  const lastBeat = Math.max(room.workerHeartbeatAt, room.startedAt, room.updatedAt);
  if (now - lastBeat < deadThresholdMs) return room;

  const liveWorkerLock = await isLockAlive(deps.store, makeWorkerLockId(room.$id), now);
  if (liveWorkerLock) return room;

  const rt = makeLockRt(deps);
  const owner = makeLockOwner("rec", deps.randomBytesFn);
  try {
    return await withLock(deps.store, makeRoomLockId(room.$id), owner, "room", 30_000, 2_000, rt, async () => {
      const fresh = await deps.store.getDocument("rooms", room.$id);
      if (!fresh || (fresh.phase !== "playing" && fresh.phase !== "starting")) {
        return fresh ?? room;
      }
      const recheckNow = getNowMs(deps);
      const recheckBeat = Math.max(fresh.workerHeartbeatAt, fresh.startedAt, fresh.updatedAt);
      if (recheckNow - recheckBeat < deadThresholdMs) return fresh;
      if (await isLockAlive(deps.store, makeWorkerLockId(fresh.$id), recheckNow)) return fresh;

      const reason =
        "Match worker stopped unexpectedly; no rank was invented. Refund is available from escrow after expiry.";
      const humans = parseHumans(fresh);

      for (const human of humans) {
        const entry = await getEntryById(deps.store, human.entryId);
        if (!entry) continue;
        if (fresh.phase === "starting" && (entry.status === "queued" || entry.status === "starting")) {
          await resolveAmbiguousStartFailure(deps, human.entryId, "Worker stopped during room start");
        } else if (entry.status !== "finished" && entry.status !== "cancelled") {
          await deps.store.updateDocument("entries", makeEntryDocId(human.entryId), {
            status: "recovery",
            recoveryReason: reason,
            updatedAt: getNowMs(deps),
          }).catch(() => undefined);
        }
        const snapId = makeSnapshotDocId(fresh.$id, human.wallet);
        const snap = await deps.store.getDocument("snapshots", snapId);
        if (snap) {
          await deps.store.updateDocument("snapshots", snapId, {
            phase: "recovery",
            updatedAt: getNowMs(deps),
          }).catch(() => undefined);
        }
      }

      return deps.store.updateDocument("rooms", fresh.$id, {
        phase: "recovery",
        code: "",
        error: reason,
        updatedAt: getNowMs(deps),
      });
    });
  } catch {
    return room;
  }
}

/**
 * Expires a waiting room cleanly before any waiting human drops below the 8-minute start buffer.
 */
export async function expireWaitingRoomIfStale(deps: RuntimeDependencies, room: RoomDoc): Promise<RoomDoc> {
  if (room.phase !== "waiting") return room;
  const now = getNowMs(deps);
  const startBufferMs = getStartDeadlineBufferMs(deps);
  const humans = parseHumans(room);
  if (!humans.some((h) => h.deadline - now < startBufferMs)) {
    return room;
  }

  const rt = makeLockRt(deps);
  const owner = makeLockOwner("exp", deps.randomBytesFn);
  try {
    return await withLock(deps.store, makeRoomLockId(room.$id), owner, "room", 30_000, 2_000, rt, async () => {
      const fresh = await deps.store.getDocument("rooms", room.$id);
      if (!fresh || fresh.phase !== "waiting") return fresh ?? room;
      const freshHumans = parseHumans(fresh);
      const checkNow = getNowMs(deps);
      if (!freshHumans.some((h) => h.deadline - checkNow < startBufferMs)) return fresh;

      await deps.store.updateDocument("rooms", fresh.$id, {
        phase: "starting",
        code: "",
        updatedAt: checkNow,
      });

      for (const human of freshHumans) {
        await cancelOrRecoverSingleEntry(deps, human.entryId, "Waiting room expired; entry refund requested.");
      }

      return deps.store.updateDocument("rooms", fresh.$id, {
        phase: "recovery",
        code: "",
        error: "The waiting room expired before start. Unstarted entries were refunded where possible; create a new room to play.",
        updatedAt: getNowMs(deps),
      });
    });
  } catch {
    return room;
  }
}

async function tryDebouncedDispatch(
  deps: RuntimeDependencies,
  lockId: string,
  ttlMs: number,
  payload: { action: "run_room"; roomId: string } | { action: "retry_settlements"; roomId?: string },
): Promise<void> {
  if (!deps.dispatcher) return;
  const rt = makeLockRt(deps);
  const owner = makeLockOwner("disp", deps.randomBytesFn);
  const lease = await acquireLock(deps.store, lockId, owner, "dispatch", ttlMs, 0, rt).catch(() => null);
  if (!lease) return;
  try {
    await deps.dispatcher.dispatch(payload);
  } catch {
    await releaseLock(deps.store, lease, rt).catch(() => undefined);
  }
}

/**
 * Builds the exact MatchState payload expected by `app/src/ui/match-lobby.ts` and
 * `app/src/lib/match/remote-engine.ts` for the authenticated wallet ONLY.
 */
export async function buildStateForWallet(deps: RuntimeDependencies, walletLower: string): Promise<MatchState> {
  const now = getNowMs(deps);
  const entry = await findLatestEntryForWallet(deps.store, walletLower);
  if (!entry || entry.status === "cancelled") {
    return { phase: "idle", serverNow: now };
  }

  let room = await deps.store.getDocument("rooms", entry.roomId);
  if (room) {
    if (room.phase === "waiting") {
      room = await expireWaitingRoomIfStale(deps, room);
    } else if (room.phase === "playing" || room.phase === "starting") {
      room = await recoverCrashedRoomIfDead(deps, room);
    }
  }

  // Re-read entry in case room expiry or crash recovery updated it.
  const latestEntry = (await deps.store.getDocument("entries", entry.$id)) ?? entry;
  if (latestEntry.status === "cancelled") {
    return { phase: "idle", serverNow: getNowMs(deps) };
  }

  const responseNow = getNowMs(deps);

  if (latestEntry.status === "cancelling") {
    const onChain = await deps.escrow.getEntry(latestEntry.entryId);
    if (onChain.settled && !onChain.started) {
      await deps.store.updateDocument("entries", latestEntry.$id, { status: "cancelled", updatedAt: responseNow });
      return { phase: "idle", serverNow: responseNow };
    }
    await tryDebouncedDispatch(deps, `cr_${latestEntry.$id}`, 10_000, { action: "retry_settlements" });
    return { phase: "recovery", mode: latestEntry.mode, mapId: latestEntry.mapId, entryId: latestEntry.entryId, serverNow: responseNow, error: "You left the queue. Your entry refund is being confirmed on-chain." };
  }

  if (latestEntry.status === "recovery" || room?.phase === "recovery") {
    return {
      phase: "recovery",
      mode: latestEntry.mode,
      mapId: latestEntry.mapId,
      entryId: latestEntry.entryId,
      ...(latestEntry.slot >= 0 ? { slot: latestEntry.slot } : {}),
      serverNow: responseNow,
      error:
        latestEntry.recoveryReason ??
        room?.error ??
        "Match entered recovery state; refund available after escrow expiry.",
    };
  }

  if (latestEntry.status === "queued" || latestEntry.status === "starting") {
    if (room && (room.phase === "waiting" || room.phase === "starting")) {
      // Self-heal public queue start if the initial worker trigger was missed or expired.
      if (
        room.mode === "play" &&
        room.phase === "waiting" &&
        room.expiresAt > 0 &&
        responseNow >= room.expiresAt + 3_000 &&
        !(await isLockAlive(deps.store, makeWorkerLockId(room.$id), responseNow))
      ) {
        await tryDebouncedDispatch(deps, `sh_${room.$id}`, 10_000, { action: "run_room", roomId: room.$id });
      }
      const humans = parseHumans(room);
      return {
        phase: "waiting",
        mode: room.mode,
        ...(room.mode === "friends" && room.code
          ? { code: room.code, host: room.hostWallet === walletLower }
          : room.mode === "friends"
            ? { host: room.hostWallet === walletLower }
            : {}),
        mapId: room.mapId,
        players: humans.map((h) => ({ name: h.name, bot: false })),
        ...(room.mode === "play" ? { remainingMs: room.phase === "starting" ? 0 : Math.max(0, room.expiresAt - responseNow) } : {}),
        entryId: latestEntry.entryId,
        serverNow: responseNow,
      };
    }
  }

  if (latestEntry.status === "started" && room) {
    const snap = await deps.store.getDocument("snapshots", makeSnapshotDocId(room.$id, walletLower));
    if (room.phase === "playing" && snap && snap.phase === "playing" && snap.wallet === walletLower) {
      const seats = parseSeats(room);
      const arena = JSON.parse(snap.arenaJson) as Arena;
      const vision = JSON.parse(snap.visionJson) as Vision;
      const broadcast = snap.broadcastJson ? (JSON.parse(snap.broadcastJson) as Broadcast) : undefined;
      return {
        phase: "playing",
        mode: room.mode,
        ...(room.mode === "friends" && room.code ? { code: room.code, host: room.hostWallet === walletLower } : {}),
        mapId: room.mapId,
        players: seats.map((s) => ({ name: s.name, bot: s.bot })),
        entryId: latestEntry.entryId,
        slot: snap.slot,
        arena,
        vision,
        // Delayed broadcast ONLY included when worker wrote it (i.e. player is eliminated).
        ...(broadcast ? { broadcast } : {}),
        // Live world is NEVER returned while playing!
        serverNow: snap.serverNow,
      };
    }
    // Worker confirmed startEntry and is writing initial snapshot; keep frontend in waiting briefly.
    const humans = parseHumans(room);
    return {
      phase: "waiting",
      mode: room.mode,
      ...(room.mode === "friends" ? { host: room.hostWallet === walletLower } : {}),
      mapId: room.mapId,
      players: humans.map((h) => ({ name: h.name, bot: false })),
      ...(room.mode === "play" ? { remainingMs: 0 } : {}),
      entryId: latestEntry.entryId,
      serverNow: responseNow,
    };
  }

  if (latestEntry.status === "finished") {
    const res = parseSettlementResult(latestEntry);
    if (res && res.settlement === "failed" && latestEntry.nextRetryAt > 0 && latestEntry.nextRetryAt <= responseNow) {
      await tryDebouncedDispatch(deps, makeRetryDebounceLockId(latestEntry.roomId), 10_000, {
        action: "retry_settlements",
        roomId: latestEntry.roomId,
      });
    }

    const snap = room
      ? await deps.store.getDocument("snapshots", makeSnapshotDocId(room.$id, walletLower))
      : null;

    const seats = room ? parseSeats(room) : [];
    const arena = snap?.arenaJson ? (JSON.parse(snap.arenaJson) as Arena) : undefined;
    const vision = snap?.visionJson ? (JSON.parse(snap.visionJson) as Vision) : undefined;
    const broadcast = snap?.broadcastJson ? (JSON.parse(snap.broadcastJson) as Broadcast) : undefined;
    const worldJson = snap?.worldJson ?? room?.worldJson ?? undefined;
    const world = worldJson ? (JSON.parse(worldJson) as RevealedWorld) : undefined;

    return {
      phase: "finished",
      mode: latestEntry.mode,
      ...(room?.mode === "friends" && room.code ? { code: room.code, host: room.hostWallet === walletLower } : {}),
      mapId: latestEntry.mapId,
      ...(seats.length > 0 ? { players: seats.map((s) => ({ name: s.name, bot: s.bot })) } : {}),
      entryId: latestEntry.entryId,
      ...(latestEntry.slot >= 0 ? { slot: latestEntry.slot } : {}),
      ...(arena ? { arena } : {}),
      ...(vision ? { vision } : {}),
      ...(broadcast ? { broadcast } : {}),
      ...(world ? { world } : {}),
      serverNow: responseNow,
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

  return { phase: "idle", serverNow: responseNow };
}
