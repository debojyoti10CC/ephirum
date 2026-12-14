import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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
import {
  ALL_PRACTICE_MAPS,
  DEFAULT_PRACTICE_MAP_ID,
  MAPS,
  MAP_COUNT,
  MAP_DEFS,
  MAP_H,
  MAP_W,
  PRACTICE_MAPS,
  UPSTREAM_MAP_COUNT,
  charAt,
  firstStepToward,
  getPracticeMap,
  inZone as mapInZone,
  isPickerPracticeMapSlug,
  isPracticeMapSlug,
  lineOfSight as mapLineOfSight,
  practiceMapFromSearch,
  setMap,
  tileAt,
  walkable,
} from "../src/lib/map.ts";
import {
  DEFAULT_HAT_INDEX,
  HAT_STYLES,
  SANTA_HAT_INDEX,
  readAppearance,
} from "../src/game/appearance.ts";
import { HATS, packLook, unpackLook } from "../src/game/character.ts";
import {
  ACT_BOW,
  ACT_MOVE,
  ACT_POWER,
  ACT_SWORD,
  BOW_COOLDOWN_SLOTS,
  BOW_DMG,
  CHEST_GOLDEN_APPLE,
  CHEST_HAMMER,
  CHEST_QUIVER,
  HISTORY,
  MAX_CHESTS,
  MAX_HP,
  MODE_DAY,
  POWER_CLOAK,
  POWER_FLARE,
  POWER_PEARL,
  SPAWN_SAFE_SECS,
  START_ARROWS,
  STATUS_ENDED,
  STATUS_LIVE,
  SWORD_COOLDOWN_SLOTS,
  VISION_R2,
  ZONE_GRACE_SECS,
  ZONE_MIN,
  ZONE_START,
  act,
  broadcast,
  computeVision,
  createArena,
  createBroadcast,
  createSeededRng,
  createVision,
  createWorld,
  inZone,
  isAlive,
  lineOfSight,
  map,
  octant,
  snapshot,
  spawn,
  tile,
  walkableTile,
  zoneAt,
  OfflineArenaEngine,
} from "../src/game/nightfall-rules.ts";
import { BOT_NAMES, PracticeBot } from "../src/game/bot.ts";
import { sfx } from "../src/game/sfx.ts";

// Upstream Nightfall (197957e935a3d89bf1b1428987a1e725dfc73462) ground-truth 12×12 quadrants from scripts/gen-map.py.
const UPSTREAM_HALVES: readonly { readonly name: string; readonly half: readonly string[] }[] = [
  {
    name: "Moonlit Woods",
    half: [
      "TTTTTTTTTTTT",
      'TS....""..T.',
      'T.##..""....',
      "T.#C......#.",
      "T....TT...#.",
      'T""..T..~~..',
      'T"".....~~..',
      "T...##......",
      'T.S.#..C."".',
      'T......##"".',
      "T.T.......#.",
      'T...""..C...',
    ],
  },
  {
    name: "Frostpeak Ruins",
    half: [
      "TTTTTTTTTTTT",
      'TS...." ...#.'.replace(" ", ""),
      'T.##.."..C#.',
      "T.#.......#.",
      "T...~~~.....",
      'T"..~~~..##.',
      'T"......"...',
      'T.C..#...".~',
      'T....#...".~',
      "T.S.....~~..",
      "T..##..C~~..",
      'T"..........',
    ],
  },
  {
    name: "Ember Keep",
    half: [
      "TTTTTTTTTTTT",
      "TS..#...#...",
      "T...#.C.#.##",
      "T.###...#...",
      "T.....~~~...",
      "T#.##.~~~.#.",
      'T"..#.....#.',
      'T"..#.##..#.',
      "T.S.....#...",
      "T.##.C..#.##",
      "T..#..###...",
      'T.C.."......',
    ],
  },
];

const TILE_CODE: Record<string, number> = { ".": 0, S: 0, C: 0, T: 1, "#": 1, '"': 2, "~": 3 };

