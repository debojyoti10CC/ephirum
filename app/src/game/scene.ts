/**
 * Adapted for Ephirum. MIT License.
 * Copyright (c) 2026 codeswithroh. Adapted for Ephirum Offline Practice.
 */
import * as THREE from "three";
import { TEX, THEMES, themeTextures } from "./textures";
import { Character, SKINS, makeSword } from "./character";
import { MAP_H, MAP_W, charAt, lineOfSight, mapId as currentMapId, setMap } from "../lib/map";

const VISION_R2_DEFAULT = 20;
const DAY_R2_DEFAULT = 50;

const mat = (map: THREE.Texture, extra: THREE.MeshLambertMaterialParameters = {}) =>
  new THREE.MeshLambertMaterial({ map, ...extra });

/** Builds instanced block meshes for the static 24×24 map, in the given arena theme. */
function buildTerrain(theme: number) {
  const group = new THREE.Group();
  const t = themeTextures(theme);
  const glow = THEMES[theme].liquidGlow;
  const isWinterRidge = theme === 3;
  const isChristmasVillage = theme === 4;
  const box = new THREE.BoxGeometry(1, 1, 1);
  const grass = [t.side, t.side, t.top, t.dirt, t.side, t.side].map((x) => mat(x));
  const cobble = mat(t.wall);
  const log = [t.logSide, t.logSide, t.logTop, t.logTop, t.logSide, t.logSide].map((x) => mat(x));
  const leaves = mat(t.leaves, { alphaTest: 0.5, side: THREE.DoubleSide });
  const water = glow
    ? new THREE.MeshBasicMaterial({ map: t.liquid })
    : new THREE.MeshLambertMaterial({
        map: t.liquid,
        transparent: true,
        opacity: isWinterRidge ? 0.92 : isChristmasVillage ? 0.9 : 0.85,
      });
  const dirt = mat(t.dirt);

  const cells = {
    grass: [] as THREE.Vector3[],
    cobble: [] as THREE.Vector3[],
    log: [] as THREE.Vector3[],
    leaves: [] as THREE.Vector3[],
    water: [] as THREE.Vector3[],
    dirt: [] as THREE.Vector3[],
  };
  const tall: THREE.Vector3[] = [];
  const pineTrees: { x: number; z: number; edge: boolean }[] = [];
  const wallTops: { x: number; z: number }[] = [];

  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const c = charAt(x, y, theme);
      if (c === "~") {
        cells.water.push(new THREE.Vector3(x, -0.62, y));
        cells.dirt.push(new THREE.Vector3(x, -1.5, y));
      } else {
        cells.grass.push(new THREE.Vector3(x, -0.5, y));
      }
      if (c === "#") {
        cells.cobble.push(new THREE.Vector3(x, 0.5, y), new THREE.Vector3(x, 1.5, y));
        if (isWinterRidge || isChristmasVillage) wallTops.push({ x, z: y });
      } else if (c === "T") {
        const edge = x === 0 || y === 0 || x === MAP_W - 1 || y === MAP_H - 1;
        if (isWinterRidge || isChristmasVillage) {
          pineTrees.push({ x, z: y, edge });
        } else if (edge) {
          cells.leaves.push(new THREE.Vector3(x, 0.55, y));
        } else {
          cells.log.push(new THREE.Vector3(x, 0.5, y), new THREE.Vector3(x, 1.5, y));
          cells.leaves.push(new THREE.Vector3(x, 2.5, y));
        }
      } else if (c === '"') {
        tall.push(new THREE.Vector3(x, 0, y));
      }
    }
  }

  const instanced = (
    list: THREE.Vector3[],
    material: THREE.Material | THREE.Material[],
    scale = 1,
    shadows = true,
  ) => {
    const mesh = new THREE.InstancedMesh(box, material, list.length);
    const m = new THREE.Matrix4();
    list.forEach((p, i) =>
      mesh.setMatrixAt(i, m.compose(p, new THREE.Quaternion(), new THREE.Vector3(scale, scale, scale))),
    );
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  const instancedBoxes = (
    list: { pos: THREE.Vector3; scale: THREE.Vector3; color?: number }[],
    material: THREE.Material,
    shadows = true,
  ) => {
    if (!list.length) return null;
    const mesh = new THREE.InstancedMesh(box, material, list.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    list.forEach((entry, idx) => {
      mesh.setMatrixAt(idx, m.compose(entry.pos, q, entry.scale));
      if (entry.color !== undefined) mesh.setColorAt(idx, new THREE.Color(entry.color));
    });
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  instanced(cells.grass, grass, 1, false);
  instanced(cells.dirt, dirt, 1, false);
  instanced(cells.water, water, 1, false);
  instanced(cells.cobble, cobble);
  if (cells.log.length) instanced(cells.log, log);
  if (cells.leaves.length) instanced(cells.leaves, leaves, 1.1);

  if (isWinterRidge || isChristmasVillage) {
    // Tiered voxel pines (frozen pines on Winter Ridge; decorated holiday pines on Christmas Village).
    const pineTrunks: { pos: THREE.Vector3; scale: THREE.Vector3 }[] = [];
    const pineTiers: { pos: THREE.Vector3; scale: THREE.Vector3 }[] = [];
    const snowCaps: { pos: THREE.Vector3; scale: THREE.Vector3 }[] = [];
    const ornaments: { pos: THREE.Vector3; scale: THREE.Vector3; color: number }[] = [];
    const starToppers: { pos: THREE.Vector3; scale: THREE.Vector3 }[] = [];
    const giftBoxes: { pos: THREE.Vector3; scale: THREE.Vector3; color: number }[] = [];
    const giftRibbons: { pos: THREE.Vector3; scale: THREE.Vector3 }[] = [];

    const ornamentPalette = [0xff3b3b, 0xffd23f, 0x4be3ff, 0xff7ad9];
    const giftPalette = [0xd6242c, 0x237a3e, 0x2958b8];

    for (const p of pineTrees) {
      if (p.edge) {
        pineTiers.push(
          { pos: new THREE.Vector3(p.x, 0.52, p.z), scale: new THREE.Vector3(0.98, 0.72, 0.98) },
          { pos: new THREE.Vector3(p.x, 1.1, p.z), scale: new THREE.Vector3(0.66, 0.56, 0.66) },
        );
        snowCaps.push({ pos: new THREE.Vector3(p.x, 1.44, p.z), scale: new THREE.Vector3(0.42, 0.16, 0.42) });
      } else {
        pineTrunks.push({ pos: new THREE.Vector3(p.x, 0.7, p.z), scale: new THREE.Vector3(0.44, 1.4, 0.44) });
        pineTiers.push(
          { pos: new THREE.Vector3(p.x, 1.42, p.z), scale: new THREE.Vector3(1.22, 0.68, 1.22) },
          { pos: new THREE.Vector3(p.x, 2.12, p.z), scale: new THREE.Vector3(0.92, 0.66, 0.92) },
          { pos: new THREE.Vector3(p.x, 2.76, p.z), scale: new THREE.Vector3(0.58, 0.6, 0.58) },
        );
        snowCaps.push({ pos: new THREE.Vector3(p.x, 3.14, p.z), scale: new THREE.Vector3(0.38, 0.18, 0.38) });

        if (isChristmasVillage) {
          starToppers.push({ pos: new THREE.Vector3(p.x, 3.38, p.z), scale: new THREE.Vector3(0.3, 0.3, 0.3) });
          const offsets: [number, number, number][] = [
            [0.58, 1.38, 0.26],
            [-0.58, 1.44, -0.24],
            [0.24, 1.36, -0.58],
            [-0.26, 1.48, 0.58],
            [0.42, 2.1, 0.22],
            [-0.42, 2.16, -0.2],
            [0.2, 2.72, 0.26],
            [-0.22, 2.74, -0.24],
          ];
          offsets.forEach(([ox, oy, oz], idx) => {
            ornaments.push({
              pos: new THREE.Vector3(p.x + ox, oy, p.z + oz),
              scale: new THREE.Vector3(0.16, 0.16, 0.16),
              color: ornamentPalette[(p.x + p.z + idx) % ornamentPalette.length],
            });
          });
          // Decorative wrapped gift crates tucked visibly around the base of each Christmas pine.
          for (const [gx, gz, idx] of [
            [-0.34, 0.34, 0],
            [0.35, -0.32, 1],
            [0.32, 0.34, 2],
          ] as const) {
            giftBoxes.push({
              pos: new THREE.Vector3(p.x + gx, 0.21, p.z + gz),
              scale: new THREE.Vector3(0.4, 0.42, 0.4),
              color: giftPalette[(p.x + p.z + idx) % giftPalette.length],
            });
            giftRibbons.push(
              { pos: new THREE.Vector3(p.x + gx, 0.22, p.z + gz), scale: new THREE.Vector3(0.42, 0.44, 0.09) },
              { pos: new THREE.Vector3(p.x + gx, 0.22, p.z + gz), scale: new THREE.Vector3(0.09, 0.44, 0.42) },
            );
          }
        }
      }
    }

    if (pineTrunks.length) {
      const trunkMesh = new THREE.InstancedMesh(box, log, pineTrunks.length);
      const tm = new THREE.Matrix4();
      const tq = new THREE.Quaternion();
      pineTrunks.forEach((entry, idx) => trunkMesh.setMatrixAt(idx, tm.compose(entry.pos, tq, entry.scale)));
      trunkMesh.castShadow = true;
      trunkMesh.receiveShadow = true;
      group.add(trunkMesh);
    }
    instancedBoxes(pineTiers, leaves);
    instancedBoxes(
      snowCaps,
      new THREE.MeshLambertMaterial({ color: isWinterRidge ? 0xe5f4ff : 0xf7faff }),
      false,
    );

    // Snow-capped ridge ledges on Winter Ridge; pitched snowy cabin roofs & warm glowing windows on Christmas Village.
    const roofSlabs: { pos: THREE.Vector3; scale: THREE.Vector3 }[] = [];
    const cabinWindows: { pos: THREE.Vector3; scale: THREE.Vector3 }[] = [];
    for (const w of wallTops) {
      if (isChristmasVillage) {
        roofSlabs.push(
          { pos: new THREE.Vector3(w.x, 2.13, w.z), scale: new THREE.Vector3(1.12, 0.24, 1.12) },
          { pos: new THREE.Vector3(w.x, 2.34, w.z), scale: new THREE.Vector3(0.76, 0.2, 0.76) },
        );
        if ((w.x + w.z) % 2 === 0) {
          if (charAt(w.x, w.z + 1, theme) === ".") {
            cabinWindows.push({ pos: new THREE.Vector3(w.x, 1.25, w.z + 0.52), scale: new THREE.Vector3(0.36, 0.36, 0.05) });
          } else if (charAt(w.x, w.z - 1, theme) === ".") {
            cabinWindows.push({ pos: new THREE.Vector3(w.x, 1.25, w.z - 0.52), scale: new THREE.Vector3(0.36, 0.36, 0.05) });
          }
        }
      } else {
        roofSlabs.push({ pos: new THREE.Vector3(w.x, 2.1, w.z), scale: new THREE.Vector3(1.04, 0.2, 1.04) });
      }
    }
    instancedBoxes(
      roofSlabs,
      new THREE.MeshLambertMaterial({ color: isWinterRidge ? 0xe3f2ff : 0xf6f9ff }),
      false,
    );

    if (isWinterRidge) {
      // Sculpted mounded voxel snowdrifts on '"' cover tiles plus blue-ice crystal glints.
      const drifts: { pos: THREE.Vector3; scale: THREE.Vector3 }[] = [];
      for (const p of tall) {
        drifts.push(
          { pos: new THREE.Vector3(p.x, 0.13, p.z), scale: new THREE.Vector3(0.9, 0.24, 0.9) },
          { pos: new THREE.Vector3(p.x + 0.12, 0.27, p.z - 0.08), scale: new THREE.Vector3(0.58, 0.18, 0.62) },
        );
      }
      instancedBoxes(drifts, new THREE.MeshLambertMaterial({ color: 0xeaf5ff }), false);
      const icePools = [
        [18, 2.5],
        [8.5, 9.5],
        [15.5, 13.5],
        [5, 20.5],
      ] as const;
      for (const [ix, iz] of icePools) {
        const iceGlow = new THREE.PointLight(0x58ccff, 4.5, 6, 1.5);
        iceGlow.position.set(ix, 0.65, iz);
        group.add(iceGlow);
      }
    }

    if (isChristmasVillage) {
      instancedBoxes(ornaments, new THREE.MeshBasicMaterial({ color: 0xffffff }), false);
      instancedBoxes(starToppers, new THREE.MeshBasicMaterial({ color: 0xffe066 }), false);
      instancedBoxes(cabinWindows, new THREE.MeshBasicMaterial({ color: 0xffcf6e }), false);
      instancedBoxes(giftBoxes, new THREE.MeshLambertMaterial({ color: 0xffffff }));
      instancedBoxes(giftRibbons, new THREE.MeshBasicMaterial({ color: 0xffdf5e }), false);

      // Mounded snowy hedges along village lanes.
      const snowBanks: { pos: THREE.Vector3; scale: THREE.Vector3 }[] = [];
      for (const p of tall) {
        snowBanks.push({ pos: new THREE.Vector3(p.x, 0.14, p.z), scale: new THREE.Vector3(0.86, 0.26, 0.86) });
      }
      instancedBoxes(snowBanks, new THREE.MeshLambertMaterial({ color: 0xf1f6fc }), false);

      // Warm voxel street & cabin lanterns around the Decorated Tree Plaza and cabin eaves (mounted on solid # wall corners).
      const lanternSpots: [number, number, number][] = [
        [5, 2.6, 7],
        [18, 2.6, 7],
        [5, 2.6, 16],
        [18, 2.6, 16],
        [3, 2.6, 10],
        [20, 2.6, 10],
        [3, 2.6, 13],
        [20, 2.6, 13],
        [5, 2.6, 2],
        [18, 2.6, 2],
        [5, 2.6, 21],
        [18, 2.6, 21],
      ];
      const lanternPosts: { pos: THREE.Vector3; scale: THREE.Vector3 }[] = [];
      const lanternCores: { pos: THREE.Vector3; scale: THREE.Vector3 }[] = [];
      for (const [lx, ly, lz] of lanternSpots) {
        lanternPosts.push(
          { pos: new THREE.Vector3(lx, ly + 0.22, lz), scale: new THREE.Vector3(0.34, 0.08, 0.34) },
          { pos: new THREE.Vector3(lx, ly - 0.18, lz), scale: new THREE.Vector3(0.26, 0.08, 0.26) },
        );
        lanternCores.push({ pos: new THREE.Vector3(lx, ly + 0.02, lz), scale: new THREE.Vector3(0.24, 0.3, 0.24) });
        const light = new THREE.PointLight(0xffb84d, 7.5, 7.5, 1.4);
        light.position.set(lx, ly + 0.05, lz);
        group.add(light);
      }
      instancedBoxes(lanternPosts, new THREE.MeshLambertMaterial({ color: 0x26232c }), false);
      instancedBoxes(lanternCores, new THREE.MeshBasicMaterial({ color: 0xffd27a }), false);
    }
  }

  // Tall grass / frosted brush: two crossed quads per tile.
  const quad = new THREE.PlaneGeometry(1, 1);
  const grassMat = new THREE.MeshLambertMaterial({ map: t.plant, alphaTest: 0.4, side: THREE.DoubleSide });
  const tallMesh = new THREE.InstancedMesh(quad, grassMat, tall.length * 4);
  const m = new THREE.Matrix4();
  let i = 0;
  for (const p of tall) {
    for (const [ox, oz] of [
      [-0.2, -0.2],
      [0.2, 0.2],
    ]) {
      for (const rot of [Math.PI / 4, -Math.PI / 4]) {
        tallMesh.setMatrixAt(
          i++,
          m.compose(
            new THREE.Vector3(p.x + ox, 0.45, p.z + oz),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0)),
            new THREE.Vector3(0.9, 0.9, 0.9),
          ),
        );
      }
    }
  }
  group.add(tallMesh);

  // Lava glows: warm lights over the pools.
  if (glow) {
    const pools = new Map<string, THREE.Vector3>();
    for (const w of cells.water) pools.set(`${Math.floor(w.x / 6)},${Math.floor(w.z / 6)}`, w);
    for (const w of [...pools.values()].slice(0, 6)) {
      const l = new THREE.PointLight(0xff6a20, 6, 5, 1.5);
      l.position.set(w.x, 0.6, w.z);
      group.add(l);
    }
  }
  return group;
}

