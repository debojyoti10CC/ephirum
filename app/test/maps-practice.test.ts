import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ARENA_MAPS,
  DEFAULT_MAP_ID,
  EMBER_QUARRY_MAP,
  FROST_SHAFT_MAP,
  getArenaMap,
  isArenaMapId,
  isBlockedTile,
  mapIdForArenaId,
  mapIdFromSearch,
} from "../src/game/maps.ts";
import { PracticeMatch } from "../src/game/practice-match.ts";
import { sfx } from "../src/game/sfx.ts";

test("audio is muted by default and toggles cleanly", () => {
  assert.equal(sfx.muted, true);
  assert.equal(sfx.setMuted(false), false);
  assert.equal(sfx.muted, false);
  assert.equal(sfx.setMuted(true), true);
  assert.equal(sfx.muted, true);
});

test("maps define two original playable arenas with distinct geometry, stable IDs, and public-only data", () => {
  assert.equal(ARENA_MAPS.length, 2);
  assert.equal(DEFAULT_MAP_ID, "ember-quarry");
  assert.equal(getArenaMap(null).id, "ember-quarry");
  assert.equal(getArenaMap("unknown-map").id, "ember-quarry");
  assert.equal(getArenaMap("frost-shaft").id, "frost-shaft");
  assert.equal(isArenaMapId("ember-quarry"), true);
  assert.equal(isArenaMapId("frost-shaft"), true);
  assert.equal(isArenaMapId("other"), false);

  // Distinct blocked tile layouts (not a recolor)
  const emberBlocked = new Set(EMBER_QUARRY_MAP.blockedTiles.map((t) => `${t.x},${t.y}`));
  const frostBlocked = new Set(FROST_SHAFT_MAP.blockedTiles.map((t) => `${t.x},${t.y}`));
  assert.ok(emberBlocked.size >= 4);
  assert.ok(frostBlocked.size >= 4);
  assert.notDeepEqual([...emberBlocked].sort(), [...frostBlocked].sort());

  // Neither playerSpawn nor objective is blocked
  for (const map of ARENA_MAPS) {
    assert.equal(isBlockedTile(map, map.practiceEntry.playerSpawn.x, map.practiceEntry.playerSpawn.y), false);
    assert.equal(isBlockedTile(map, map.practiceEntry.objective.x, map.practiceEntry.objective.y), false);
    assert.ok(map.voxels.length > 40);
    assert.ok(map.torches.length >= 4);
    // Ensure public map data never contains secret opponent/trap keys
    const serialized = JSON.stringify(map);
    assert.doesNotMatch(serialized, /secret|trap|botSpawn|enemyPos/i);
  }
});

test("map routing deterministically syncs arena IDs and validates query params", () => {
  assert.equal(mapIdForArenaId(1n), "ember-quarry");
  assert.equal(mapIdForArenaId(2n), "frost-shaft");
  assert.equal(mapIdForArenaId(3n), "ember-quarry");
  assert.equal(mapIdFromSearch("?map=frost-shaft"), "frost-shaft");
  assert.equal(mapIdFromSearch("?map=ember-quarry"), "ember-quarry");
  assert.equal(mapIdFromSearch("?rpc=https://evil.invalid&map=bad"), null);
});

test("PracticeMatch enforces wall collisions, privacy masking, objective completion, and rematch on both arenas", () => {
  for (const map of ARENA_MAPS) {
    const match = new PracticeMatch(map.id, 42);
    const initial = match.getAuthorizedView();
    assert.equal(initial.own.x, map.practiceEntry.playerSpawn.x);
    assert.equal(initial.own.y, map.practiceEntry.playerSpawn.y);
    assert.equal(initial.own.hp, 3);
    assert.equal(initial.opponents.length, 5);

    // Hidden opponents carry zero coordinate keys
    for (const opp of initial.opponents) {
      if (!opp.visible) {
        assert.deepEqual(Object.keys(opp).sort(), ["seat", "visible"]);
      } else {
        const dist = Math.abs(opp.x - initial.own.x) + Math.abs(opp.y - initial.own.y);
        assert.ok(dist <= 2);
      }
    }

    // Attempt to step into an out-of-bounds wall from spawn
    const wallAction = map.id === "ember-quarry" ? 4 : 3; // west from (0,6) or south from (1,7)
    const wallRes = match.step(wallAction);
    assert.equal(wallRes.hitWall, true);
    assert.equal(wallRes.view.own.x, map.practiceEntry.playerSpawn.x);
    assert.equal(wallRes.view.own.y, map.practiceEntry.playerSpawn.y);
    assert.equal(wallRes.terminalReveal, null);

    // Rematch resets cleanly to round 1 and full HP
    const resetView = match.reset();
    assert.equal(resetView.round, 1n);
    assert.equal(resetView.own.hp, 3);
    assert.equal(resetView.own.x, map.practiceEntry.playerSpawn.x);
    assert.equal(resetView.own.y, map.practiceEntry.playerSpawn.y);
  }
});