function duel() {
  const a = createArena(2, 0, 0);
  const w = createWorld(0);
  spawn(a, w, new Uint8Array(32).fill(3), 0);
  w.chests = Array.from({ length: MAX_CHESTS }, () => [0, 0, 0, 0]);
  w.x[0] = 1;
  w.y[0] = 7;
  w.x[1] = 2;
  w.y[1] = 7;
  return { a, w };
}

test("audio is muted by default and toggles cleanly", () => {
  assert.equal(sfx.muted, true);
  assert.equal(sfx.setMuted(false), false);
  assert.equal(sfx.muted, false);
  assert.equal(sfx.setMuted(true), true);
  assert.equal(sfx.muted, true);
});

test("Sepolia public arena maps and deterministic invite routing remain unchanged", () => {
  assert.equal(DEFAULT_MAP_ID, "ember-quarry");
  assert.equal(getArenaMap(null).id, "ember-quarry");
  assert.equal(getArenaMap("frost-shaft").id, "frost-shaft");
  assert.equal(isArenaMapId("ember-quarry"), true);
  assert.equal(isArenaMapId("frost-shaft"), true);
  assert.equal(isBlockedTile(EMBER_QUARRY_MAP, 3, 3), true);
  assert.equal(isBlockedTile(FROST_SHAFT_MAP, 2, 2), true);
  assert.equal(ARENA_MAPS.length >= 2, true);
  assert.equal(mapIdForArenaId(1n), "ember-quarry");
  assert.equal(mapIdForArenaId(2n), "frost-shaft");
  assert.equal(mapIdForArenaId(3n), "ember-quarry");
  assert.equal(mapIdFromSearch("?map=frost-shaft"), "frost-shaft");
  assert.equal(mapIdFromSearch("?rpc=https://evil.invalid&map=bad"), null);
});

