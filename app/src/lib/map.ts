/**
 * Ported from codeswithroh/nightfall (197957e935a3d89bf1b1428987a1e725dfc73462), MIT License.
 * Copyright (c) 2026 codeswithroh. Adapted for Ephirum Offline Practice.
 */
import mapJson from "../../../shared/map.json" with { type: "json" };

export const MAP_W = 24;
export const MAP_H = 24;
export const UPSTREAM_MAP_COUNT = 3;

export interface MapInfo {
  name: string;
  rows: string[];
  spawns: [number, number][];
  chests: [number, number][];
}

export interface MapDef {
  readonly name: string;
  readonly rows: readonly string[];
  /** 0 floor, 1 solid (tree / wall), 2 tall grass / snowdrift (blocks sight), 3 water/ice/lava (blocks movement) */
  readonly tiles: Uint8Array;
  readonly spawns: readonly (readonly [number, number])[];
  readonly chests: readonly (readonly [number, number])[];
}

function buildMapFromRows(name: string, rows: readonly string[]): MapInfo {
  const spawns: [number, number][] = [];
  const chests: [number, number][] = [];
  for (let y = 0; y < MAP_H; y++) {
    const row = rows[y];
    for (let x = 0; x < MAP_W; x++) {
      if (row[x] === "S") spawns.push([x, y]);
      else if (row[x] === "C") chests.push([x, y]);
    }
  }
  return { name, rows: [...rows], spawns, chests };
}

const WINTER_RIDGE_TOP: readonly string[] = [
  "TTTTTTTTTTTTTTTTTTTTTTTT",
  'TS...T..""....#...C...ST',
  'T..#....""..T.#..~~~...T',
  "T..#C..T......#..~~~.#.T",
  "T..##.....~~.........#.T",
  'T.""....T.~~..##..""...T',
  'T."".#........#C.."".T.T',
  'T.S..#..T.."".....#....T',
  'T....#...C.""..T..#..S.T',
  "T..T....~~...##......T.T",
  "T...C.T.~~.......~~....T",
  'T.""....C.....""..~~...T',
];

const WINTER_RIDGE_ROWS: readonly string[] = [
  ...WINTER_RIDGE_TOP,
  ...[...WINTER_RIDGE_TOP].reverse().map((row) => [...row].reverse().join("")),
];

const CHRISTMAS_VILLAGE_TOP: readonly string[] = [
  "TTTTTTTTTTTTTTTTTTTTTTTT",
  'TS..T....""..""....T..ST',
  "T..###.#........#.###..T",
  "T..#C..#...TT...#..C#..T",
  "T..#.###........###.#..T",
  'T.""..~~........~~.."".T',
  "T.S...~~..C..C..~~...S.T",
  'T...##..""....""..##...T',
  "T..#......T..T......#..T",
  'T.....""T......T"".....T',
  "T.##.....C....C.....##.T",
  'T.#....""......""....#.T',
];

const CHRISTMAS_VILLAGE_ROWS: readonly string[] = [
  ...CHRISTMAS_VILLAGE_TOP,
  ...[...CHRISTMAS_VILLAGE_TOP].reverse(),
];

export const MAPS: MapInfo[] = [
  ...(mapJson.maps as unknown as MapInfo[]),
  buildMapFromRows("Winter Ridge", WINTER_RIDGE_ROWS),
  buildMapFromRows("Christmas Village", CHRISTMAS_VILLAGE_ROWS),
];

export const MAP_COUNT = MAPS.length;

function encodeChar(c: string): number {
  return c === "T" || c === "#" ? 1 : c === '"' ? 2 : c === "~" ? 3 : 0;
}

export const MAP_DEFS: readonly MapDef[] = Object.freeze(
  MAPS.map((m) => {
    const tiles = new Uint8Array(MAP_W * MAP_H);
    for (let y = 0; y < MAP_H; y++) {
      const row = m.rows[y];
      for (let x = 0; x < MAP_W; x++) {
        tiles[y * MAP_W + x] = encodeChar(row[x]);
      }
    }
    return Object.freeze({
      name: m.name,
      rows: Object.freeze([...m.rows]),
      tiles,
      spawns: Object.freeze(m.spawns.map(([x, y]) => Object.freeze([x, y] as const))),
      chests: Object.freeze(m.chests.map(([x, y]) => Object.freeze([x, y] as const))),
    });
  }),
);

export type PracticeMapSlug =
  | "moonlit-woods"
  | "frostpeak-ruins"
  | "ember-keep"
  | "winter-ridge"
  | "christmas-village";

export interface PracticeMapCardInfo {
  readonly id: PracticeMapSlug;
  readonly index: number;
  readonly name: string;
  readonly blurb: string;
  readonly fallbackImage: string;
  readonly hiddenFromPicker?: boolean;
}

export const ALL_PRACTICE_MAPS: readonly PracticeMapCardInfo[] = Object.freeze([
  Object.freeze({
    id: "christmas-village",
    index: 4,
    name: "Christmas Village",
    blurb: "Decorated tree plaza, warm lanterns, snowy cabins, and gift crates.",
    fallbackImage: "/arenas/christmas-village.png",
  }),
  Object.freeze({
    id: "winter-ridge",
    index: 3,
    name: "Winter Ridge",
    blurb: "Winding switchback trails through snowdrifts, blue ice, and frozen pines.",
    fallbackImage: "/arenas/winter-ridge.png",
  }),
  Object.freeze({
    id: "frostpeak-ruins",
    index: 1,
    name: "Frostpeak Ruins",
    blurb: "Open snowfields and frozen lakes. Long sightlines: bring a bow.",
    fallbackImage: "/arenas/frostpeak-ruins.png",
  }),
  Object.freeze({
    id: "ember-keep",
    index: 2,
    name: "Ember Keep",
    blurb: "A burning maze of corridors and lava. Close quarters, sudden ambushes.",
    fallbackImage: "/arenas/ember-keep.png",
  }),
  Object.freeze({
    id: "moonlit-woods",
    index: 0,
    name: "Moonlit Woods",
    blurb: "Classic forest. Tall grass to hide in, ponds to break sightlines.",
    fallbackImage: "/arenas/moonlit-woods.png",
    hiddenFromPicker: true,
  }),
]);

