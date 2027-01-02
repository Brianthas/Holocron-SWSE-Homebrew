import type { AbilityKey } from "./abilities.ts";

export const SIZES = ["fine", "diminutive", "tiny", "small", "medium", "large", "huge", "gargantuan", "colossal"] as const;
export type SizeKey = (typeof SIZES)[number];

/** Size modifier to Reflex Defense, and only Reflex (core rulebook p145). */
export const REFLEX_SIZE_MODIFIER: Record<SizeKey, number> = {
  fine: 10,
  diminutive: 5,
  tiny: 2,
  small: 1,
  medium: 0,
  large: -1,
  huge: -2,
  gargantuan: -5,
  colossal: -10,
};

/** Squares a token takes on each side, by size (Bryan, 2026-09-23: as PF2e sizes them, Colossal 6). */
export const TOKEN_SQUARES: Record<SizeKey, number> = {
  fine: 0.5,
  diminutive: 0.5,
  tiny: 0.5,
  small: 1,
  medium: 1,
  large: 2,
  huge: 3,
  gargantuan: 4,
  colossal: 6,
};

/** The species table's Stealth column (episode-vii): "-5 Misc." for Large. Small's "Skill Training" is CharacterModel.isTrained's. */
export const SIZE_STEALTH: Partial<Record<SizeKey, number>> = { large: -5 };

/**
 * A species' fixed ability adjustments come from its size alone (episode-vii's species table): they
 * "replace any relevant factors for species and are not in addition to them". Every size also gives
 * a +2 to one ability of the player's choice, stored on the character. Sizes the table does not list
 * have no fixed adjustment.
 */
export const SIZE_ABILITY_ADJUSTMENTS: Partial<Record<SizeKey, Partial<Record<AbilityKey, number>>>> = {
  small: { dex: 2, str: -2 },
  medium: {},
  large: { str: 2, dex: -2 },
};

/** "Some species will have additional adjustments, such as Hutts" (episode-vii, Species): these stand in for its size's (rulings.md, Content). Speed in feet. */
export const SPECIES_ADJUSTMENTS: Partial<Record<string, { abilities: Partial<Record<AbilityKey, number>>; speed: number }>> = {
  Hutt: { abilities: { str: 2, con: 2, int: 2, dex: -6 }, speed: 10 },
};

/** The fixed adjustments of a species, its own or its size's. */
export const fixedAdjustments = (species: string | undefined, size: SizeKey): Partial<Record<AbilityKey, number>> =>
  SPECIES_ADJUSTMENTS[species ?? ""]?.abilities ?? SIZE_ABILITY_ADJUSTMENTS[size] ?? {};