test("shared/map.json is byte-for-byte unchanged and every tile, spawn and chest on all three maps matches upstream", () => {
  const mapJsonPath = resolve(import.meta.dirname, "../../shared/map.json");
  const raw = readFileSync(mapJsonPath);
  const sha = createHash("sha256").update(raw).digest("hex");
  assert.equal(
    sha,
    "2c965884f8975e2930c2a5af877694a4d49001d2e5c2fa6c74a1d9bf73ff7f57",
    "shared/map.json SHA-256 must match upstream Nightfall 197957e935a3d89bf1b1428987a1e725dfc73462",
  );

  assert.equal(MAP_W, 24);
  assert.equal(MAP_H, 24);
  assert.equal(UPSTREAM_MAP_COUNT, 3);
  assert.equal(MAP_COUNT, 5);
  assert.equal(MAPS.length, 5);
  assert.equal(ALL_PRACTICE_MAPS.length, 5);
  assert.equal(PRACTICE_MAPS.length, 4);
  assert.deepEqual(
    PRACTICE_MAPS.map((m) => m.id),
    ["christmas-village", "winter-ridge", "frostpeak-ruins", "ember-keep"],
  );
  assert.equal(isPickerPracticeMapSlug("moonlit-woods"), false);
  assert.equal(isPracticeMapSlug("moonlit-woods"), true);
  assert.equal(getPracticeMap("moonlit-woods").index, 0);
  assert.equal(getPracticeMap("moonlit-woods").fallbackImage, "/arenas/moonlit-woods.png");
  assert.equal(DEFAULT_PRACTICE_MAP_ID, "christmas-village");
  assert.equal(getPracticeMap("frostpeak-ruins").index, 1);
  assert.equal(getPracticeMap("ember-keep").index, 2);
  assert.equal(getPracticeMap("winter-ridge").index, 3);
  assert.equal(getPracticeMap("christmas-village").index, 4);
  assert.equal(practiceMapFromSearch("?map=ember-keep"), "ember-keep");
  assert.equal(practiceMapFromSearch("?map=moonlit-woods"), "moonlit-woods");
  assert.equal(practiceMapFromSearch("?map=winter-ridge"), "winter-ridge");
  assert.equal(practiceMapFromSearch("?map=christmas-village"), "christmas-village");
  assert.equal(practiceMapFromSearch("?map=invalid"), null);

  for (let id = 0; id < UPSTREAM_MAP_COUNT; id++) {
    const upstream = UPSTREAM_HALVES[id];
    const top = upstream.half.map((row) => row + [...row].reverse().join(""));
    const expectedRows = [...top, ...[...top].reverse()];
    const expectedSpawns: [number, number][] = [];
    const expectedChests: [number, number][] = [];

    const m = map(id);
    setMap(id);
    assert.equal(MAPS[id].name, upstream.name);
    assert.equal(MAP_DEFS[id].name, upstream.name);
    assert.equal(MAPS[id].rows.length, 24);

    for (let y = 0; y < MAP_H; y++) {
      assert.equal(MAPS[id].rows[y], expectedRows[y], `Map ${id} row ${y} mismatch`);
      for (let x = 0; x < MAP_W; x++) {
        const ch = expectedRows[y][x];
        const expectedTile = TILE_CODE[ch];
        assert.equal(charAt(x, y), ch);
        assert.equal(tile(m, x, y), expectedTile, `Map ${id} tile(${x},${y}) mismatch`);
        assert.equal(tileAt(x, y), expectedTile, `Map ${id} tileAt(${x},${y}) mismatch`);
        assert.equal(walkable(x, y), expectedTile === 0 || expectedTile === 2);
        if (ch === "S") expectedSpawns.push([x, y]);
        if (ch === "C") expectedChests.push([x, y]);
      }
    }

    assert.equal(expectedSpawns.length, 8);
    assert.equal(expectedChests.length, 12);
    assert.deepEqual(MAPS[id].spawns, expectedSpawns, `Map ${id} spawns mismatch`);
    assert.deepEqual(MAPS[id].chests, expectedChests, `Map ${id} chests mismatch`);
    assert.deepEqual(
      m.spawns.map(([x, y]) => [x, y]),
      expectedSpawns,
    );
    assert.deepEqual(
      m.chests.map(([x, y]) => [x, y]),
      expectedChests,
    );

    // Final circle centre 2x2 must be walkable and every walkable tile reachable from spawns[0].
    for (const [cx, cy] of [
      [11, 11],
      [12, 11],
      [11, 12],
      [12, 12],
    ]) {
      assert.equal(walkableTile(m, cx, cy), true, `Map ${id} centre (${cx},${cy}) blocked`);
    }
    const startKey = `${expectedSpawns[0][0]},${expectedSpawns[0][1]}`;
    const visited = new Set<string>([startKey]);
    const queue: [number, number][] = [[expectedSpawns[0][0], expectedSpawns[0][1]]];
    while (queue.length) {
      const [qx, qy] = queue.shift()!;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = qx + dx;
        const ny = qy + dy;
        const k = `${nx},${ny}`;
        if (walkableTile(m, nx, ny) && !visited.has(k)) {
          visited.add(k);
          queue.push([nx, ny]);
        }
      }
    }
    let walkableCount = 0;
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        if (walkableTile(m, x, y)) walkableCount++;
      }
    }
    assert.equal(visited.size, walkableCount, `Map ${id} has unreachable walkable tiles`);
  }
  setMap(0);
});

