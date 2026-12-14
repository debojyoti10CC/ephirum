/**
 * Vision-isolated bot ported from codeswithroh/nightfall (197957e935a3d89bf1b1428987a1e725dfc73462),
 * app/src/game/bot.ts — MIT License, Copyright (c) 2026 codeswithroh.
 *
 * Each bot reads ONLY its own sealed Vision (never World or other players' Views),
 * and supports a seeded RNG + injectable clock for deterministic parity tests.
 */
import { DX, DY, firstStepToward, inZone, tileAt, walkable } from "../lib/map.ts";
import {
  ACT_BOW,
  ACT_MOVE,
  ACT_POWER,
  ACT_SWORD,
  STATUS_LIVE,
  SYSTEM_CLOCK,
  type ActResult,
  type MatchClock,
  type Vision,
} from "./nightfall-rules.ts";

export const BOT_NAMES = ["Herobot", "Creepbot", "Endbot", "Blockbot", "Pixbot"] as const;

export interface PracticeBotOptions {
  readonly slot: number;
  readonly mapId: number;
  readonly readVision: () => Vision;
  readonly submitAct: (action: number, dir: number) => ActResult;
  readonly difficulty?: "easy" | "normal";
  readonly rng?: () => number;
  readonly clock?: MatchClock;
}

export class PracticeBot {
  readonly slot: number;
  readonly style: "archer" | "brawler" | "mixed";
  private readonly mapId: number;
  private readonly readVision: () => Vision;
  private readonly submitAct: (action: number, dir: number) => ActResult;
  private readonly difficulty: "easy" | "normal";
  private readonly rng: () => number;
  private readonly clock: MatchClock;
  private readonly startedAt: number;
  private wander: number;
  private lastAttack = -10_000;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  constructor(options: PracticeBotOptions) {
    this.slot = options.slot;
    this.mapId = options.mapId;
    this.readVision = options.readVision;
    this.submitAct = options.submitAct;
    this.difficulty = options.difficulty ?? "normal";
    this.rng = options.rng ?? Math.random;
    this.clock = options.clock ?? SYSTEM_CLOCK;
    this.startedAt = this.clock.nowMs();
    this.wander = Math.floor(this.rng() * 4);
    this.style = (["archer", "brawler", "mixed"] as const)[Math.floor(this.rng() * 3)];
  }

