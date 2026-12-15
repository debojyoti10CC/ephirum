/**
 * Ephirum practice match state and rules.
 * MIT License — Copyright (c) 2026 codeswithroh.
 *
 * Pure local TypeScript implementation for Ephirum Offline Practice (no Solana, MagicBlock,
 * burner wallets, stakes, or settlement; does not execute or prove live FHE).
 */
import { MAP_COUNT, MAP_DEFS, MAP_H, MAP_W, type MapDef } from "../lib/map.ts";

// ───────────── state.rs constants ─────────────
export const MAX_PLAYERS = 6;
export const NAME_LEN = 12;
export const MAX_CHESTS = 10;
export const MAX_SEEN = 5;
export const MAX_SHOTS = 4;
export const FEED_LEN = 5;
export const NONE = 255;
export const HISTORY = 5;
export const MODE_NIGHT = 0;
export const MODE_DAY = 1;

export const STATUS_LOBBY = 0;
export const STATUS_SPAWNING = 1;
export const STATUS_LIVE = 2;
export const STATUS_ENDED = 3;

// ───────────── logic.rs constants ─────────────
export const MAX_HP = 20;
export const START_ARROWS = 3;
/** Torch radius, squared (≈4.5 tiles). */
export const VISION_R2 = 20;
/** Under a Flare your sight reaches ≈8 tiles. */
export const FLARE_R2 = 64;
/** Daylight arenas: ≈7 tiles of sight (≈10 under a Flare). Walls and tall grass still hide you. */
export const DAY_R2 = 50;
export const DAY_FLARE_R2 = 100;
/** You can hear (but not see) enemies within ~8 tiles. */
export const HEARING_R2 = 64;
export const BOW_DMG = 3;
export const BOW_RANGE = 7;
export const BOW_COOLDOWN_SLOTS = 10;
export const APPLE_HEAL = 8;
export const QUIVER_ARROWS = 4;
export const POWER_SECS = 8;
export const BLINK_RANGE = 3;

/** Nobody can be hurt by another player for the first seconds of a match. */
export const SPAWN_SAFE_SECS = 10;

export const ZONE_START = 12;
export const ZONE_MIN = 1;
export const ZONE_GRACE_SECS = 60;
export const ZONE_SHRINK_SECS = 14;
export const ZONE_TICK_SECS = 2;
export const ZONE_DMG = 2;

/** Melee weapons: [damage, cooldownSlots, reachTiles, knockbackTiles]. */
export const WEAPONS: readonly (readonly [number, number, number, number])[] = Object.freeze([
  Object.freeze([0, 4, 1, 0] as const), // 0 unused
  Object.freeze([4, 4, 1, 0] as const), // 1 wooden sword
  Object.freeze([6, 4, 1, 0] as const), // 2 diamond sword
  Object.freeze([9, 10, 1, 0] as const), // 3 battle axe: huge hit, slow swing
  Object.freeze([5, 7, 1, 2] as const), // 4 war hammer: knocks the target back two tiles
  Object.freeze([5, 6, 2, 0] as const), // 5 spear: hits two tiles away
]);
export const SWORD_COOLDOWN_SLOTS = 4;

export const WEAPON_INFO = Object.freeze([
  Object.freeze({ name: "Fists", dmg: 0, reach: 1, note: "" }),
  Object.freeze({ name: "Wooden Sword", dmg: 4, reach: 1, note: "quick" }),
  Object.freeze({ name: "Diamond Sword", dmg: 6, reach: 1, note: "quick and sharp" }),
  Object.freeze({ name: "Battle Axe", dmg: 9, reach: 1, note: "huge hit, slow swing" }),
  Object.freeze({ name: "War Hammer", dmg: 5, reach: 1, note: "knocks them back 2 tiles" }),
  Object.freeze({ name: "Spear", dmg: 5, reach: 2, note: "hits from 2 tiles away" }),
]);

export const CHEST_DIAMOND_SWORD = 1;
export const CHEST_GOLDEN_APPLE = 2;
export const CHEST_QUIVER = 3;
export const CHEST_AXE = 4;
export const CHEST_HAMMER = 5;
export const CHEST_SPEAR = 6;
export const POWER_PEARL = 7;
export const POWER_CLOAK = 8;
export const POWER_FLARE = 9;

export const POWER_INFO: Readonly<Record<number, { readonly name: string; readonly note: string; readonly icon: string }>> =
  Object.freeze({
    7: Object.freeze({ name: "Ender Pearl", note: "blink 3 tiles ahead, even through walls", icon: "pearl" }),
    8: Object.freeze({ name: "Cloak", note: "invisible and silent for 8s (attacking breaks it)", icon: "cloak" }),
    9: Object.freeze({ name: "Flare", note: "see twice as far for 8s, even into tall grass", icon: "flare" }),
  });