test("Winter Ridge and Christmas Village have original 24x24 layouts, connected spawns/chests, and Santa hat cosmetic bijection", () => {
  for (const [slug, expectedIdx, expectedName] of [
    ["winter-ridge", 3, "Winter Ridge"],
    ["christmas-village", 4, "Christmas Village"],
  ] as const) {
    const info = getPracticeMap(slug);
    assert.equal(info.index, expectedIdx);
    assert.equal(info.name, expectedName);
    const m = map(expectedIdx);
    setMap(expectedIdx);
    assert.equal(m.name, expectedName);
    assert.equal(MAPS[expectedIdx].rows.length, 24);

    for (let y = 0; y < MAP_H; y++) {
      assert.equal(MAPS[expectedIdx].rows[y].length, 24);
      for (let x = 0; x < MAP_W; x++) {
        const ch = MAPS[expectedIdx].rows[y][x];
        if (x === 0 || y === 0 || x === MAP_W - 1 || y === MAP_H - 1) {
          assert.equal(ch, "T", `${expectedName} border (${x},${y}) must be T`);
        }
        assert.equal(tile(m, x, y), TILE_CODE[ch]);
      }
    }

    assert.equal(m.spawns.length, 8);
    assert.equal(m.chests.length, 12);

    // Final shrinking circle [10..13]x[10..13] is completely walkable.
    for (let cy = 10; cy <= 13; cy++) {
      for (let cx = 10; cx <= 13; cx++) {
        assert.equal(walkableTile(m, cx, cy), true, `${expectedName} zone tile (${cx},${cy}) blocked`);
      }
    }

    // Every walkable tile on the 24x24 grid belongs to a single connected BFS component from spawns[0].
    const start = m.spawns[0];
    const visited = new Set<string>([`${start[0]},${start[1]}`]);
    const queue: [number, number][] = [[start[0], start[1]]];
    while (queue.length) {
      const [qx, qy] = queue.shift()!;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = qx + dx;
        const ny = qy + dy;
        const k = `${nx},${ny}`;
        if (walkableTile(m, nx, ny) && !visited.has(k)) {
          visited.add(k);
          queue.push([nx, ny]);
        }
      }
    }
    let walkableCount = 0;
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        if (walkableTile(m, x, y)) walkableCount++;
      }
    }
    assert.equal(visited.size, walkableCount, `${expectedName} has unreachable walkable tiles`);

    // Must be genuinely original layouts (not Frostpeak/Frost Shaft reskins).
    for (let other = 0; other < MAP_COUNT; other++) {
      if (other === expectedIdx) continue;
      let diff = 0;
      for (let y = 0; y < MAP_H; y++) {
        for (let x = 0; x < MAP_W; x++) {
          if (MAPS[expectedIdx].rows[y][x] !== MAPS[other].rows[y][x]) diff++;
        }
      }
      assert.ok(diff >= 200, `${expectedName} must differ significantly from ${MAPS[other].name} (diff=${diff})`);
    }
  }
  setMap(0);

  // First-visit Santa hat default & lossless cosmetic byte packing.
  assert.equal(HAT_STYLES[SANTA_HAT_INDEX], "Santa Hat");
  assert.equal(HATS[SANTA_HAT_INDEX], "Santa Hat");
  assert.equal(DEFAULT_HAT_INDEX, SANTA_HAT_INDEX);
  assert.equal(readAppearance().hat, SANTA_HAT_INDEX);
  for (let base = 0; base < 6; base++) {
    for (let hat = 0; hat < HATS.length; hat++) {
      for (let cape = 0; cape < 7; cape++) {
        const packed = packLook(base, hat, cape);
        assert.ok(packed >= 0 && packed <= 255);
        assert.deepEqual(unpackLook(packed), { base, hat, cape });
      }
    }
  }
});

// ───────────── Ported upstream logic.rs #[cfg(test)] suite ─────────────

test("upstream rule parity: hearing_gives_direction_not_position", () => {
  assert.equal(octant(0, -5), 0);
  assert.equal(octant(4, -4), 1);
  assert.equal(octant(6, 1), 2);
  assert.equal(octant(3, 3), 3);
  assert.equal(octant(-1, 7), 4);
  assert.equal(octant(-5, 5), 5);
  assert.equal(octant(-7, 0), 6);
  assert.equal(octant(-2, -2), 7);

  const { a, w } = duel();
  // Behind the stone at (2,3): can't be seen, can be heard to the south.
  w.x[0] = 2;
  w.y[0] = 2;
  w.x[1] = 2;
  w.y[1] = 4;
  const v = createVision(0);
  computeVision(a, w, 0, v, 100);
  assert.equal(v.seenCount, 0);
  assert.equal(v.heard, 1 << 4);
});