function buildSky(scene: THREE.Scene) {
  scene.background = new THREE.Color(0x05070f);
  scene.fog = new THREE.Fog(0x05070f, 16, 40);
  const starGeo = new THREE.BufferGeometry();
  const pts: number[] = [];
  let seed = 0x5eed1234;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 700; i++) {
    const th = rand() * Math.PI * 2;
    const ph = rand() * Math.PI * 0.45;
    const r = 60;
    pts.push(12 + r * Math.cos(th) * Math.sin(ph), 10 + r * Math.cos(ph), 12 + r * Math.sin(th) * Math.sin(ph));
  }
  starGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.35, fog: false }));
  scene.add(stars);
  // Square moon for the voxel sky.
  const moon = new THREE.Mesh(
    new THREE.PlaneGeometry(5, 5),
    new THREE.MeshBasicMaterial({ color: 0xeef2ff, fog: false }),
  );
  moon.position.set(-14, 34, -30);
  moon.lookAt(12, 0, 12);
  scene.add(moon);
  return { stars, moon };
}

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

export interface PracticeSceneHandle {
  readonly isFallback: boolean;
  readonly domElement: HTMLCanvasElement;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  theme: number;
  day: boolean;
  viewR2: number;
  zoneTarget: number;
  readonly characters: Map<number, Character>;
  follow: THREE.Vector2 | null;
  cameraMode: "game" | "lobby" | "overview" | "hero";
  heroAt: THREE.Vector2;
  fullReveal: boolean;
  readonly explored: Uint8Array;
  onFrame: (dt: number, t: number) => void;
  setMap(id: number): void;
  setDaylight(on: boolean): void;
  spectatorLight(): void;
  setViewer(x: number, y: number, alive: boolean): void;
  fogAlphaAt(x: number, y: number): number;
  clearFog(): void;
  resetMemory(): void;
  setTorch(x: number, y: number, on: boolean): void;
  setChests(list: { x: number; y: number; kind: number }[]): void;
  burst(x: number, y: number, z: number, color: number, n?: number): void;
  arrow(x0: number, y0: number, x1: number, y1: number): void;
  hitStop(ms?: number): void;
  floatText(x: number, y: number, text: string, color?: string, size?: number): void;
  dust(x: number, y: number): void;
  setHeard(x: number, y: number, mask: number): void;
  setGuide(x: number, y: number, target: { x: number; y: number } | null): void;
  pickTile(clientX: number, clientY: number): { x: number; y: number } | null;
  setCanvasMeta(skin: number, name: string): void;
  shakeCamera(dx: number, dy: number): void;
  renderNow(): void;
  captureDataUrl(): string;
  dispose(): void;
}