export const CHEST_LOOT_NAMES: Readonly<Record<number, string>> = Object.freeze({
  1: "Diamond Sword",
  2: "Golden Apple",
  3: "Quiver of Arrows",
  4: "Battle Axe",
  5: "War Hammer",
  6: "Spear",
  7: "Ender Pearl",
  8: "Cloak",
  9: "Flare",
});

/** What the ten chests hold before the shuffle: four weapons, three heals/ammo, three powers. */
export const CHEST_LOOT: readonly number[] = Object.freeze([
  CHEST_DIAMOND_SWORD,
  CHEST_AXE,
  CHEST_HAMMER,
  CHEST_SPEAR,
  CHEST_GOLDEN_APPLE,
  CHEST_GOLDEN_APPLE,
  CHEST_QUIVER,
  POWER_PEARL,
  POWER_CLOAK,
  POWER_FLARE,
]);

export const CAUSE_SWORD = 1;
export const CAUSE_BOW = 2;
export const CAUSE_BORDER = 3;

export const ACT_MOVE = 0;
export const ACT_SWORD = 1;
export const ACT_BOW = 2;
export const ACT_POWER = 3;

const DX = [0, 1, 0, -1] as const;
const DY = [0 - 1, 0, 1, 0] as const;

// ───────────── state.rs structs ─────────────

/** Public match state. Never contains a position — only what a scoreboard would show. */
export interface Arena {
  status: number;
  maxPlayers: number;
  playerCount: number;
  names: string[];
  skins: number[];
  /** Bitmask of living players. */
  alive: number;
  kills: number[];
  /** Authoritative action/tick sequence of elimination; -1 while alive. */
  eliminatedAt: number[];
  resolution: number;
  startTs: number;
  endTs: number;
  lastZoneTick: number;
  /** World-border half-size in tiles (Chebyshev distance from the map centre). */
  zone: number;
  winner: number;
  /** Kill feed ring buffer: [killer, victim, cause]. killer = NONE means the border. */
  feed: [number, number, number][];
  feedSeq: number;
  tick: number;
  mapId: number;
  /** 0 night (torchlight), 1 daylight (longer sight). */
  mode: number;
}

/** Ground truth: every position, every heart. Never readable directly by bots or active players. */
export interface World {
  x: number[];
  y: number[];
  hp: number[];
  facing: number[];
  /** 1 wooden sword, 2 diamond sword, 3 battle axe, 4 war hammer, 5 spear */
  weapon: number[];
  arrows: number[];
  hitDir: number[];
  hitSeq: number[];
  lastAttackSlot: number[];
  /** [x, y, kind, opened] */
  chests: [number, number, number, number][];
  /** [shooter, x0, y0, x1, y1, seq] */
  shots: [number, number, number, number, number, number][];
  shotSeq: number;
  spawned: boolean;
  mapId: number;
  /** Held superpower (chest kind 7 pearl, 8 cloak, 9 flare; 0 none). */
  power: number[];
  cloakUntil: number[];
  flareUntil: number[];
  /** Ring of past snapshots: [x×6, y×6, hp×6, facing×6]. Feeds the delayed broadcast. */
  history: number[][];
  historyTs: number[];
  historyHead: number;
}

/** Delayed spectator snapshot (~10 s old). */
export interface Broadcast {
  snapshotTs: number;
  x: number[];
  y: number[];
  hp: number[];
  facing: number[];
  version: number;
}

/** What one player (or bot) is allowed to know. */
export interface Vision {
  slot: number;
  version: number;
  status: number;
  zone: number;
  /** [x, y, hp, facing, weapon, arrows, alive, power, cloak secs left, flare secs left] */
  me: [number, number, number, number, number, number, number, number, number, number];
  hitDir: number;
  hitSeq: number;
  seenCount: number;
  /** [slot, x, y, hp, facing, weapon] */
  seen: [number, number, number, number, number, number][];
  chestCount: number;
  /** [x, y, kind] */
  chests: [number, number, number][];
  /** [shooter, x0, y0, x1, y1, seq] */
  shots: [number, number, number, number, number, number][];
  /** Hearing: bit k set = an unseen enemy is somewhere in compass octant k (0 = N, clockwise). */
  heard: number;
}

