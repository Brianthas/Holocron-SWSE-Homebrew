import { ABILITIES } from "../config/abilities.ts";
import { SKILL_KEYS, type SkillKey } from "../config/skills.ts";
import { WEAPON_GROUP_KEYS } from "../config/weapons.ts";
import { DEFENSES, type DefenseKey } from "../rules/defenses.ts";

/**
 * The closed set of selectors a bonus can name. A statistic collects the selectors that apply to it:
 * an attack with a pistol reads attack.all, attack.ranged and attack.group.pistols, and, made as an
 * Attack of Opportunity, attack.opportunity.all, .ranged and .group.pistols as well. Anything outside
 * this grammar is rejected by the validator and ignored, loudly, at prepare time, so a misspelled
 * key can never pass as a bonus that silently does nothing.
 */
const alternatives = (xs: readonly string[]) => xs.join("|");
const GRAMMAR: RegExp[] = [
  new RegExp(`^ability\\.(${alternatives(ABILITIES)})$`),
  /^defense\.(reflex|fortitude|will)$/,
  /^dt$/,
  // Damage Reduction of its own: it does not add to another (rules/damage.ts).
  /^dr$/,
  /^hp\.max$/,
  new RegExp(`^skill\\.(all|${alternatives(SKILL_KEYS)})$`),
  new RegExp(`^(attack|damage)\\.(?:opportunity\\.)?(all|melee|ranged|unarmed|group\\.(${alternatives(WEAPON_GROUP_KEYS)}))$`),
  // The lowest natural roll that is a critical, one lower for each +1, and the damage multiplier (rules/criticals.ts).
  new RegExp(`^critical\\.(range|multiplier)\\.(all|melee|ranged|unarmed|group\\.(${alternatives(WEAPON_GROUP_KEYS)}))$`),
  /^speed$/,
  /^healing\.received$/,
  /^forcePoints$/,
  /^secondWind$/,
  /^languages\.int$/,
  /^slots\.(light|kit)$/,
];

export const isSelector = (key: string): boolean => GRAMMAR.some((re) => re.test(key));

/**
 * A choice feat's change names "{choice}" where its weapon group or skill goes ("attack.group.{choice}",
 * "skill.{choice}"); the handler fills it from the item's stored choice. A key with the token is
 * never itself a selector, so an unfilled one cannot reach a statistic.
 */
export const CHOICE_TOKEN = "{choice}";
/** Whether a key is a selector once its token is filled with a value that position takes. */
export const isChoiceSelector = (key: string): boolean =>
  key.includes(CHOICE_TOKEN) && isSelector(key.replace(CHOICE_TOKEN, key.startsWith("skill.") ? SKILL_KEYS[0] ?? "" : WEAPON_GROUP_KEYS[0] ?? ""));
/** The key with the item's choice filled in; null while the item has no choice. */
export const fillChoice = (key: string, choice: string): string | null =>
  !key.includes(CHOICE_TOKEN) ? key : choice ? key.replace(CHOICE_TOKEN, choice) : null;

/** What a dice change adds: a whole number of the weapon's dice, or dice of their own ("1d6"). Null for anything else, and for 0. */
export function extraDiceValue(value: unknown): number | string | null {
  const text = String(value ?? "").trim().toLowerCase();
  if (/^[1-9]\d*d[1-9]\d*$/.test(text)) return text;
  return text !== "" && Number.isInteger(Number(text)) && Number(text) !== 0 ? Number(text) : null;
}

/** Ability bonuses apply in core's "initial" phase, before ability scores are derived (data/actor/character.ts); the rest in "derived". */
export const phaseOf = (type: string, key: string): "initial" | "derived" => (type === "bonus" && key.startsWith("ability.") ? "initial" : "derived");

/**
 * Swaps: a grant that lets the value stand in for the statistic its kind names (rules/swaps.ts). A Defense
 * takes an ability, the Damage Threshold Will Defense ("will"), a skill an ability or another skill. One
 * with a condition covers only those uses of a skill, and the check dialog offers it.
 */
export type SwapKind = `swap.defense.${DefenseKey}` | "swap.dt" | `swap.skill.${SkillKey}`;
export const SWAP_KINDS: readonly SwapKind[] = [
  ...DEFENSES.map((d) => `swap.defense.${d}` as const), "swap.dt", ...SKILL_KEYS.map((k) => `swap.skill.${k}` as const),
];
export function isSwap(kind: string, value: unknown): kind is SwapKind {
  if (!(SWAP_KINDS as readonly string[]).includes(kind)) return false;
  if (kind === "swap.dt") return value === "will";
  const values: readonly unknown[] = kind.startsWith("swap.skill.") ? [...ABILITIES, ...SKILL_KEYS.filter((k) => kind !== `swap.skill.${k}`)] : ABILITIES;
  return values.includes(value);
}

/**
 * Grants: facts a document gives a character, as a kind and a value. The kinds are closed; the
 * values are checked where each kind is read (a skill key, a flag), a swap's by isSwap.
 */
export type GrantKind = "skill.trained" | "skill.focus" | "flag" | SwapKind;
const GRANT_KINDS: readonly GrantKind[] = ["skill.trained", "skill.focus", "flag", ...SWAP_KINDS];
export const isGrantKind = (key: string): key is GrantKind => (GRANT_KINDS as readonly string[]).includes(key);

/**
 * The "flag" grants the character reads: "extendedCapacity" doubles carrying (episode-vii);
 * "ancientKnowledge" is the Rakata's smaller penalty for an unfamiliar weapon (rules/proficiency.ts);
 * "ataru" lets a Lightsaber held in two hands use DEX (rules/attacks.ts); "lightsaberDefense" is that
 * talent in use, and "jarKaiTriple" Twin Strike's change to it (rules/lightsaber-defense.ts); "taeJitsu" rolls
 * an unarmed critical's damage on larger dice (rules/criticals.ts).
 */
export const GRANT_FLAGS = ["extendedCapacity", "ancientKnowledge", "ataru", "lightsaberDefense", "jarKaiTriple", "taeJitsu"] as const;
export type GrantFlag = (typeof GRANT_FLAGS)[number];
/** Flags only a timed effect carries while a talent or power is in use; the bonus editor does not offer them. */
export const USE_FLAGS: readonly GrantFlag[] = ["lightsaberDefense", "jarKaiTriple"];