  start(): void {
    if (this.disposed || this.timer) return;
    const schedule = () => {
      if (this.disposed) return;
      const base = this.difficulty === "easy" ? 640 : 430;
      this.timer = setTimeout(() => {
        if (this.disposed) return;
        this.step();
        schedule();
      }, base + this.rng() * 160);
    };
    schedule();
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private clearLine(x: number, y: number, tx: number, ty: number): boolean {
    const d = tx === x ? (ty < y ? 0 : 2) : tx > x ? 1 : 3;
    while (x !== tx || y !== ty) {
      x += DX[d];
      y += DY[d];
      if (x === tx && y === ty) return true;
      if (tileAt(x, y, this.mapId) === 1) return false;
    }
    return true;
  }

  /** Executes one decision cycle using ONLY this bot's own Vision. */
  step(): void {
    const v = this.readVision();
    if (!v || v.status !== STATUS_LIVE || !v.me[6]) return;
    const now = this.clock.nowMs();
    const [mx, my, hp, , , arrows, , power] = v.me;
    const enemies = v.seen.slice(0, v.seenCount).map((s) => ({ x: s[1], y: s[2] }));
    const occupied = (x: number, y: number) => enemies.some((e) => e.x === x && e.y === y);
    let action = ACT_MOVE;
    let dir = -1;

    // Powers: flare toward sounds, slip away (cloak / pearl) when hurt and in a fight.
    if (power === 9 && v.heard && !enemies.length) {
      this.submitAct(ACT_POWER, 0);
      return;
    }
    if ((power === 8 || power === 7) && hp <= 8 && enemies.length) {
      const e = enemies[0];
      const away = Math.abs(e.x - mx) > Math.abs(e.y - my) ? (e.x > mx ? 3 : 1) : e.y > my ? 0 : 2;
      this.submitAct(ACT_POWER, away);
      return;
    }

    const hesitate = this.rng() < (this.difficulty === "easy" ? 0.35 : 0.18);
    const calm = this.difficulty === "easy" && now - this.startedAt < 25_000;
    const preferBow = arrows > 0 && (this.style === "archer" || (this.style === "mixed" && this.rng() < 0.5));
    const lined = enemies.find(
      (e) =>
        (e.x === mx || e.y === my) &&
        Math.abs(e.x - mx) + Math.abs(e.y - my) <= 6 &&
        this.clearLine(mx, my, e.x, e.y),
    );
    const adjacent = [0, 1, 2, 3].find((d) => occupied(mx + DX[d], my + DY[d]));
    const dirTo = (e: { x: number; y: number }) => (e.x === mx ? (e.y < my ? 0 : 2) : e.x > mx ? 1 : 3);

    // 1. Lined up and we like arrows → shoot.
    if (!hesitate && preferBow && lined && now - this.lastAttack > 650) {
      action = ACT_BOW;
      dir = dirTo(lined);
    }
    // 2. Someone adjacent → swing (an archer first tries to back off a step).
    if (dir < 0 && !hesitate && adjacent !== undefined && now - this.lastAttack > 260) {
      const back = (adjacent + 2) % 4;
      if (
        this.style === "archer" &&
        arrows > 0 &&
        walkable(mx + DX[back], my + DY[back], this.mapId) &&
        !occupied(mx + DX[back], my + DY[back]) &&
        this.rng() < 0.6
      ) {
        dir = back;
      } else {
        action = ACT_SWORD;
        dir = adjacent;
      }
    }
    // 2b. Not lined up yet: archers step to share a row or column at range instead of charging.
    if (dir < 0 && !calm && preferBow && enemies.length) {
      const e = enemies[0];
      dir = firstStepToward(
        mx,
        my,
        (x, y) =>
          (x === e.x || y === e.y) &&
          Math.abs(x - e.x) + Math.abs(y - e.y) >= 2 &&
          Math.abs(x - e.x) + Math.abs(y - e.y) <= 5,
        occupied,
        this.mapId,
      );
    }
    // 3. Outside / near the border → head for the centre.
    if (dir < 0 && !inZone(Math.max(1, v.zone - 1), mx, my)) {
      dir = firstStepToward(mx, my, (x, y) => inZone(Math.max(1, v.zone - 2), x, y), occupied, this.mapId);
    }
    // 4. Visible enemy → chase. Visible chest → loot.
    if (dir < 0 && enemies.length && !calm) {
      dir = firstStepToward(
        mx,
        my,
        (x, y) => enemies.some((e) => Math.abs(e.x - x) + Math.abs(e.y - y) === 1),
        occupied,
        this.mapId,
      );
    }
    if (dir < 0 && v.chestCount > 0) {
      const chests = v.chests.slice(0, v.chestCount);
      dir = firstStepToward(mx, my, (x, y) => chests.some((c) => c[0] === x && c[1] === y), occupied, this.mapId);
    }
    // 5. Heard footsteps → creep toward the sound.
    if (dir < 0 && v.heard && !calm && this.rng() < (this.difficulty === "easy" ? 0.5 : 1)) {
      const ks = [0, 1, 2, 3, 4, 5, 6, 7].filter((k) => (v.heard >> k) & 1);
      const k = ks[Math.floor(this.rng() * ks.length)];
      const ang = (k * Math.PI) / 4;
      const tx = Math.round(mx + Math.sin(ang) * 4);
      const ty = Math.round(my - Math.cos(ang) * 4);
      dir = firstStepToward(mx, my, (x, y) => Math.abs(x - tx) + Math.abs(y - ty) <= 1, occupied, this.mapId);
    }
    // 6. Wander, drifting toward the centre.
    if (dir < 0) {
      if (this.rng() < 0.25 || !walkable(mx + DX[this.wander], my + DY[this.wander], this.mapId)) {
        const towardCenter =
          Math.abs(11.5 - mx) > Math.abs(11.5 - my) ? (mx < 11.5 ? 1 : 3) : my < 11.5 ? 2 : 0;
        this.wander = this.rng() < 0.6 ? towardCenter : Math.floor(this.rng() * 4);
      }
      dir = this.wander;
    }

    if (action !== ACT_MOVE) this.lastAttack = now;
    this.submitAct(action, dir);
  }
}