export function createArena(playerCount = 4, mapId = 0, mode = MODE_NIGHT): Arena {
  return {
    status: STATUS_SPAWNING,
    maxPlayers: MAX_PLAYERS,
    playerCount,
    names: Array.from({ length: MAX_PLAYERS }, (_, i) => `Player ${i + 1}`),
    skins: Array.from({ length: MAX_PLAYERS }, (_, i) => i),
    alive: 0,
    kills: Array<number>(MAX_PLAYERS).fill(0),
    eliminatedAt: Array<number>(MAX_PLAYERS).fill(-1),
    resolution: 0,
    startTs: 0,
    endTs: 0,
    lastZoneTick: 0,
    zone: ZONE_START,
    winner: NONE,
    feed: Array.from({ length: FEED_LEN }, () => [0, 0, 0]),
    feedSeq: 0,
    tick: 0,
    mapId: ((mapId % MAP_COUNT) + MAP_COUNT) % MAP_COUNT,
    mode: mode === MODE_DAY ? MODE_DAY : MODE_NIGHT,
  };
}

export function createWorld(mapId = 0): World {
  return {
    x: Array<number>(MAX_PLAYERS).fill(0),
    y: Array<number>(MAX_PLAYERS).fill(0),
    hp: Array<number>(MAX_PLAYERS).fill(0),
    facing: Array<number>(MAX_PLAYERS).fill(0),
    weapon: Array<number>(MAX_PLAYERS).fill(0),
    arrows: Array<number>(MAX_PLAYERS).fill(0),
    hitDir: Array<number>(MAX_PLAYERS).fill(NONE),
    hitSeq: Array<number>(MAX_PLAYERS).fill(0),
    lastAttackSlot: Array<number>(MAX_PLAYERS).fill(0),
    chests: Array.from({ length: MAX_CHESTS }, () => [0, 0, 0, 0]),
    shots: Array.from({ length: MAX_SHOTS }, () => [0, 0, 0, 0, 0, 0]),
    shotSeq: 0,
    spawned: false,
    mapId: ((mapId % MAP_COUNT) + MAP_COUNT) % MAP_COUNT,
    power: Array<number>(MAX_PLAYERS).fill(0),
    cloakUntil: Array<number>(MAX_PLAYERS).fill(0),
    flareUntil: Array<number>(MAX_PLAYERS).fill(0),
    history: Array.from({ length: HISTORY }, () => Array<number>(4 * MAX_PLAYERS).fill(0)),
    historyTs: Array<number>(HISTORY).fill(0),
    historyHead: 0,
  };
}

export function createBroadcast(): Broadcast {
  return {
    snapshotTs: 0,
    x: Array<number>(MAX_PLAYERS).fill(0),
    y: Array<number>(MAX_PLAYERS).fill(0),
    hp: Array<number>(MAX_PLAYERS).fill(0),
    facing: Array<number>(MAX_PLAYERS).fill(0),
    version: 0,
  };
}

export function createVision(slot = 0): Vision {
  return {
    slot,
    version: 0,
    status: 0,
    zone: 0,
    me: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    hitDir: NONE,
    hitSeq: 0,
    seenCount: 0,
    seen: Array.from({ length: MAX_SEEN }, () => [0, 0, 0, 0, 0, 0]),
    chestCount: 0,
    chests: Array.from({ length: MAX_CHESTS }, () => [0, 0, 0]),
    shots: Array.from({ length: MAX_SHOTS }, () => [0, 0, 0, 0, 0, 0]),
    heard: 0,
  };
}

export function aliveCount(arena: Arena): number {
  let mask = arena.alive & ((1 << arena.playerCount) - 1);
  let count = 0;
  while (mask) {
    count += mask & 1;
    mask >>= 1;
  }
  return count;
}

export function isAlive(arena: Arena, i: number): boolean {
  return (arena.alive & (1 << i)) !== 0;
}

// ───────────── map & geometry rules ─────────────

export function map(id: number): MapDef {
  return MAP_DEFS[((id % MAP_COUNT) + MAP_COUNT) % MAP_COUNT];
}

export function tile(m: MapDef, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return 1;
  return m.tiles[y * MAP_W + x];
}

export function walkableTile(m: MapDef, x: number, y: number): boolean {
  const t = tile(m, x, y);
  return t === 0 || t === 2;
}

export function blocksSight(m: MapDef, x: number, y: number): boolean {
  const t = tile(m, x, y);
  return t === 1 || t === 2;
}

/** Bresenham line of sight; only the cells strictly between the endpoints can block. */
export function lineOfSight(m: MapDef, x0: number, y0: number, x1: number, y1: number): boolean {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let x = x0;
  let y = y0;
  let err = dx + dy;
  for (;;) {
    if (x === x1 && y === y1) return true;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
    if ((x !== x1 || y !== y1) && blocksSight(m, x, y)) return false;
  }
}

export function zoneAt(startTs: number, now: number): number {
  const elapsed = now - startTs;
  if (elapsed < ZONE_GRACE_SECS) return ZONE_START;
  const shrunk = Math.trunc((elapsed - ZONE_GRACE_SECS) / ZONE_SHRINK_SECS) + 1;
  return Math.max(ZONE_MIN, ZONE_START - shrunk);
}

