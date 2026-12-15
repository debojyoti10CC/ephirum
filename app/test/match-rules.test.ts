import test from "node:test";
import assert from "node:assert/strict";
import { createArena, createWorld, spawn, tick, createSeededRng, STATUS_ENDED } from "../src/game/practice-rules.ts";
import { placement, rankedSlots, PAYOUTS } from "../src/lib/match/rules.ts";
import { RemoteMatchEngine, type MatchState } from "../src/lib/match/remote-engine.ts";
import { OfflineArenaEngine } from "../src/game/practice-rules.ts";

test("six positions reward survival order, rather than kills or slot index", () => {
  const arena = createArena(6);
  arena.alive = 1 << 3;
  arena.eliminatedAt = [4, 1, 3, -1, 2, 5];
  arena.kills = [0, 20, 0, 0, 0, 0];
  assert.deepEqual(rankedSlots(arena), [3, 5, 0, 2, 4, 1]);
  for (const [rank, slot] of rankedSlots(arena).entries()) {
    assert.deepEqual(placement(arena, slot), { first: rank + 1, last: rank + 1, amount: PAYOUTS[rank] * 1_000_000 });
  }
  assert.equal(PAYOUTS.reduce<number>((sum, n) => sum + n, 0), 60);
});

test("simultaneous eliminations split consecutive rewards and never privilege the human slot", () => {
  const arena = createArena(6);
  arena.alive = 1;
  arena.eliminatedAt = [-1, 4, 4, 2, 2, 1];
  assert.deepEqual(placement(arena, 1), { first: 2, last: 3, amount: 13_500_000 });
  assert.deepEqual(placement(arena, 2), placement(arena, 1));
  assert.deepEqual(placement(arena, 3), { first: 4, last: 5, amount: 1_500_000 });
  assert.throws(() => placement(arena, 6));
  arena.alive = 0;
  arena.eliminatedAt = [1, 1, 1, 1, 1, 1];
  for (let i = 0; i < 6; i++) assert.deepEqual(placement(arena, i), { first: 1, last: 6, amount: 10_000_000 });
});

test("a border tick records all simultaneous deaths as one group with no arbitrary winner", () => {
  const arena = createArena(6), world = createWorld(0);
  spawn(arena, world, new Uint8Array(32).fill(5), 100);
  world.hp.fill(2);
  world.x.fill(0); world.y.fill(0);
  tick(arena, world, 1000);
  assert.equal(arena.status, STATUS_ENDED);
  assert.equal(arena.winner, 255);
  assert.equal(new Set(arena.eliminatedAt).size, 1);
  for (let i = 0; i < 6; i++) assert.equal(placement(arena, i).amount, 10_000_000);
});

test("remote renderer cannot read another player's vision, reveal live world, or dispatch for another slot", async () => {
  const engine = new OfflineArenaEngine({ playerCount: 6, seed: 1 });
  const state: MatchState = { phase: "playing", slot: 0, arena: engine.getArena(), vision: engine.getVision(0), serverNow: 1000 };
  let sent = 0;
  const remote = new RemoteMatchEngine(state, async () => { sent++; });
  assert.throws(() => remote.getVision(1));
  assert.throws(() => remote.revealWorld());
  assert.equal(remote.act(1, 0, 0).ok, false);
  assert.equal(remote.act(0, 0, 0).ok, true);
  await Promise.resolve();
  assert.equal(sent, 1);
  const a = remote.getArena(); a.names[0] = "mutated";
  assert.notEqual(remote.getArena().names[0], "mutated");
  remote.update({ phase: "recovery", entryId: "1" });
  assert.equal(remote.act(0, 0, 0).ok, false);
  remote.dispose();
  assert.equal(remote.act(0, 0, 0).ok, false);
});


test("authoritative engine enforces movement pacing even when clients bypass HUD controls", () => {
  let now = 100_000;
  const engine = new OfflineArenaEngine({ playerCount: 6, seed: 3, clock: { nowMs: () => now } });
  assert.equal(engine.act(0, 0, 0).ok, true);
  assert.equal(engine.act(0, 0, 0).ok, false);
  now += 124;
  assert.equal(engine.act(0, 0, 0).ok, false);
  now++;
  assert.equal(engine.act(0, 0, 0).ok, true);
  assert.equal(engine.act(0, 999, 0).ok, false);
  assert.equal(engine.act(0, 0, -1).ok, false);
});
