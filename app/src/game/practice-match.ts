import { decodeAuthorizedView } from "../lib/zama/view.ts";
import type { AuthorizedView } from "../lib/zama/view.ts";
import { getArenaMap, isBlockedTile } from "./maps.ts";
import type { ArenaMapDefinition, ArenaMapId, GridCoord } from "./maps.ts";

export type TacticalAction = 0 | 1 | 2 | 3 | 4 | 5;
export type CharacterFacing = 0 | 1 | 2 | 3;
export type PracticeOutcome = "ongoing" | "victory-objective" | "victory-elimination" | "defeat" | "draw";

interface InternalSeat {
  seat: number;
  x: number;
  y: number;
  hp: number;
}

export interface PracticeRoundResult {
  readonly round: number;
  readonly outcome: PracticeOutcome;
  readonly hitWall: boolean;
  readonly hitTargetCount: number;
  readonly tookDamage: number;
  readonly combatDamageTaken: number;
  readonly suddenDeathDamageTaken: number;
  readonly suddenDeath: boolean;
  readonly ownFacing: CharacterFacing;
  readonly message: string;
  readonly view: AuthorizedView;
  /** Terminal-only reveal, populated ONLY once outcome !== "ongoing". */
  readonly terminalReveal: readonly Readonly<{ seat: number; x: number; y: number; hp: number }>[] | null;
}

const GRID_SIZE = 8;
const INITIAL_HP = 3;
const VISIBILITY_RANGE = 2;
const ATTACK_RANGE = 1;
const SUDDEN_DEATH_ROUND = 8;
const HIDDEN_SENTINEL = 255;

function manhattan(a: GridCoord, b: GridCoord): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function stepCoord(
  map: ArenaMapDefinition,
  x: number,
  y: number,
  action: TacticalAction,
): { x: number; y: number; blocked: boolean } {
  let nx = x;
  let ny = y;
  if (action === 1) ny -= 1;
  else if (action === 2) nx += 1;
  else if (action === 3) ny += 1;
  else if (action === 4) nx -= 1;
  else return { x, y, blocked: false };

  if (nx < 0 || nx >= GRID_SIZE || ny < 0 || ny >= GRID_SIZE || isBlockedTile(map, nx, ny)) {
    return { x, y, blocked: true };
  }
  return { x: nx, y: ny, blocked: false };
}

function facingForAction(action: TacticalAction, fallback: CharacterFacing): CharacterFacing {
  if (action === 1) return 0; // North
  if (action === 2) return 1; // East
  if (action === 3) return 2; // South
  if (action === 4) return 3; // West
  return fallback;
}

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Local offline practice match engine implementing Ephirum's 6-seat simultaneous-turn rules
 * with arena obstacle collisions and landmark objectives.
 *
 * Secret bot state stays private inside this instance; external callers and renderers
 * only ever receive AuthorizedView snapshots decoded via decodeAuthorizedView, until
 * terminal post-round reveal.
 */
export class PracticeMatch {
  readonly map: ArenaMapDefinition;
  private round = 1;
  private outcome: PracticeOutcome = "ongoing";
  private seats: InternalSeat[] = [];
  private ownFacing: CharacterFacing = 2;
  private rng: () => number;
  private matchSeed: number;

  constructor(mapId: ArenaMapId, seed = 1337) {
    this.map = getArenaMap(mapId);
    this.matchSeed = seed;
    this.rng = createRng(seed);
    this.reset(seed);
  }

  get currentRound(): number {
    return this.round;
  }

  get currentOutcome(): PracticeOutcome {
    return this.outcome;
  }

  get currentFacing(): CharacterFacing {
    return this.ownFacing;
  }

