import { ABILITY_LABELS, type AbilityKey } from "../config/abilities.ts";
import { LEVEL_CLASSES } from "../config/classes.ts";
import { SKILLS, type SkillKey } from "../config/skills.ts";
import { WEAPON_GROUPS, type WeaponGroupKey } from "../config/weapons.ts";
import { DEFENSE_ABILITY, type DefenseKey } from "../rules/defenses.ts";
import { CHOICE_TOKEN, isSwap, type GrantFlag } from "./selectors.ts";

/**
 * A change in words, for the Effects tab: "+1 attack with Lightsabers", "+2 species bonus to Will
 * Defense against Mind-Affecting effects". Written from the change itself, so the text cannot drift
 * from what the change does. A key or type it does not know reads as the raw key and value.
 */
export interface ChangeLike { key: string; type: string; value: unknown; bonusType?: string; condition?: string }

const DEFENSE_TEXT: Record<string, string> = { reflex: "Reflex Defense", fortitude: "Fortitude Defense", will: "Will Defense" };
const FIXED_TEXT: Record<string, string> = {
  dt: "Damage Threshold", dr: "Damage Reduction", "hp.max": "HP", speed: "speed in feet", "healing.received": "healing received", forcePoints: "Force Points per day",
  secondWind: "Second Wind uses", "languages.int": "INT for languages", "slots.light": "Light slots", "slots.kit": "Kit slots",
};
export const FLAG_TEXT: Record<GrantFlag, string> = {
  extendedCapacity: "Light and Kit slots doubled", ancientKnowledge: "-2 instead of -5 with weapons you are not proficient with",
  ataru: "DEX with a Lightsaber held in two hands, twice for damage",
  lightsaberDefense: "Lightsaber Defense's deflection bonus to Reflex Defense while a Lightsaber is in hands",
  jarKaiTriple: "Jar'Kai triples Lightsaber Defense's bonus instead of doubling it",
  taeJitsu: "Unarmed critical damage on a die one size larger, up to d12",
};

/** What a bonus or dice change applies to, or null for a key outside the grammar's known shapes. */
export function targetText(key: string): string | null {
  if (key in FIXED_TEXT) return FIXED_TEXT[key] ?? null;
  const [head, rest = "", group] = key.split(".");
  if (head === "ability") return ABILITY_LABELS[rest as AbilityKey] ?? null;
  if (head === "defense") return DEFENSE_TEXT[rest] ?? null;
  // A choice feat whose choice is not set yet still names what it will apply to.
  if (head === "skill") return rest === "all" ? "all skills" : rest === CHOICE_TOKEN ? "the chosen skill" : SKILLS[rest as SkillKey]?.label ?? null;
  if (head === "critical") {
    const what = `critical ${rest}`, [, , scope = "", name = ""] = key.split(".");
    if (scope === "all") return what;
    if (scope === "group") return `${what} with ${name === CHOICE_TOKEN ? "the chosen group" : WEAPON_GROUPS[name as WeaponGroupKey] ?? name}`;
    return `${what} with ${scope} attacks`;
  }
  if (head === "attack" || head === "damage") {
    if (rest === "opportunity") return `${targetText(key.replace(".opportunity", ""))} on Attacks of Opportunity`;
    if (rest === "all") return head;
    if (rest === "group") return `${head} with ${group === CHOICE_TOKEN ? "the chosen group" : WEAPON_GROUPS[group as WeaponGroupKey] ?? group}`;
    return `${rest} ${head}`;
  }
  return null;
}

/**
 * A number with its sign, or a formula in words where it is of a kind the packs use: "+half level",
 * "+half Agent level", "+CHA (at least 1)", "-2 (-5 with STR under 13)". Any other is shown as written.
 */