export function inZone(zone: number, x: number, y: number): boolean {
  const w = MAP_W - 1;
  const z = 2 * zone;
  return Math.abs(2 * x - w) < z && Math.abs(2 * y - w) < z;
}

// ───────────── RNG & spawning ─────────────

/** Byte stream over 32 bytes of randomness, matching logic.rs Rng::below 1:1. */
class ByteStreamRng {
  private i = 0;
  constructor(private readonly bytes: Uint8Array) {}
  below(n: number): number {
    const b = (this.bytes[this.i % 32] ^ Math.floor(this.i / 32)) % n;
    this.i += 1;
    return b;
  }
}

/** Deterministic PRNG (Mulberry32) for seeded bot decisions and 32-byte spawn seeds. */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedBytes32(seed: number): Uint8Array {
  const next = createSeededRng(seed);
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) out[i] = Math.floor(next() * 256) & 0xff;
  return out;
}

function swap<T>(arr: T[], i: number, j: number): void {
  const tmp = arr[i];
  arr[i] = arr[j];
  arr[j] = tmp;
}

/** Place every player on a random spawn and scatter the loot chests. */
export function spawn(arena: Arena, world: World, randomness: Uint8Array | readonly number[], now: number): void {
  if (randomness.length < 32) throw new Error("spawn requires 32 randomness bytes");
  const bytes = randomness instanceof Uint8Array ? randomness : Uint8Array.from(randomness.slice(0, 32));
  const m = map(arena.mapId);
  const rng = new ByteStreamRng(bytes);

  // Four corners fill first (indices 0, 1, 6, 7 in map scan order), then side spawns.
  const corners = [0, 1, 6, 7];
  const sides = [2, 3, 4, 5];
  for (let i = 3; i >= 1; i--) {
    swap(corners, i, rng.below(i + 1));
    swap(sides, i, rng.below(i + 1));
  }
  const spawns = [...corners, ...sides];
  const spots = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  for (let i = spots.length - 1; i >= 1; i--) {
    swap(spots, i, rng.below(i + 1));
  }
  const loot = [...CHEST_LOOT];
  for (let i = loot.length - 1; i >= 1; i--) {
    swap(loot, i, rng.below(i + 1));
  }

  for (let i = 0; i < arena.playerCount; i++) {
    const [x, y] = m.spawns[spawns[i]];
    world.x[i] = x;
    world.y[i] = y;
    world.hp[i] = MAX_HP;
    world.facing[i] = y < Math.floor(MAP_H / 2) ? 2 : 0;
    world.weapon[i] = 1;
    world.arrows[i] = START_ARROWS;
    world.hitDir[i] = NONE;
    world.power[i] = 0;
    world.cloakUntil[i] = 0;
    world.flareUntil[i] = 0;
  }
  for (let c = 0; c < MAX_CHESTS; c++) {
    const [x, y] = m.chests[spots[c]];
    world.chests[c] = [x, y, loot[c], 0];
  }
  world.mapId = arena.mapId;
  world.spawned = true;
  arena.alive = (1 << arena.playerCount) - 1;
  arena.status = STATUS_LIVE;
  arena.startTs = now;
  arena.lastZoneTick = now;
  arena.zone = ZONE_START;
}

// ───────────── combat, loot, powers & border ─────────────

function pushFeed(arena: Arena, killer: number, victim: number, cause: number): void {
  const idx = arena.feedSeq % FEED_LEN;
  arena.feed[idx] = [killer, victim, cause];
  arena.feedSeq = (arena.feedSeq + 1) & 0xffff;
}

function damage(
  arena: Arena,
  world: World,
  victim: number,
  amount: number,
  from: number,
  fromDir: number,
  cause: number,
): void {
  world.hp[victim] = Math.max(0, world.hp[victim] - amount);
  world.hitDir[victim] = fromDir;
  world.hitSeq[victim] = (world.hitSeq[victim] + 1) & 0xff;
  if (world.hp[victim] === 0) {
    arena.alive &= ~(1 << victim);
    arena.eliminatedAt[victim] = arena.resolution;
    if (from !== NONE) {
      arena.kills[from] = Math.min(255, arena.kills[from] + 1);
    }
    pushFeed(arena, from, victim, cause);
  }
}

function playerAt(arena: Arena, world: World, x: number, y: number): number | undefined {
  for (let j = 0; j < arena.playerCount; j++) {
    if (isAlive(arena, j) && world.x[j] === x && world.y[j] === y) return j;
  }
  return undefined;
}

function checkWinner(arena: Arena, now: number): void {
  const survivors = arena.playerCount > 1 ? 1 : 0;
  if (arena.status !== STATUS_LIVE || aliveCount(arena) > survivors) return;
  arena.status = STATUS_ENDED;
  arena.endTs = now;
  let win = -1;
  for (let j = 0; j < arena.playerCount; j++) {
    if (isAlive(arena, j)) {
      win = j;
      break;
    }
  }
  arena.winner = win >= 0 ? win : NONE;
}