  reset(nextSeed?: number): AuthorizedView {
    if (typeof nextSeed === "number") {
      this.matchSeed = nextSeed;
    } else {
      this.matchSeed = (this.matchSeed + 97) >>> 0;
    }
    this.rng = createRng(this.matchSeed);
    this.round = 1;
    this.outcome = "ongoing";
    this.ownFacing = 2;

    const playerSpawn = this.map.practiceEntry.playerSpawn;
    const objective = this.map.practiceEntry.objective;
    const spawned: InternalSeat[] = [
      { seat: 0, x: playerSpawn.x, y: playerSpawn.y, hp: INITIAL_HP },
    ];

    // Spawn 5 rivals in the remaining public spawn regions on valid unblocked tiles
    // not coinciding with playerSpawn or the objective tile.
    for (let seat = 1; seat < 6; seat++) {
      const region = this.map.spawns[seat];
      const candidates: GridCoord[] = [];
      for (let y = region.minY; y <= region.maxY; y++) {
        for (let x = region.minX; x <= region.maxX; x++) {
          if (isBlockedTile(this.map, x, y)) continue;
          if (x === playerSpawn.x && y === playerSpawn.y) continue;
          if (x === objective.x && y === objective.y) continue;
          if (spawned.some((s) => s.x === x && s.y === y)) continue;
          candidates.push({ x, y });
        }
      }
      const pick =
        candidates.length > 0
          ? candidates[Math.floor(this.rng() * candidates.length)]
          : { x: region.minX, y: region.minY };
      spawned.push({ seat, x: pick.x, y: pick.y, hp: INITIAL_HP });
    }

    this.seats = spawned;
    return this.getAuthorizedView();
  }

  /**
   * Produces a strictly masked AuthorizedView for Seat 0 using the exact same
   * decodeAuthorizedView verifier used by Sepolia contract views.
   */
  getAuthorizedView(): AuthorizedView {
    const own = this.seats[0];
    const values: number[] = [own.x, own.y, own.hp];
    for (let seat = 1; seat < 6; seat++) {
      const enemy = this.seats[seat];
      const visible =
        own.hp > 0 &&
        enemy.hp > 0 &&
        manhattan(own, enemy) <= VISIBILITY_RANGE;
      if (visible) {
        values.push(1, enemy.x, enemy.y);
      } else {
        values.push(0, HIDDEN_SENTINEL, HIDDEN_SENTINEL);
      }
    }
    return decodeAuthorizedView(0, BigInt(this.round), values);
  }

