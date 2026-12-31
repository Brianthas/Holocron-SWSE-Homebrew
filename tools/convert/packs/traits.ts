// Species traits' mechanics. A species carries each trait's text inline, and each trait with
// mechanics becomes one effect on the species, named for the trait, so a breakdown reads "Iron Will".
// Defense bonuses are read from the trait's own sentence ("Beings gain a +2 Species bonus to their
// Will Defense"), with its condition ("against Poisons and Toxic Atmospheres") kept on the change,
// and the fork's stored values are checked against it. Every fork change key is mapped or dropped
// with a reason; an unmapped key fails the run.

import { SKILL_RENAMES } from "../../../src/config/prerequisites.ts";
import { SKILLS, SKILL_KEYS, type SkillKey } from "../../../src/config/skills.ts";
import { WEAPON_GROUPS, WEAPON_GROUP_KEYS } from "../../../src/config/weapons.ts";
import { bonus, grant, swap, swapValue, type ChangeOut } from "../lib/changes.ts";
import type { Report, SourceDoc } from "../lib/pack.ts";

const PACK = "species";

/** House changes a trait carries that the fork stores nowhere, each with the line that says so. */
const HOUSE_TRAIT_CHANGES: Record<string, { changes: ChangeOut[]; source: string }> = {
  Primitive: {
    changes: [bonus("languages.int", -4)],
    source: 'episode-vii, Languages: "A character with the Primitive Species trait is considered to have Intelligence 4 lower for the purposes of understanding and speaking languages."',
  },
  // Its armor half lowers the book's penalty for armor one is not proficient with, which the house
  // rules replace with one penalty on every armor worn (rulings.md, Equipment).
  "Ancient Knowledge": {
    changes: [grant("flag", "ancientKnowledge")],
    source: 'its text: "Beings reduce the penalty for not being proficient in a weapon from -5 to -2"',
  },
  "Logical Reasoning": {
    changes: [swap("swap.skill.persuasion", "int")],
    source: 'its text: "A being can use their Intelligence modifier in place of their Charisma modifier on Persuasion checks."',
  },
  "Social Cunning": {
    changes: [swap("swap.skill.deception", "wis"), swap("swap.skill.persuasion", "wis")],
    source: 'its text: "Beings may use their Wisdom modifier in place of their Charisma modifier for determining their bonus on Deception and Persuasion checks."',
  },
  "Physically Intimidating": {
    changes: [swap("swap.skill.persuasion", "str", "to Intimidate")],
    source: 'its text: "Beings use their Strength modifier instead of their Charisma modifier for Persuasion checks made to Intimidate others."',
  },
};

/** Fork change keys a trait's effect does not carry, each with the reason. */
const DROPPED: Record<string, string> = {
  skillReRoll: "rerolls are text until the roll dialog applies them",
  provides: "a species bonus feat is a slot the sheet opens (M1); the trait names it",
  trainedSkills: "Bonus Trained Skill counts toward trained skills on the sheet (M1); the trait names it",
  weaponFamiliarity: "only the weapons in the Episode VII weapon tables exist (rulings.md, Equipment)",
  speed: "fly and swim speeds are text until tokens move by them",
  damageReduction: "species Damage Reduction applies with damage (M1)",
  appendages: "extra arms are text",
  disableAttributeModification: "Republic Clone's set ability array is entered on the sheet (M1)",
  baseStrength: "Republic Clone's set ability array is entered on the sheet (M1)",
  baseDexterity: "Republic Clone's set ability array is entered on the sheet (M1)",
  baseConstitution: "Republic Clone's set ability array is entered on the sheet (M1)",
  baseIntelligence: "Republic Clone's set ability array is entered on the sheet (M1)",
  baseWisdom: "Republic Clone's set ability array is entered on the sheet (M1)",
  baseCharisma: "Republic Clone's set ability array is entered on the sheet (M1)",
};

/**
 * The species feats that come with a condition. The fork's trait has no text for any of them. Skill Focus reads the
 * same in every book ("A Massassi with Survival as a trained skill gains Skill Focus (Survival) as a bonus
 * feat", Knights of the Old Republic, page 16), so its text is built from the skill, by its house name, and the
 * engine applies it (selectors.ts, "skill.focus"). The other feats are text: the player adds the feat, except
 * Gran's, since Precise Shot is not a feat here (rulings.md, Classes).
 */
