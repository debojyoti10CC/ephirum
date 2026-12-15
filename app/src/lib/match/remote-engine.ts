import { createBroadcast, type OfflineArenaEngine, type Arena, type Vision, type Broadcast } from "../../game/practice-rules.ts";

export interface MatchState {
  phase: "idle" | "waiting" | "playing" | "finished" | "recovery";
  mode?: "play" | "friends";
  code?: string;
  host?: boolean;
  mapId?: number;
  players?: { name: string; bot: boolean }[];
  remainingMs?: number;
  entryId?: string;
  slot?: number;
  arena?: Arena;
  vision?: Vision;
  broadcast?: Broadcast;
  world?: ReturnType<OfflineArenaEngine["revealWorld"]>;
  serverNow?: number;
  result?: { first: number; last: number; amount: number; settlement: "pending" | "confirmed" | "failed"; txHash?: string };
  error?: string;
}

export type MatchEngine = Pick<OfflineArenaEngine, "nowMs" | "nowSecs" | "getArena" | "getVision" | "getBroadcast" | "act" | "tick" | "subscribe" | "revealWorld">;

/** Render-only adapter. The server owns time, bot decisions, actions and results. */
export class RemoteMatchEngine implements MatchEngine {
  private offset: number;
  private listeners = new Set<() => void>();
  private disposed = false;
  private connected = true;
  setConnected(connected: boolean) { this.connected = connected; }
  constructor(private state: MatchState, private readonly send: (action: number, dir: number) => Promise<void>) {
    if (!state.arena || !state.vision || state.slot === undefined) throw new Error("Incomplete match snapshot");
    this.offset = (state.serverNow ?? Date.now()) - Date.now();
  }
  update(state: MatchState) {
    if (this.disposed) return;
    if (!state.arena || !state.vision) { this.state = { ...this.state, phase: state.phase }; return; }
    this.state = state;
    this.offset = (state.serverNow ?? Date.now()) - Date.now();
    for (const listener of this.listeners) listener();
  }
  nowMs() { return Date.now() + this.offset; }
  nowSecs() { return Math.floor(this.nowMs() / 1000); }
  getArena() { return structuredClone(this.state.arena!); }
  getVision(slot: number) {
    if (slot !== this.state.slot) throw new Error("Only your own vision is available");
    return structuredClone(this.state.vision!);
  }
  getBroadcast() { return structuredClone(this.state.broadcast ?? createBroadcast()); }
  act(slot: number, action: number, dir: number) {
    if (this.disposed || !this.connected || slot !== this.state.slot || this.state.phase !== "playing") return { ok: false as const, error: "Cooldown" as const };
    void this.send(action, dir).catch(() => { /* Connection status is shown by the polling controller. */ });
    return { ok: true as const };
  }
  tick() { /* Authoritative clock advances on the server, including while disconnected. */ }
  subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  revealWorld() {
    if (this.state.phase !== "finished" || !this.state.world) throw new Error("Match has not ended");
    return structuredClone(this.state.world);
  }
  dispose() { this.disposed = true; this.listeners.clear(); }
}
