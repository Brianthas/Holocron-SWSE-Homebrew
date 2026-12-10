/**
 * Dueling Stance (Bryan's merged talent, packs/_source/talents/lightsaber-combat--dueling-stance.json;
 * rulings.md, Combat). Pure: the reaction flow in dice/reaction.ts passes plain values in.
 */

export type ReactionKind = "Block" | "Deflect";

/** What the defender's reaction is judged on: the attack's weapon and damage type. */
export interface AttackForReaction { category: string; type: string; area: boolean; thrown: boolean; halfOnMiss: boolean }

/**
 * Block answers a melee attack, Deflect a ranged one. Deflect has no effect on other area attacks
 * (grenades, missiles, flamethrowers), and Sonic damage cannot be deflected (rulings.md, Dueling
 * Stance). In the house weapon tables that leaves out the Flamethrower (an area) and the Grenade
 * (the one ranged weapon thrown with half damage on a miss).
 */
export function reactionFor(attack: AttackForReaction): ReactionKind | null {
  if (attack.type === "Sonic") return null;
  if (attack.category === "melee") return "Block";
  if (attack.area || (attack.thrown && attack.halfOnMiss)) return null;
  return "Deflect";
}

/**
 * The penalty on the Use the Force check: "a cumulative -5 penalty ... for every time you have used
 * Dueling Stance since the beginning of your last turn"; Shii-Cho, "only a -2 penalty ... for every
 * previous Block or Deflect attempt since your last turn".
 */
export const duelingPenalty = (uses: number, shiiCho: boolean): number => uses * (shiiCho ? 2 : 5);

/** "The DC of the check is equal to the result of the attack roll you wish to negate." */
export const negates = (total: number, attackTotal: number): boolean => total >= attackTotal;
