/**
 * Force powers whose card rolls damage, read from each power's converted text (packs/_source/
 * force-powers). The dice come from the highest DC band reached (rules/power-damage.ts parses them),
 * or for a power with no bands from `dice`, the text's own; this table says what the check is
 * compared to and what a failure against it does. Every damaging power adds the casting modifier
 * (rulings.md, The Force).
 *
 * Left out, because their dice add to the character's own attacks rather than rolling on the card:
 * Battle Strike ("deal an additional 1d6 points of damage if the attack hits"), Convection ("all your
 * Unarmed melee attacks deal +1d6 points of fire damage"), and the Lightsaber Form powers Sarlacc
 * Sweep, Pass the Blade and Rising Whirlwind ("You can make a single melee attack with a Lightsaber").
 */

export type PowerDefense = "reflex" | "fortitude" | "will";

export interface PowerDamage {
  /** The defense the check must meet or beat, or null when the power names none. */
  defense: PowerDefense | null;
  /** "The target adds a size modifier to its Fortitude Defense": Large +5 up to Colossal +50. */
  sizeBonus: boolean;
  /** A target whose defense the check does not meet takes half (Force Grip) or nothing. */
  halfOnMiss: boolean;
  /** "This is an Area Attack": Evasion takes half of a hit and all of a miss. */
  area?: boolean;
  /** The damage type the text names; blank for plain "damage". */
  type: string;
  /** For a power with no DC bands: the dice its text gives, at any result. */
  dice?: string;
  /** Rend: "If your Use the Force check is a Natural 20 ... the target takes double damage." */
  critOnNatural20?: boolean;
  /**
   * Move Object: the check sets the largest size that can be lifted, and the damage is the band of
   * the size actually moved (rulings.md, The Force), asked for when damage is rolled.
   */
  bySize?: boolean;
}

const judged = (defense: PowerDefense, type: string, sizeBonus = false, halfOnMiss = false, dice?: string): PowerDamage =>
  ({ defense, sizeBonus, halfOnMiss, type, ...(dice ? { dice } : {}) });
const unjudged = (type: string, dice?: string): PowerDamage => ({ defense: null, sizeBonus: false, halfOnMiss: false, type, ...(dice ? { dice } : {}) });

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
  "Force Storm (Jedi Academy)": unjudged("Acid"),
  // "a vortex of debris and dark side energy around yourself that deals 2d6 points of damage to all adjacent targets at the end of your turn"
  "Force Storm (Force Unleashed)": unjudged(""),
  // "any creature that starts its turn within 6 squares of you takes 1d6 points of Force damage"
  "Hatred": unjudged("Force"),

  // "Can move object up to Medium size (deals 2d6 points of damage)"; "Damage dealt is always capped to
  // the size of the object or target actually being moved". The first target is the one moved (its
  // Will), the rest what it is hurled at (their Reflex): dice/force.ts judgeMoved.
  "Move Object": { ...unjudged(""), bySize: true },

  // Powers with no DC bands: the dice their text gives.
  // "If the check result equals or exceeds a target's Reflex Defense, the target takes 3d8 points of
  // Bludgeoning, Piercing, or Slashing damage (your choice)". Half on a miss only for a Force Point
  // spent on activation, which the card does not offer yet.
  "Ballistakinesis": { ...judged("reflex", "", false, false, "3d8"), area: true },
  // "If the check result equals or exceeds a target's Fortitude Defense, the target takes 4d6 points of Fire damage ... If the attack misses, the target takes half damage"
  "Combustion": { ...judged("fortitude", "Fire", false, true, "4d6"), area: true },
  // "If your Use the Force check equals or exceeds the target's Reflex Defense, the target takes 8d6 points of Force damage ... Otherwise, the target takes half damage"
  "Force Lightning": judged("reflex", "Force", false, true, "8d6"),
  // "If the result equals or exceeds a target's Fortitude Defense, it takes 4d6 points of Force damage ... If the result is less ... it takes half damage"; "Targets larger than Medium add a size modifier"
  "Force Slam": { ...judged("fortitude", "Force", true, true, "4d6"), area: true },
  // "Compare the result to each target's Reflex Defense. If the attack hits, the target takes 3d6 points of Force damage ... If the attack misses, the target takes half damage"
  "Lightning Burst": judged("reflex", "Force", false, true, "3d6"),
  // "If the check equals or exceeds the target's Reflex Defense, the target takes 3d6 points of damage. If your Use the Force check is a Natural 20 ... double damage."
  "Rend": { ...judged("reflex", "", false, false, "3d6"), critOnNatural20: true },
  // "If the check result equals or exceeds the target's Fortitude Defense, the target takes 2d6 points of Force damage"
  "Stagger": judged("fortitude", "Force", false, false, "2d6"),
  // "If the result equals or exceeds the target's Will Defense, the target takes 2d6 points of Force damage"
  "Thought Bomb": judged("will", "Force", false, false, "2d6"),
  // "If the result equals or exceeds the target's Fortitude Defense, the target receives 4d6 points of Force damage. The target adds a size modifier"
  "Wound": judged("fortitude", "Force", true, false, "4d6"),
  // "If you push the target into a larger object, the target takes 1d6 points of damage." The opposed
  // Strength check is the table's; the damage is rolled when the push lands.
  "Force Thrust": unjudged("", "1d6"),
  "Repulse": unjudged("", "1d6"),
};