  step(playerAction: TacticalAction): PracticeRoundResult {
    if (this.outcome !== "ongoing") {
      return {
        round: this.round,
        outcome: this.outcome,
        hitWall: false,
        hitTargetCount: 0,
        tookDamage: 0,
        combatDamageTaken: 0,
        suddenDeathDamageTaken: 0,
        suddenDeath: this.round >= SUDDEN_DEATH_ROUND,
        ownFacing: this.ownFacing,
        message: "Round already ended. Start a rematch to play again.",
        view: this.getAuthorizedView(),
        terminalReveal: this.buildTerminalReveal(),
      };
    }

    this.ownFacing = facingForAction(playerAction, this.ownFacing);

    const actions: TacticalAction[] = [playerAction];
    for (let seat = 1; seat < 6; seat++) {
      actions.push(this.chooseBotAction(this.seats[seat]));
    }

    const preHP = this.seats.map((s) => s.hp);
    let playerHitWall = false;

    // 1. Simultaneous movement for all living seats
    for (let seat = 0; seat < 6; seat++) {
      if (preHP[seat] <= 0) continue;
      const move = stepCoord(this.map, this.seats[seat].x, this.seats[seat].y, actions[seat]);
      this.seats[seat].x = move.x;
      this.seats[seat].y = move.y;
      if (seat === 0 && move.blocked) {
        playerHitWall = true;
      }
    }

    // 2. Simultaneous melee combat (frozen preHP, Manhattan <= 1 after moves)
    const incoming = new Array<number>(6).fill(0);
    let playerHits = 0;
    for (let attacker = 0; attacker < 6; attacker++) {
      if (preHP[attacker] <= 0 || actions[attacker] !== 5) continue;
      for (let target = 0; target < 6; target++) {
        if (attacker === target || preHP[target] <= 0) continue;
        if (manhattan(this.seats[attacker], this.seats[target]) <= ATTACK_RANGE) {
          incoming[target] += 1;
          if (attacker === 0) playerHits += 1;
        }
      }
    }

    const afterCombatHP = new Array<number>(6);
    for (let seat = 0; seat < 6; seat++) {
      const combat = Math.min(incoming[seat], 5);
      afterCombatHP[seat] = Math.max(0, preHP[seat] - combat);
    }

    const combatDamageTaken = Math.max(0, preHP[0] - afterCombatHP[0]);
    const own = this.seats[0];
    const objective = this.map.practiceEntry.objective;
    const suddenDeath = this.round >= SUDDEN_DEATH_ROUND;

    // 3. Check Beacon Objective victory after combat hits, before end-of-round sudden-death drain
    if (afterCombatHP[0] > 0 && own.x === objective.x && own.y === objective.y) {
      for (let seat = 0; seat < 6; seat++) {
        this.seats[seat].hp = afterCombatHP[seat];
      }
      this.outcome = "victory-objective";
      return {
        round: this.round,
        outcome: this.outcome,
        hitWall: playerHitWall,
        hitTargetCount: playerHits,
        tookDamage: combatDamageTaken,
        combatDamageTaken,
        suddenDeathDamageTaken: 0,
        suddenDeath,
        ownFacing: this.ownFacing,
        message: this.describeRound(
          playerAction,
          playerHitWall,
          playerHits,
          combatDamageTaken,
          0,
          suddenDeath,
        ),
        view: this.getAuthorizedView(),
        terminalReveal: this.buildTerminalReveal(),
      };
    }

    // 4. Apply Sudden Death drain (-1 HP from Round 8 onward)
    let suddenDeathDamageTaken = 0;
    for (let seat = 0; seat < 6; seat++) {
      let nextHp = afterCombatHP[seat];
      if (suddenDeath && nextHp > 0) {
        nextHp = Math.max(0, nextHp - 1);
        if (seat === 0) suddenDeathDamageTaken = 1;
      }
      this.seats[seat].hp = nextHp;
    }

    const tookDamage = combatDamageTaken + suddenDeathDamageTaken;
    const aliveSeats = this.seats.filter((s) => s.hp > 0);

    // 5. Evaluate survival outcomes
    if (aliveSeats.length === 0) {
      this.outcome = "draw";
    } else if (aliveSeats.length === 1 && aliveSeats[0].seat === 0) {
      this.outcome = "victory-elimination";
    } else if (own.hp === 0) {
      this.outcome = "defeat";
    } else {
      this.round += 1;
    }

    const message = this.describeRound(
      playerAction,
      playerHitWall,
      playerHits,
      combatDamageTaken,
      suddenDeathDamageTaken,
      suddenDeath,
    );

    return {
      round: this.round,
      outcome: this.outcome,
      hitWall: playerHitWall,
      hitTargetCount: playerHits,
      tookDamage,
      combatDamageTaken,
      suddenDeathDamageTaken,
      suddenDeath,
      ownFacing: this.ownFacing,
      message,
      view: this.getAuthorizedView(),
      terminalReveal: this.outcome === "ongoing" ? null : this.buildTerminalReveal(),
    };
  }

