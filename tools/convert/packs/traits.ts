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

/** Changes of one species' trait that differ from what its name gives every other species, each with the line that says so. */
const SPECIES_CHANGES: Record<string, { changes: ChangeOut[]; source: string }> = {
  "Shard: Bonus Trained Skill (Use Computer)": {
    changes: [grant("skill.trained", "useComputer")],
    source: 'Jedi Academy Training Manual, page 79: "Shards gain Use Computer as a bonus trained skill, regardless of their class"',
  },
  "Stereb: Conditional Bonus Feat (Skill Focus (Mechanics))": {
    changes: [bonus("skill.mechanics", 5, "competence", "when working with stone, if trained in it")],
    source: 'Sword of the Empire, page 12: "this bonus applies only when the Stereb character is working with stone"',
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
 * Republic, page 11), and Vultan's, "for one Knowledge skill in which they are trained" (Jedi Academy Training Manual,
 * page 107). The fork has the first as a dialog that leaves out Treat Injury, and the second not at all. The species
 * carries an effect for each, and the one the player picks stays (sheets/add-item.ts).
 */
export const FOCUS_PICKS: Record<string, { trait: string; skills: string[]; text: string }> = {
  "Arkanian Offshoot": {
    trait: "Conditional Bonus Feat (Skill Focus)", skills: ["Endurance", "Mechanics", "Pilot", "Survival", "Treat Injury"],
    text: "<p>A being gains Skill Focus as a bonus feat for one of these skills, while trained in it: Endurance, Mechanics, Pilot, Survival or Treat Injury.</p>",
  },
  "Vultan": {
    trait: "Conditional Bonus Feat (Skill Focus)", skills: SKILL_KEYS.filter((k) => k.startsWith("knowledge")).map((k) => SKILLS[k].label),
    text: "<p>A being gains Skill Focus as a bonus feat for one Knowledge skill, while trained in it.</p>",
  },
};