test("upstream rule parity: walls_and_tall_grass_block_sight", () => {
  const m = map(0);
  setMap(0);
  assert.equal(tile(m, 2, 3), 1);
  assert.equal(lineOfSight(m, 2, 2, 2, 4), false);
  assert.equal(mapLineOfSight(2, 2, 2, 4, 0), false);
  assert.equal(lineOfSight(m, 1, 7, 3, 7), true);
  assert.equal(tile(m, 1, 5), 2);
  assert.equal(lineOfSight(m, 1, 4, 1, 7), false);
});

test("upstream rule parity: border_shrinks_after_grace", () => {
  assert.equal(zoneAt(0, 10), ZONE_START);
  assert.equal(zoneAt(0, ZONE_GRACE_SECS), ZONE_START - 1);
  assert.equal(zoneAt(0, 10_000), ZONE_MIN);
  assert.equal(inZone(ZONE_START, 0, 0), true);
  assert.equal(mapInZone(ZONE_START, 0, 0), true);
  assert.equal(inZone(1, 11, 12), true);
  assert.equal(inZone(1, 10, 12), false);
});

test("upstream rule parity: every_map_spawns_distinct_walkable_players_and_ten_chests", () => {
  for (let id = 0; id < MAP_COUNT; id++) {
    const a = createArena(6, id, 0);
    const w = createWorld(id);
    spawn(a, w, new Uint8Array(32).fill(7), 100);
    const m = map(id);
    for (let i = 0; i < 6; i++) {
      assert.equal(walkableTile(m, w.x[i], w.y[i]), true);
      for (let j = 0; j < i; j++) {
        assert.notDeepEqual([w.x[i], w.y[i]], [w.x[j], w.y[j]]);
      }
    }
    const kinds = w.chests.map((c) => c[2]).sort((x, y) => x - y);
    assert.deepEqual(kinds, [1, 2, 2, 3, 4, 5, 6, 7, 8, 9]);
    assert.equal(a.status, STATUS_LIVE);
  }
});

test("upstream rule parity: fog_hides_far_players_and_sword_kills", () => {
  const { a, w } = duel();
  w.x[1] = 22;
  w.y[1] = 16;
  const v = createVision(0);
  computeVision(a, w, 0, v, 100);
  assert.equal(v.seenCount, 0);

  w.x[1] = 2;
  w.y[1] = 7;
  computeVision(a, w, 0, v, 100);
  assert.equal(v.seenCount, 1);

  for (let k = 0; k < 5; k++) {
    act(a, w, 0, ACT_SWORD, 1, 100 + k * SWORD_COOLDOWN_SLOTS, 100);
  }
  assert.equal(isAlive(a, 1), false);
  assert.equal(a.status, STATUS_ENDED);
  assert.equal(a.winner, 0);

  const d2 = duel();
  assert.deepEqual(act(d2.a, d2.w, 0, ACT_SWORD, 1, 50, 100), { ok: true });
  assert.deepEqual(act(d2.a, d2.w, 0, ACT_SWORD, 1, 51, 100), { ok: false, error: "Cooldown" });
});

test("upstream rule parity: spawn_protection_and_spread", () => {
  const a = createArena(2, 0, 0);
  const w = createWorld(0);
  spawn(a, w, new Uint8Array(32).fill(5), 1000);
  assert.ok(Math.abs(w.x[0] - w.x[1]) >= 20 || Math.abs(w.y[0] - w.y[1]) >= 20);

  w.x[0] = 1;
  w.y[0] = 7;
  w.x[1] = 2;
  w.y[1] = 7;
  assert.deepEqual(act(a, w, 0, ACT_SWORD, 1, 100, 1005), { ok: true });
  assert.equal(w.hp[1], MAX_HP);
  assert.deepEqual(act(a, w, 0, ACT_SWORD, 1, 200, 1000 + SPAWN_SAFE_SECS), { ok: true });
  assert.ok(w.hp[1] < MAX_HP);
});

