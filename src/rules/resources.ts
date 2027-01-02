import { SIZES, type SizeKey } from "../config/sizes.ts";
import { total, untyped, type Breakdown, type Modifier } from "./modifiers.ts";

/**
 * Force Points per day (episode-vii, The Force): 1 at levels 1-5, 2 at 6-10, 3 at 11-15, 4 at 16-20;
 * Force Sensitivity and Force Boon add theirs as bonuses (+1 and +2; rulings.md, The Force).
 */
export function forcePointsPerDay(level: number, bonuses: readonly Modifier[] = []): Breakdown {
  const byLevel = level < 1 ? 0 : Math.min(4, Math.ceil(level / 5));
  return total([untyped(`Level ${level}`, byLevel), ...bonuses]);
}

/** "You can have a maximum number of Destiny Points equal to the amount of Force Points per day you receive." */
export const destinyMax = (forcePointsPerDay: number): number => forcePointsPerDay;

/** Force Points turned from a Destiny Point: "The maximum of Force Points you can pool this way cannot exceed 3." */
export const POOLED_FORCE_MAX = 3;

/** "The maximum Dark Side Score a character can possess is equal to half their Wisdom score (rounded up)." */
export const darkSideMax = (wisdomScore: number): number => Math.ceil(wisdomScore / 2);

/**
 * A change to the Dark Side score as it is saved. Reaching the maximum is a fall, and it stays while the score goes down,
 * until the Gamemaster removes it (rulings.md, The Force). `now`: the character before the change.
 */
export function darkSideChange(change: { value?: number; fallen?: boolean }, now: { fallen: boolean; max: number }, gm: boolean): { value?: number; fallen?: boolean } {
  const { fallen, ...rest } = change;
  if (fallen !== undefined && (fallen || gm)) return change;
  return now.fallen || (now.max > 0 && (rest.value ?? 0) >= now.max) ? { ...rest, fallen: true } : rest;
}

/** Taking the average instead of rolling a level's hit die: floor(die / 2) + 1 (rulings.md, Hit points). */
export const averageHitDie = (die: number): number => Math.floor(die / 2) + 1;

/** A level's hit die result as typed: a whole number from 1 to the die's size, or null for anything else. */
export function hitDieEntry(text: string, die: number): number | null {
  const n = /^\d+$/.test(text.trim()) ? Number(text) : 0;
  return n >= 1 && n <= die ? n : null;
}

/**
 * Maximum hit points: the starting class's level-1 hit points, each later level's die result, the CON
 * modifier once per level, and bonuses such as Toughness (rulings.md, Hit points and healing).
 */
export function hitPointMax({ firstLevel, firstLabel, laterRolls, conMod, bonuses = [] }: {
  firstLevel: number;
  firstLabel: string;
  laterRolls: readonly number[];
  conMod: number;
  bonuses?: readonly Modifier[];
}): Breakdown {
  const levels = laterRolls.length + 1;
  return total([
    untyped(firstLabel, firstLevel),
    ...(laterRolls.length ? [untyped(`Levels 2 to ${levels}`, laterRolls.reduce((a, b) => a + b, 0))] : []),
    untyped(`CON x ${levels}`, conMod * levels),
    ...bonuses,
  ]);
}

export type HpState = "healthy" | "staggered" | "unconscious" | "dying" | "dead";

/**
 * Staggered "when at exactly 0 HP" (episode-vii, Healing); dying below 0, down to and including minus `most`;
 * dead below that (rulings.md, Hit points and healing: Death). `most` is the maximum with a heroic class, and
 * 0 without one, which leaves no Dying. `knockedOut`: Unconscious at 0, from Stun or Ion damage.
 */
export function hpState(value: number, most: number, knockedOut = false): HpState {
  if (value > 0) return "healthy";
  if (value === 0) return knockedOut ? "unconscious" : "staggered";
  return value < -most ? "dead" : "dying";
}

