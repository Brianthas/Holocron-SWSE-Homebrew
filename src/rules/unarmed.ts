import type { SizeKey } from "../config/sizes.ts";

/** episode-vii, Species: "UNARMED DMG" d4 Small, d6 Medium, d8 Large. Species come only in these sizes. */
export const UNARMED_DIE: Readonly<Partial<Record<SizeKey, number>>> = { small: 4, medium: 6, large: 8 };

/**
 * The unarmed damage die, or null for a size the table does not give. `larger`: one size category
 * larger (Teräs Käsi Training, with Teräs Käsi Basics: "you are considered to be one size category
 * larger when determining the damage of your Unarmed Attacks"); past Large the die steps on to d10,
 * the table's pattern (my reading; the table stops at Large).
 */
export function unarmedDie(size: SizeKey, larger = false): number | null {
  const die = UNARMED_DIE[size];
  if (!die) return null;
  return larger ? die + 2 : die;
}

/** The damage type an unarmed attack deals with no gloves. */
export const UNARMED_TYPE = "Physical";

/**
 * The unarmed attack as weapon data: one die of the size's type, one more for a worn pair of gloves,
 * which also set the damage type. Martial Arts I-III and Teräs Käsi Basics add theirs as
 * `damage.unarmed` dice. Core errata, p. 120: "Unarmed attacks and natural weapons are considered light
 * simple weapons in which all characters are proficient."
 */
export function unarmedWeapon(die: number, glove: { type: string } | null) {
  return {
    category: "melee", group: "simple", damage: `${glove ? 2 : 1}d${die}`,
    damageTypes: [glove?.type || UNARMED_TYPE], unarmed: true,
  };
}
