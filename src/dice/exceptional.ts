import { EXCEPTIONAL, exceptionalCount } from "../rules/skills.ts";

/** Teaches Foundry's dice the modifier Exceptional Skill's checks roll with, which a reroll and the combat tracker use too. */
export function registerExceptionalDie(): void {
  (foundry.dice.terms.Die.MODIFIERS as unknown as Record<string, unknown>)[EXCEPTIONAL] = function (this: { results: { result: number; count?: number }[] }): void {
    for (const r of this.results) Object.assign(r, exceptionalCount(r.result));
  };
}
