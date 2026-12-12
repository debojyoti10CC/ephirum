import * as THREE from "three";
import { Character } from "./character";
import type { AuthorizedView } from "../lib/zama/view";

const GRID_SIZE = 8;
const TILE_COUNT = GRID_SIZE * GRID_SIZE;
const MAX_SEATS = 6;
const VISIBILITY_RANGE = 2;
const BOARD_CENTER = (GRID_SIZE - 1) / 2;
const CAMERA_HALF_EXTENT = 4.6;
const MAX_PIXEL_RATIO = 2;
const FACING_CAMERA = 2;

const CANVAS_ARIA_LABEL = "Ephirum 8 by 8 tactical arena view";

const COLOR_BACKGROUND = 0x0b101b;
const COLOR_PLINTH = 0x151e2e;
const COLOR_GRID_LINE = 0x3b4d6b;
const COLOR_BORDER_LINE = 0x6480a8;
const COLOR_RING_OWN = 0xf6d860;
const COLOR_RING_OPPONENT = 0xe64848;

const TILE_EVEN = new THREE.Color(0x243147);
const TILE_ODD = new THREE.Color(0x1d283b);
const TILE_SIGHT_EVEN = new THREE.Color(0x324866);
const TILE_SIGHT_ODD = new THREE.Color(0x2b3e59);
const TILE_OWN = new THREE.Color(0x455f7d);

function isGridCoord(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value < GRID_SIZE;
}

function isSeat(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value < MAX_SEATS;
}

function getCappedPixelRatio(): number {
  const raw = typeof window !== "undefined" ? window.devicePixelRatio : 1;
  return Number.isFinite(raw) && raw > 0 ? Math.min(raw, MAX_PIXEL_RATIO) : 1;
}

function createCharacter(seat: number, isOwn: boolean): Character {
  const skin = seat % MAX_SEATS;
  const label = isOwn ? "YOU" : `P${seat + 1}`;
  const tagColor = isOwn ? "#f6d860" : "#ff8a8a";
  const character = new Character(skin, label, tagColor);
  character.setRing(isOwn ? COLOR_RING_OWN : COLOR_RING_OPPONENT);
  return character;
}

function disposeCharacter(character: Character): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  character.root.traverse((obj) => {
    if (obj instanceof THREE.Sprite) {
      // Sprite geometry is a shared Three.js singleton; dispose only the per-character sprite material and tag texture.
      const material = obj.material;
      if (material.map) textures.add(material.map);
      materials.add(material);
      return;
    }
    if (obj instanceof THREE.Mesh) {
      geometries.add(obj.geometry);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const material of mats) {
        // Skin materials AND their textures are cached across characters in character.ts.
        if (!("map" in material) || !material.map) materials.add(material);
      }
    }
  });

  // Overwrite coordinates and break back-reference before detaching from scene.
  character.place(0, 0, FACING_CAMERA);
  delete character.root.userData.character;
  character.dispose();

  for (const texture of textures) texture.dispose();
  for (const material of materials) material.dispose();
  for (const geometry of geometries) geometry.dispose();
}

export class ArenaView {
  private readonly container: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.OrthographicCamera;
  private readonly charactersGroup: THREE.Group;
  private readonly tiles: THREE.InstancedMesh;
  private readonly arenaGeometries: THREE.BufferGeometry[] = [];
  private readonly arenaMaterials: THREE.Material[] = [];

  private resizeObserver: ResizeObserver | null = null;
  private ownCharacter: Character | null = null;
  private readonly opponents = new Map<number, Character>();
  private width = 0;
  private height = 0;
  private pixelRatio = 0;
  private disposed = false;

  constructor(container: HTMLElement) {
    if (!container) {
      throw new Error("ArenaView requires a container element");
    }
    this.container = container;

    const canvas = document.createElement("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", CANVAS_ARIA_LABEL);
    canvas.style.display = "block";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    this.canvas = canvas;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    } catch (error) {
      throw new Error("Failed to create WebGL context for ArenaView", { cause: error });
    }
    if (!renderer.getContext()) {
      renderer.dispose();
      throw new Error("Failed to create WebGL context for ArenaView");
    }
    this.renderer = renderer;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = false;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(COLOR_BACKGROUND);

    this.camera = new THREE.OrthographicCamera(
      -CAMERA_HALF_EXTENT,
      CAMERA_HALF_EXTENT,
      CAMERA_HALF_EXTENT,
      -CAMERA_HALF_EXTENT,
      0.1,
      50,
    );
    this.camera.position.set(BOARD_CENTER, 10.5, BOARD_CENTER + 7.7);
    this.camera.lookAt(BOARD_CENTER, 0.25, BOARD_CENTER);

    this.charactersGroup = new THREE.Group();
    this.scene.add(this.charactersGroup);

