import { total, untyped, type Breakdown } from "./modifiers.ts";

/**
 * One statistic standing in for another: Charisma for Wisdom in Will Defense (Force of Personality), Use
 * the Force for Stealth (Force Stealth). Every text says "can" or "may", so the higher one counts, and a
 * character with several takes the best of them. Pure.
 */

/** What a statistic can be worked out from: an ability's modifier, or a Defense's total. */
export interface Term { label: string; mod: number }

/** The highest of a statistic's own value and what may stand in for it; its own on a tie. */
export const highest = <T>(own: T, others: readonly T[], value: (t: T) => number): T =>
  others.reduce((best, o) => (value(o) > value(best) ? o : best), own);

export const bestTerm = (own: Term, others: readonly Term[]): Term => highest(own, others, (t) => t.mod);

/** A term of Reflex Defense. `deniable`: what denies the Dexterity bonus takes this one's bonus too. */
export interface ReflexTerm extends Term { deniable: boolean }

/**
 * Reflex's ability term while the Dexterity bonus is `denied` or not: "you lose your Dexterity bonus (but
 * not a penalty)" (core rulebook, page 145). Another ability's modifier is not a Dexterity bonus, so it
 * still counts, unless its own text says it is denied too (Intuit Danger). `lost` is what the denial
 * takes off the term; `atRisk` what one would take off the Defense as it stands.
 */
export function reflexTerm(own: ReflexTerm, others: readonly ReflexTerm[], denied: boolean): { term: ReflexTerm; lost: number; atRisk: number } {
  const kept = (t: ReflexTerm, isDenied: boolean) => (isDenied && t.deniable ? Math.min(0, t.mod) : t.mod);
  const best = (isDenied: boolean) => highest(own, others, (t) => kept(t, isDenied));
  const term = best(denied);
  const value = kept(term, denied);
  return { term, lost: term.mod - value, atRisk: value - kept(best(true), true) };
}

/**
 * A skill's modifier used for another skill, as one term named for both: "Use the Force (Force Stealth)".
 * It is the whole modifier, training and Skill Focus included ("your Use the Force check modifier instead
 * of your Initiative modifier"), and the other skill's own bonuses and penalties do not join it.
 */
export const standIn = (skillLabel: string, source: string, skill: Breakdown): Breakdown =>
  ({ ...total([untyped(`${skillLabel} (${source})`, skill.total)]), situational: skill.situational });

/** A swap that covers only some uses of a skill, for the check dialog to offer. */
export interface ScopedSwap { source: string; scope: string; label: string; skill: Breakdown }
