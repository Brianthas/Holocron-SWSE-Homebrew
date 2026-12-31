import { total, untyped, type Breakdown, type Modifier } from "./modifiers.ts";

/**
 * The die modifier Exceptional Skill's checks roll with: "a result of 2-7 on the die is always treated as though you
 * had rolled an 8" (Galaxy of Intrigue). Foundry finds it by name on the die (dice/exceptional.ts).
 */
export const EXCEPTIONAL = "es";

/** What a face counts as: 8 for a 2 to 7, itself otherwise. */
export const exceptionalCount = (face: number): { count?: number } => (face >= 2 && face <= 7 ? { count: 8 } : {});

/**
 * A skill: half level (rounded down) + 5 if trained + the ability modifier + bonuses (rulings.md,
 * Skills; Skill Focus arrives as a bonus).
 */
export function skill({ level, trained, ability, bonuses = [] }: {
  level: number;
  trained: boolean;
  ability: { label: string; mod: number };
  bonuses?: readonly Modifier[];
}): Breakdown {
  return total([
    untyped("Half level", Math.floor(level / 2)),
    ...(trained ? [untyped("Trained", 5)] : []),
    untyped(ability.label, ability.mod),
    ...bonuses,
  ]);
}