test("upstream rule parity: weapons_axe_hammer_spear", () => {
  // Axe: 9 damage, slow (10-slot cooldown).
  {
    const { a, w } = duel();
    w.weapon[0] = 3;
    act(a, w, 0, ACT_SWORD, 1, 100, 100);
    assert.equal(w.hp[1], MAX_HP - 9);
    assert.deepEqual(act(a, w, 0, ACT_SWORD, 1, 105, 100), { ok: false, error: "Cooldown" });
  }
  // Hammer: knocks the target two tiles east on open ground...
  {
    const { a, w } = duel();
    w.weapon[0] = 4;
    w.x[0] = 3;
    w.y[0] = 6;
    w.x[1] = 4;
    w.y[1] = 6;
    act(a, w, 0, ACT_SWORD, 1, 100, 100);
    assert.deepEqual([w.x[1], w.y[1], w.hp[1]], [6, 6, MAX_HP - 5]);
  }
  // ...but a wall stops the shove: (4,7) is stone.
  {
    const { a, w } = duel();
    w.weapon[0] = 4;
    act(a, w, 0, ACT_SWORD, 1, 100, 100);
    assert.deepEqual([w.x[1], w.y[1]], [3, 7]);
  }
  // Spear: reaches two tiles.
  {
    const { a, w } = duel();
    w.weapon[0] = 5;
    w.x[1] = 3;
    w.y[1] = 7;
    act(a, w, 0, ACT_SWORD, 1, 100, 100);
    assert.equal(w.hp[1], MAX_HP - 5);
  }
});

test("upstream rule parity: chests_grant_weapons_and_powers_and_consumables", () => {
  const { a, w } = duel();
  w.chests[0] = [2, 8, CHEST_HAMMER, 0];
  w.chests[1] = [1, 9, POWER_CLOAK, 0];
  w.chests[2] = [2, 9, CHEST_GOLDEN_APPLE, 0];
  w.chests[3] = [3, 9, CHEST_QUIVER, 0];
  w.hp[0] = 10;
  w.x[1] = 22;
  w.y[1] = 16;

  act(a, w, 0, ACT_MOVE, 2, 1, 100); // (1,8)
  act(a, w, 0, ACT_MOVE, 1, 2, 100); // (2,8): hammer
  assert.equal(w.weapon[0], 4);
  act(a, w, 0, ACT_MOVE, 3, 3, 100); // (1,8)
  act(a, w, 0, ACT_MOVE, 2, 4, 100); // (1,9): cloak
  assert.equal(w.power[0], POWER_CLOAK);
  act(a, w, 0, ACT_MOVE, 1, 5, 100); // (2,9): golden apple (+8)
  assert.equal(w.hp[0], 18);
  act(a, w, 0, ACT_MOVE, 1, 6, 100); // (3,9): quiver (+4)
  assert.equal(w.arrows[0], START_ARROWS + 4);
});

test("upstream rule parity: powers_pearl_cloak_flare_and_bow_rules", () => {
  // Pearl: blink east from (2,8) over the stone at (4,8) to (5,8).
  {
    const { a, w } = duel();
    w.x[0] = 2;
    w.y[0] = 8;
    w.x[1] = 22;
    w.y[1] = 16;
    w.power[0] = POWER_PEARL;
    assert.deepEqual(act(a, w, 0, ACT_POWER, 1, 1, 100), { ok: true });
    assert.deepEqual([w.x[0], w.y[0], w.power[0]], [5, 8, 0]);
    assert.deepEqual(act(a, w, 0, ACT_POWER, 1, 2, 100), { ok: false, error: "NoPower" });
  }
  // Cloak: invisible and silent even when adjacent, until you attack.
  {
    const { a, w } = duel();
    w.power[1] = POWER_CLOAK;
    act(a, w, 1, ACT_POWER, 0, 1, 100);
    const v = createVision(0);
    computeVision(a, w, 0, v, 101);
    assert.deepEqual([v.seenCount, v.heard], [0, 0]);
    act(a, w, 1, ACT_SWORD, 3, 50, 101);
    computeVision(a, w, 0, v, 101);
    assert.equal(v.seenCount, 1);
  }
  // Flare: see six tiles down an open row instead of four, and reveal tall grass.
  {
    const { a, w } = duel();
    const v = createVision(0);
    w.x[0] = 11;
    w.y[0] = 11;
    w.x[1] = 17;
    w.y[1] = 11;
    computeVision(a, w, 0, v, 100);
    assert.equal(v.seenCount, 0);
    w.power[0] = POWER_FLARE;
    act(a, w, 0, ACT_POWER, 1, 1, 100);
    computeVision(a, w, 0, v, 101);
    assert.equal(v.seenCount, 1);
    assert.equal(v.me[9], 7);
  }
  // Bow: flies up to 7 tiles over grass/water, respects BOW_COOLDOWN_SLOTS, and errors on 0 arrows.
  {
    const { a, w } = duel();
    w.x[0] = 6;
    w.y[0] = 5; // west of water at (8,5),(9,5) on Moonlit Woods
    w.x[1] = 11;
    w.y[1] = 5; // 5 tiles east across water
    assert.deepEqual(act(a, w, 0, ACT_BOW, 1, 100, 100), { ok: true });
    assert.equal(w.hp[1], MAX_HP - BOW_DMG);
    assert.equal(w.arrows[0], START_ARROWS - 1);
    assert.deepEqual(act(a, w, 0, ACT_BOW, 1, 105, 100), { ok: false, error: "Cooldown" });
    w.arrows[0] = 0;
    assert.deepEqual(act(a, w, 0, ACT_BOW, 1, 100 + BOW_COOLDOWN_SLOTS, 100), { ok: false, error: "NoArrows" });
  }
});

