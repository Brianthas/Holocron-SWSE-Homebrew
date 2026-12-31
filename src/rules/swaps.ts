import { total, untyped, type Breakdown, type Modifier } from "./modifiers.ts";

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

/**
 * Reflex's ability term while the Dexterity bonus is `denied` or not: "you lose your Dexterity bonus (but
 * not a penalty)" (core rulebook, page 145). What stands in for Dexterity is lost with it (rulings.md, "One
 * statistic in place of another"). `lost` is what the denial takes off the term; `atRisk` what one would
 * take off the Defense as it stands.
 */
export function reflexTerm(own: Term, others: readonly Term[], denied: boolean): { term: Term; lost: number; atRisk: number } {
  const term = bestTerm(own, others);
  const bonus = Math.max(0, term.mod);
  return { term, lost: denied ? bonus : 0, atRisk: denied ? 0 : bonus };
}

/**
 * A skill's modifier used for another skill, as one term named for both: "Use the Force (Force Stealth)".
 * It is the whole modifier, training and Skill Focus included ("your Use the Force check modifier instead
 * of your Initiative modifier"). Of the replaced skill's own terms its penalties still apply, armor's among
 * them (rulings.md), except its ability's, which is replaced, and one the other skill's modifier already has.
 */
export function standIn(key: string, skillLabel: string, source: string, skill: Breakdown, replaced: { skill: Breakdown; ability: string }): Breakdown {
  const penalties = (list: readonly Modifier[], had: readonly Modifier[]) =>
    list.filter((m) => m.value < 0 && m.label !== replaced.ability && !had.some((h) => h.label === m.label && h.value === m.value));
  return {
    standsIn: key,
    ...total([untyped(`${skillLabel} (${source})`, skill.total), ...penalties(replaced.skill.applied, skill.applied)]),
    situational: [...skill.situational, ...penalties(replaced.skill.situational, skill.situational)],
  };
}

/** A swap that covers only some uses of a skill, for the check dialog to offer. */
export interface ScopedSwap { source: string; scope: string; label: string; skill: Breakdown }
