import type { PowerDefense } from "./power-damage.ts";

/**
 * Force powers whose check is compared to a target's Defense and that deal no damage: the card judges
 * each target Affected or Resisted, and the effect itself stays with the text. The powers that deal
 * damage are in power-damage.ts. test/power-checks.test.ts checks each entry against the power's text,
 * and that no other power in the pack makes the comparison.
 */
export interface PowerCheck {
  defense: PowerDefense;
  /** "The target adds a size modifier to its Fortitude Defense". */
  sizeBonus?: boolean;
  /**
   * An affected target can be denied its Dexterity bonus against the caster's next attack
   * (dice/against.ts). `droidsOnly`: the text offers it for a Droid. `anyAttack`: the caster's next
   * attack uses it up whoever it is made against. `extend`: a Force Point adds a round.
   */
  denies?: { droidsOnly?: boolean; anyAttack?: boolean; extend?: boolean };
}

export const POWER_CHECKS: Record<string, PowerCheck> = {
  // "compare the result to the target's Reflex Defense"
  "Blind": { defense: "reflex" },
  // "If your check result equals or exceeds the target's Will Defense, you can sense whether the target is alive or dead"
  "Farseeing": { defense: "will" },
  // "If the check result equals or exceeds the target's Will Defense, the target is affected as determined by the results"
  "Fear": { defense: "will" },
  // "Compare the result to the target's Fortitude Defense ... Targets larger than Medium add a size modifier"
  "Force Stun": { defense: "fortitude", sizeBonus: true },
  // "Compare the result to your target's Fortitude Defense."
  "Malacia": { defense: "fortitude" },
  // "If you equal or exceed the target's Will Defense, you may choose one of the following effects: ...
  // You perform a Feint so that the next attack you make against the target ignores its Dexterity bonus
  // to Reflex Defense (if any)." A feint covers "the first attack you make against him in the next
  // round" (core rulebook p66).
  "Mind Trick": { defense: "will", denies: {} },
  // "Compare the result to the target's Fortitude Defense."
  "Morichro": { defense: "fortitude" },
  // "Compare the result to the target's Will Defense."
  "Obscure": { defense: "will" },
  // "Compare the result of the Use the Force check to the Fortitude Defense of the target."
  "Plant Surge": { defense: "fortitude" },
  // "If your Use the Force check equals or exceeds the target's Will Defense, the effect (if any) is determined by your check result"
  "Sever Force": { defense: "will" },
  // "If your result equals or exceeds your target's Fortitude Defense ... The target adds a size modifier to its Fortitude Defense"
  "Slow": { defense: "fortitude", sizeBonus: true },
  // "Compare the result to the target's Will Defense." "The Droid is denied its Dexterity bonus to its
  // Reflex Defense against your next attack made before the end of your next turn." "You can spend a
  // Force Point to ... extend one of the Droid-specific effects of this Force Power by one additional round."
  "Technometry": { defense: "will", denies: { droidsOnly: true, anyAttack: true, extend: true } },
  // "if your Use the Force check equals or exceeds the target's Will Defense, the target is considered Flat-Footed"
  "Unbalancing Block": { defense: "will" },
};
