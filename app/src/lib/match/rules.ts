import type { Arena } from "../../game/practice-rules.ts";

export const MATCH_SIZE = 6;
export const ENTRY_TOKENS = 10;
export const PAYOUTS = [30, 18, 9, 3, 0, 0] as const;
export const TOKEN_UNIT = 1_000_000;
export const QUEUE_WAIT_MS = 30_000;

/** Ties consume consecutive places and split those places' rewards equally. */
export function placement(arena: Pick<Arena, "playerCount" | "alive" | "eliminatedAt">, slot: number) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= arena.playerCount) throw new Error("Invalid player slot");
  const score = (i: number) => arena.alive & (1 << i) ? Infinity : arena.eliminatedAt[i];
  const value = score(slot);
  let first = 1, tied = 0;
  for (let i = 0; i < arena.playerCount; i++) {
    if (score(i) > value) first++;
    if (score(i) === value) tied++;
  }
  const last = first + tied - 1;
  const amount = Math.floor(PAYOUTS.slice(first - 1, last).reduce<number>((sum, n) => sum + n * TOKEN_UNIT, 0) / tied);
  return { first, last, amount };
}

export function rankedSlots(arena: Arena): number[] {
  return Array.from({ length: arena.playerCount }, (_, i) => i)
    .sort((a, b) => placement(arena, a).first - placement(arena, b).first || a - b);
}
