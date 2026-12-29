/**
 * Critical hits beyond a natural 20 at double damage (rulings.md, Combat): the range a feat or talent widens,
 * the multiplier Triple Crit raises, and Tae-Jitsu Training's larger die. Pure.
 */

/** A critical hit multiplies by this "unless a weapon or feat says otherwise" (rulings.md, Combat). */
export const CRITICAL_TIMES = 2;

/** What a character's critical hits with one weapon do. `range`: what widens it, conditional ones included. `by`: what raises the multiplier. */
export interface Critical<Term> { range: Term[]; times: number; by?: string }

/** What an attack's critical was judged by: the lowest natural roll, the margin over Reflex Defense that is enough (Tempered Aggression), and the multiplier. */
export interface CriticalFlag { from: number; margin?: number; times: number; by?: string }

/**
 * The lowest natural roll that can be a critical. Each +1 (Vaapad, Extended Critical Range) adds to the others:
 * "for example, from 19-20 to 18-20". A larger one is a range of its own (Flèche's 17-20), which the others do
 * not widen.
 */
export const criticalFrom = (range: readonly number[]): number => Math.max(2, 20 - Math.max(0, range.filter((n) => n === 1).length, ...range));

/** The multiplier with what raises it. Triple Crit: "The effects do not stack". */
export const criticalTimes = (raises: readonly number[]): number => CRITICAL_TIMES + Math.max(0, ...raises);

/** "20", "19-20". */
export const rangeText = (from: number): string => (from < 20 ? `${from}-20` : "20");

const DIE_STEPS = [1, 2, 3, 4, 6, 8, 10, 12];

/** Dice one step larger, "to a maximum of d12" (Tae-Jitsu Training); a die that is on no step stays. */
export const largerDice = (dice: string): string => dice.replace(/d(\d+)/g, (all, faces: string) => {
  const at = DIE_STEPS.indexOf(Number(faces));
  return at < 0 ? all : `d${DIE_STEPS[Math.min(at + 1, DIE_STEPS.length - 1)]}`;
});