/** Step onto a tile: open any chest there. */
function enter(world: World, me: number, x: number, y: number): void {
  for (let c = 0; c < MAX_CHESTS; c++) {
    const chest = world.chests[c];
    if (chest[3] !== 0 || chest[0] !== x || chest[1] !== y) continue;
    world.chests[c][3] = 1;
    switch (chest[2]) {
      case CHEST_DIAMOND_SWORD:
        world.weapon[me] = 2;
        break;
      case CHEST_AXE:
        world.weapon[me] = 3;
        break;
      case CHEST_HAMMER:
        world.weapon[me] = 4;
        break;
      case CHEST_SPEAR:
        world.weapon[me] = 5;
        break;
      case CHEST_GOLDEN_APPLE:
        world.hp[me] = Math.min(MAX_HP, world.hp[me] + APPLE_HEAL);
        break;
      case CHEST_QUIVER:
        world.arrows[me] = Math.min(255, world.arrows[me] + QUIVER_ARROWS);
        break;
      default:
        world.power[me] = chest[2];
        break;
    }
  }
}

export type ActError = "Cooldown" | "NoArrows" | "NoPower";
export type ActResult = { readonly ok: true } | { readonly ok: false; readonly error: ActError };

export function act(
  arena: Arena,
  world: World,
  me: number,
  action: number,
  dir: number,
  slot: number,
  now: number,
): ActResult {
  arena.resolution++;
  const m = map(arena.mapId);
  const d = ((dir % 4) + 4) % 4;
  world.facing[me] = d;
  const x = world.x[me];
  const y = world.y[me];
  const opposite = (d + 2) % 4;
  const protectedNow = now < arena.startTs + SPAWN_SAFE_SECS;

  switch (action) {
    case ACT_MOVE: {
      const nx = x + DX[d];
      const ny = y + DY[d];
      if (walkableTile(m, nx, ny) && playerAt(arena, world, nx, ny) === undefined) {
        world.x[me] = nx;
        world.y[me] = ny;
        enter(world, me, nx, ny);
      }
      break;
    }
    case ACT_SWORD: {
      const [dmg, cooldown, reach, knock] = WEAPONS[world.weapon[me] % WEAPONS.length];
      if (slot < world.lastAttackSlot[me] + cooldown) {
        return { ok: false, error: "Cooldown" };
      }
      world.lastAttackSlot[me] = slot;
      world.cloakUntil[me] = 0; // attacking gives you away
      let target: number | undefined;
      for (let r = 1; r <= reach; r++) {
        const tx = x + DX[d] * r;
        const ty = y + DY[d] * r;
        if (tile(m, tx, ty) === 1) break;
        const v = playerAt(arena, world, tx, ty);
        if (v !== undefined) {
          target = v;
          break;
        }
      }
      if (target !== undefined && !protectedNow) {
        damage(arena, world, target, dmg, me, opposite, CAUSE_SWORD);
        if (isAlive(arena, target)) {
          for (let k = 0; k < knock; k++) {
            const kx = world.x[target] + DX[d];
            const ky = world.y[target] + DY[d];
            if (!walkableTile(m, kx, ky) || playerAt(arena, world, kx, ky) !== undefined) break;
            world.x[target] = kx;
            world.y[target] = ky;
            enter(world, target, kx, ky);
          }
        }
      }
      break;
    }
    case ACT_BOW: {
      if (world.arrows[me] === 0) {
        return { ok: false, error: "NoArrows" };
      }
      if (slot < world.lastAttackSlot[me] + BOW_COOLDOWN_SLOTS) {
        return { ok: false, error: "Cooldown" };
      }
      world.lastAttackSlot[me] = slot;
      world.arrows[me] -= 1;
      world.cloakUntil[me] = 0;
      let ex = x;
      let ey = y;
      let hit: number | undefined;
      for (let r = 0; r < BOW_RANGE; r++) {
        const nx = ex + DX[d];
        const ny = ey + DY[d];
        if (tile(m, nx, ny) === 1) break;
        ex = nx;
        ey = ny;
        const v = playerAt(arena, world, ex, ey);
        if (v !== undefined) {
          hit = v;
          break;
        }
      }
      world.shotSeq = (world.shotSeq + 1) & 0xff;
      if (world.shotSeq === 0) world.shotSeq = 1;
      const idx = world.shotSeq % MAX_SHOTS;
      world.shots[idx] = [me, x, y, ex, ey, world.shotSeq];
      if (hit !== undefined && !protectedNow) {
        damage(arena, world, hit, BOW_DMG, me, opposite, CAUSE_BOW);
      }
      break;
    }
    default: {
      switch (world.power[me]) {
        case POWER_PEARL: {
          let landing: [number, number] | undefined;
          for (let r = BLINK_RANGE; r >= 1; r--) {
            const tx = x + DX[d] * r;
            const ty = y + DY[d] * r;
            if (walkableTile(m, tx, ty) && playerAt(arena, world, tx, ty) === undefined) {
              landing = [tx, ty];
              break;
            }
          }
          if (!landing) return { ok: false, error: "NoPower" };
          world.power[me] = 0;
          world.x[me] = landing[0];
          world.y[me] = landing[1];
          enter(world, me, landing[0], landing[1]);
          break;
        }
        case POWER_CLOAK:
          world.power[me] = 0;
          world.cloakUntil[me] = now + POWER_SECS;
          break;
        case POWER_FLARE:
          world.power[me] = 0;
          world.flareUntil[me] = now + POWER_SECS;
          break;
        default:
          return { ok: false, error: "NoPower" };
      }
      break;
    }
  }

  checkWinner(arena, now);
  return { ok: true };
}