export class ArenaScene implements PracticeSceneHandle {
  readonly isFallback = false;
  readonly renderer: THREE.WebGLRenderer;
  readonly domElement: HTMLCanvasElement;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
  private terrain: THREE.Group | null = null;
  private ambient = new THREE.AmbientLight(0x6070a0, 0.32);
  private moonLight = new THREE.DirectionalLight(0x9fb0ff, 0.4);
  theme = -1;
  private sky: { stars: THREE.Points; moon: THREE.Mesh } | null = null;
  day = false;
  viewR2 = VISION_R2_DEFAULT;
  private torch = new THREE.PointLight(0xffb060, 30, 9, 1.6);
  private fogTex: THREE.DataTexture;
  private fogData = new Uint8Array(MAP_W * MAP_H * 4);
  private viewerKey = "";
  private fogPlane: THREE.Mesh;
  private fogTop: THREE.Mesh;
  private border: THREE.Mesh[] = [];
  private borderTex = TEX.border().clone();
  private zoneShown = 12;
  zoneTarget = 12;
  private chests = new Map<string, THREE.Group>();
  private particles: Particle[] = [];
  private arrows: { mesh: THREE.Group; from: THREE.Vector3; to: THREE.Vector3; t: number }[] = [];
  private camTarget = new THREE.Vector3(12, 0, 12);
  private clock = new THREE.Clock();
  readonly characters = new Map<number, Character>();
  follow: THREE.Vector2 | null = null;
  cameraMode: "game" | "lobby" | "overview" | "hero" = "game";
  heroAt = new THREE.Vector2(11.5, 12);
  private props = new THREE.Group();
  private heroChar: Character | null = null;
  private lurkers: Character[] = [];
  private embers: { mesh: THREE.Mesh; vy: number; life: number }[] = [];
  private fireLight: THREE.PointLight | null = null;
  fullReveal = false;
  private orbit = 0;
  /** Tiles this player has ever had in view: drawn as remembered (dimmer) rather than unknown. */
  readonly explored = new Uint8Array(MAP_W * MAP_H);
  private freezeUntil = 0;
  private floaters: { sprite: THREE.Sprite; vy: number; life: number }[] = [];
  private heardArcs: THREE.Mesh[] = [];
  private guide: THREE.Mesh;
  private ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private raycaster = new THREE.Raycaster();
  private resizeObserver: ResizeObserver | null = null;
  private shakeOffset = new THREE.Vector2(0, 0);
  private disposed = false;
  onFrame: (dt: number, t: number) => void = () => {};