test("upstream rule parity: broadcast_is_delayed_by_the_whole_history", () => {
  const { a, w } = duel();
  const b = createBroadcast();
  a.startTs = 0;
  for (let k = 0; k < HISTORY + 3; k++) {
    w.x[0] = 1 + k;
    snapshot(w, 100 + 2 * k);
    broadcast(w, b);
    if (k < HISTORY - 1) {
      assert.equal(b.snapshotTs, 0, "no broadcast before the delay fills");
    }
  }
  assert.equal(b.x[0], 1 + 3);
  assert.equal(b.snapshotTs, 100 + 2 * 3);
});

test("upstream rule parity: daylight_sees_further_but_not_through_walls_and_dead_see_nothing", () => {
  const { a, w } = duel();
  w.x[0] = 11;
  w.y[0] = 11;
  w.x[1] = 17;
  w.y[1] = 11;
  const v = createVision(0);
  computeVision(a, w, 0, v, 100);
  assert.equal(v.seenCount, 0);
  a.mode = MODE_DAY;
  computeVision(a, w, 0, v, 100);
  assert.equal(v.seenCount, 1);
  w.x[0] = 2;
  w.y[0] = 2;
  w.x[1] = 2;
  w.y[1] = 4;
  computeVision(a, w, 0, v, 100);
  assert.equal(v.seenCount, 0);

  // Dead players see nothing.
  const a2 = createArena(2, 0, 0);
  const w2 = createWorld(0);
  spawn(a2, w2, new Uint8Array(32).fill(9), 0);
  a2.alive = 0b10;
  const v2 = createVision(0);
  computeVision(a2, w2, 0, v2, 0);
  assert.equal(v2.me[6], 0);
  assert.equal(v2.seenCount, 0);
});

test("visible vs remembered vs unknown terrain memory and BFS pathing work across maps", () => {
  const explored = new Uint8Array(MAP_W * MAP_H);
  const computeFogAlpha = (viewerX: number, viewerY: number, tx: number, ty: number) => {
    const dx = tx - viewerX;
    const dy = ty - viewerY;
    const d2 = dx * dx + dy * dy;
    const k = ty * MAP_W + tx;
    let a = explored[k] ? 175 : 232;
    if (d2 <= VISION_R2 && mapLineOfSight(viewerX, viewerY, tx, ty, 0)) {
      a = Math.min(80, d2 * 3);
      explored[k] = 1;
    } else if (d2 <= VISION_R2 + 6) {
      a = Math.min(a, 190);
    }
    return a;
  };

  // Viewer starts at (1,1): (2,1) is visible (alpha <= 80), (20,20) is unknown (alpha 232).
  assert.ok(computeFogAlpha(1, 1, 2, 1) <= 80);
  assert.equal(explored[1 * MAP_W + 2], 1);
  assert.equal(computeFogAlpha(1, 1, 20, 20), 232);
  // Viewer walks away to (11,11): (2,1) is no longer visible, so it renders as remembered (175 < 232)!
  assert.equal(computeFogAlpha(11, 11, 2, 1), 175);
  assert.equal(computeFogAlpha(11, 11, 20, 20), 232);

  // BFS firstStepToward finds a valid step from corner spawn toward centre (11,11) on every map.
  for (let id = 0; id < MAP_COUNT; id++) {
    const [sx, sy] = MAPS[id].spawns[0];
    const dir = firstStepToward(sx, sy, (x, y) => x === 11 && y === 11, () => false, id);
    assert.ok(dir >= 0 && dir < 4, `Expected BFS step from spawn on map ${id}`);
  }
});