/** Advance the world border and burn anyone caught outside it. Safe to call any number of times. */
export function tick(arena: Arena, world: World, now: number): void {
  if (arena.status !== STATUS_LIVE) return;
  arena.resolution++;
  arena.tick = (arena.tick + 1) >>> 0;
  arena.zone = zoneAt(arena.startTs, now);
  if (now - arena.lastZoneTick < ZONE_TICK_SECS) return;
  arena.lastZoneTick = now;
  for (let j = 0; j < arena.playerCount; j++) {
    if (isAlive(arena, j) && !inZone(arena.zone, world.x[j], world.y[j])) {
      damage(arena, world, j, ZONE_DMG, NONE, NONE, CAUSE_BORDER);
    }
  }
  snapshot(world, now);
  checkWinner(arena, now);
}

/** Push the current positions into the history ring (one per border tick). */
export function snapshot(world: World, now: number): void {
  const h = world.historyHead % HISTORY;
  const snap = Array<number>(4 * MAX_PLAYERS).fill(0);
  for (let i = 0; i < MAX_PLAYERS; i++) {
    snap[i] = world.x[i];
    snap[MAX_PLAYERS + i] = world.y[i];
    snap[2 * MAX_PLAYERS + i] = world.hp[i];
    snap[3 * MAX_PLAYERS + i] = world.facing[i];
  }
  world.history[h] = snap;
  world.historyTs[h] = now;
  world.historyHead = (h + 1) % HISTORY;
}

/** Write the oldest snapshot (~10 s old) to the public broadcast. */
export function broadcast(world: World, b: Broadcast): void {
  const oldest = world.historyHead % HISTORY;
  if (world.historyTs[oldest] === 0) return;
  const s = world.history[oldest];
  b.snapshotTs = world.historyTs[oldest];
  for (let i = 0; i < MAX_PLAYERS; i++) {
    b.x[i] = s[i];
    b.y[i] = s[MAX_PLAYERS + i];
    b.hp[i] = s[2 * MAX_PLAYERS + i];
    b.facing[i] = s[3 * MAX_PLAYERS + i];
  }
  b.version = (b.version + 1) >>> 0;
}