  constructor(
    private container: HTMLElement,
    options: { initialMap?: number; reducedMotion?: boolean } = {},
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    if (!this.renderer.getContext()) {
      this.renderer.dispose();
      throw new Error("WebGL context unavailable");
    }
    this.domElement = this.renderer.domElement;
    this.domElement.style.display = "block";
    this.domElement.style.width = "100%";
    this.domElement.style.height = "100%";
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.domElement);

    this.sky = buildSky(this.scene);
    this.scene.add(this.ambient);
    const moonLight = this.moonLight;
    moonLight.position.set(-8, 20, -6);
    moonLight.target.position.set(12, 0, 12);
    moonLight.castShadow = true;
    moonLight.shadow.mapSize.set(1024, 1024);
    Object.assign(moonLight.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 60 });
    this.scene.add(moonLight, moonLight.target);
    this.torch.position.set(12, 1.6, 12);
    this.scene.add(this.torch);

    // Fog of war: a soft alpha texture over the ground and over the wall tops.
    this.fogTex = new THREE.DataTexture(this.fogData, MAP_W, MAP_H, THREE.RGBAFormat);
    this.fogTex.magFilter = THREE.LinearFilter;
    this.fogTex.minFilter = THREE.LinearFilter;
    const fogMat = new THREE.MeshBasicMaterial({ map: this.fogTex, transparent: true, depthWrite: false, fog: false });
    this.fogPlane = new THREE.Mesh(new THREE.PlaneGeometry(MAP_W, MAP_H), fogMat);
    this.fogPlane.rotation.x = -Math.PI / 2;
    this.fogPlane.position.set(MAP_W / 2 - 0.5, 0.04, MAP_H / 2 - 0.5);
    this.fogPlane.renderOrder = 5;
    this.fogTop = this.fogPlane.clone();
    this.fogTop.position.y = 2.06;
    this.scene.add(this.fogPlane, this.fogTop);

    // World border: four shimmering walls.
    this.borderTex.wrapS = this.borderTex.wrapT = THREE.RepeatWrapping;
    const borderMat = new THREE.MeshBasicMaterial({
      map: this.borderTex,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      opacity: 0.85,
      fog: false,
      blending: THREE.AdditiveBlending,
    });
    for (let i = 0; i < 4; i++) {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(1, 4), borderMat);
      this.border.push(wall);
      this.scene.add(wall);
    }
    this.layoutBorder(12);

    // Hearing compass: eight arcs around the player, lit for octants where someone unseen is close.
    const arcMat = new THREE.MeshBasicMaterial({
      color: 0xff4040,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
    });
    for (let k = 0; k < 8; k++) {
      const center = Math.PI / 2 - (k * Math.PI) / 4;
      const arc = new THREE.Mesh(
        new THREE.RingGeometry(1.15, 1.45, 12, 1, center - Math.PI / 9, (Math.PI * 2) / 9),
        arcMat.clone(),
      );
      arc.rotation.x = -Math.PI / 2;
      arc.renderOrder = 6;
      this.heardArcs.push(arc);
      this.scene.add(arc);
    }

    // Guide arrow toward the safe zone.
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.55);
    shape.lineTo(0.35, 0.05);
    shape.lineTo(0.12, 0.05);
    shape.lineTo(0.12, -0.45);
    shape.lineTo(-0.12, -0.45);
    shape.lineTo(-0.12, 0.05);
    shape.lineTo(-0.35, 0.05);
    shape.closePath();
    this.guide = new THREE.Mesh(
      new THREE.ShapeGeometry(shape),
      new THREE.MeshBasicMaterial({
        color: 0x8fd8ff,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        fog: false,
        side: THREE.DoubleSide,
      }),
    );
    this.guide.rotation.x = -Math.PI / 2;
    this.guide.visible = false;
    this.guide.renderOrder = 7;
    this.scene.add(this.guide);

    this.setMap(options.initialMap ?? currentMapId);
    this.resize();
    window.addEventListener("resize", this.resize);
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.disposed) this.resize();
      });
      this.resizeObserver.observe(container);
    }
    if (!options.reducedMotion) {
      this.renderer.setAnimationLoop(this.frame);
    } else {
      this.renderNow();
    }
  }

  setCanvasMeta(skin: number, name: string) {
    this.domElement.dataset.skin = String(skin);
    this.domElement.dataset.name = name;
  }

  shakeCamera(dx: number, dy: number) {
    this.shakeOffset.set(dx, dy);
  }

  /** Swap the arena: rebuild blocks, recolour sky, fog and light. */
  setMap(id: number) {
    const normalized = ((id % THEMES.length) + THEMES.length) % THEMES.length;
    setMap(normalized);
    if (this.terrain && this.theme === normalized) return;
    this.theme = normalized;
    this.terrain?.removeFromParent();
    this.terrain = buildTerrain(normalized);
    this.scene.add(this.terrain);
    this.applyLighting();
    this.explored.fill(0);
    this.viewerKey = "";
  }

  /** Title-screen hero diorama. */
  stageHero(mapIndex: number, skin: number, name: string, day = false) {
    this.clearProps();
    this.heroChar?.dispose();
    this.heroChar = null;
    this.characters.delete(150);
    this.setMap(mapIndex);
    this.setDaylight(day);
    this.clearFog();
    this.zoneTarget = 12;
    this.zoneShown = 12;
    this.layoutBorder(12);
    this.heroAt.set(11, 12);
    const label = name.trim().slice(0, 24) || "YOU";
    this.setCanvasMeta(skin, label);
    this.heroChar = new Character(skin, label, "#ffff80");
    this.heroChar.place(11, 12, 2);
    this.scene.add(this.heroChar.root);
    this.characters.set(150, this.heroChar);
    this.campfire(12.5, 11.2);
    this.lurker(7, 9, 1);
    this.lurker(16, 8, 3);
    this.lurker(15, 17, 0);
    this.setTorch(11.2, 13.4, true);
    this.cameraMode = "hero";
    this.follow = null;
    this.onFrame = (_dt, t) => {
      if (this.heroChar) this.heroChar.root.rotation.y = Math.sin(t * 0.55) * 1.4;
    };
    this.renderNow();
  }

  /** Fast in-place nameplate update so typing never rebuilds the character or stalls the orbit loop. */
  updateHeroName(skin: number, name: string): boolean {
    if (!this.heroChar) return false;
    const label = name.trim().slice(0, 24) || "YOU";
    this.setCanvasMeta(skin, label);
    this.heroChar.setName(label, "#ffff80");
    return true;
  }

  /** Swap only the hero avatar when cosmetics change on the currently loaded map. */
  updateHeroCharacter(skin: number, name: string): boolean {
    if (!this.terrain) return false;
    const label = name.trim().slice(0, 24) || "YOU";
    this.setCanvasMeta(skin, label);
    const prevRotY = this.heroChar?.root.rotation.y ?? 0;
    this.heroChar?.dispose();
    this.heroChar = new Character(skin, label, "#ffff80");
    this.heroChar.place(11, 12, 2);
    this.heroChar.root.rotation.y = prevRotY;
    this.scene.add(this.heroChar.root);
    this.characters.set(150, this.heroChar);
    return true;
  }

  spectatorLight() {
    if (!this.day) this.ambient.intensity = Math.max(this.ambient.intensity, 0.85);
  }

  setDaylight(on: boolean) {
    this.day = on;
    this.viewR2 = on ? DAY_R2_DEFAULT : VISION_R2_DEFAULT;
    this.applyLighting();
  }

  private applyLighting() {
    const th = THEMES[Math.max(0, this.theme)];
    const fog = this.scene.fog as THREE.Fog;
    if (this.sky) this.sky.stars.visible = this.sky.moon.visible = !this.day;
    if (this.day) {
      const sky = [0x8cc8ff, 0xcfe6f7, 0xc0705a, 0xbfe2ff, 0xd8ecff][this.theme] ?? 0x8cc8ff;
      (this.scene.background as THREE.Color).setHex(sky);
      fog.color.setHex(sky);
      fog.near = 22;
      fog.far = 60;
      this.ambient.color.setHex(0xffffff);
      this.ambient.intensity = 0.95;
      this.moonLight.color.setHex(0xfff2d8);
      this.moonLight.intensity = 1.35;
    } else {
      (this.scene.background as THREE.Color).setHex(th.sky);
      fog.color.setHex(th.fog);
      fog.near = 16;
      fog.far = 40;
      this.ambient.color.setHex(th.ambient[0]);
      this.ambient.intensity = th.ambient[1];
      this.moonLight.color.setHex(th.moon[0]);
      this.moonLight.intensity = th.moon[1];
    }
  }

  private resize = () => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 70 : 50;
    this.camera.updateProjectionMatrix();
  };

  private layoutBorder(z: number) {
    const lo = 11.5 - z;
    const hi = 11.5 + z;
    const len = hi - lo;
    const mid = (lo + hi) / 2;
    const [n, s, e, w] = this.border;
    n.position.set(mid, 1.5, lo);
    s.position.set(mid, 1.5, hi);
    e.position.set(hi, 1.5, mid);
    w.position.set(lo, 1.5, mid);
    e.rotation.y = w.rotation.y = Math.PI / 2;
    for (const b of this.border) {
      b.scale.x = len;
      b.visible = z < 12;
    }
    this.borderTex.repeat.set(len, 4);
  }

  /** Recompute the cosmetic fog from my own position — the same rule the program uses. */
  setViewer(x: number, y: number, alive: boolean) {
    // Visibility changes on tile/state transitions, not on animation frames.
    const key = `${x},${y},${alive},${this.theme},${this.day},${this.viewR2},${this.fullReveal}`;
    if (key === this.viewerKey) return;
    this.viewerKey = key;
    for (let ty = 0; ty < MAP_H; ty++) {
      for (let tx = 0; tx < MAP_W; tx++) {
        const dx = tx - x;
        const dy = ty - y;
        const d2 = dx * dx + dy * dy;
        const k = ty * MAP_W + tx;
        let a = this.day ? (this.explored[k] ? 95 : 150) : this.explored[k] ? 175 : 232;
        if (this.fullReveal) a = 0;
        else if (alive && d2 <= this.viewR2 && lineOfSight(x, y, tx, ty, this.theme)) {
          a = Math.min(80, d2 * 3);
          this.explored[k] = 1;
        } else if (alive && d2 <= this.viewR2 + 6) {
          a = Math.min(a, this.day ? 110 : 190);
        }
        // Texture row 0 is v = 0, which the -90° X rotation puts at the south edge (y = 23).
        const j = ((MAP_H - 1 - ty) * MAP_W + tx) * 4;
        this.fogData[j] = 2;
        this.fogData[j + 1] = 3;
        this.fogData[j + 2] = 10;
        this.fogData[j + 3] = a;
      }
    }
    this.fogTex.needsUpdate = true;
    this.fogTop.visible = !this.fullReveal;
  }

  fogAlphaAt(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return 255;
    return this.fogData[((MAP_H - 1 - y) * MAP_W + x) * 4 + 3];
  }

  clearFog() {
    this.viewerKey = "";
    this.fullReveal = true;
    this.fogData.fill(0);
    this.fogTex.needsUpdate = true;
    this.fogTop.visible = false;
  }

  setTorch(x: number, y: number, on: boolean) {
    this.torch.position.set(x, 1.6, y);
    if (!on) this.torch.intensity = 0;
    else if (this.torch.intensity === 0) this.torch.intensity = 28;
  }

  setChests(list: { x: number; y: number; kind: number }[]) {
    const keep = new Set(list.map((c) => `${c.x},${c.y}`));
    for (const [k, g] of this.chests) {
      if (!keep.has(k)) {
        this.burst(g.position.x, 0.5, g.position.z, 0xffe080, 10);
        g.removeFromParent();
        this.chests.delete(k);
      }
    }
    for (const c of list) {
      const k = `${c.x},${c.y}`;
      if (this.chests.has(k)) continue;
      const g = new THREE.Group();
      if (this.theme === 4) {
        // Festive voxel gift crate for Christmas Village loot spots.
        const crate = new THREE.Group();
        const wrapColors = [0xd6242c, 0x227a3e, 0x2856b8];
        const wrapMat = new THREE.MeshLambertMaterial({ color: wrapColors[(c.x + c.y) % wrapColors.length] });
        const ribbonMat = new THREE.MeshBasicMaterial({ color: 0xffdf5e });
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.7, 0.76), wrapMat);
        body.castShadow = true;
        const ribA = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.72, 0.15), ribbonMat);
        const ribB = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.72, 0.8), ribbonMat);
        const bowL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.16), ribbonMat);
        bowL.position.set(-0.12, 0.41, 0);
        const bowR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.16), ribbonMat);
        bowR.position.set(0.12, 0.41, 0);
        crate.add(body, ribA, ribB, bowL, bowR);
        crate.position.y = 0.35;
        g.add(crate);
      } else {
        const side = mat(TEX.chestSide());
        const chest = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 0.8), [
          side,
          side,
          side,
          side,
          mat(TEX.chestFront()),
          side,
        ]);
        chest.position.y = 0.35;
        chest.castShadow = true;
        g.add(chest);
      }
      // Colour hints the loot: cyan weapons, gold apples, white arrows, purple powers.
      const tint = c.kind === 2 ? 0xffd040 : c.kind === 3 ? 0xffffff : c.kind >= 7 ? 0xb070ff : 0x40fff0;
      const glow = new THREE.PointLight(tint, 3, 2.5);
      glow.position.y = 1;
      g.add(glow);
      g.position.set(c.x, 0, c.y);
      this.scene.add(g);
      this.chests.set(k, g);
    }
  }

  burst(x: number, y: number, z: number, color: number, n = 12) {
    const geo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
    const m = new THREE.MeshBasicMaterial({ color });
    for (let i = 0; i < n; i++) {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 3 + 1, (Math.random() - 0.5) * 3),
        life: 0.7 + Math.random() * 0.4,
      });
    }
  }

  arrow(x0: number, y0: number, x1: number, y1: number) {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.05, 0.6),
      new THREE.MeshLambertMaterial({ color: 0x8a6a3a }),
    );
    const tip = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.09, 0.1),
      new THREE.MeshLambertMaterial({ color: 0xdddddd }),
    );
    tip.position.z = 0.32;
    g.add(shaft, tip);
    const from = new THREE.Vector3(x0, 0.7, y0);
    const to = new THREE.Vector3(x1, 0.7, y1);
    g.position.copy(from);
    g.lookAt(to);
    this.scene.add(g);
    this.arrows.push({ mesh: g, from, to, t: 0 });
  }

  resetMemory() {
    this.explored.fill(0);
    this.viewerKey = "";
  }

  hitStop(ms = 70) {
    this.freezeUntil = performance.now() + ms;
  }

  floatText(x: number, y: number, text: string, color = "#ff5050", size = 1) {
    const canvas = document.createElement("canvas");
    canvas.width = 192;
    canvas.height = 64;
    const ctx = canvas.getContext("2d")!;
    ctx.font = "bold 44px Silkscreen, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 8;
    ctx.strokeStyle = "#000";
    ctx.strokeText(text, 96, 34);
    ctx.fillStyle = color;
    ctx.fillText(text, 96, 34);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sprite.scale.set(1.2 * size, 0.4 * size, 1);
    sprite.position.set(x + (Math.random() - 0.5) * 0.3, 1.9, y);
    sprite.renderOrder = 12;
    this.scene.add(sprite);
    this.floaters.push({ sprite, vy: 1.4, life: 1 });
  }

  dust(x: number, y: number) {
    this.burst(x, 0.08, y, 0x8a7a5a, 4);
  }

  setHeard(x: number, y: number, mask: number) {
    this.heardArcs.forEach((arc, k) => {
      arc.position.set(x, 0.06, y);
      arc.userData.on = (mask >> k) & 1;
    });
  }

  setGuide(x: number, y: number, target: { x: number; y: number } | null) {
    this.guide.visible = !!target;
    if (!target) return;
    const ang = Math.atan2(target.x - x, -(target.y - y));
    this.guide.position.set(x + Math.sin(ang) * 1.6, 0.07, y - Math.cos(ang) * 1.6);
    this.guide.rotation.set(-Math.PI / 2, 0, -ang);
  }

  pickTile(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = this.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.ground, hit)) return null;
    const x = Math.round(hit.x);
    const y = Math.round(hit.z);
    return x >= 0 && y >= 0 && x < MAP_W && y < MAP_H ? { x, y } : null;
  }

  campfire(x: number, y: number) {
    const g = new THREE.Group();
    const logMat = new THREE.MeshLambertMaterial({ color: 0x5a3a1a });
    for (const r of [0, Math.PI / 2]) {
      const log = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 0.14), logMat);
      log.rotation.y = r;
      log.position.y = 0.06;
      g.add(log);
    }
    const flame = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.32, 0.22),
      new THREE.MeshBasicMaterial({ color: 0xffa030 }),
    );
    flame.position.y = 0.26;
    const core = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.2, 0.12),
      new THREE.MeshBasicMaterial({ color: 0xfff0a0 }),
    );
    core.position.y = 0.22;
    g.add(flame, core);
    this.fireLight = new THREE.PointLight(0xff9a40, 14, 7, 1.4);
    this.fireLight.position.y = 0.8;
    g.add(this.fireLight);
    g.position.set(x, 0, y);
    g.userData.flame = flame;
    this.props.add(g);
    if (!this.props.parent) this.scene.add(this.props);
    return g;
  }

  lurker(x: number, y: number, facing: number) {
    const c = new Character(4);
    c.place(x, y, facing);
    c.setGhost(true);
    this.lurkers.push(c);
    this.props.add(c.root);
    if (!this.props.parent) this.scene.add(this.props);
    return c;
  }

  clearProps() {
    for (const l of this.lurkers) l.dispose();
    this.lurkers = [];
    this.props.clear();
    this.fireLight = null;
    for (const e of this.embers) {
      e.mesh.geometry.dispose();
      (e.mesh.material as THREE.Material).dispose();
      e.mesh.removeFromParent();
    }
    this.embers = [];
  }

  showcaseSword() {
    const s = makeSword(true);
    s.scale.setScalar(6);
    s.position.set(12, 3.5, 12);
    this.scene.add(s);
    return s;
  }

  private updateCamera(dt: number, t: number, snap = false) {
    if (this.follow && this.cameraMode === "lobby") {
      if (snap) this.camTarget.set(this.follow.x, 0, this.follow.y);
      else this.camTarget.lerp(new THREE.Vector3(this.follow.x, 0, this.follow.y), 1 - Math.exp(-dt * 4));
      const sway = Math.sin(t * 0.25) * 1.2;
      this.camera.position.set(this.camTarget.x + sway, 7.5, this.camTarget.z + 6);
      this.camera.lookAt(this.camTarget.x, 0.2, this.camTarget.z + 1.8);
    } else if (this.follow) {
      if (snap) this.camTarget.set(this.follow.x, 0, this.follow.y);
      else this.camTarget.lerp(new THREE.Vector3(this.follow.x, 0, this.follow.y), 1 - Math.exp(-dt * 8));
      const portrait = this.camera.aspect < 1;
      this.camera.position.set(
        this.camTarget.x + this.shakeOffset.x,
        (portrait ? 15 : 12) + this.shakeOffset.y,
        this.camTarget.z + (portrait ? 6.5 : 6.2),
      );
      this.camera.lookAt(this.camTarget.x, 0, this.camTarget.z + 0.3);
      this.shakeOffset.set(0, 0);
    } else if (this.cameraMode === "hero") {
      const h = this.heroAt;
      const portrait = this.camera.aspect < 1;
      const sway = Math.sin(t * 0.18) * 0.6;
      this.camera.position.set(h.x + 0.4 + sway, portrait ? 7 : 5, h.y + (portrait ? 6.6 : 4.6));
      if (portrait) this.camera.lookAt(h.x, -2.2, h.y + 2.4);
      else this.camera.lookAt(h.x + 0.2, 0.6, h.y);
    } else if (this.cameraMode === "overview") {
      this.orbit += dt * 0.05;
      const portrait = this.camera.aspect < 1;
      this.camera.position.set(
        11.5 + Math.sin(this.orbit) * 2,
        portrait ? 34 : 22,
        11.5 + (portrait ? 14 : 13),
      );
      this.camera.lookAt(11.5, 0, 12);
    } else {
      this.orbit += dt * 0.06;
      const r = this.camera.aspect < 1 ? 26 : 19;
      this.camera.position.set(11.5 + Math.cos(this.orbit) * r, 15, 11.5 + Math.sin(this.orbit) * r);
      this.camera.lookAt(11.5, 0, 11.5);
    }
  }

  renderNow() {
    if (this.disposed) return;
    this.resize();
    this.updateCamera(0, this.clock.elapsedTime, true);
    this.renderer.render(this.scene, this.camera);
  }

  captureDataUrl(): string {
    this.renderNow();
    return this.domElement.toDataURL("image/png");
  }

  private frame = () => {
    if (this.disposed) return;
    const raw = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;
    const dt = performance.now() < this.freezeUntil ? 0 : raw;
    this.onFrame(raw, t);
    for (const c of this.characters.values()) c.update(dt, t);
    this.torch.intensity = this.torch.intensity > 0 ? 28 + Math.sin(t * 11) * 1.5 + Math.sin(t * 23) * 1 : 0;

    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.life -= raw * 0.9;
      f.sprite.position.y += f.vy * raw;
      f.vy *= 0.94;
      (f.sprite.material as THREE.SpriteMaterial).opacity = Math.min(1, f.life * 2);
      if (f.life <= 0) {
        f.sprite.material.map?.dispose();
        f.sprite.material.dispose();
        f.sprite.removeFromParent();
        this.floaters.splice(i, 1);
      }
    }
    for (const arc of this.heardArcs) {
      const m = arc.material as THREE.MeshBasicMaterial;
      const target = arc.userData.on ? 0.45 + Math.sin(t * 6) * 0.25 : 0;
      m.opacity += (target - m.opacity) * Math.min(1, raw * 8);
    }
    if (this.guide.visible) {
      (this.guide.material as THREE.MeshBasicMaterial).opacity = 0.6 + Math.sin(t * 8) * 0.3;
    }
    if (this.fireLight) {
      this.fireLight.intensity = 12 + Math.sin(t * 13) * 2 + Math.sin(t * 29) * 1.5;
      const fire = this.fireLight.parent!;
      (fire.userData.flame as THREE.Mesh).scale.y = 1 + Math.sin(t * 17) * 0.15;
      if (Math.random() < raw * 10) {
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.05, 0.05, 0.05),
          new THREE.MeshBasicMaterial({ color: Math.random() < 0.5 ? 0xffb040 : 0xff6020 }),
        );
        mesh.position.set(
          fire.position.x + (Math.random() - 0.5) * 0.3,
          0.3,
          fire.position.z + (Math.random() - 0.5) * 0.3,
        );
        this.scene.add(mesh);
        this.embers.push({ mesh, vy: 0.6 + Math.random() * 0.6, life: 1.4 });
      }
    }
    for (let i = this.embers.length - 1; i >= 0; i--) {
      const e = this.embers[i];
      e.life -= raw;
      e.mesh.position.y += e.vy * raw;
      e.mesh.position.x += Math.sin(t * 3 + i) * 0.003;
      if (e.life <= 0) {
        e.mesh.geometry.dispose();
        (e.mesh.material as THREE.Material).dispose();
        e.mesh.removeFromParent();
        this.embers.splice(i, 1);
      }
    }
    for (const l of this.lurkers) l.update(dt, t);

    this.zoneShown += (this.zoneTarget - this.zoneShown) * (1 - Math.exp(-dt * 2));
    this.layoutBorder(this.zoneShown);
    this.borderTex.offset.y = (t * 0.4) % 1;

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.vel.y -= 9 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.life <= 0) {
        p.mesh.removeFromParent();
        this.particles.splice(i, 1);
        // Each burst shares resources until its final particle expires.
        if (!this.particles.some(other => other.mesh.geometry === p.mesh.geometry)) {
          p.mesh.geometry.dispose();
          (p.mesh.material as THREE.Material).dispose();
        }
      }
    }
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.t += dt * 3.5;
      a.mesh.position.lerpVectors(a.from, a.to, Math.min(1, a.t));
      if (a.t >= 1.6) {
        a.mesh.traverse(object => {
          if (object instanceof THREE.Mesh) {
            object.geometry.dispose();
            (object.material as THREE.Material).dispose();
          }
        });
        a.mesh.removeFromParent();
        this.arrows.splice(i, 1);
      }
    }
    for (const g of this.chests.values()) {
      g.children[0].position.y = 0.35 + Math.sin(t * 2 + g.position.x) * 0.03;
    }

    this.updateCamera(dt, t, false);
    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    window.removeEventListener("resize", this.resize);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.clearProps();
    this.heroChar?.dispose();
    this.heroChar = null;
    for (const c of this.characters.values()) c.dispose();
    this.characters.clear();
    this.fogTex.dispose();
    this.borderTex.dispose();
    this.renderer.dispose();
    this.domElement.remove();
  }
}