export const PRACTICE_MAPS: readonly PracticeMapCardInfo[] = Object.freeze(
  ALL_PRACTICE_MAPS.filter((m) => !m.hiddenFromPicker),
);

export const DEFAULT_PRACTICE_MAP_ID: PracticeMapSlug = "christmas-village";
export const PRACTICE_MAP_STORAGE_KEY = "ephirum.practiceMap.v1";

let sessionPracticeMapId: PracticeMapSlug | null = null;

export function isPracticeMapSlug(value: unknown): value is PracticeMapSlug {
  return ALL_PRACTICE_MAPS.some((m) => m.id === value);
}

export function isPickerPracticeMapSlug(value: unknown): value is PracticeMapSlug {
  return PRACTICE_MAPS.some((m) => m.id === value);
}

export function getPracticeMap(id?: string | number | null): PracticeMapCardInfo {
  if (typeof id === "number") {
    const idx = ((id % MAP_COUNT) + MAP_COUNT) % MAP_COUNT;
    return ALL_PRACTICE_MAPS.find((m) => m.index === idx) ?? PRACTICE_MAPS[0];
  }
  return ALL_PRACTICE_MAPS.find((m) => m.id === id) ?? PRACTICE_MAPS[0];
}

export function readSavedPracticeMap(): PracticeMapSlug | null {
  if (sessionPracticeMapId) return sessionPracticeMapId;
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(PRACTICE_MAP_STORAGE_KEY) : null;
    if (isPickerPracticeMapSlug(raw)) return raw;
  } catch {
    /* Storage may be unavailable. */
  }
  return null;
}

export function savePracticeMap(id: PracticeMapSlug): boolean {
  if (!isPickerPracticeMapSlug(id)) return false;
  sessionPracticeMapId = id;
  try {
    localStorage.setItem(PRACTICE_MAP_STORAGE_KEY, id);
    return true;
  } catch {
    return false;
  }
}

export function practiceMapFromSearch(search: string): PracticeMapSlug | null {
  if (!search) return null;
  const candidate = new URLSearchParams(search).get("map");
  return isPracticeMapSlug(candidate) ? candidate : null;
}

/** The map currently being played or shown. Everything below reads it. */
export let mapId = 0;
export let ROWS: string[] = MAPS[0].rows;
export let SPAWNS: [number, number][] = MAPS[0].spawns;
export let CHEST_SPOTS: [number, number][] = MAPS[0].chests;

export const setMap = (id: number) => {
  mapId = ((id % MAPS.length) + MAPS.length) % MAPS.length;
  ROWS = MAPS[mapId].rows;
  SPAWNS = MAPS[mapId].spawns;
  CHEST_SPOTS = MAPS[mapId].chests;
};

/** 0 grass, 1 solid, 2 tall grass, 3 water — same encoding as map.rs */
export const tileAt = (x: number, y: number, id = mapId): number => {
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return 1;
  return MAP_DEFS[((id % MAP_COUNT) + MAP_COUNT) % MAP_COUNT].tiles[y * MAP_W + x];
};

export const charAt = (x: number, y: number, id = mapId) =>
  MAPS[((id % MAP_COUNT) + MAP_COUNT) % MAP_COUNT].rows[y]?.[x] ?? "T";

export const walkable = (x: number, y: number, id = mapId) => {
  const t = tileAt(x, y, id);
  return t === 0 || t === 2;
};

export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;

/** Same Bresenham as the program, used client-side to shade the fog (never to reveal anyone). */
export const lineOfSight = (x0: number, y0: number, x1: number, y1: number, id = mapId) => {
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
    const t = tileAt(x, y, id);
    if ((x !== x1 || y !== y1) && (t === 1 || t === 2)) return false;
  }
};

export const inZone = (zone: number, x: number, y: number) =>
  Math.abs(2 * x - (MAP_W - 1)) < 2 * zone && Math.abs(2 * y - (MAP_H - 1)) < 2 * zone;

/** Breadth-first path; returns the first direction to step, or -1. */
export const firstStepToward = (
  fx: number,
  fy: number,
  goal: (x: number, y: number) => boolean,
  blocked: (x: number, y: number) => boolean = () => false,
  id = mapId,
): number => {
  const seen = new Int16Array(MAP_W * MAP_H).fill(-1);
  const queue: number[] = [];
  for (let d = 0; d < 4; d++) {
    const nx = fx + DX[d];
    const ny = fy + DY[d];
    if (!walkable(nx, ny, id) || blocked(nx, ny)) continue;
    const k = ny * MAP_W + nx;
    if (seen[k] !== -1) continue;
    seen[k] = d;
    queue.push(k);
  }
  for (let qi = 0; qi < queue.length; qi++) {
    const k = queue[qi];
    const x = k % MAP_W;
    const y = (k / MAP_W) | 0;
    if (goal(x, y)) return seen[k];
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d];
      const ny = y + DY[d];
      if (!walkable(nx, ny, id) || blocked(nx, ny)) continue;
      const nk = ny * MAP_W + nx;
      if (seen[nk] !== -1) continue;
      seen[nk] = seen[k];
      queue.push(nk);
    }
  }
  return -1;
};
