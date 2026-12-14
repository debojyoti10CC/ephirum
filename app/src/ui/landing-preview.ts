import * as THREE from "three";
import { readAppearance } from "../game/appearance";
import { ArenaScene } from "../game/scene";
import { THEMES, themeTextures } from "../game/textures";

const CENTER = 11.5;
const SUMMIT_HEIGHT = 5;
const ORBIT_SECONDS = 48;

const SUMMIT_PALETTES: readonly (readonly [number, number, number, number, number])[] = [
  [0x353238, 0x4d4948, 0x625849, 0x746650, 0x638b3d], // 0: Moonlit Woods
  [0x324052, 0x4b6078, 0x6d89a8, 0x9ec0de, 0xe9f0f7], // 1: Frostpeak Ruins
  [0x241012, 0x38171a, 0x522022, 0x742b24, 0x9c3b22], // 2: Ember Keep
  [0x26384d, 0x3a5572, 0x5682ad, 0x84bee8, 0xe8f4ff], // 3: Winter Ridge
  [0x4d3324, 0x6c4632, 0x8b5a3e, 0xd8e4f2, 0xf6f9ff], // 4: Christmas Village
];

/** Landing-only camera and display stand; gameplay always uses ArenaScene directly. */
export class LandingPreview {
  private readonly view: ArenaScene;
  private readonly keyLight = new THREE.DirectionalLight(0xffefd8, 1.6);
  private readonly mountain = new THREE.Group();
  private readonly tierMeshes: { mesh: THREE.InstancedMesh; width: number }[] = [];
  private readonly ground = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240),
    new THREE.MeshLambertMaterial(),
  );
  private groundTexture: THREE.Texture | null = null;
  private stagedMapIndex = -1;
  private stagedLookKey = "";
  private stagedName = "";

  constructor(container: HTMLElement, options: { initialMap: number }) {
    this.view = new ArenaScene(container, options);
    // A landing-only, stepped rock peak rises out of the selected arena.
    // Keep this outside ArenaScene so practice and match terrain stay untouched.
    const tiers = [
      { width: 9, y: 0.5, color: 0x353238 },
      { width: 7, y: 1.5, color: 0x4d4948 },
      { width: 5, y: 2.5, color: 0x625849 },
      { width: 3, y: 3.5, color: 0x746650 },
      { width: 2, y: 4.5, color: 0x638b3d },
    ];
    const cube = new THREE.BoxGeometry(0.96, 0.96, 0.96);
    for (const tier of tiers) {
      const blocks = new THREE.InstancedMesh(
        cube,
        new THREE.MeshLambertMaterial({ color: 0xffffff }),
        tier.width * tier.width,
      );
      const matrix = new THREE.Matrix4();
      let index = 0;
      for (let x = 0; x < tier.width; x++) {
        for (let z = 0; z < tier.width; z++) {
          matrix.makeTranslation(
            CENTER + x - (tier.width - 1) / 2,
            tier.y,
            CENTER + z - (tier.width - 1) / 2,
          );
          blocks.setMatrixAt(index++, matrix);
          const variation = 0.72 + ((x * 17 + z * 31 + tier.width * 7) % 12) * 0.045;
          blocks.setColorAt(index - 1, new THREE.Color(tier.color).multiplyScalar(variation));
        }
      }
      blocks.castShadow = true;
      blocks.receiveShadow = true;
      this.mountain.add(blocks);
      this.tierMeshes.push({ mesh: blocks, width: tier.width });
    }
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.y = -1.01;
    this.ground.receiveShadow = true;
    this.view.scene.add(this.ground, this.mountain, this.keyLight, this.keyLight.target, new THREE.HemisphereLight(0xfff2dd, 0x38446a, 0.8));
    // Apply after the existing scene camera update, only on this landing instance.
    this.view.scene.onBeforeRender = () => this.positionPreview();
  }

  stageHero(mapIndex: number, skin: number, name: string): void {
    const normalizedMap = ((mapIndex % THEMES.length) + THEMES.length) % THEMES.length;
    const label = name.trim().slice(0, 24) || "YOU";
    const look = readAppearance();
    const lookKey = `${skin}:${look.hat}:${look.cape ?? 0}:${look.tone}`;

    if (normalizedMap === this.stagedMapIndex && this.view.characters.has(150)) {
      if (lookKey === this.stagedLookKey) {
        if (label !== this.stagedName) {
          this.view.updateHeroName(skin, label);
          this.stagedName = label;
        }
        return;
      }
      if (this.view.updateHeroCharacter(skin, label)) {
        this.stagedLookKey = lookKey;
        this.stagedName = label;
        this.positionPreview();
        return;
      }
    }

    this.stagedMapIndex = normalizedMap;
    this.stagedLookKey = lookKey;
    this.stagedName = label;
    this.view.stageHero(normalizedMap, skin, label);
    const palette = SUMMIT_PALETTES[((normalizedMap % SUMMIT_PALETTES.length) + SUMMIT_PALETTES.length) % SUMMIT_PALETTES.length];
    this.tierMeshes.forEach(({ mesh, width }, tierIdx) => {
      let index = 0;
      for (let x = 0; x < width; x++) {
        for (let z = 0; z < width; z++) {
          const variation = 0.78 + ((x * 17 + z * 31 + width * 7) % 10) * 0.032;
          mesh.setColorAt(index++, new THREE.Color(palette[tierIdx]).multiplyScalar(variation));
        }
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
    const grass = themeTextures(normalizedMap).top.clone();
    grass.wrapS = THREE.RepeatWrapping;
    grass.wrapT = THREE.RepeatWrapping;
    grass.repeat.set(120, 120);
    grass.needsUpdate = true;
    const groundMaterial = this.ground.material as THREE.MeshLambertMaterial;
    this.groundTexture?.dispose();
    this.groundTexture = grass;
    groundMaterial.map = grass;
    groundMaterial.color.set(0xffffff);
    groundMaterial.needsUpdate = true;
    const fog = this.view.scene.fog;
    if (fog instanceof THREE.Fog) {
      fog.near = 150;
      fog.far = 200;
    }
    this.view.spectatorLight();
    this.view.renderNow();
  }

  private positionPreview(): void {
    const angle = performance.now() / 1000 * Math.PI * 2 / ORBIT_SECONDS;
    const camera = this.view.camera;
    const halfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const distance = 9.5 / Math.min(halfFov, halfFov * camera.aspect);
    const pitch = 0.62;
    const radius = distance * Math.cos(pitch);
    const targetHeight = 2.8;
    camera.position.set(
      CENTER + Math.cos(angle) * radius,
      targetHeight + distance * Math.sin(pitch),
      CENTER + Math.sin(angle) * radius,
    );
    camera.lookAt(CENTER, targetHeight, CENTER);
    camera.updateMatrixWorld();
    this.keyLight.position.copy(camera.position);
    this.keyLight.target.position.set(CENTER, SUMMIT_HEIGHT + 1.5, CENTER);
    this.keyLight.updateMatrixWorld();
    this.keyLight.target.updateMatrixWorld();

    const hero = this.view.characters.get(150);
    if (hero) {
      hero.root.position.set(CENTER, SUMMIT_HEIGHT, CENTER);
      hero.root.scale.setScalar(2.4);
      hero.root.rotation.y = Math.PI / 2 - angle;
      hero.root.updateMatrixWorld(true);
    }
  }

  captureDataUrl(): string {
    return this.view.captureDataUrl();
  }

  dispose(): void {
    this.view.dispose();
    this.mountain.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => material.dispose());
      }
    });
    this.ground.geometry.dispose();
    this.ground.material.dispose();
    this.groundTexture?.dispose();
  }
}
