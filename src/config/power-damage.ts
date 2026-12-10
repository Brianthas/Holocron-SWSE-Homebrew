/**
 * Force powers whose card rolls damage, read from each power's converted text (packs/_source/
 * force-powers). The dice come from the highest DC band reached (rules/power-damage.ts parses them);
 * this table says what the check is compared to and what a failure against it does. Every damaging
 * power adds the casting modifier (rulings.md, The Force).
 *
 * Left out, because their dice add to the character's own attacks rather than rolling on the card:
 * Battle Strike ("deal an additional 1d6 points of damage if the attack hits"), Convection ("all your
 * Unarmed melee attacks deal +1d6 points of fire damage") and Sarlacc Sweep ("You can make a single
 * melee attack with a Lightsaber"). Move Object's damage is set by the size moved (its own card).
 */

export type PowerDefense = "reflex" | "fortitude" | "will";

export interface PowerDamage {
  /** The defense the check must meet or beat, or null when the power names none. */
  defense: PowerDefense | null;
  /** "The target adds a size modifier to its Fortitude Defense": Large +5 up to Colossal +50. */
  sizeBonus: boolean;
  /** A target whose defense the check does not meet takes half (Force Grip) or nothing. */
  halfOnMiss: boolean;
  /** The damage type the text names; blank for plain "damage". */
  type: string;
}

const judged = (defense: PowerDefense, type: string, sizeBonus = false, halfOnMiss = false): PowerDamage => ({ defense, sizeBonus, halfOnMiss, type });
const unjudged = (type: string): PowerDamage => ({ defense: null, sizeBonus: false, halfOnMiss: false, type });

export const POWER_DAMAGE: Record<string, PowerDamage> = {
  // "Compare the result to the target's Fortitude Defense ... The target adds a size modifier"
  "Corruption": judged("fortitude", "Force", true),
  // "if you exceed the target's Reflex Defense, you deal damage" (exceed reads as meet or beat, rulings.md General)
  "Force Blast": judged("reflex", ""),
  // "If your Use the Force check equals or exceeds the target's Fortitude Defense ... Otherwise, the target takes half damage"
  "Force Grip": judged("fortitude", "", true, true),
  // "If the check equals or exceeds the target's Fortitude Defense, the target sustains damage"
  "Force Scream": judged("fortitude", "Force", true),
  // "If the check result equals or exceeds the target's Fortitude Defense, the target is captured ... also sustains damage"
  "Force Whirlwind": judged("fortitude", "Force", true),
  // "If the check equals or exceeds the target's Reflex Defense, the target sustains damage"
  "Ionize": judged("reflex", "Ion"),
  // "If your Use the Force check equals or exceeds the target's Will Defense, the target takes 2d6 points of Force damage"
  "Memory Walk": judged("will", "Force"),
  // "If your Use the Force check result equals or exceeds the target's Will Defense, the target takes 2d8 points of Force damage"
  "Mind Shard": judged("will", "Force"),
  // "One unattended object ... The object takes 4d6 points of damage."
  "Detonate": unjudged(""),
  // "any creature with a Dark Side Score of 1+, that begins its turn within 6 squares of you, automatically takes 1d6 points of Force damage"
  "Force Light": unjudged("Force"),
  // "deals 2d6 points of Acid damage to any creature that enters the Force Storm, or begins its turn within the area"
  "Force Storm": unjudged("Acid"),
  // "any creature that starts its turn within 6 squares of you takes 1d6 points of Force damage"
  "Hatred": unjudged("Force"),
};
