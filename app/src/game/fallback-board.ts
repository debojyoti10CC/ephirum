import { SKINS } from "./character";
import {
  DEFAULT_MAP_ID,
  getArenaMap,
  isBlockedTile,
  type ArenaMapDefinition,
  type ArenaMapId,
  type GridCoord,
} from "./maps";
import { ArenaView, type ArenaRenderHints, type ArenaRendererHandle, type ArenaViewOptions } from "./arena-view";
import type { AuthorizedView } from "../lib/zama/view";

const GRID_SIZE = 8;
const VISIBILITY_RANGE = 2;

function hexFromInt(value: number): string {
  return `#${value.toString(16).padStart(6, "0")}`;
}

/**
 * 2D Canvas tactical renderer used ONLY when WebGL is disabled/unavailable.
 * Reads the exact same ArenaMapDefinition and enforces the exact same AuthorizedView
 * privacy contract (renders only visible opponents, clears hidden state).
 */
export class FallbackArenaBoard implements ArenaRendererHandle {
  private readonly container: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private map: ArenaMapDefinition;
  private objectiveCoord: GridCoord | null = null;
  private lastView: AuthorizedView | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private disposed = false;

  readonly isFallback = true;

  constructor(container: HTMLElement, options: ArenaViewOptions = {}) {
    this.container = container;
    this.map = getArenaMap(options.mapId ?? DEFAULT_MAP_ID);
    this.objectiveCoord = options.showObjective ? this.map.practiceEntry.objective : null;

    const canvas = document.createElement("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", `Ephirum 8 by 8 tactical arena view (2D fallback) — ${this.map.name}`);
    canvas.style.display = "block";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    this.canvas = canvas;

    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas context unavailable");
    this.ctx = ctx;

    this.container.appendChild(this.canvas);
    this.resize();
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.disposed) this.resize();
      });
      this.resizeObserver.observe(this.container);
    }
    this.draw();
  }

  get mapId(): ArenaMapId {
    return this.map.id;
  }

  setMap(mapId: ArenaMapId): void {
    if (this.disposed) return;
    this.map = getArenaMap(mapId);
    if (this.objectiveCoord) this.objectiveCoord = this.map.practiceEntry.objective;
    this.canvas.setAttribute("aria-label", `Ephirum 8 by 8 tactical arena view (2D fallback) — ${this.map.name}`);
    this.draw();
  }

  setObjective(coord: GridCoord | null): void {
    if (this.disposed) return;
    this.objectiveCoord = coord;
    this.draw();
  }

  private ownSkin = 0;
  private ownName = "YOU";

  render(view: AuthorizedView, _hints?: ArenaRenderHints): void {
    if (this.disposed) return;
    // Clone only authorized public/visible fields; hidden opponents have no coordinates.
    this.ownSkin = _hints?.ownSkin ?? view.seat;
    this.ownName = _hints?.ownName?.trim().slice(0, 24) || "YOU";
    this.canvas.dataset.name = this.ownName;
    this.canvas.dataset.skin = String(this.ownSkin);
    this.lastView = view;
    this.draw();
  }

  clear(): void {
    if (this.disposed) return;
    this.lastView = null;
    this.draw();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.lastView = null;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.canvas.remove();
  }

  private resize(): void {
    const w = Math.max(240, Math.round(this.container.clientWidth || 360));
    const h = Math.max(240, Math.round(this.container.clientHeight || 360));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }

  private draw(): void {
    if (this.disposed) return;
    const w = Math.max(240, Math.round(this.container.clientWidth || 360));
    const h = Math.max(240, Math.round(this.container.clientHeight || 360));
    const ctx = this.ctx;
    const p = this.map.palette;

    ctx.fillStyle = hexFromInt(p.background);
    ctx.fillRect(0, 0, w, h);

    const pad = 20;
    const boardPx = Math.min(w, h) - pad * 2;
    const cell = Math.floor(boardPx / GRID_SIZE);
    const total = cell * GRID_SIZE;
    const ox = Math.floor((w - total) / 2);
    const oy = Math.floor((h - total) / 2);

    // Outer plinth frame
    ctx.fillStyle = hexFromInt(p.plinth);
    ctx.fillRect(ox - 6, oy - 6, total + 12, total + 12);
    ctx.strokeStyle = hexFromInt(p.borderLine);
    ctx.lineWidth = 2;
    ctx.strokeRect(ox - 4, oy - 4, total + 8, total + 8);

    const own = this.lastView && this.lastView.own.hp > 0 ? this.lastView.own : null;

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tx = ox + x * cell;
        const ty = oy + y * cell;
        const even = (x + y) % 2 === 0;
        const blocked = isBlockedTile(this.map, x, y);
        const isObj = this.objectiveCoord && this.objectiveCoord.x === x && this.objectiveCoord.y === y;
        const dist = own ? Math.abs(x - own.x) + Math.abs(y - own.y) : 99;

        if (blocked) {
          ctx.fillStyle = p.rockBase;
        } else if (own && dist === 0) {
          ctx.fillStyle = hexFromInt(p.tileOwn);
        } else if (isObj) {
          ctx.fillStyle = hexFromInt(p.tileObjective);
        } else if (dist <= VISIBILITY_RANGE) {
          ctx.fillStyle = hexFromInt(even ? p.tileSightEven : p.tileSightOdd);
        } else {
          ctx.fillStyle = hexFromInt(even ? p.tileEven : p.tileOdd);
        }

        ctx.fillRect(tx + 1, ty + 1, cell - 2, cell - 2);

        if (blocked) {
          // Voxel block top bevel
          ctx.fillStyle = p.rockHi;
          ctx.fillRect(tx + 3, ty + 3, cell - 6, Math.max(4, Math.floor(cell * 0.25)));
          ctx.fillStyle = p.rockDark;
          ctx.fillRect(tx + 3, ty + cell - 6, cell - 6, 4);
        } else if (isObj) {
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 2;
          ctx.strokeRect(tx + 5, ty + 5, cell - 10, cell - 10);
        }
      }
    }

    // Draw own token
    if (own) {
      const cx = ox + own.x * cell + cell / 2;
      const cy = oy + own.y * cell + cell / 2;
      ctx.fillStyle = SKINS[this.ownSkin]?.shirt ?? SKINS[0].shirt;
      ctx.fillRect(cx - cell * 0.28, cy - cell * 0.28, cell * 0.56, cell * 0.56);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.strokeRect(cx - cell * 0.28, cy - cell * 0.28, cell * 0.56, cell * 0.56);
      ctx.fillStyle = "#ffffff";
      ctx.font = `bold ${Math.max(10, Math.floor(cell * 0.28))}px monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(this.ownName, cx, cy, cell * 0.9);
    }

    // Draw ONLY visible opponents from AuthorizedView
    if (this.lastView && own) {
      for (const opp of this.lastView.opponents) {
        if (!opp.visible) continue;
        const cx = ox + opp.x * cell + cell / 2;
        const cy = oy + opp.y * cell + cell / 2;
        ctx.fillStyle = "#e04848";
        ctx.fillRect(cx - cell * 0.26, cy - cell * 0.26, cell * 0.52, cell * 0.52);
        ctx.strokeStyle = "#ffd0d0";
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - cell * 0.26, cy - cell * 0.26, cell * 0.52, cell * 0.52);
        ctx.fillStyle = "#ffffff";
        ctx.font = `bold ${Math.max(10, Math.floor(cell * 0.26))}px monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`P${opp.seat + 1}`, cx, cy);
      }
    }
  }
}

/** Creates an ArenaView when WebGL is available, or transparently falls back to FallbackArenaBoard. */
export function createArenaRenderer(
  container: HTMLElement,
  options: ArenaViewOptions = {},
): ArenaRendererHandle {
  try {
    return new ArenaView(container, options);
  } catch {
    return new FallbackArenaBoard(container, options);
  }
}