/**
 * Healing (episode-vii, Healing: "Healing is: Hit Die + CON + Level"): the Hit Die is rolled, and a
 * multiclass character uses "the highest Hit Die of all classes taken" (episode-vii, Classes).
 * Healing received bonuses (Toughness's +1) add to the flat part. Second Wind heals this.
 */
export function healing({ hitDice, conMod, level, bonuses = [] }: {
  hitDice: readonly number[];
  conMod: number;
  level: number;
  bonuses?: readonly Modifier[];
}): { die: number; flat: Breakdown } {
  const die = Math.max(0, ...hitDice);
  return { die, flat: total([untyped("CON", conMod), untyped("Level", level), ...bonuses]) };
}

/** Hit points after healing, which stops at the maximum (mockup 1's heal). */
export const healTo = (current: number, amount: number, max: number): number => Math.max(current, Math.min(max, current + amount));

/** What a healer rolls: droids "replace Medical Kit with Toolkit and Treat Injury with Mechanics check" (episode-vii, Healing). */
export const healingSkill = (droid: boolean): string => (droid ? "Mechanics" : "Treat Injury");

/**
 * First Aid (episode-vii, Healing): "a DC 20 Treat Injury check. For every point you exceed the DC you
 * heal an additional +1." On a Dying character it is "DC 30, which heals them as normal (beginning
 * from 0 HP)".
 */
export const firstAidDc = (dying: boolean): number => (dying ? 30 : 20);
export const firstAidTo = (current: number, amount: number, max: number, dying: boolean): number =>
  healTo(dying ? Math.max(current, 0) : current, amount, max);

/**
 * The sheet's hit point box: a whole number sets the value, "-n" takes damage and "+n" heals from the
 * current value. Anything else is null and changes nothing. The box records what is typed; healing
 * that has a cap applies it where the healing is rolled.
 */
export function hpEntry(text: string, current: number): number | null {
  const match = /^\s*([+-]?)\s*(\d+)\s*$/.exec(text);
  if (!match) return null;
  const amount = Number(match[2]);
  return match[1] === "-" ? current - amount : match[1] === "+" ? current + amount : amount;
}

/**
 * What a character understands besides their species language, by INT (episode-vii,
 * Languages table). Linguist counts INT as 4 higher, a Primitive species as 4 lower; both arrive as
 * bonuses. Characters always understand and speak their species language, so below the table's first
 * row nothing is added.
 */
export function languages(intScore: number, bonuses: readonly Modifier[] = [], vocabulator = false): { effectiveInt: Breakdown; speakingInt: number; understands: string } {
  const effectiveInt = total([untyped("INT", intScore), ...bonuses]);
  const n = effectiveInt.total;
  const trade = "Galactic Basic, Huttese, or Ryl";
  const tier = n >= 20 ? "Commons, Rares, and Secrets" : n >= 16 ? "Commons and Rares" : n >= 12 ? "Commons, including Binary"
    : n >= 8 ? trade : "Species language only";
  // A droid with a Vocabulator keeps "understanding of Binary regardless of Intelligence total"; Commons has it already.
  const understands = vocabulator && n < 12 ? `${tier}, and Binary` : tier;
  // Linguist and a Translator Unit raise INT for understanding only; Primitive lowers it for speaking too.
  const speakingInt = total([untyped("INT", intScore), ...bonuses.filter((b) => b.value < 0)]).total;
  return { effectiveInt, speakingInt, understands };
}

/** `vocabulator`: the language a droid's installed Vocabulator gives it, blank until set; null or left out without one. */
export interface SpeciesSpeech { name: string; language: string; droid: boolean; vocabulator?: string | null }

/** "Without a Vocabulator they can only speak Binary" (episode-vii, Languages). */
export const onlyBinary = (species: SpeciesSpeech | null): boolean => Boolean(species?.droid) && (species?.vocabulator ?? null) === null;

