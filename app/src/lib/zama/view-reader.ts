import type { BaseContract } from "ethers";
import type { WalletSession } from "./wallet-session";
import { decodeAuthorizedView } from "./view.ts";

type Handle = `0x${string}`;
interface SnapshotHandles {
  ownX: Handle; ownY: Handle; ownHP: Handle;
  enemyVisible: readonly Handle[]; enemyXOr255: readonly Handle[]; enemyYOr255: readonly Handle[];
}

/** Bind to the caller's trusted arena; JSON and invite links cannot select this contract. */
export async function readAuthorizedView(arena: BaseContract, session: WalletSession, arenaId: bigint,
  decrypt: (handles: readonly Handle[]) => Promise<readonly number[]>) {
  if (arenaId < 1n || arenaId >= 1n << 256n) throw new Error("Invalid arena ID");
  return session.runPrivate(async identity => {
    const provider = arena.runner?.provider;
    if (!provider) throw new Error("Arena requires a trusted provider");
    const blockTag = await provider.getBlockNumber();
    const overrides = { blockTag, from: identity.account! };
    const state = await arena.getFunction("getArena").staticCall(arenaId, overrides);
    if (state.phase !== 2n || state.seats !== 6n) throw new Error("No active planning snapshot");
    const seat = Array.from(state.players as string[]).findIndex(player => player.toLowerCase() === identity.account);
    if (seat < 0 || seat >= 6 || !state.confirmed[seat]) throw new Error("Viewer is not a confirmed player");
    const [snapshot, round] = await arena.getFunction("getView").staticCall(arenaId, overrides) as [SnapshotHandles, bigint];
    const planning = await arena.getFunction("getPlanningState").staticCall(arenaId, overrides);
    if (round !== planning.round) throw new Error("Inconsistent snapshot round");
    const handles: Handle[] = [snapshot.ownX, snapshot.ownY, snapshot.ownHP];
    for (const group of [snapshot.enemyVisible, snapshot.enemyXOr255, snapshot.enemyYOr255]) {
      if (group.length !== 5) throw new Error("Invalid snapshot shape");
    }
    for (let index = 0; index < 5; index++) handles.push(snapshot.enemyVisible[index], snapshot.enemyXOr255[index], snapshot.enemyYOr255[index]);
    if (handles.some(handle => !/^0x[0-9a-fA-F]{64}$/.test(handle))) throw new Error("Invalid snapshot handle");
    const view = decodeAuthorizedView(seat, round, await decrypt(handles));
    // A decrypt signature or relayer response may take longer than a planning phase.
    const latestState = await arena.getFunction("getArena").staticCall(arenaId);
    const latestPlanning = await arena.getFunction("getPlanningState").staticCall(arenaId);
    if (latestState.phase !== 2n || latestPlanning.round !== round) throw new Error("Snapshot became stale; refresh");
    return view;
  });
}
