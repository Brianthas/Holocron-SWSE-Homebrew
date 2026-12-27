import { untyped, type Modifier } from "./modifiers.ts";

/** Kinetic Combat: Lightsabers that float and fight on their own (rulings.md, The Force). Distances are in squares. */
export const KINETIC_COMBAT = "Kinetic Combat";
export const IMPROVED_KINETIC_COMBAT = "Improved Kinetic Combat";
export const KINETIC_DC = 20;
/** A saber further from its owner than this ends the power. */
export const KINETIC_REACH = 12;
/** How far a saber moves on the Standard Action that starts the power, and on each later one. */
export const FIRST_MOVE = 12;
export const LATER_MOVE = 6;

export const sabersAllowed = (improved: boolean): number => (improved ? 3 : 1);

/** Double-bladed Lightsabers always take both hands, so they do not float. */
export const canFloat = (weapon: { group?: string; double?: boolean; hands?: string }): boolean =>
  weapon.group === "lightsabers" && !weapon.double && weapon.hands !== "two";

/** The feats and talents that count on a floating saber's attack. Combat Reflexes counts in the pool it shares (rules/opportunity.ts). */
const ALLOWED: readonly string[] = ["Weapon Focus"];

/** Of the attack modifiers the character has, those a floating saber takes: the allowed ones, and penalties. */
export const floatingModifiers = (all: readonly Modifier[]): Modifier[] => all.filter((m) => m.value < 0 || ALLOWED.includes(m.label));

/** What the attack adds for itself: Kinetic Combat's own Force Point, spent when it was used. */
export const kineticPoint = (spent: boolean): Modifier[] => (spent ? [untyped("Kinetic Combat Force Point", 1)] : []);

/** The check to keep a power going when damaged: "a DC 10 + damage taken (after DR and SR)" (episode-vii, Force Power Changes). */
export const concentrationDc = (damage: number): number => 10 + damage;

/** A weapon's own bonus from its crystal, on one roll. The name labels it. */
export interface Crystal { name: string; attack: number; damage: number }
export const crystalTerms = (crystal: Crystal | undefined, roll: "attack" | "damage"): Modifier[] =>
  (crystal?.[roll] ? [untyped(crystal.name || "Crystal", crystal[roll])] : []);