/** The species language (episode-vii, Languages); a droid's is Binary, or the one its Vocabulator gives it. */
export function speciesLanguage(species: SpeciesSpeech | null): string {
  if (!species) return "";
  return species.droid && !onlyBinary(species) ? (species.vocabulator ?? "").trim() : species.language || (species.droid ? "Binary" : species.name);
}

export const TRADE_LANGUAGES = ["Galactic Basic", "Huttese", "Ryl"];

/** The other languages a picker offers: every species' own, once each, A to Z. */
export function speciesLanguages(species: readonly SpeciesSpeech[]): string[] {
  return [...new Set(species.filter((s) => !s.droid).map(speciesLanguage))].filter((l) => !TRADE_LANGUAGES.includes(l)).sort((a, b) => a.localeCompare(b));
}

/**
 * The trade languages a character may pick as its second (rulings.md, Languages): none below INT 10,
 * and none for a species whose own language is one of them (`own`). `chosen` is the stored pick when it is one of them. `unset` says a
 * pick is owed. A droid has none without a Vocabulator, or before the Vocabulator's own language is set.
 */
export function tradeLanguage(species: SpeciesSpeech | null, speakingInt: number, stored: string): { own: boolean; options: string[]; chosen: string; unset: boolean } {
  const language = speciesLanguage(species), own = TRADE_LANGUAGES.includes(language);
  const waits = Boolean(species) && (onlyBinary(species) || !language);
  const options = speakingInt >= 10 && !own && !waits ? TRADE_LANGUAGES : [];
  const chosen = options.includes(stored) ? stored : "";
  return { own, options, chosen, unset: Boolean(species && options.length && !chosen) };
}

/** Every language a character speaks, once each: the species language, the trade language chosen, those a feat or system adds, and the ones the GM granted. A droid always speaks Binary (Bryan, 2026-12-30); one without a Vocabulator has only the GM's besides. */
export function spokenLanguages(species: SpeciesSpeech | null, trade: string, added: readonly string[], granted: string): string[] {
  const all = [species?.droid ? "Binary" : "", speciesLanguage(species), ...(onlyBinary(species) ? [] : [trade, ...added.flatMap((l) => l.split(","))]), ...granted.split(",")].map((l) => l.trim()).filter(Boolean);
  return all.filter((l, i) => all.findIndex((other) => other.toLowerCase() === l.toLowerCase()) === i);
}

/**
 * Carrying (episode-vii, Equipment): Light slots equal to the STR score; Kit slots equal to the STR
 * modifier + 1, minimum 1, plus one Kit carried in two hands. Small and smaller lose one Kit slot per
 * size category below Medium (never below 0); Large and larger are "case by case", so the GM adds
 * slots as bonuses. Extended Capacity doubles both totals.
 */
export function carrySlots({ strScore, strMod, size, extendedCapacity, lightBonuses = [], kitBonuses = [] }: {
  strScore: number;
  strMod: number;
  size: SizeKey;
  extendedCapacity: boolean;
  lightBonuses?: readonly Modifier[];
  kitBonuses?: readonly Modifier[];
}): { light: Breakdown; kit: Breakdown; handsKit: number } {
  const below = Math.max(0, SIZES.indexOf("medium") - SIZES.indexOf(size));
  const kitBase = Math.max(1, strMod + 1);
  const double = (b: Breakdown, label: string): Breakdown => (extendedCapacity ? total([...b.applied, untyped(label, b.total)]) : b);
  const light = double(total([untyped("STR score", strScore), ...lightBonuses]), "Extended Capacity");
  const kit = double(total([
    untyped("STR modifier + 1, minimum 1", kitBase),
    ...(below ? [untyped(`${size[0]?.toUpperCase()}${size.slice(1)}`, -Math.min(below, kitBase))] : []),
    ...kitBonuses,
  ]), "Extended Capacity");
  return { light, kit, handsKit: 1 };
}