    try {
      const hemi = new THREE.HemisphereLight(0xdbe8ff, 0x263142, 1.25);
      const key = new THREE.DirectionalLight(0xfff4e0, 1.35);
      key.position.set(10, 16, 12);
      this.scene.add(hemi, key);

      this.tiles = this.buildArenaBoard();
      this.resetTileColors();

      this.container.appendChild(this.canvas);
      this.resize(this.container.clientWidth, this.container.clientHeight);

      if (typeof ResizeObserver !== "undefined") {
        this.resizeObserver = new ResizeObserver((entries) => {
          if (this.disposed) return;
          const entry = entries[entries.length - 1];
          const nextWidth = entry ? entry.contentRect.width : this.container.clientWidth;
          const nextHeight = entry ? entry.contentRect.height : this.container.clientHeight;
          this.resize(nextWidth, nextHeight);
        });
        this.resizeObserver.observe(this.container);
      }
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  render(view: AuthorizedView): void {
    if (this.disposed) return;

    if (
      !isSeat(view.seat) ||
      !isGridCoord(view.own.x) ||
      !isGridCoord(view.own.y) ||
      !Number.isInteger(view.own.hp) ||
      view.own.hp < 0 || view.own.hp > 3 ||
      typeof view.round !== "bigint" || view.round < 1n || view.opponents.length !== 5
    ) {
      this.clear();
      throw new Error("Invalid authorized view");
    }

    const nextVisible = new Map<number, { x: number; y: number }>();
    const seats = new Set<number>();
    for (const opponent of view.opponents) {
      if (!isSeat(opponent.seat) || opponent.seat === view.seat || seats.has(opponent.seat)) {
        this.clear();
        throw new Error("Invalid opponent seat in authorized view");
      }
      seats.add(opponent.seat);
      if (!opponent.visible) continue;
      if (
        !isSeat(opponent.seat) ||
        opponent.seat === view.seat ||
        !isGridCoord(opponent.x) ||
        !isGridCoord(opponent.y) || view.own.hp === 0 ||
        Math.abs(opponent.x - view.own.x) + Math.abs(opponent.y - view.own.y) > VISIBILITY_RANGE
      ) {
        this.clear();
        throw new Error("Invalid visible opponent in authorized view");
      }
      nextVisible.set(opponent.seat, { x: opponent.x, y: opponent.y });
    }

    // Own character: remove and dispose when HP reaches zero; never keep hidden at last tile.
    if (view.own.hp === 0) {
      if (this.ownCharacter) {
        disposeCharacter(this.ownCharacter);
        this.ownCharacter = null;
      }
      this.resetTileColors();
    } else {
      const ownSkin = view.seat % MAX_SEATS;
      if (this.ownCharacter && this.ownCharacter.skin !== ownSkin) {
        disposeCharacter(this.ownCharacter);
        this.ownCharacter = null;
      }
      if (!this.ownCharacter) {
        this.ownCharacter = createCharacter(view.seat, true);
        this.charactersGroup.add(this.ownCharacter.root);
      }
      this.ownCharacter.place(view.own.x, view.own.y, FACING_CAMERA);
      this.highlightSightRange(view.own.x, view.own.y);
    }

    // Remove and dispose every opponent not currently visible in this authorized view.
    for (const [seat, character] of this.opponents) {
      if (!nextVisible.has(seat)) {
        disposeCharacter(character);
        this.opponents.delete(seat);
      }
    }

    // Create or reposition only visible opponents.
    for (const [seat, pos] of nextVisible) {
      let character = this.opponents.get(seat);
      if (!character) {
        character = createCharacter(seat, false);
        this.charactersGroup.add(character.root);
        this.opponents.set(seat, character);
      }
      character.place(pos.x, pos.y, FACING_CAMERA);
    }

    this.draw();
  }

  clear(): void {
    if (this.disposed) return;
    this.disposeAllCharacters();
    this.resetTileColors();
    this.draw();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    this.disposeAllCharacters();

    if (this.tiles) {
      this.tiles.dispose();
    }
    for (const material of this.arenaMaterials) material.dispose();
    for (const geometry of this.arenaGeometries) geometry.dispose();
    this.arenaMaterials.length = 0;
    this.arenaGeometries.length = 0;
    this.scene.clear();

    const gl = this.renderer.getContext();
    if (gl && !gl.isContextLost()) {
      this.renderer.clear();
    }
    this.renderer.dispose();
    this.canvas.remove();
  }

  private buildArenaBoard(): THREE.InstancedMesh {
    const plinthGeometry = new THREE.BoxGeometry(GRID_SIZE + 0.36, 0.26, GRID_SIZE + 0.36);
    const plinthMaterial = new THREE.MeshLambertMaterial({ color: COLOR_PLINTH });
    const plinth = new THREE.Mesh(plinthGeometry, plinthMaterial);
    plinth.position.set(BOARD_CENTER, -0.15, BOARD_CENTER);
    this.scene.add(plinth);
    this.arenaGeometries.push(plinthGeometry);
    this.arenaMaterials.push(plinthMaterial);

    const tileGeometry = new THREE.BoxGeometry(0.94, 0.04, 0.94);
    const tileMaterial = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const tiles = new THREE.InstancedMesh(tileGeometry, tileMaterial, TILE_COUNT);
    const matrix = new THREE.Matrix4();
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        matrix.makeTranslation(x, -0.02, y);
        tiles.setMatrixAt(y * GRID_SIZE + x, matrix);
      }
    }
    tiles.instanceMatrix.needsUpdate = true;
    this.scene.add(tiles);
    this.arenaGeometries.push(tileGeometry);
    this.arenaMaterials.push(tileMaterial);