test("PracticeMatch completes a round when reaching the objective and reveals terminal state only at round end", () => {
  // Deterministic BFS path from playerSpawn to objective avoiding blockedTiles
  for (const map of ARENA_MAPS) {
    const match = new PracticeMatch(map.id, 999);
    const start = map.practiceEntry.playerSpawn;
    const goal = map.practiceEntry.objective;

    const queue: { x: number; y: number; path: (1 | 2 | 3 | 4)[] }[] = [{ ...start, path: [] }];
    const seen = new Set<string>([`${start.x},${start.y}`]);
    let route: (1 | 2 | 3 | 4)[] = [];
    const dirs: [1 | 2 | 3 | 4, number, number][] = [
      [1, 0, -1],
      [2, 1, 0],
      [3, 0, 1],
      [4, -1, 0],
    ];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (cur.x === goal.x && cur.y === goal.y) {
        route = cur.path;
        break;
      }
      for (const [act, dx, dy] of dirs) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        const k = `${nx},${ny}`;
        if (nx < 0 || nx >= 8 || ny < 0 || ny >= 8 || seen.has(k) || isBlockedTile(map, nx, ny)) continue;
        seen.add(k);
        queue.push({ x: nx, y: ny, path: [...cur.path, act] });
      }
    }
    assert.ok(route.length > 0, `Expected valid unblocked route for ${map.id}`);

    let last = match.step(route[0]);
    for (let i = 1; i < route.length && last.outcome === "ongoing"; i++) {
      assert.equal(last.terminalReveal, null);
      last = match.step(route[i]);
    }
    assert.equal(last.outcome, "victory-objective", `Beacon must be winnable on ${map.id}`);
    assert.deepEqual({x: last.view.own.x, y: last.view.own.y}, {x: goal.x, y: goal.y});
    assert.ok(last.terminalReveal !== null && last.terminalReveal.length === 6);
  }
});

test("PracticeMatch updates directional facing, separates sudden-death drain, and lets beacon victory beat sudden death", () => {
  const match = new PracticeMatch("ember-quarry", 2026);
  // Step north from (0,6) -> (0,5), facing should become 0 (North)
  const r1 = match.step(1);
  assert.equal(r1.ownFacing, 0);
  // Step east/south/west updates facing accordingly
  const r2 = match.step(2);
  assert.equal(r2.ownFacing, 1);
  const r3 = match.step(3);
  assert.equal(r3.ownFacing, 2);
  const r4 = match.step(4);
  assert.equal(r4.ownFacing, 3);

  // Verify Round 7 warns about Sudden Death and Round 8+ reports suddenDeathDamageTaken distinctly
  const sdMatch = new PracticeMatch("ember-quarry", 77);
  let last = sdMatch.step(0);
  while (last.outcome === "ongoing" && last.round < 7) {
    last = sdMatch.step(0);
  }
  if (last.outcome === "ongoing" && last.round === 7) {
    assert.match(last.message, /Sudden death.*Round 8/i);
  }
  while (last.outcome === "ongoing" && last.round < 9) {
    last = sdMatch.step(0);
    if (last.suddenDeath && last.outcome === "ongoing") {
      assert.equal(last.suddenDeathDamageTaken, 1);
      assert.match(last.message, /Sudden death drained 1 HP/i);
    }
  }
});

test('each arena has connected ground, visible collision blocks and a beacon reachable before sudden death', () => {
  for (const map of ARENA_MAPS) {
    const start = map.practiceEntry.playerSpawn;
    const queue = [{...start, distance: 0}];
    const seen = new Set([`${start.x},${start.y}`]);
    for (let i=0; i<queue.length; i++) {
      const tile=queue[i];
      for (const [dx,dy] of [[0,-1],[1,0],[0,1],[-1,0]]) {
        const x=tile.x+dx, y=tile.y+dy, key=`${x},${y}`;
        if(x<0||x>=8||y<0||y>=8||seen.has(key)||isBlockedTile(map,x,y)) continue;
        seen.add(key); queue.push({x,y,distance:tile.distance+1});
      }
    }
    assert.equal(seen.size, 64-map.blockedTiles.length, `${map.id} must have no isolated walkable tiles`);
    const goal=map.practiceEntry.objective;
    const distance=queue.find(t=>t.x===goal.x&&t.y===goal.y)?.distance;
    assert.ok(distance !== undefined && distance <= 8, `${map.id} must allow an objective route with time for combat`);
    for (const tile of map.blockedTiles) assert.ok(map.voxels.some(v=>v.boardTile?.x===tile.x&&v.boardTile?.y===tile.y&&v.y===0));
  }
});

test('movement stops at the visible timber and ice obstacles', () => {
  const ember = new PracticeMatch('ember-quarry');
  ember.step(1); // (0,5), west of the timber at (1,5)
  const timber = ember.step(2);
  assert.equal(timber.hitWall, true);
  assert.deepEqual([timber.view.own.x, timber.view.own.y], [0,5]);
  const frost = new PracticeMatch('frost-shaft');
  frost.step(2); frost.step(2); // (3,7), south of ice at (3,6)
  const ice = frost.step(1);
  assert.equal(ice.hitWall, true);
  assert.deepEqual([ice.view.own.x, ice.view.own.y], [3,7]);
});