function amount(value: unknown): string {
  const n = Number(value);
  if (Number.isFinite(n)) return n < 0 ? String(n) : `+${n}`;
  const text = String(value), ability = (key = "") => ABILITY_LABELS[key as AbilityKey] ?? key;
  const half = /^floor\(@level \/ 2\)( - \d+)?$/.exec(text);
  if (half) return `+half level${half[1] ?? ""}`;
  const inClass = /^floor\(@levelIn\.(\w+) \/ 2\)$/.exec(text);
  if (inClass) return `+half ${className(inClass[1])} level`;
  const both = /^floor\(\(@levelIn\.(\w+) \+ @levelIn\.(\w+)\) \/ 2\)$/.exec(text);
  if (both) return `+half ${className(both[1])} and ${className(both[2])} levels`;
  const whole = /^@levelIn\.(\w+)$/.exec(text);
  if (whole) return `+${className(whole[1])} level`;
  const least = /^max\(1, @scores\.(\w+)\.mod\)$/.exec(text);
  if (least) return `+${ability(least[1])} (at least 1)`;
  const score = /^@scores\.(\w+)\.value >= (\d+) \? (-\d+) : (-\d+)$/.exec(text);
  if (score) return `${score[3]} (${score[4]} with ${ability(score[1])} under ${score[2]})`;
  return `+(${text})`;
}

const className = (key = ""): string => LEVEL_CLASSES[key as keyof typeof LEVEL_CLASSES] ?? key;

/** "CHA in place of WIS for Will Defense", "Use the Force in place of Persuasion (change a beast's Attitude)". */
function swapText(kind: string, value: string, condition = ""): string {
  const [, head, rest = ""] = kind.split(".");
  const what = head === "dt" ? DEFENSE_TEXT[value] : ABILITY_LABELS[value as AbilityKey] ?? SKILLS[value as SkillKey]?.label;
  const skill = SKILLS[rest as SkillKey];
  const own = head === "dt" ? `${DEFENSE_TEXT["fortitude"]} for ${FIXED_TEXT["dt"]}`
    : head === "defense" ? `${ABILITY_LABELS[DEFENSE_ABILITY[rest as DefenseKey]]} for ${DEFENSE_TEXT[rest]}`
      : value in SKILLS ? skill.label : `${ABILITY_LABELS[skill.ability]} for ${skill.label}`;
  return `${what} in place of ${own}${condition ? ` (${condition})` : ""}`;
}

export function describeChange(change: ChangeLike): string {
  const when = change.condition ? ` ${change.condition}` : "";
  if (change.type === "bonus") {
    const on = targetText(change.key);
    if (!on) return `${change.key} ${amount(change.value)}`;
    const typed = change.bonusType ? ` ${change.bonusType} bonus to` : "";
    // Toughness's hit points.
    if (change.value === "@level") return `+1${typed} ${on} per level${when}`;
    return `${amount(change.value)}${typed} ${on}${when}`;
  }
  if (change.type === "dice") {
    const n = Number(change.value);
    const on = targetText(change.key);
    // Unarmed Stun: a die more at every fourth level of its class, from the second.
    const fourth = /^floor\(\(@levelIn\.(\w+) \+ 2\) \/ 4\)$/.exec(String(change.value));
    if (fourth) return `+1 die of ${on ?? change.key}${when} from ${className(fourth[1])} level 2, +2 from level 6, +3 from level 10`;
    if (Number.isNaN(n)) return `+${String(change.value)} ${on ?? change.key}${when}`;
    return `${n < 0 ? n : `+${n}`} ${Math.abs(n) === 1 ? "die" : "dice"} of ${on ?? change.key}${when}`;
  }
  if (change.type === "grant") {
    const value = String(change.value ?? "");
    if (change.key === "flag") return FLAG_TEXT[value as GrantFlag] ?? value;
    if (change.key === "skill.trained") return `Trained in ${SKILLS[value as SkillKey]?.label ?? value}`;
    if (change.key === "skill.focus") return `Skill Focus in ${SKILLS[value as SkillKey]?.label ?? value} while trained in it`;
    if (isSwap(change.key, value)) return swapText(change.key, value, change.condition);
  }
  return `${change.key} ${String(change.value)}`;
}