    // Inner grid lines spanning [-0.5, 7.5] on X and Z.
    const gridPositions: number[] = [];
    const min = -0.5;
    const max = GRID_SIZE - 0.5;
    for (let i = 1; i < GRID_SIZE; i++) {
      const coord = min + i;
      gridPositions.push(coord, 0.004, min, coord, 0.004, max);
      gridPositions.push(min, 0.004, coord, max, 0.004, coord);
    }
    const gridGeometry = new THREE.BufferGeometry();
    gridGeometry.setAttribute("position", new THREE.Float32BufferAttribute(gridPositions, 3));
    const gridMaterial = new THREE.LineBasicMaterial({
      color: COLOR_GRID_LINE,
      transparent: true,
      opacity: 0.55,
    });
    const gridLines = new THREE.LineSegments(gridGeometry, gridMaterial);
    this.scene.add(gridLines);
    this.arenaGeometries.push(gridGeometry);
    this.arenaMaterials.push(gridMaterial);

    // Outer 8x8 boundary border.
    const borderPositions = [
      min, 0.008, min, max, 0.008, min,
      max, 0.008, min, max, 0.008, max,
      max, 0.008, max, min, 0.008, max,
      min, 0.008, max, min, 0.008, min,
    ];
    const borderGeometry = new THREE.BufferGeometry();
    borderGeometry.setAttribute("position", new THREE.Float32BufferAttribute(borderPositions, 3));
    const borderMaterial = new THREE.LineBasicMaterial({ color: COLOR_BORDER_LINE });
    const borderLines = new THREE.LineSegments(borderGeometry, borderMaterial);
    this.scene.add(borderLines);
    this.arenaGeometries.push(borderGeometry);
    this.arenaMaterials.push(borderMaterial);

    return tiles;
  }

  private resetTileColors(): void {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const index = y * GRID_SIZE + x;
        this.tiles.setColorAt(index, (x + y) % 2 === 0 ? TILE_EVEN : TILE_ODD);
      }
    }
    if (this.tiles.instanceColor) {
      this.tiles.instanceColor.needsUpdate = true;
    }
  }

  private highlightSightRange(ownX: number, ownY: number): void {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const index = y * GRID_SIZE + x;
        const even = (x + y) % 2 === 0;
        const dist = Math.abs(x - ownX) + Math.abs(y - ownY);
        if (dist === 0) {
          this.tiles.setColorAt(index, TILE_OWN);
        } else if (dist <= VISIBILITY_RANGE) {
          this.tiles.setColorAt(index, even ? TILE_SIGHT_EVEN : TILE_SIGHT_ODD);
        } else {
          this.tiles.setColorAt(index, even ? TILE_EVEN : TILE_ODD);
        }
      }
    }
    if (this.tiles.instanceColor) {
      this.tiles.instanceColor.needsUpdate = true;
    }
  }

  private disposeAllCharacters(): void {
    if (this.ownCharacter) {
      disposeCharacter(this.ownCharacter);
      this.ownCharacter = null;
    }
    for (const character of this.opponents.values()) {
      disposeCharacter(character);
    }
    this.opponents.clear();
  }

  private resize(rawWidth: number, rawHeight: number): void {
    if (this.disposed) return;

    const nextWidth = Math.max(0, Math.round(rawWidth));
    const nextHeight = Math.max(0, Math.round(rawHeight));
    if (nextWidth === 0 || nextHeight === 0) {
      this.width = 0;
      this.height = 0;
      return;
    }

    const nextPixelRatio = getCappedPixelRatio();
    if (
      nextWidth === this.width &&
      nextHeight === this.height &&
      nextPixelRatio === this.pixelRatio
    ) {
      return;
    }

    this.width = nextWidth;
    this.height = nextHeight;
    this.pixelRatio = nextPixelRatio;

    this.renderer.setPixelRatio(nextPixelRatio);
    this.renderer.setSize(nextWidth, nextHeight, false);

    const aspect = nextWidth / nextHeight;
    const halfWidth = aspect >= 1 ? CAMERA_HALF_EXTENT * aspect : CAMERA_HALF_EXTENT;
    const halfHeight = aspect >= 1 ? CAMERA_HALF_EXTENT : CAMERA_HALF_EXTENT / aspect;
    this.camera.left = -halfWidth;
    this.camera.right = halfWidth;
    this.camera.top = halfHeight;
    this.camera.bottom = -halfHeight;
    this.camera.updateProjectionMatrix();

    this.draw();
  }

  private draw(): void {
    if (this.disposed || this.width === 0 || this.height === 0) return;
    this.renderer.render(this.scene, this.camera);
  }
}