function dist2(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

/** Compass octant of a delta (y grows southward): 0 N, 1 NE, 2 E, 3 SE, 4 S, 5 SW, 6 W, 7 NW. */
export function octant(dx: number, dy: number): number {
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  const ax = adx * 12;
  const ay = ady * 12;
  const horiz = ay < adx * 5;
  const vert = ax < ady * 5;
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  if ((sy === -1 && vert) || (sx === 0 && sy === -1)) return 0;
  if ((sx === 1 && horiz) || (sx === 1 && sy === 0)) return 2;
  if ((sy === 1 && vert) || (sx === 0 && sy === 1)) return 4;
  if ((sx === -1 && horiz) || (sx === -1 && sy === 0)) return 6;
  if (sx === 1 && sy === -1) return 1;
  if (sx === 1 && sy === 1) return 3;
  if (sx === -1 && sy === 1) return 5;
  return 7;
}

function secsLeft(until: number, now: number): number {
  return Math.max(0, Math.min(255, Math.trunc(until - now)));
}

/** Rebuild what player `i` is allowed to see: the fog of war itself. */
export function computeVision(arena: Arena, world: World, i: number, v: Vision, now: number): void {
  const m = map(arena.mapId);
  v.slot = i;
  v.version = (v.version + 1) >>> 0;
  v.status = arena.status;
  v.zone = arena.zone;
  const alive = isAlive(arena, i);
  const mx = world.x[i];
  const my = world.y[i];
  const flare = world.flareUntil[i] > now;
  v.me = [
    mx,
    my,
    world.hp[i],
    world.facing[i],
    world.weapon[i],
    world.arrows[i],
    alive ? 1 : 0,
    world.power[i],
    secsLeft(world.cloakUntil[i], now),
    secsLeft(world.flareUntil[i], now),
  ];
  v.hitDir = world.hitDir[i];
  v.hitSeq = world.hitSeq[i];
  for (let k = 0; k < MAX_SEEN; k++) v.seen[k] = [0, 0, 0, 0, 0, 0];
  v.seenCount = 0;
  for (let k = 0; k < MAX_CHESTS; k++) v.chests[k] = [0, 0, 0];
  v.chestCount = 0;
  for (let k = 0; k < MAX_SHOTS; k++) v.shots[k] = [0, 0, 0, 0, 0, 0];
  v.heard = 0;

  if (!alive || !world.spawned) return;

  const day = arena.mode === MODE_DAY;
  const r2 = day ? (flare ? DAY_FLARE_R2 : DAY_R2) : flare ? FLARE_R2 : VISION_R2;
  const sees = (x: number, y: number) => dist2(mx, my, x, y) <= r2 && lineOfSight(m, mx, my, x, y);

  for (let j = 0; j < arena.playerCount; j++) {
    if (j === i || !isAlive(arena, j) || v.seenCount >= MAX_SEEN) continue;
    if (world.cloakUntil[j] > now) continue;
    const x = world.x[j];
    const y = world.y[j];
    const hiddenInGrass = !flare && tile(m, x, y) === 2 && dist2(mx, my, x, y) > 2;
    if (!hiddenInGrass && sees(x, y)) {
      v.seen[v.seenCount] = [j, x, y, world.hp[j], world.facing[j], world.weapon[j]];
      v.seenCount += 1;
    } else if (dist2(mx, my, x, y) <= HEARING_R2) {
      v.heard |= 1 << octant(x - mx, y - my);
    }
  }

  for (const c of world.chests) {
    if (c[3] === 0 && sees(c[0], c[1])) {
      v.chests[v.chestCount] = [c[0], c[1], c[2]];
      v.chestCount += 1;
    }
  }

  for (let k = 0; k < MAX_SHOTS; k++) {
    const s = world.shots[k];
    if (s[5] !== 0 && (dist2(mx, my, s[1], s[2]) <= r2 || dist2(mx, my, s[3], s[4]) <= r2)) {
      v.shots[k] = [s[0], s[1], s[2], s[3], s[4], s[5]];
    }
  }
}

// ───────────── Sealed Local Match Engine (Injectable Clock + Seeded RNG) ─────────────

export interface MatchClock {
  nowMs(): number;
  /** Optional explicit slot counter; defaults to 50 ms rollup slots starting at 100. */
  slot?(): number;
}

export const SYSTEM_CLOCK: MatchClock = {
  nowMs: () => Date.now(),
};

export interface OfflineEngineOptions {
  mapId?: number;
  mode?: number;
  playerCount?: number;
  names?: readonly string[];
  skins?: readonly number[];
  seed?: number | Uint8Array;
  clock?: MatchClock;
}

function cloneVision(v: Vision): Vision {
  return {
    slot: v.slot,
    version: v.version,
    status: v.status,
    zone: v.zone,
    me: [...v.me] as Vision["me"],
    hitDir: v.hitDir,
    hitSeq: v.hitSeq,
    seenCount: v.seenCount,
    seen: v.seen.map((s) => [...s] as [number, number, number, number, number, number]),
    chestCount: v.chestCount,
    chests: v.chests.map((c) => [...c] as [number, number, number]),
    shots: v.shots.map((s) => [...s] as [number, number, number, number, number, number]),
    heard: v.heard,
  };
}

function cloneArena(a: Arena): Arena {
  return {
    ...a,
    names: [...a.names],
    skins: [...a.skins],
    kills: [...a.kills],
    eliminatedAt: [...a.eliminatedAt],
    feed: a.feed.map((f) => [...f] as [number, number, number]),
  };
}

function cloneBroadcast(b: Broadcast): Broadcast {
  return {
    snapshotTs: b.snapshotTs,
    x: [...b.x],
    y: [...b.y],
    hp: [...b.hp],
    facing: [...b.facing],
    version: b.version,
  };
}

/**
 * Local Offline Practice engine instructions:
 * - World is private inside this closure; bots and human players only receive their own Vision.
 * - `revealWorld()` throws until `arena.status >= STATUS_ENDED`.
 */
export class OfflineArenaEngine {
  private readonly clock: MatchClock;
  private readonly baseMs: number;
  private readonly arena: Arena;
  private readonly world: World;
  private readonly bcast: Broadcast;
  private readonly visions: Vision[];
  private readonly listeners = new Set<() => void>();
  private readonly lastMoveAt = Array<number>(MAX_PLAYERS).fill(-Infinity);

  constructor(options: OfflineEngineOptions = {}) {
    this.clock = options.clock ?? SYSTEM_CLOCK;
    this.baseMs = this.clock.nowMs();
    const count = Math.max(1, Math.min(MAX_PLAYERS, options.playerCount ?? 4));
    const mapId = options.mapId ?? 0;
    const mode = options.mode ?? MODE_NIGHT;
    this.arena = createArena(count, mapId, mode);
    if (options.names) {
      for (let i = 0; i < Math.min(MAX_PLAYERS, options.names.length); i++) {
        this.arena.names[i] = options.names[i].trim().slice(0, 24) || `Player ${i + 1}`;
      }
    }
    if (options.skins) {
      for (let i = 0; i < Math.min(MAX_PLAYERS, options.skins.length); i++) {
        this.arena.skins[i] = options.skins[i];
      }
    }
    this.world = createWorld(mapId);
    this.bcast = createBroadcast();
    this.visions = Array.from({ length: count }, (_, slot) => createVision(slot));

    const randBytes =
      options.seed instanceof Uint8Array
        ? options.seed
        : seedBytes32(typeof options.seed === "number" ? options.seed : (this.baseMs ^ 0x9e3779b9) >>> 0);
    const nowSecs = this.nowSecs();
    spawn(this.arena, this.world, randBytes, nowSecs);
    this.refreshVisions(nowSecs);
  }

  nowMs(): number {
    return this.clock.nowMs();
  }

  nowSecs(): number {
    return Math.floor(this.clock.nowMs() / 1000);
  }

  currentSlot(): number {
    if (this.clock.slot) return this.clock.slot();
    return 100 + Math.max(0, Math.floor((this.clock.nowMs() - this.baseMs) / 50));
  }

  private refreshVisions(nowSecs: number): void {
    for (let i = 0; i < this.arena.playerCount; i++) {
      computeVision(this.arena, this.world, i, this.visions[i], nowSecs);
    }
  }

  private notify(): void {
    for (const cb of this.listeners) cb();
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  getArena(): Arena {
    return cloneArena(this.arena);
  }

  getVision(slot: number): Vision {
    if (slot < 0 || slot >= this.visions.length) throw new Error(`Invalid vision slot ${slot}`);
    return cloneVision(this.visions[slot]);
  }

  getBroadcast(): Broadcast {
    return cloneBroadcast(this.bcast);
  }

  act(me: number, action: number, dir: number): ActResult {
    if (this.arena.status !== STATUS_LIVE || me < 0 || me >= this.arena.playerCount || !isAlive(this.arena, me)) {
      return { ok: false, error: "Cooldown" };
    }
    if (!Number.isInteger(action) || action < ACT_MOVE || action > ACT_POWER || !Number.isInteger(dir) || dir < 0 || dir > 3) {
      return { ok: false, error: "Cooldown" };
    }
    if (action === ACT_MOVE) {
      const now = this.nowMs();
      if (now - this.lastMoveAt[me] < 125) return { ok: false, error: "Cooldown" };
      this.lastMoveAt[me] = now;
    }
    const nowSecs = this.nowSecs();
    tick(this.arena, this.world, nowSecs);
    broadcast(this.world, this.bcast);
    let res: ActResult = { ok: true };
    if (this.arena.status === STATUS_LIVE && isAlive(this.arena, me)) {
      res = act(this.arena, this.world, me, action, dir, this.currentSlot(), nowSecs);
    }
    this.refreshVisions(nowSecs);
    this.notify();
    return res;
  }

  tick(): void {
    const nowSecs = this.nowSecs();
    tick(this.arena, this.world, nowSecs);
    broadcast(this.world, this.bcast);
    this.refreshVisions(nowSecs);
    this.notify();
  }

  /** Unseals final positions ONLY after the match has ended (matching lib.rs::reveal). */
  revealWorld(): Readonly<{
    x: readonly number[];
    y: readonly number[];
    hp: readonly number[];
    facing: readonly number[];
    weapon: readonly number[];
    chests: readonly (readonly [number, number, number, number])[];
  }> {
    if (this.arena.status < STATUS_ENDED) {
      throw new Error("Match has not ended");
    }
    return Object.freeze({
      x: Object.freeze([...this.world.x]),
      y: Object.freeze([...this.world.y]),
      hp: Object.freeze([...this.world.hp]),
      facing: Object.freeze([...this.world.facing]),
      weapon: Object.freeze([...this.world.weapon]),
      chests: Object.freeze(this.world.chests.map((c) => Object.freeze([...c] as const))),
    });
  }
}