test("complete vision-isolated bot matches run deterministically to a winner on all three maps", () => {
  function runBotMatch(mapId: number, playerCount: number, seed: number) {
    let nowMs = 1_700_000_000_000;
    const clock = {
      nowMs: () => nowMs,
    };
    const names = Array.from({ length: playerCount }, (_, i) => BOT_NAMES[i % BOT_NAMES.length]);
    const engine = new OfflineArenaEngine({
      mapId,
      playerCount,
      names,
      seed,
      clock,
    });

    // Guard: revealWorld must refuse access while match is live.
    assert.throws(() => engine.revealWorld(), /Match has not ended/);

    let visionReads = 0;
    const botRngMaster = createSeededRng(seed ^ 0x5f3759df);
    const bots = Array.from({ length: playerCount }, (_, slot) => {
      return new PracticeBot({
        slot,
        mapId,
        difficulty: "normal",
        clock,
        rng: createSeededRng(Math.floor(botRngMaster() * 0xffffffff)),
        readVision: () => {
          visionReads++;
          const v = engine.getVision(slot);
          // Confirm bot only ever receives its own slot's Vision and at most MAX_SEEN visible rivals.
          assert.equal(v.slot, slot);
          assert.ok(v.seenCount >= 0 && v.seenCount <= 5);
          for (let k = v.seenCount; k < v.seen.length; k++) {
            assert.deepEqual(v.seen[k], [0, 0, 0, 0, 0, 0]);
          }
          return v;
        },
        submitAct: (action, dir) => engine.act(slot, action, dir),
      });
    });

    // Step 400 ms per cycle up to 300 seconds (well past final circle shrink).
    const maxCycles = 750;
    for (let cycle = 0; cycle < maxCycles; cycle++) {
      if (engine.getArena().status >= STATUS_ENDED) break;
      nowMs += 400;
      if (cycle % 3 === 0) engine.tick();
      for (const bot of bots) {
        if (engine.getArena().status >= STATUS_ENDED) break;
        bot.step();
      }
    }

    const finalArena = engine.getArena();
    assert.equal(finalArena.status, STATUS_ENDED, `Expected match on map ${mapId} to finish`);
    assert.ok(finalArena.winner >= 0 && finalArena.winner < playerCount, `Expected valid winner on map ${mapId}`);
    assert.ok(visionReads > 50);

    const revealed = engine.revealWorld();
    assert.equal(revealed.x.length, 6);
    return {
      winner: finalArena.winner,
      endTs: finalArena.endTs,
      tick: finalArena.tick,
      kills: finalArena.kills,
      finalX: [...revealed.x],
      finalY: [...revealed.y],
    };
  }

  for (let mapId = 0; mapId < MAP_COUNT; mapId++) {
    const r4a = runBotMatch(mapId, 4, 202600 + mapId);
    const r4b = runBotMatch(mapId, 4, 202600 + mapId);
    // Exact determinism with seeded RNG + injectable clock:
    assert.deepEqual(r4a, r4b, `Seeded 4-bot match on map ${mapId} must be 100% deterministic`);

    // Also run a full 6-player match to completion on each map:
    const r6 = runBotMatch(mapId, 6, 909000 + mapId);
    assert.ok(r6.winner >= 0 && r6.winner < 6);
  }
});
