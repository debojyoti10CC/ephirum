export type ArenaMapId = "ember-quarry" | "frost-shaft";

export type VoxelKind =
  | "rock"
  | "rock-dark"
  | "rock-step"
  | "timber"
  | "ice"
  | "bridge"
  | "accent"
  | "floor-trim";

export interface GridCoord {
  readonly x: number;
  readonly y: number;
}

export interface VoxelBlock {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly kind: VoxelKind;
  readonly boardTile?: GridCoord;
}

export interface TorchSpec {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly color: number;
  readonly intensity: number;
}

export interface SpawnRegion {
  readonly seat: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

export interface MapPalette {
  readonly background: number;
  readonly fogColor: number;
  readonly fogDensity: number;
  readonly plinth: number;
  readonly tileEven: number;
  readonly tileOdd: number;
  readonly tileSightEven: number;
  readonly tileSightOdd: number;
  readonly tileOwn: number;
  readonly tileObjective: number;
  readonly gridLine: number;
  readonly borderLine: number;
  readonly rockBase: string;
  readonly rockHi: string;
  readonly rockDark: string;
  readonly accentColor: string;
  readonly timberColor: string;
  readonly bridgeColor: string;
  readonly torchColor: number;
  readonly hemiSky: number;
  readonly hemiGround: number;
  readonly hemiIntensity: number;
  readonly keyLight: number;
  readonly keyIntensity: number;
  readonly keyPos: readonly [number, number, number];
  readonly uiAccent: string;
}

export interface PreviewCameraSpec {
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  readonly orbitRadius: number;
  readonly orbitHeight: number;
  readonly orbitSpeed: number;
  readonly fov: number;
}

export interface MatchCameraSpec {
  readonly halfExtent: number;
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
}

export interface PracticeEntrySpec {
  readonly playerSpawn: GridCoord;
  readonly objective: GridCoord & { readonly label: string };
}

/**
 * Public-only arena map definition.
 * Contains ONLY public terrain, collisions, spawn bounds, landmarks and camera specs.
 * Never contains secret rival positions, traps, or unauthorized state.
 */
export interface ArenaMapDefinition {
  readonly id: ArenaMapId;
  readonly name: string;
  readonly difference: string;
  readonly gridSize: 8;
  readonly palette: MapPalette;
  readonly blockedTiles: readonly GridCoord[];
  readonly voxels: readonly VoxelBlock[];
  readonly torches: readonly TorchSpec[];
  readonly spawns: readonly SpawnRegion[];
  readonly practiceEntry: PracticeEntrySpec;
  readonly previewCamera: PreviewCameraSpec;
  readonly matchCamera: MatchCameraSpec;
  readonly fallbackImage: string;
}

export const DEFAULT_MAP_ID: ArenaMapId = "ember-quarry";

const PUBLIC_SPAWN_REGIONS: readonly SpawnRegion[] = Object.freeze([
  Object.freeze({ seat: 0, minX: 0, maxX: 1, minY: 0, maxY: 3 }),
  Object.freeze({ seat: 1, minX: 2, maxX: 3, minY: 0, maxY: 3 }),
  Object.freeze({ seat: 2, minX: 4, maxX: 7, minY: 0, maxY: 3 }),
  Object.freeze({ seat: 3, minX: 0, maxX: 1, minY: 4, maxY: 7 }),
  Object.freeze({ seat: 4, minX: 2, maxX: 3, minY: 4, maxY: 7 }),
  Object.freeze({ seat: 5, minX: 4, maxX: 7, minY: 4, maxY: 7 }),
]);

function addStack(
  out: VoxelBlock[],
  x: number,
  z: number,
  height: number,
  kind: VoxelKind,
  topKind?: VoxelKind,
  boardTile?: GridCoord,
): void {
  for (let y = 0; y < height; y++) {
    const k = y === height - 1 && topKind ? topKind : kind;
    out.push(boardTile ? Object.freeze({ x, y, z, kind: k, boardTile }) : Object.freeze({ x, y, z, kind: k }));
  }
}

function buildEmberQuarryVoxels(): readonly VoxelBlock[] {
  const blocks: VoxelBlock[] = [];

  // 1. In-arena tactical obstacle blocks (linked to blockedTiles so contract mode can clear if occupied)
  // Central L-shaped slag & rust-rock pillar: (3,3), (4,3), (3,4)
  addStack(blocks, 3, 3, 2, "rock", "rock-step", { x: 3, y: 3 });
  blocks.push(Object.freeze({ x: 3, y: 2, z: 3, kind: "accent", boardTile: { x: 3, y: 3 } }));
  addStack(blocks, 4, 3, 2, "rock-dark", "rock", { x: 4, y: 3 });
  addStack(blocks, 3, 4, 1, "rock-step", "rock-step", { x: 3, y: 4 });
  // West timber buttress at (1,5)
  addStack(blocks, 1, 5, 2, "timber", "timber", { x: 1, y: 5 });
  // East quarry outcrop at (5,2) — leaves Ember Beacon at (6,1) unobstructed
  addStack(blocks, 5, 2, 2, "rock", "rock-step", { x: 5, y: 2 });

  // 2. Stepped rust-orange quarry cliff walls along north (z = -1..-3) and west (x = -1..-3)
  for (let x = -2; x <= 9; x++) {
    addStack(blocks, x, -1, x >= 5 && x <= 7 ? 1 : 2, "rock-dark", "rock");
    addStack(blocks, x, -2, (x + 10) % 3 === 0 ? 4 : 3, "rock-dark", "rock-step");
    if (x >= -1 && x <= 8) {
      addStack(blocks, x, -3, 4 + ((x + 4) % 2), "rock-dark", "rock");
    }
  }
  for (let z = 0; z <= 8; z++) {
    addStack(blocks, -1, z, z >= 3 && z <= 6 ? 1 : 2, "rock-dark", "rock");
    addStack(blocks, -2, z, z % 2 === 0 ? 3 : 4, "rock-dark", "rock-step");
    if (z <= 6) {
      addStack(blocks, -3, z, 4, "rock-dark", "rock");
    }
  }

  // East & south low quarry terrace ledges so angled camera sees full board clearly
  for (let z = -1; z <= 8; z++) {
    if (z === 1 || z === 2) continue; // open flank tunnel mouth
    addStack(blocks, 8, z, z < 3 ? 2 : 1, "rock-dark", "rock-step");
    if (z <= 4) addStack(blocks, 9, z, 2, "rock-dark", "rock");
  }
  for (let x = -1; x <= 8; x++) {
    blocks.push(Object.freeze({ x, y: -1, z: 8, kind: "floor-trim" }));
    if (x === -1 || x === 0 || x === 7 || x === 8) {
      blocks.push(Object.freeze({ x, y: 0, z: 8, kind: "rock-dark" }));
    }
  }

  // 3. Timber mine supports & tunnel archways along north-east flank (x=5..7, z=-1..0) and west flank
  // North-east timber portal frame
  addStack(blocks, 5, -1, 3, "timber");
  addStack(blocks, 8, -1, 3, "timber");
  for (let x = 5; x <= 8; x++) {
    blocks.push(Object.freeze({ x, y: 3, z: -1, kind: "timber" }));
  }
  // West tunnel timber beams
  addStack(blocks, -1, 3, 3, "timber");
  addStack(blocks, -1, 6, 3, "timber");
  for (let z = 3; z <= 6; z++) {
    blocks.push(Object.freeze({ x: -1, y: 3, z, kind: "timber" }));
  }
  // Glowing ember ore veins embedded into cliff faces
  blocks.push(
    Object.freeze({ x: 1, y: 2, z: -2, kind: "accent" }),
    Object.freeze({ x: 2, y: 1, z: -1, kind: "accent" }),
    Object.freeze({ x: 6, y: 2, z: -2, kind: "accent" }),
    Object.freeze({ x: -2, y: 2, z: 1, kind: "accent" }),
    Object.freeze({ x: -1, y: 1, z: 5, kind: "accent" }),
    Object.freeze({ x: 8, y: 1, z: 5, kind: "accent" }),
  );

  return Object.freeze(blocks);
}

function buildFrostShaftVoxels(): readonly VoxelBlock[] {
  const blocks: VoxelBlock[] = [];

  // 1. In-arena tactical obstacles: two winding glacial ridges + chasm pillars
  // West ridge: (2,2), (2,3)
  addStack(blocks, 2, 2, 2, "rock", "ice", { x: 2, y: 2 });
  addStack(blocks, 2, 3, 2, "rock-dark", "rock", { x: 2, y: 3 });
  // East ridge: (5,4), (5,5)
  addStack(blocks, 5, 4, 2, "rock-dark", "rock", { x: 5, y: 4 });
  addStack(blocks, 5, 5, 2, "rock", "ice", { x: 5, y: 5 });
  // Northern choke pillar at (4,1) and southern pillar at (3,6)
  addStack(blocks, 4, 1, 2, "ice", "ice", { x: 4, y: 1 });
  addStack(blocks, 3, 6, 1, "rock-step", "ice", { x: 3, y: 6 });

  // 2. Overhead broken stone-and-ice bridge spanning across the center (y=2.4..3)
  // Left abutment on (2,3) extending partially over (3,3), gap in center, right abutment on (5,4) extending over (4,4)
  blocks.push(
    Object.freeze({ x: 2, y: 2, z: 3, kind: "bridge" }),
    Object.freeze({ x: 3, y: 2, z: 3, kind: "bridge" }),
    Object.freeze({ x: 5, y: 2, z: 4, kind: "bridge" }),
    Object.freeze({ x: 4, y: 2, z: 4, kind: "bridge" }),
    Object.freeze({ x: 2, y: 2, z: 4, kind: "ice" }),
    Object.freeze({ x: 5, y: 2, z: 3, kind: "ice" }),
  );

  // 3. Pale stone & icy-blue shaft walls around north and west perimeter
  for (let x = -2; x <= 9; x++) {
    addStack(blocks, x, -1, x >= 1 && x <= 6 ? 1 : 2, "rock-dark", "rock");
    addStack(blocks, x, -2, (x + 10) % 2 === 0 ? 4 : 3, "rock-dark", "rock-step");
    if (x >= 0 && x <= 7) {
      blocks.push(Object.freeze({ x, y: 4, z: -2, kind: x % 3 === 0 ? "ice" : "rock" }));
    }
  }
  for (let z = 0; z <= 8; z++) {
    addStack(blocks, -1, z, z === 3 || z === 4 ? 2 : 1, "rock-dark", "rock");
    addStack(blocks, -2, z, z % 3 === 0 ? 4 : 3, "rock-dark", "rock-step");
  }
  // East shaft cliff & broken bridge anchor
  for (let z = -1; z <= 8; z++) {
    addStack(blocks, 8, z, z === 3 || z === 4 ? 2 : 1, "rock-dark", "rock");
    if (z <= 5) addStack(blocks, 9, z, 3, "rock-dark", "rock-step");
  }
  // South frozen rim
  for (let x = -1; x <= 8; x++) {
    blocks.push(Object.freeze({ x, y: -1, z: 8, kind: "floor-trim" }));
    if (x <= 0 || x >= 7) {
      blocks.push(Object.freeze({ x, y: 0, z: 8, kind: "ice" }));
    }
  }

  // Iron-dark shaft struts & ice crystal spires
  addStack(blocks, -1, -1, 4, "timber");
  addStack(blocks, 8, -1, 4, "timber");
  blocks.push(
    Object.freeze({ x: 1, y: 2, z: -1, kind: "ice" }),
    Object.freeze({ x: 5, y: 2, z: -1, kind: "ice" }),
    Object.freeze({ x: 6, y: 3, z: -2, kind: "accent" }),
    Object.freeze({ x: -1, y: 2, z: 2, kind: "accent" }),
    Object.freeze({ x: 8, y: 2, z: 3, kind: "accent" }),
    Object.freeze({ x: 8, y: 2, z: 4, kind: "ice" }),
    Object.freeze({ x: -1, y: 2, z: 5, kind: "ice" }),
  );

  return Object.freeze(blocks);
}

export const EMBER_QUARRY_MAP: ArenaMapDefinition = Object.freeze({
  id: "ember-quarry",
  name: "Ember Quarry",
  difference: "Central slag pillar splits a fast main breach from a torchlit flank tunnel.",
  gridSize: 8,
  palette: Object.freeze({
    background: 0x0e0d11,
    fogColor: 0x151114,
    fogDensity: 0.032,
    plinth: 0x1c1718,
    tileEven: 0x2c2423,
    tileOdd: 0x241d1c,
    tileSightEven: 0x4b352a,
    tileSightOdd: 0x3f2c23,
    tileOwn: 0x6f4328,
    tileObjective: 0xd96b27,
    gridLine: 0x63483b,
    borderLine: 0xd46a2c,
    rockBase: "#9e4724",
    rockHi: "#c85e2e",
    rockDark: "#382420",
    accentColor: "#ff7a1a",
    timberColor: "#5c3b22",
    bridgeColor: "#6e462a",
    torchColor: 0xff8c2a,
    hemiSky: 0xffcfb0,
    hemiGround: 0x1b1416,
    hemiIntensity: 0.9,
    keyLight: 0xffd2a6,
    keyIntensity: 1.15,
    keyPos: Object.freeze([9, 14, 10] as const),
    uiAccent: "#ff7a1a",
  }),
  blockedTiles: Object.freeze([
    Object.freeze({ x: 3, y: 3 }),
    Object.freeze({ x: 4, y: 3 }),
    Object.freeze({ x: 3, y: 4 }),
    Object.freeze({ x: 1, y: 5 }),
    Object.freeze({ x: 5, y: 2 }),
  ]),
  voxels: buildEmberQuarryVoxels(),
  torches: Object.freeze([
    Object.freeze({ x: 5, y: 2.3, z: -0.6, color: 0xff8c2a, intensity: 4.5 }),
    Object.freeze({ x: 7.4, y: 1.5, z: 0.2, color: 0xff7a1a, intensity: 4.2 }),
    Object.freeze({ x: -0.6, y: 2.1, z: 3.5, color: 0xff8c2a, intensity: 4.2 }),
    Object.freeze({ x: 3.0, y: 2.7, z: 3.0, color: 0xff6e1a, intensity: 3.8 }),
    Object.freeze({ x: 1.0, y: 2.2, z: 5.0, color: 0xff9436, intensity: 3.5 }),
  ]),
  spawns: PUBLIC_SPAWN_REGIONS,
  practiceEntry: Object.freeze({
    playerSpawn: Object.freeze({ x: 0, y: 6 }),
    objective: Object.freeze({ x: 4, y: 2, label: "Ember Beacon" }),
  }),
  previewCamera: Object.freeze({
    position: Object.freeze([10.4, 7.6, 11.2] as const),
    target: Object.freeze([3.3, 0.7, 3.1] as const),
    orbitRadius: 10.6,
    orbitHeight: 7.4,
    orbitSpeed: 0.065,
    fov: 38,
  }),
  matchCamera: Object.freeze({
    halfExtent: 5.1,
    position: Object.freeze([4.2, 10.6, 11.4] as const),
    target: Object.freeze([3.5, 0.25, 3.5] as const),
  }),
  fallbackImage: "/arenas/ember-quarry.png",
});

export const FROST_SHAFT_MAP: ArenaMapDefinition = Object.freeze({
  id: "frost-shaft",
  name: "Frost Shaft",
  difference: "Twin winding ice lanes reconnect under a broken bridge with tight chokes.",
  gridSize: 8,
  palette: Object.freeze({
    background: 0x0b1018,
    fogColor: 0x101824,
    fogDensity: 0.03,
    plinth: 0x16202e,
    tileEven: 0x2a3748,
    tileOdd: 0x222d3c,
    tileSightEven: 0x3b5875,
    tileSightOdd: 0x324c66,
    tileOwn: 0x4b779e,
    tileObjective: 0x5cc8f5,
    gridLine: 0x55718f,
    borderLine: 0x7bc9f0,
    rockBase: "#9cb0c7",
    rockHi: "#c7d7e8",
    rockDark: "#384659",
    accentColor: "#63d2ff",
    timberColor: "#2d3847",
    bridgeColor: "#7c93ad",
    torchColor: 0x7ad8ff,
    hemiSky: 0xd8ecff,
    hemiGround: 0x162030,
    hemiIntensity: 1.0,
    keyLight: 0xe6f3ff,
    keyIntensity: 1.15,
    keyPos: Object.freeze([8, 15, 11] as const),
    uiAccent: "#63d2ff",
  }),
  blockedTiles: Object.freeze([
    Object.freeze({ x: 2, y: 2 }),
    Object.freeze({ x: 2, y: 3 }),
    Object.freeze({ x: 5, y: 4 }),
    Object.freeze({ x: 5, y: 5 }),
    Object.freeze({ x: 4, y: 1 }),
    Object.freeze({ x: 3, y: 6 }),
  ]),
  voxels: buildFrostShaftVoxels(),
  torches: Object.freeze([
    Object.freeze({ x: 2.0, y: 2.7, z: 2.0, color: 0x74d8ff, intensity: 4.0 }),
    Object.freeze({ x: 5.0, y: 2.7, z: 5.0, color: 0x74d8ff, intensity: 4.0 }),
    Object.freeze({ x: 6.0, y: 2.2, z: -0.6, color: 0xffa654, intensity: 3.6 }),
    Object.freeze({ x: -0.6, y: 2.2, z: 2.0, color: 0x8de2ff, intensity: 3.6 }),
    Object.freeze({ x: 7.6, y: 2.1, z: 3.5, color: 0xff9a44, intensity: 3.4 }),
  ]),
  spawns: PUBLIC_SPAWN_REGIONS,
  practiceEntry: Object.freeze({
    playerSpawn: Object.freeze({ x: 1, y: 7 }),
    objective: Object.freeze({ x: 4, y: 3, label: "Frost Lift" }),
  }),
  previewCamera: Object.freeze({
    position: Object.freeze([10.8, 7.8, 10.8] as const),
    target: Object.freeze([3.5, 0.8, 3.2] as const),
    orbitRadius: 10.8,
    orbitHeight: 7.6,
    orbitSpeed: 0.06,
    fov: 38,
  }),
  matchCamera: Object.freeze({
    halfExtent: 5.1,
    position: Object.freeze([4.2, 10.8, 11.4] as const),
    target: Object.freeze([3.5, 0.25, 3.5] as const),
  }),
  fallbackImage: "/arenas/frost-shaft.png",
});

export const ARENA_MAPS: readonly ArenaMapDefinition[] = Object.freeze([
  EMBER_QUARRY_MAP,
  FROST_SHAFT_MAP,
]);

export function isArenaMapId(value: unknown): value is ArenaMapId {
  return value === "ember-quarry" || value === "frost-shaft";
}

export function getArenaMap(id?: string | null): ArenaMapDefinition {
  if (id === "frost-shaft") return FROST_SHAFT_MAP;
  return EMBER_QUARRY_MAP;
}

export function isBlockedTile(map: ArenaMapDefinition, x: number, y: number): boolean {
  return map.blockedTiles.some((tile) => tile.x === x && tile.y === y);
}

/** Deterministic public arena ID -> map ID mapping so two clients joining #arena=<id> load the same arena. */
export function mapIdForArenaId(arenaId: bigint): ArenaMapId {
  if (arenaId < 1n) return DEFAULT_MAP_ID;
  const index = Number((arenaId - 1n) % BigInt(ARENA_MAPS.length));
  return ARENA_MAPS[index].id;
}

/** Parses an optional ?map=<id> query parameter strictly against the public map allowlist. */
export function mapIdFromSearch(search: string): ArenaMapId | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const candidate = params.get("map");
  return isArenaMapId(candidate) ? candidate : null;
}