/**
 * 2D Canvas 24×24 fallback used ONLY when WebGL is disabled/unavailable in the browser.
 * Driven by the exact same OfflineSession, Vision fog-of-war, remembered terrain, and bots.
 */
export class FallbackPracticeScene implements PracticeSceneHandle {
  readonly isFallback = true;
  readonly domElement: HTMLCanvasElement;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
  private ctx: CanvasRenderingContext2D;
  theme = 0;
  day = false;
  viewR2 = VISION_R2_DEFAULT;
  zoneTarget = 12;
  readonly characters = new Map<number, Character>();
  follow: THREE.Vector2 | null = null;
  cameraMode: "game" | "lobby" | "overview" | "hero" = "game";
  heroAt = new THREE.Vector2(11.5, 12);
  fullReveal = false;
  readonly explored = new Uint8Array(MAP_W * MAP_H);
  onFrame: (dt: number, t: number) => void = () => {};

  private fogAlpha = new Uint8Array(MAP_W * MAP_H);
  private chestList: { x: number; y: number; kind: number }[] = [];
  private heardMask = 0;
  private heardOrigin = { x: 12, y: 12 };
  private raf = 0;
  private lastTs = 0;
  private elapsed = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;
  private boardOrigin = { ox: 0, oy: 0, cell: 16 };

