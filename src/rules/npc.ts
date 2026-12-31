import { ABILITIES, type AbilityKey } from "../config/abilities.ts";
import { SIZES, type SizeKey } from "../config/sizes.ts";
import { addDice, type Damage } from "./attacks.ts";
import { pointBuySpent } from "./build.ts";
import { total, untyped, type Breakdown } from "./modifiers.ts";
import { averageHitDie } from "./resources.ts";

/**
 * Non-player characters: beasts, nonheroic people and droids, and bosses with class levels. Pure; the
 * numbers come from episode-vii, Non-Player Characters, and the core rulebook where it says nothing.
 */

/** How an NPC is built, which decides its hit points, base attack and level bonus to Defenses. */
export const NPC_KINDS = { beast: "Beast", nonheroic: "Nonheroic", droid: "Droid", heroic: "Class levels" } as const;
export type NpcKind = keyof typeof NPC_KINDS;

/** Highest level: 20 with class levels; without them the sheet stops at 30. */
export const maxLevel = (kind: NpcKind): number => (kind === "heroic" ? 20 : 30);

/** "NPC Classes have a Base Attack and Level Bonus to Defenses equal to 3/4 their total level." */
export const npcLevelBonus = (level: number): number => Math.floor((level * 3) / 4);

/**
 * The point buy an NPC is built with (episode-vii, Non-Player Characters and Companion): "When I build
 * Nonheroic Characters I'll use 15 point buy", "When I build Heroic Characters I'll use 20 or 25 point buy, depending on role", "When I
 * build Beasts I may use 15, 20, or 25 point buy, depending on role", "Companions are built using 15 point buy".
 */
export const npcPointBuy = (kind: NpcKind, companion: boolean): number[] =>
  companion ? [15] : kind === "beast" ? [15, 20, 25] : kind === "heroic" ? [20, 25] : [15];

/** What an NPC's scores cost. A beast's INT counts as 10: "They have a 1 or 2 (but put a 10 into a calculator)" (episode-vii). */
export const npcPointsSpent = (kind: NpcKind, scores: Readonly<Record<AbilityKey, number>>): number | null =>
  pointBuySpent(ABILITIES.map((a) => (kind === "beast" && a === "int" ? 10 : scores[a])));

/**
 * A companion's level (episode-vii, Companion; the readings are in rulings.md, A companion's level). A
 * nonheroic one has its owner's. A beast has 3/4 of it, one with class levels 1 less than that, and both
 * are at least 2 below their owner. None is below 1.
 */
export function companionLevel(kind: NpcKind, owner: number): number {
  const share = Math.floor((owner * 3) / 4);
  const level = kind === "beast" ? Math.min(share, owner - 2) : kind === "heroic" ? Math.min(share - 1, owner - 2) : owner;
  return Math.max(1, level);
}

/** "HP at level 1": 24 for a beast, 18 for a nonheroic character. A droid has nonheroic levels. */
export const npcFirstHp = (kind: NpcKind): number => (kind === "beast" ? 24 : 18);

/** A beast's hit die is its size's; one the table leaves out takes the closest (rulings.md, Hit points and healing). */
const BEAST_DIE: Record<SizeKey, number> = { fine: 4, diminutive: 4, tiny: 4, small: 6, medium: 8, large: 10, huge: 12, gargantuan: 20, colossal: 20 };
/** The hit die of an NPC with no class levels: a beast's by size, a d6 for the rest. */
export const npcHitDie = (kind: NpcKind, size: SizeKey): number => (kind === "beast" ? BEAST_DIE[size] : 6);

/** Hit points for the levels after the first: the average of the die each gave, 0 for a class that is gone. */
export const averageRolls = (dice: readonly number[]): number[] => dice.map((die) => (die ? averageHitDie(die) : 0));

/**
 * A size's modifier to Stealth (core rulebook, page 274, table 16-2). Large's -5 is the species table's
 * too. The table's +5 for Small is a beast's; a Small species is trained in Stealth instead (episode-vii, Species).
 */
const STEALTH: Record<SizeKey, number> = { fine: 20, diminutive: 15, tiny: 10, small: 5, medium: 0, large: -5, huge: -10, gargantuan: -15, colossal: -20 };
export const npcStealth = (kind: NpcKind, size: SizeKey): number => (size === "small" && kind !== "beast" ? 0 : STEALTH[size]);

/**
 * Defense points spread evenly, Reflex first: 2, 1 and 1 of the 4, or 3, 3 and 2 of the 8 from level 10
 * (rules/build.ts, defensePointLimits). A Defense typed over weights them another way.
 */
export const spreadPoints = (level: number): { reflex: number; fortitude: number; will: number } =>
  (level >= 10 ? { reflex: 3, fortitude: 3, will: 2 } : { reflex: 2, fortitude: 1, will: 1 });

/** "Weapon Proficiencies" (episode-vii, Non-Player Characters). A beast has only its natural weapons'. */
export const npcWeaponGroups = (kind: NpcKind): string[] => (kind === "beast" ? [] : ["advancedMelee", "pistols", "rifles", "simple"]);

/** Dice by size, Fine to Colossal. */
const LARGER = ["1", "1d2", "1d3", "1d4", "1d6", "1d8", "2d6", "3d6", "4d6"];
const SMALLER = ["1", "1", "1d2", "1d3", "1d4", "1d6", "1d8", "2d6", "3d6"];

