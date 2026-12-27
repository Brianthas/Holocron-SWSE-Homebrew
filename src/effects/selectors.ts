import { ABILITIES } from "../config/abilities.ts";
import { SKILL_KEYS } from "../config/skills.ts";
import { WEAPON_GROUP_KEYS } from "../config/weapons.ts";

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
  /^hp\.max$/,
  new RegExp(`^skill\\.(all|${alternatives(SKILL_KEYS)})$`),
  new RegExp(`^(attack|damage)\\.(?:opportunity\\.)?(all|melee|ranged|unarmed|group\\.(${alternatives(WEAPON_GROUP_KEYS)}))$`),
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

/** Ability bonuses apply in core's "initial" phase, before ability scores are derived (data/actor/character.ts); the rest in "derived". */
export const phaseOf = (type: string, key: string): "initial" | "derived" => (type === "bonus" && key.startsWith("ability.") ? "initial" : "derived");

/**
 * Grants: facts a document gives a character, as a kind and a value. The kinds are closed; the
 * values are checked where each kind is read (a skill key, a flag).
 */
export const GRANT_KINDS = ["skill.trained", "flag"] as const;
export type GrantKind = (typeof GRANT_KINDS)[number];
export const isGrantKind = (key: string): key is GrantKind => (GRANT_KINDS as readonly string[]).includes(key);

/**
 * The "flag" grants the character reads: "extendedCapacity" doubles carrying (episode-vii);
 * "ancientKnowledge" is the Rakata's smaller penalty for an unfamiliar weapon (rules/proficiency.ts);
 * "ataru" lets a Lightsaber held in two hands use DEX (rules/attacks.ts); "lightsaberDefense" is that
 * talent in use, and "jarKaiTriple" Twin Strike's change to it (rules/lightsaber-defense.ts).
 */
export const GRANT_FLAGS = ["extendedCapacity", "ancientKnowledge", "ataru", "lightsaberDefense", "jarKaiTriple"] as const;
export type GrantFlag = (typeof GRANT_FLAGS)[number];
/** Flags only a timed effect carries while a talent or power is in use; the bonus editor does not offer them. */
export const USE_FLAGS: readonly GrantFlag[] = ["lightsaberDefense", "jarKaiTriple"];