export function conditionalFocus(name: string): { skill: SkillKey; feat: string; text: string } | null {
  const printed = /^Conditional Bonus Feat \(Skill Focus \((.+)\)\)$/.exec(name)?.[1];
  const label = printed && (SKILL_RENAMES[printed] ?? printed);
  const skill = SKILL_KEYS.find((k) => SKILLS[k].label === label);
  return skill && label ? { skill, feat: `Skill Focus (${label})`, text: `<p>A being with ${label} as a trained skill gains Skill Focus (${label}) as a bonus feat.</p>` } : null;
}

/**
 * A species feat with no condition, "Bonus Feat (Toughness)": the feat item it adds, or the skill it trains
 * ("Skill Training (Knowledge (Technology))"). Null for other traits, and for "Bonus Feat" alone, which is a
 * free pick. Armor Proficiency is one feat here (rulings.md, Equipment), so "(Light)" is dropped.
 */
export function bonusFeat(name: string): { feat?: { name: string; choice: string }; skill?: SkillKey; text: string } | null {
  const printed = /^Bonus Feat \((.+)\)$/.exec(name)?.[1];
  if (!printed) return null;
  const text = (feat: string) => `<p>A being gains ${feat} as a bonus feat.</p>`;
  const [, base, of = ""] = /^(Skill Training|Weapon Proficiency|Armor Proficiency) \((.+)\)$/.exec(printed) ?? [];
  if (base === "Skill Training") {
    const skill = SKILL_KEYS.find((k) => SKILLS[k].label === (SKILL_RENAMES[of] ?? of));
    return { ...(skill && { skill }), text: text(printed) };
  }
  if (base === "Weapon Proficiency") {
    const group = WEAPON_GROUP_KEYS.find((k) => WEAPON_GROUPS[k].startsWith(of));
    return { ...(group && { feat: { name: base, choice: group } }), text: text(printed) };
  }
  return { feat: { name: base ?? printed, choice: "" }, text: text(base ?? printed) };
}

/**
 * Arkanian Offshoot's Skill Focus, "for one of the following skills in which they are trained" (Knights of the Old
 * Republic, page 11). The fork has it as a dialog that leaves out Treat Injury. The species carries an effect for
 * each, and the one the player picks stays (sheets/add-item.ts).
 */
export const FOCUS_PICKS: Record<string, { trait: string; skills: string[]; text: string }> = {
  "Arkanian Offshoot": {
    trait: "Conditional Bonus Feat (Skill Focus)", skills: ["Endurance", "Mechanics", "Pilot", "Survival", "Treat Injury"],
    text: "<p>A being gains Skill Focus as a bonus feat for one of these skills, while trained in it: Endurance, Mechanics, Pilot, Survival or Treat Injury.</p>",
  },
};

/** A feat a species gives beside its "Bonus Feat (...)" trait, under another trait's name: Dark-Infused (The Unknown Regions, page 143). */
export const FEATS_BESIDE: Record<string, { trait: string; feat: string }> = {
  "Sorcerer of Rhand": { trait: "Dark-Infused", feat: "Force Training" },
};

/** Traits the fork names without the condition the book prints, or misspells. */
export const PRINTED_NAMES: Record<string, Record<string, string>> = {
  Ebruchi: { "Bonus Feat (Improved Damage Threshold)": "Conditional Bonus Feat (Improved Damage Threshold)" },
  Squib: { "Weapon Familiarity (Squib Tensor Rifle:Rifless)": "Weapon Familiarity (Squib Tensor Rifle:Rifles)" },
};