/** The natural weapons of the core rulebook, pages 274 and 275: damage type, and dice by size. */
export const NATURAL_WEAPONS = {
  bite: { label: "Bite", type: "Piercing", dice: LARGER },
  claw: { label: "Claw", type: "Slashing", dice: SMALLER },
  gore: { label: "Gore", type: "Piercing", dice: LARGER },
  slam: { label: "Slam", type: "Bludgeoning", dice: SMALLER },
  sting: { label: "Sting", type: "Piercing", dice: SMALLER },
};
export type NaturalKey = keyof typeof NATURAL_WEAPONS;
/** What a weapon's `natural` field holds: one of those, "other" for one with dice of its own, or "" for a made weapon. */
export const NATURAL_KEYS = ["", ...(Object.keys(NATURAL_WEAPONS) as NaturalKey[]), "other"] as const;

/** A natural weapon's dice at this size, or null for one the book has no table for. */
export const naturalDice = (key: string, size: SizeKey): string | null =>
  (Object.hasOwn(NATURAL_WEAPONS, key) ? NATURAL_WEAPONS[key as NaturalKey].dice[SIZES.indexOf(size)] ?? null : null);

const plain = (text: string) => text.replace(/\u2212/g, "-").replace(/\s+/g, "").toLowerCase();

/**
 * A number typed on the sheet: "95" sets it, "+20" and "-3" move it from where it is. An attack or a skill
 * already shows its sign, so there "+9" is the bonus itself (`signed`). Null for anything that is not a number.
 */
export function numberEntry(text: string, from: number, signed = false): number | null {
  const t = plain(text);
  if (!/^[+-]?\d+$/.test(t)) return null;
  return !signed && /^[+-]/.test(t) ? from + Number(t) : Number(t);
}

/** Damage as typed: "3d8+15", "2D6 + 1d4 - 1" or "5", in one spelling. Null for anything else. */
export function damageEntry(text: string): string | null {
  const t = plain(text);
  return /^\d+(d[1-9]\d*)?([+-]\d+(d[1-9]\d*)?)*$/.test(t) ? t.replace(/([+-])/g, " $1 ") : null;
}

const TYPED = "Typed over";

/**
 * A typed number standing over a worked-out one. `standing` is what the rules give with no condition and
 * nothing temporary. What those change now is still added: a typed attack bonus takes Prone's -5 and
 * Battle Strike's bonus as a worked-out one does.
 */
export function typedOver(now: Breakdown, standing: number, typed: number | null | undefined): Breakdown {
  if (typed === null || typed === undefined || typed === standing) return now;
  return total([...now.applied, ...now.suppressed, ...now.situational, untyped(TYPED, typed - standing)]);
}

const diceCount = (dice: string): number => Number(/^(\d+)d/.exec(dice)?.[1] ?? (dice === "1" ? 1 : 0));

/**
 * Typed damage: its own dice and flat part, plus what the roll has now over what stands (an extra die, a
 * bonus that ends).
 */
export function typedDamage(now: Omit<Damage, "formula">, standing: Omit<Damage, "formula">, typed: string): Damage {
  const terms = [...plain(typed).matchAll(/([+-]?)(\d+)(d\d+)?/g)].map(([, sign, n, d]) => ({ sign: sign === "-" ? -1 : 1, n: Number(n), d: d ?? "" }));
  const own = terms.filter((t) => !t.d).reduce((sum, t) => sum + t.sign * t.n, 0);
  const more = Math.max(0, diceCount(now.dice) - diceCount(standing.dice));
  const dice = terms.filter((t) => t.d).map((t, i) => (i ? `${t.sign < 0 ? " - " : " + "}${t.n}${t.d}` : `${t.sign < 0 ? "-" : ""}${addDice(`${t.n}${t.d}`, more)}`)).join("");
  const extra = now.flat.total - standing.flat.total;
  const flat = total([untyped(TYPED, own), ...(extra ? [untyped("Until it ends", extra)] : [])]);
  const faces = /d(\d+)/.exec(now.dice)?.[1];
  if (!dice) return { dice: String(flat.total), ...(faces ? { faces } : {}), flat: { ...flat, total: 0 }, formula: String(flat.total) };
  return { dice, flat, formula: `${dice}${flat.total ? ` ${flat.total < 0 ? "-" : "+"} ${Math.abs(flat.total)}` : ""}` };
}

/**
 * Damage Reduction, and the weapon group that ignores it (blank for none). A typed number is the creature's
 * own: it stands instead of worn armor's, and so does its answer to Lightsabers.
 */
export function npcDamageReduction(
  own: { name: string; typed: number | null; all: boolean }, armor: { name: string; dr: number; bypass: string } | null,
): { name: string; dr: number; bypass: string; own: boolean } {
  if (armor && own.typed === null) return { ...armor, own: false };
  return { name: own.name, dr: own.typed ?? 0, bypass: own.all ? "" : "lightsabers", own: true };
}

/**
 * Class levels in the order they were taken, one up or down. The class taken first stays first, since it
 * gives the hit points of level 1; a level taken off comes from the end. Null when the change is not
 * allowed: the first class below 1, or more than 20 levels.
 */
export function stepClass<T extends { class: string }>(levels: readonly T[], id: string, by: 1 | -1, entry: (id: string) => T): T[] | null {
  if (by === 1) return levels.length < maxLevel("heroic") ? [...levels, entry(id)] : null;
  const at = levels.findLastIndex((l) => l.class === id);
  return at > 0 ? levels.filter((_, i) => i !== at) : null;
}
