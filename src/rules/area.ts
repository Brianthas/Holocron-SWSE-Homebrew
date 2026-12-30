/**
 * What an attacker can choose for a weapon that reaches an area (episode-vii, Weapons; rulings.md, Combat). Pure.
 *
 * "Area Effects and Burst Effects can only crit on Natural 20 when targeting a character. When attacking a square
 * there is a -5 penalty and must hit DC 10. Natural 20s always hit but do not provide a critical effect."
 */
import { isAreaAttack } from "./dueling.ts";
import type { RollRow } from "./roll-rows.ts";

export const SQUARE_DC = 10;
const PENALTY = -5;

/** `burst`: how many squares its burst reaches, 0 for none. `halfAtFive`: the Assault Cannon's "May deal half damage on a miss at -5". */
export interface AreaWeapon { area?: boolean; thrown?: boolean; halfOnMiss?: boolean; burst?: number; halfAtFive?: boolean }

/** What an attack was made as. A burst is made at a square. */
export interface AreaChoice { square: boolean; half: boolean }

const SQUARE = "square", HALF = "half";

/**
 * The attack's rows for them, each at -5: "2 square burst is at -5" (Grenade), "1 square burst is at -5" (Repeating
 * Cannon). A burst is aimed at an intersection and not at a creature, so it is their attack at a square (rulings.md,
 * Combat). It starts on with more than one creature targeted.
 */
export function areaRows(weapon: AreaWeapon, targets: number): RollRow[] {
  const burst = weapon.burst ?? 0, row = (id: string, label: string, condition: string, on = false): RollRow => ({ id, label, value: PENALTY, type: null, condition, on });
  const then = `DC ${SQUARE_DC}, then each Reflex Defense; no critical`;
  return [
    ...(burst > 0 ? [row(SQUARE, "Burst", `${burst} square${burst > 1 ? "s" : ""} around an intersection: ${then}`, targets > 1)]
      : isAreaAttack(weapon) ? [row(SQUARE, "At a square", then)] : []),
    ...(weapon.halfAtFive && !weapon.halfOnMiss ? [row(HALF, "Half damage on a miss", "a choice for this attack")] : []),
  ];
}

export function areaChoice(rows: readonly RollRow[]): AreaChoice {
  const on = (id: string) => rows.some((r) => r.id === id && r.on);
  return { square: on(SQUARE), half: on(HALF) };
}

/** Whether the attack reaches an area: a weapon that always does, or an attack at a square. */
export const reachesArea = (weapon: AreaWeapon, choice: AreaChoice): boolean => isAreaAttack(weapon) || choice.square;

/** Whether an attack at a square hits it: 10 or higher, or a natural 20. A natural 1 misses. */
export const hitsSquare = (natural: number, total: number): boolean => natural === 20 || (natural !== 1 && total >= SQUARE_DC);
