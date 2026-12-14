import * as THREE from "three";
import { ArenaScene } from "../game/scene";

const CENTER = 11.5;
const CHARACTER_HEIGHT = 4;
const ORBIT_SECONDS = 48;

/** Landing-only camera and display stand; gameplay always uses ArenaScene directly. */
export class LandingPreview {
  private readonly view: ArenaScene;
  private readonly keyLight = new THREE.DirectionalLight(0xffefd8, 1.6);
  private readonly stand: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshLambertMaterial>;

  constructor(container: HTMLElement, options: { initialMap: number }) {
    this.view = new ArenaScene(container, options);
    this.stand = new THREE.Mesh(
      new THREE.CylinderGeometry(1.25, 1.5, 0.3, 8),
      new THREE.MeshLambertMaterial({ color: 0xd3a350, emissive: 0x36220a }),
    );
    this.stand.position.set(CENTER, CHARACTER_HEIGHT - 0.15, CENTER);
    this.view.scene.add(this.stand, this.keyLight, this.keyLight.target, new THREE.HemisphereLight(0xfff2dd, 0x38446a, 0.8));
    // Apply after the existing scene camera update, only on this landing instance.
    this.view.scene.onBeforeRender = () => this.positionPreview();
  }

  stageHero(mapIndex: number, skin: number, name: string): void {
    this.view.stageHero(mapIndex, skin, name);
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
    const distance = 18 / Math.min(halfFov, halfFov * camera.aspect);
    const radius = distance * Math.cos(0.7);
    camera.position.set(
      CENTER + Math.cos(angle) * radius,
      1.5 + distance * Math.sin(0.7),
      CENTER + Math.sin(angle) * radius,
    );
    camera.lookAt(CENTER, 1.5, CENTER);
    camera.updateMatrixWorld();
    this.keyLight.position.copy(camera.position);
    this.keyLight.target.position.set(CENTER, CHARACTER_HEIGHT + 1.5, CENTER);
    this.keyLight.updateMatrixWorld();
    this.keyLight.target.updateMatrixWorld();

    const hero = this.view.characters.get(150);
    if (hero) {
      hero.root.position.set(CENTER, CHARACTER_HEIGHT, CENTER);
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
    this.stand.geometry.dispose();
    this.stand.material.dispose();
  }
}