  private chooseBotAction(bot: InternalSeat): TacticalAction {
    if (bot.hp <= 0) return 0;

    // 1. Check adjacent and near living fighters
    let hasAdjacent = false;
    let nearestClose: InternalSeat | null = null;
    for (const other of this.seats) {
      if (other.seat === bot.seat || other.hp <= 0) continue;
      const dist = manhattan(bot, other);
      if (dist <= ATTACK_RANGE) {
        hasAdjacent = true;
      } else if (dist === 2 && !nearestClose) {
        nearestClose = other;
      }
    }

    const dirs: TacticalAction[] = [1, 2, 3, 4];
    const valid = dirs.filter((d) => !stepCoord(this.map, bot.x, bot.y, d).blocked);

    if (hasAdjacent) {
      // Mostly melee attack when adjacent; occasionally reposition to flank
      if (this.rng() < 0.78 || valid.length === 0) return 5;
      return valid[Math.floor(this.rng() * valid.length)];
    }

    if (valid.length === 0) return 0;

    // 2. Bias movement to close distance on a nearby target (dist === 2)
    if (nearestClose && this.rng() < 0.65) {
      const closing = valid.filter((d) => {
        const next = stepCoord(this.map, bot.x, bot.y, d);
        return manhattan(next, nearestClose!) < manhattan(bot, nearestClose!);
      });
      if (closing.length > 0) {
        return closing[Math.floor(this.rng() * closing.length)];
      }
    }

    // 3. Otherwise bias patrol toward central contestable lanes instead of staying parked in corners
    const center: GridCoord = { x: 3, y: 3 };
    if (this.rng() < 0.6) {
      const inward = valid.filter((d) => {
        const next = stepCoord(this.map, bot.x, bot.y, d);
        return manhattan(next, center) < manhattan(bot, center);
      });
      if (inward.length > 0) {
        return inward[Math.floor(this.rng() * inward.length)];
      }
    }

    if (this.rng() < 0.14) return 0;
    return valid[Math.floor(this.rng() * valid.length)];
  }

  private describeRound(
    action: TacticalAction,
    hitWall: boolean,
    hits: number,
    combatDamageTaken: number,
    suddenDeathDamageTaken: number,
    suddenDeath: boolean,
  ): string {
    const objectiveLabel = this.map.practiceEntry.objective.label;
    if (this.outcome === "victory-objective") {
      return `Secured ${objectiveLabel} on round ${this.round}!`;
    }
    if (this.outcome === "victory-elimination") {
      return `Last survivor standing on round ${this.round}!`;
    }
    if (this.outcome === "draw") {
      if (suddenDeath) {
        return `Round ${this.round} Sudden Death claimed the last survivors simultaneously. Draw — reach ${objectiveLabel} faster or eliminate rivals.`;
      }
      return `All fighters fell simultaneously on round ${this.round}. Draw.`;
    }
    if (this.outcome === "defeat") {
      if (suddenDeathDamageTaken > 0 && combatDamageTaken === 0) {
        return `Defeated by Round ${this.round} Sudden Death. Rematch to reach ${objectiveLabel} faster.`;
      }
      return `Defeated on round ${this.round}. Rematch to try another route.`;
    }
    const parts: string[] = [];
    if (hitWall) {
      parts.push("Blocked by arena wall — held position.");
    } else if (action === 5) {
      parts.push(
        hits > 0
          ? `Melee struck ${hits} rival${hits > 1 ? "s" : ""}!`
          : "Melee swung at empty air.",
      );
    } else if (action === 0) {
      parts.push("Held position.");
    } else {
      parts.push(`Moved to (${this.seats[0].x}, ${this.seats[0].y}).`);
    }
    if (combatDamageTaken > 0) {
      parts.push(`Struck by adjacent rival (-${combatDamageTaken} HP).`);
    }
    if (suddenDeathDamageTaken > 0) {
      parts.push(`Sudden death drained 1 HP (${this.seats[0].hp}/3 HP left).`);
    } else if (this.round === SUDDEN_DEATH_ROUND - 1) {
      parts.push("Warning: Sudden death (-1 HP/round) starts on Round 8.");
    } else if (this.round === SUDDEN_DEATH_ROUND) {
      parts.push("Sudden death active this round (-1 HP at round end).");
    }
    return parts.join(" ");
  }

  private buildTerminalReveal(): readonly Readonly<{ seat: number; x: number; y: number; hp: number }>[] {
    return Object.freeze(
      this.seats.map((s) => Object.freeze({ seat: s.seat, x: s.x, y: s.y, hp: s.hp })),
    );
  }
}