  constructor(private container: HTMLElement, initialMap = currentMapId) {
    this.domElement = document.createElement("canvas");
    this.domElement.setAttribute("role", "img");
    this.domElement.setAttribute("aria-label", "Ephirum Offline Practice 24 by 24 arena (2D fallback)");
    this.domElement.style.display = "block";
    this.domElement.style.width = "100%";
    this.domElement.style.height = "100%";
    const ctx = this.domElement.getContext("2d");
    if (!ctx) throw new Error("2D canvas context unavailable");
    this.ctx = ctx;
    container.appendChild(this.domElement);
    this.setMap(initialMap);
    this.resize();
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.disposed) this.resize();
      });
      this.resizeObserver.observe(container);
    }
    this.lastTs = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  setCanvasMeta(skin: number, name: string) {
    this.domElement.dataset.skin = String(skin);
    this.domElement.dataset.name = name;
  }

  shakeCamera() {}

  setMap(id: number) {
    this.theme = ((id % THEMES.length) + THEMES.length) % THEMES.length;
    setMap(this.theme);
    this.explored.fill(0);
    this.fogAlpha.fill(232);
  }

  setDaylight(on: boolean) {
    this.day = on;
    this.viewR2 = on ? DAY_R2_DEFAULT : VISION_R2_DEFAULT;
  }

  spectatorLight() {}

  setViewer(x: number, y: number, alive: boolean) {
    for (let ty = 0; ty < MAP_H; ty++) {
      for (let tx = 0; tx < MAP_W; tx++) {
        const dx = tx - x;
        const dy = ty - y;
        const d2 = dx * dx + dy * dy;
        const k = ty * MAP_W + tx;
        let a = this.day ? (this.explored[k] ? 95 : 150) : this.explored[k] ? 175 : 232;
        if (this.fullReveal) a = 0;
        else if (alive && d2 <= this.viewR2 && lineOfSight(x, y, tx, ty, this.theme)) {
          a = Math.min(80, d2 * 3);
          this.explored[k] = 1;
        } else if (alive && d2 <= this.viewR2 + 6) {
          a = Math.min(a, this.day ? 110 : 190);
        }
        this.fogAlpha[k] = a;
      }
    }
  }

  fogAlphaAt(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return 255;
    return this.fogAlpha[y * MAP_W + x];
  }

  clearFog() {
    this.fullReveal = true;
    this.fogAlpha.fill(0);
  }

  resetMemory() {
    this.explored.fill(0);
  }

  setTorch() {}
  setChests(list: { x: number; y: number; kind: number }[]) {
    this.chestList = list;
  }
  burst() {}
  arrow() {}
  hitStop() {}
  floatText() {}
  dust() {}
  setHeard(x: number, y: number, mask: number) {
    this.heardOrigin = { x, y };
    this.heardMask = mask;
  }
  setGuide() {}

  pickTile(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = this.domElement.getBoundingClientRect();
    const pxX = clientX - rect.left - this.boardOrigin.ox;
    const pxY = clientY - rect.top - this.boardOrigin.oy;
    const x = Math.floor(pxX / this.boardOrigin.cell);
    const y = Math.floor(pxY / this.boardOrigin.cell);
    return x >= 0 && y >= 0 && x < MAP_W && y < MAP_H ? { x, y } : null;
  }

  private resize() {
    const w = Math.max(240, this.container.clientWidth || window.innerWidth);
    const h = Math.max(240, this.container.clientHeight || window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.domElement.width = Math.round(w * dpr);
    this.domElement.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  renderNow() {
    if (this.disposed) return;
    const w = Math.max(240, this.container.clientWidth || window.innerWidth);
    const h = Math.max(240, this.container.clientHeight || window.innerHeight);
    const ctx = this.ctx;
    const th = THEMES[this.theme];
    ctx.fillStyle = `#${th.sky.toString(16).padStart(6, "0")}`;
    ctx.fillRect(0, 0, w, h);

    const cell = Math.max(8, Math.floor((Math.min(w, h) - 24) / MAP_W));
    const total = cell * MAP_W;
    const ox = Math.floor((w - total) / 2);
    const oy = Math.floor((h - total) / 2);
    this.boardOrigin = { ox, oy, cell };

    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        const ch = charAt(x, y, this.theme);
        ctx.fillStyle =
          ch === "T" ? th.leaves : ch === "#" ? th.wall : ch === "~" ? th.liquid : ch === '"' ? th.plant : th.top;
        ctx.fillRect(ox + x * cell, oy + y * cell, cell - 1, cell - 1);
        const alpha = this.fogAlpha[y * MAP_W + x] / 255;
        if (alpha > 0) {
          ctx.fillStyle = `rgba(2,3,10,${alpha.toFixed(3)})`;
          ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell);
        }
      }
    }

    for (const c of this.chestList) {
      ctx.fillStyle = "#ffd84a";
      ctx.fillRect(ox + c.x * cell + 2, oy + c.y * cell + 2, Math.max(4, cell - 4), Math.max(4, cell - 4));
    }

    for (const [slot, ch] of this.characters) {
      const tx = ch.target.x;
      const ty = ch.target.y;
      const skinIdx = Number(this.domElement.dataset.skin ?? 0) % SKINS.length;
      ctx.fillStyle = slot === 0 ? SKINS[skinIdx].shirt : "#ff4848";
      ctx.fillRect(ox + tx * cell + 2, oy + ty * cell + 2, Math.max(4, cell - 4), Math.max(4, cell - 4));
    }

    if (this.heardMask) {
      ctx.strokeStyle = "#ff4040";
      ctx.lineWidth = 2;
      ctx.strokeRect(
        ox + this.heardOrigin.x * cell - 2,
        oy + this.heardOrigin.y * cell - 2,
        cell + 4,
        cell + 4,
      );
    }

    if (this.zoneTarget < 12) {
      const lo = 11.5 - this.zoneTarget + 0.5;
      ctx.strokeStyle = "#8fd8ff";
      ctx.lineWidth = 2;
      ctx.strokeRect(ox + lo * cell, oy + lo * cell, this.zoneTarget * 2 * cell, this.zoneTarget * 2 * cell);
    }
  }

  captureDataUrl(): string {
    this.renderNow();
    return this.domElement.toDataURL("image/png");
  }

  private loop = (now: number) => {
    if (this.disposed) return;
    const dt = Math.min(0.05, (now - this.lastTs) / 1000);
    this.lastTs = now;
    this.elapsed += dt;
    this.onFrame(dt, this.elapsed);
    for (const c of this.characters.values()) c.update(dt, this.elapsed);
    if (this.follow) {
      this.camera.position.set(this.follow.x, 12, this.follow.y + 6.2);
    }
    this.renderNow();
    this.raf = requestAnimationFrame(this.loop);
  };

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    for (const c of this.characters.values()) c.dispose();
    this.characters.clear();
    this.domElement.remove();
  }
}

export function createPracticeScene(container: HTMLElement, initialMap = 0): PracticeSceneHandle {
  try {
    return new ArenaScene(container, { initialMap });
  } catch {
    return new FallbackPracticeScene(container, initialMap);
  }
}