/** Printed text for traits the fork stores with none, each with its page. "Gand: Special Equipment" is that species' own, and stands over the fork's text. */
export const PRINTED_TEXT: Record<string, { text: string; source: string }> = {
  "Arkanian Offshoot: Determination": { text: "<p>Arkanian Offshoots are particularly determined and driven. Once per encounter, an Arkanian Offshoot can reroll one failed Skill Check with a Trained Skill. This reroll can be declared after the success or failure of the roll is known. The Arkanian Offshoot must take the result of the reroll, even if it is worse.</p>", source: "Knights of the Old Republic, page 11, in Bryan's wording (2026-12-31); the fork had it only after a natural 1" },
  "Celegian: Special Equipment": { text: "<p>A being breathes cyanogen. Unless it is inside a special environment chamber, it suffocates.</p>", source: "Jedi Academy Training Manual, page 106" },
  "Defel: Special Equipment": { text: "<p>A being sees only ultraviolet light. Without an ultraviolet visor it is blind in normal light. A visor costs 2,000 credits. A being begins play with one at no cost.</p>", source: "Galaxy of Intrigue, page 12" },
  "Gand: Special Equipment": { text: "<p>Away from Gand, a being without a breathing apparatus suffocates. Without a transliterator it can communicate only in Gand. A breathing apparatus costs 2,000 credits, a year of filters 200 credits (50 on Gand), and a transliterator 100 credits. A being begins play with these items at no cost.</p>", source: "Scum and Villainy, page 9" },
  "Geonosian: Climbing": { text: "<p>A being has a climb speed of 3.</p>", source: "Clone Wars, page 181, the Geonosian Warrior's speed line; the species traits box leaves it out" },
  "Kel Dor: Special Equipment": { text: "<p>Away from Dorin, a being without protective goggles is blind, and one without an antiox breath mask begins to suffocate. A replacement mask costs 2,000 credits (500 on Dorin), and a year of filters 200 credits (50 on Dorin). A being begins play with these items at no cost. An antiox breath mask is poisonous to other species.</p>", source: "Core Rulebook, page 28" },
  "Skakoan: Special Equipment": { text: "<p>Away from Skako, a being needs a pressure suit to survive standard pressures and atmospheres.</p>", source: "Clone Wars, page 113, Skako; no book prints Skakoan species traits" },
  "Ubese: Special Equipment": { text: "<p>Away from its homeworld, a being without a breath mask begins to suffocate, and wears an environmental suit. The suit, with breath mask and voice modulator, costs 2,000 credits, and a year of filters 200 credits (50 from Ubese). A being begins play with these items at no cost.</p>", source: "Scum and Villainy, page 13; its combat jumpsuit is left out, since the house rules' four armors replace it" },
  "Umbaran (Alternate Species Traits): Light Sensitivity": { text: "<p>A being exposed to bright light, such as sunlight, is blinded for 1 round.</p>", source: "Clone Wars, page 160" },
  "Conditional Bonus Feat (Dual Weapon Mastery I)": { text: "<p>A being gains Dual Weapon Mastery I as a bonus feat provided they meet the prerequisites of the feat (minimum Dexterity of 13 and a base attack bonus of +1).</p>", source: "Legacy Era, page 13, Codru-Ji" },
  "Conditional Bonus Feat (Force Training)": { text: "<p>A being who has Use the Force as a trained skill gains Force Training as a bonus feat.</p>", source: "Knights of the Old Republic, page 17, Miraluka" },
  "Conditional Bonus Feat (Improved Damage Threshold)": { text: "<p>A being that has a Constitution of 13 or higher gains Improved Damage Threshold as a bonus feat.</p>", source: "The Unknown Regions, page 127, Ebruchi" },
  "Conditional Bonus Feat (Mighty Swing)": { text: "<p>Beings that have Martial Arts I and Strength 13 can take Mighty Swing as a bonus feat.</p>", source: "The Unknown Regions, page 149, Tof" },
  "Conditional Bonus Feat (Precise Shot)": { text: "<p>A being with the Point Blank Shot feat gains Precise Shot as a bonus feat.</p>", source: "The Force Unleashed, page 15, Gran" },
  "Conditional Bonus Feat (Running Attack)": { text: "<p>A being that has a Dexterity of 13 or higher gains Running Attack as a bonus feat.</p>", source: "The Force Unleashed, page 185, Noghri" },
  "Conditional Bonus Feat (Tech Specialist)": { text: "<p>A being who has Mechanics as a trained skill gains Tech Specialist as a bonus feat.</p>", source: "The Unknown Regions, page 15, Sluissi" },
  "Extra Arms": { text: "<p>A being can hold up to four items or weapons at a time. This ability does not grant extra attacks; however, it does mean that a being can wield two two-handed weapons at a time.</p>", source: "Legacy Era, page 13, Codru-Ji" },
};

const DEFENSE_KEYS: Record<string, "fortitude" | "reflex" | "will" | "dt"> = { fortitudeDefenseBonus: "fortitude", reflexDefenseBonus: "reflex", willDefenseBonus: "will", damageThresholdBonus: "dt" };
/**
 * A standing bonus to a Defense or the Damage Threshold, as the trait texts write one: "a +2 Species
 * bonus to their Will Defense against ...", "a -5 penalty to their Fortitude Defense to resist ...",
 * "a +1 Species bonus to all their Defenses", "a +5 Species bonus to their Damage Threshold and a
 * +2 ...", "a +1 Natural Armor bonus to their Reflex Defense", "a +5 bonus to their Will Defense
 * when ...". "to Reflex Defense against any single attack" (Limited Precognition's reaction) is not
 * a standing bonus and does not match.
 */