/** Traits a book prints that the fork's species lacks. */
export const ADDED_TRAITS: Record<string, { name: string; description: string; source: string }[]> = {
  Rakata: [{
    name: "Conditional Bonus Feat (Weapon Focus)",
    description: "<p>A being with Weapon Proficiency (Simple), or proficient in an exotic melee weapon, gains Weapon Focus as a bonus feat, for simple weapons or for that exotic melee weapon.</p>",
    source: "Knights of the Old Republic, page 18",
  }],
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

/**
 * Natural weapons as each book prints them. The fork's one text for all of them names every damage type:
 * "1d6 points of damage (Bludgeoning/Piercing/Slashing)".
 */
const NATURAL_WEAPONS: Record<string, { damage: string; source: string }> = {
  "Barabel": { damage: "1d6 slashing (claws), piercing (bite) or bludgeoning (tail)", source: "Galaxy at War, page 11" },
  "Cathar": { damage: "1d6 slashing (claws)", source: "Knights of the Old Republic, page 12" },
  "Ishi Tib": { damage: "1d6 piercing (beak)", source: "The Unknown Regions, page 12" },
  "Killik": { damage: "1d6 slashing (claws)", source: "The Unknown Regions, page 131" },
  "Lugubraa": { damage: "1d6 (barbed tentacles) or 1d4 (teeth)", source: "The Unknown Regions, page 135" },
  "Mantellian Savrip": { damage: "1d6 slashing (claws)", source: "Threats of the Galaxy, page 117" },
  "Nosaurian": { damage: "1d6 piercing (horns)", source: "The Force Unleashed, page 16" },
  "Shistavanen": { damage: "1d6 slashing (claws)", source: "The Unknown Regions, page 14" },
  "Talz": { damage: "1d6 slashing (claws)", source: "The Force Unleashed, page 16" },
  "Trianii": { damage: "1d6 slashing (claws)", source: "Galaxy at War, page 15" },
  "Whiphid": { damage: "1d6 slashing (claws)", source: "The Force Unleashed, page 18" },
  "Yevetha": { damage: "1d6 slashing (claws)", source: "Galaxy at War, page 16" },
  "Yuzzem": { damage: "1d8 piercing (bite) or slashing (claws)", source: "Galaxy at War, page 17" },
};

const STEALTH_REROLL = "<p>A being can choose to reroll any Stealth check, but the result of the reroll must be accepted, even if it is worse.</p>";
const FORCE_BLIND = "<p>Does nothing: anyone can take Force Sensitivity.</p>";
const FORCE_FOR_ALL = 'rulings.md, Character creation; episode-vii, Feats: "Anyone can take it, including non-force sensitives and Droids."';
const RADIATION = "<p>Beings gain a +5 Species bonus to their Fortitude Defense against Radiation.</p>";

/**
 * Printed text for traits, each with its page. One named for the trait alone is for a trait the fork stores with no
 * text. "Gand: Special Equipment" is that species' own and stands over the fork's: the fork's trait texts are the
 * wiki's, one for every species with that trait, and a book can give one species more, less or other than that.
 */
export const PRINTED_TEXT: Record<string, { text: string; source: string }> = {
  "Rakata: Force Blind": { text: FORCE_BLIND, source: FORCE_FOR_ALL },
  "Ssi-Ruuk: Force Blind": { text: FORCE_BLIND, source: FORCE_FOR_ALL },
  "Republic Clone: Disable Attribute Modification": { text: "<p>Does nothing: every character is built with 25 point buy.</p>", source: 'episode-vii: "Characters must be built with 25 point buy"; the array is Clone Wars, page 91' },
  "Yuuzhan Vong: Force Immunity": { text: "<p>Beings are immune to any Force effect that targets their Will Defense (including Force Powers and aspects of the Use the Force skill). They can take Force Sensitivity, make Use the Force checks and gain Force Points as anyone can.</p>", source: FORCE_FOR_ALL },
  ...Object.fromEntries(Object.entries(NATURAL_WEAPONS).map(([name, { damage, source }]) => [`${name}: Natural Weapons`, {
    text: `<p>When a being makes an Unarmed attack, it may choose to use its Natural Weapons, dealing ${damage} instead of normal Unarmed damage. Beings are always considered armed with their Natural Weapons.</p>`, source,
  }])),
  "Balosar: Heightened Awareness": { text: "<p>While its antennapalps are extended, a being can reroll a Perception check involving sound, but must keep the second result. It can retract or extend them as a Free Action. Retracted, it passes as Human with no Deception check.</p>", source: "Scum and Villainy, page 154, Antennapalps" },
  "Balosar: Toxic Resistance": { text: "<p>Beings gain a +5 Species bonus to their Fortitude Defense against Poisons.</p>", source: "Scum and Villainy, page 154, Poison Resistance" },
  "Chagrian: Radiation Resistance": { text: RADIATION, source: "Clone Wars, page 159" },
  "Codru-Ji: Skilled Grappler": { text: "<p>Beings gain a +5 Species bonus to Grab attacks.</p>", source: "Legacy Era, page 13" },
  "Dashade: Force Resistance": { text: "<p>Beings gain a +5 Species bonus to their Fortitude Defense against any Use the Force check and a +5 Species bonus to their Will Defense against any Use the Force check.</p>", source: "Galaxy at War, page 12" },
  "Ewok: Sneaky": { text: STEALTH_REROLL, source: "Core Rulebook, page 26" },
  "Geonosian: Radiation Resistance": { text: RADIATION, source: "Clone Wars, page 181" },
  "Givin: Vacuum Immunity": { text: "<p>Beings are immune to the effects of Vacuum, and to the effects of inhaled chemicals and Poisons.</p>", source: "Galaxy of Intrigue, page 14, Unique Physiology" },
  "Hutt: Force Resistance": { text: "<p>Beings gain a +5 Species bonus to their Will Defense against any Use the Force check.</p>", source: "Core Rulebook, page 285" },
  "Hutt: Supreme Stability": { text: "<p>A being can't be tripped or knocked Prone.</p>", source: "Core Rulebook, page 285" },
  "Ithorian: Bellow": {
    text: "<p>As a Standard Action, a being can release an incredible Bellow. The being makes a special attack roll (1d20 + its Character Level) and compares the result to the Fortitude Defense of all creatures and unattended objects in a 6-Square Cone. A successful hit deals 3d6 points of Sonic damage; if the attack misses, the target takes half damage instead.</p>",
    source: "rulings.md, Character creation: no Condition Track cost and no extra dice",
  },
  "Kaminoan: Resilient": { text: "<p>Beings gain a +2 Species bonus to their Fortitude Defense.</p>", source: "Clone Wars, page 14, Resistant" },
  "Nautolan: Pheromonal Sensor": { text: "<p>A being can reroll any Perception check made to Sense Deception or Sense Influence, but the result of the reroll must be accepted, even if it is worse. Underwater, it can take the better of the two rolls instead.</p>", source: "Clone Wars, page 15" },
  "Ryn: Connections": { text: "<p>Whenever a being makes a Gather Information check to Learn Secret Information, it can forgo the credit cost. If this check fails, the being can try again, but must spend the credits as normal.</p>", source: "Scum and Villainy, page 11" },
  "Ryn: Musical Obfuscation": { text: "<p>When it uses its musical beak to imitate sounds or noises to convey Deceptive Information, a being can reroll the Deception check, keeping the better of the two results.</p><p>A being can also throw its voice or project sounds from its beak out to 10 squares. As a Swift Action, it can use this to Create a Diversion to Hide.</p>", source: "Scum and Villainy, page 11, Musical Beak" },
  "Shard: Bonus Trained Skill (Use Computer)": { text: "<p>A being gains Use Computer as a bonus Trained Skill, regardless of its class.</p>", source: "Jedi Academy Training Manual, page 79" },
  "Ssi-Ruuk: Silver Tongued": { text: "<p>Within 6 squares of a target in the same room or open area, a being can reroll Persuasion checks against that target, keeping the better of the two results.</p>", source: "The Unknown Regions, page 147, Keen Smell" },
  "Stereb: Conditional Bonus Feat (Skill Focus (Mechanics))": { text: "<p>A being with Mechanics as a trained skill gains Skill Focus (Mechanics) as a bonus feat. Its +5 competence bonus applies only when the being is working with stone.</p>", source: "Sword of the Empire, page 12" },
  "Tof: Fearless": { text: "<p>Once per encounter, a being can ignore one Fear-related or Mind-Affecting effect used against it. Beings also gain a +5 Species bonus to their Will Defense against attempts to Intimidate them.</p>", source: "The Unknown Regions, page 149" },
  "Togruta: Sneaky": { text: "<p>A being can choose to reroll any Stealth check to Sneak, but the result of the reroll must be accepted, even if it is worse.</p>", source: "The Force Unleashed, page 18" },
  "Toydarian: Flight": { text: "<p>Beings are capable of flight, up to 2 squares off the ground, but cannot do so if they are carrying a Heavy Load.</p>", source: "Scum and Villainy, page 12" },
  "Toydarian: Force Resistance": { text: "<p>Beings gain a +5 Species bonus to their Will Defense against any Use the Force check with the Mind-Affecting descriptor.</p>", source: "Scum and Villainy, page 12" },
  "Tusken Raider: Sneaky": { text: STEALTH_REROLL, source: "Saga Edition Conversion Guidelines, page 3" },
  "Umbaran: Sneaky": { text: STEALTH_REROLL, source: "Galaxy of Intrigue, page 19" },
  "Vagaari: Frightening Visage": { text: "<p>Clad in its traditional masks and garments, a being can reroll a failed Persuasion check made to Intimidate, keeping the better of the two results. It counts as Trained in Persuasion for that check.</p>", source: "The Unknown Regions, page 153" },
  "Yuzzem: Expert Climber": { text: "<p>A being can reroll Climb checks, but the result of the reroll must be accepted, even if it is worse.</p>", source: "Galaxy at War, page 17" },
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

/** A phrase of the fork's text that the book prints otherwise, where the rest stands. */
const PRINTED_PHRASES: Record<string, { was: string; now: string; source: string }> = {
  "Aleena: Energy Surge": { was: "doubles its base speed", now: "increases its speed to 8 squares", source: "The Force Unleashed, page 13" },
  "Caamasi: Pacifism": { was: "If this check is unsuccessful, the target is immune to the being's Pacifism for the remainder of the encounter. ", now: "", source: "The Force Unleashed, page 14" },
  "Feeorin: Stronger by Age": { was: "to their Strength and Constitution scores", now: "to all Strength and Constitution checks", source: "Knights of the Old Republic, page 14" },
  "Fosh: Healing Glands": { was: "a Medpac or Medical Kit", now: "a Medical Kit", source: "rulings.md, Hit points and healing: there are no Medpacs" },
  "Gen'Dai: Mental Instability": { was: "it takes a loss of -1 Wisdom", now: "it takes an additional loss of -1 Wisdom", source: "Clone Wars, page 11" },
  "Selkath: Able Healers": { was: "<p><b>OR</b></p><p>Once per encounter", now: "<p>Additionally, once per encounter", source: "Knights of the Old Republic, page 19" },
  "Shard: Droid Shell": { was: "immune to Poison, Radiation,", now: "immune to Poison, Disease, Radiation,", source: "Jedi Academy Training Manual, page 79" },
  "Taung: Armor Training": { was: "their Maximum&nbsp;Dexterity&nbsp;bonus from worn Armor by +1", now: "the Dexterity bonus worn Armor gives by +1 (the Strength modifier, for Assault Armor)", source: "Galaxy at War, page 14; rulings.md, Talent trees: a higher maximum Dexterity bonus" },
  "Sorcerer of Rhand: Beastly Traits": { was: "gains two Beastly Traits; create these qualities (with approval from your Gamemaster), or select two", now: "gains one to three Beastly Traits; create these qualities (with approval from your Gamemaster), or select one or more", source: "The Unknown Regions, page 143, Special Qualities" },
};

/** The fork's text for a species' trait with the book's or the rulings' phrase in place of its own. Null when the fork's text lacks the phrase. */
export function asPrinted(trait: string, html: string): string | null {
  const phrase = PRINTED_PHRASES[trait];
  if (!phrase) return html;
  return html.includes(phrase.was) ? html.replace(phrase.was, phrase.now) : null;
}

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
  // the fork stores none, the text applies (Pheromone Acclimation), and a species' printed text stands over
  // what the fork stores (Kaminoan, +2 for its +1). Any other stored value the text does not state fails.
  const unique = (xs: string[]) => [...new Set(xs)].sort().join(", ");
  if (!forkDefenses.length && parsed.length) report.note("Defense bonuses from trait text the fork does not store", `${species.name}: ${name}: ${unique(parsed)}`);
  else if (unique(parsed) !== unique(forkDefenses) && parsed.length && PRINTED_TEXT[`${species.name}: ${name}`]) report.note("Defense bonuses the book prints otherwise than the fork stores", `${species.name}: ${name}: ${unique(parsed)}, not ${unique(forkDefenses)}`);
  else if (unique(parsed) !== unique(forkDefenses)) fail(`text gives Defenses "${unique(parsed)}", the fork's changes "${unique(forkDefenses)}"`);

  const free = bonusFeat(name);
  if (free?.skill) out.push(grant("skill.trained", free.skill));
  else if (free && !free.feat) fail("a bonus feat that names no known skill or weapon group");
  const own = SPECIES_CHANGES[`${species.name}: ${name}`];
  const focus = conditionalFocus(name);
  if (own) {
    out.push(...own.changes);
    report.note("changes of one species' trait", `${species.name}: ${name}: ${own.source}`);
  } else if (focus) out.push(grant("skill.focus", focus.skill));
  else if (name.startsWith("Conditional Bonus Feat") && !PRINTED_TEXT[name]) fail("a conditional feat with no text");

  const house = HOUSE_TRAIT_CHANGES[name];
  if (house) {
    out.push(...house.changes);
    report.note("house trait changes", `${species.name}: ${name}: ${house.source}`);
  }
  return out;
}