const DEFENSE_CLAUSE = /([+-]\d+) (?:(Species|Natural Armor) )?(?:bonus|penalty) to (?:(all their Defenses)|their (Fortitude|Reflex|Will) Defense|(their Damage Threshold))((?: (?:against|to resist|when) [^.]+?)?)(?=\.| and a [+-]\d)/g;

const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const changesOf = (doc: SourceDoc | undefined) => {
  const raw = doc?.system["changes"];
  return (Array.isArray(raw) ? raw : Object.values((raw ?? {}) as object)) as { key: string; value: unknown }[];
};

/** The changes a trait's effect carries. `name` is the trait as the species links it ("Natural Armor (+2)"). */
export function traitChanges(name: string, traitDoc: SourceDoc | undefined, description: string, species: SourceDoc, report: Report): ChangeOut[] {
  const out: ChangeOut[] = [];
  const fail = (message: string) => report.problem(PACK, species, `trait "${name}": ${message}`);
  const text = plain(description);
  const forkDefenses: string[] = [];
  for (const change of changesOf(traitDoc)) {
    const defense = DEFENSE_KEYS[change.key];
    if (defense) {
      const other = swapValue(change.value);
      if (other) out.push(swap(defense === "dt" ? "swap.dt" : `swap.defense.${defense}`, other));
      else forkDefenses.push(`${defense} ${Number(change.value)}`);
    } else if (change.key === "naturalArmorReflexDefenseBonus") {
      // The amount is in the linked name; the text: "A being gains a Natural Armor bonus to their Reflex Defense."
      const amount = Number(/\(\+(\d+)\)$/.exec(name)?.[1]);
      if (!amount || !/Natural Armor bonus to their Reflex Defense/.test(text)) fail("natural armor without an amount in its name or the text that grants it");
      else out.push(bonus("defense.reflex", amount, "natural"));
    } else if (DROPPED[change.key]) {
      report.note(`dropped from species traits: ${DROPPED[change.key]}`, `${species.name}: ${name}`);
    } else {
      fail(`unmapped change ${change.key}: ${JSON.stringify(change.value).slice(0, 80)}`);
    }
  }

  const parsed: string[] = [];
  for (const m of text.matchAll(DEFENSE_CLAUSE)) {
    const [, value = "", type, all, defense, threshold, condition = ""] = m;
    const keys = all ? ["reflex", "fortitude", "will"] : threshold ? ["dt"] : [defense?.toLowerCase() ?? ""];
    const bonusType = type === "Species" ? "species" : type === "Natural Armor" ? "natural" : "";
    for (const key of keys) {
      parsed.push(`${key} ${Number(value)}`);
      out.push({ ...bonus(key === "dt" ? "dt" : `defense.${key}`, Number(value), bonusType), condition: condition.trim() });
    }
  }
  // The fork stores some bonuses twice (Environmental Adaptation); the text states each once. Where
  // the fork stores none, the text applies (Pheromone Acclimation); a stored value the text does not
  // state fails.
  const unique = (xs: string[]) => [...new Set(xs)].sort().join(", ");
  if (!forkDefenses.length && parsed.length) report.note("Defense bonuses from trait text the fork does not store", `${species.name}: ${name}: ${unique(parsed)}`);
  else if (unique(parsed) !== unique(forkDefenses)) fail(`text gives Defenses "${unique(parsed)}", the fork's changes "${unique(forkDefenses)}"`);

  const free = bonusFeat(name);
  if (free?.skill) out.push(grant("skill.trained", free.skill));
  else if (free && !free.feat) fail("a bonus feat that names no known skill or weapon group");
  const focus = conditionalFocus(name);
  if (focus) out.push(grant("skill.focus", focus.skill));
  else if (name.startsWith("Conditional Bonus Feat") && !PRINTED_TEXT[name]) fail("a conditional feat with no text");

  const house = HOUSE_TRAIT_CHANGES[name];
  if (house) {
    out.push(...house.changes);
    report.note("house trait changes", `${species.name}: ${name}: ${house.source}`);
  }
  return out;
}
