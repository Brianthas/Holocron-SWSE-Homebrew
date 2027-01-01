// Talents whose prerequisite in the fork is not the printed one, by "Tree: Name". The fork gave the talents of a Force
// tradition the tradition alone; here it stays and the printed ones join it. Page numbers are printed pages.

import type { Prerequisite } from "../lib/changes.ts";

const talent = (name: string): Prerequisite => ({ text: `${name} talent`, requirement: name, type: "TALENT" });
const feat = (name: string): Prerequisite => ({ text: /\(/.test(name) ? name : `${name} feat`, requirement: name, type: "FEAT" });
const power = (name: string): Prerequisite => ({ text: `${name} force power`, requirement: name, type: "FORCE POWER" });
const trained = (skill: string): Prerequisite => ({ text: `Trained in ${skill}`, requirement: skill, type: "TRAINED SKILL" });
const baseAttack = (n: number): Prerequisite => ({ text: `Base Attack Bonus ${n}`, requirement: String(n), type: "BASE ATTACK BONUS" });
/** Shown and not checked: the sheet records no proficiency with one exotic weapon, and no trait by name. */
const proficient = (weapon: string): Prerequisite => ({ text: `Proficient with the ${weapon}`, requirement: weapon, type: "PROFICIENCY" });
const trait = (name: string): Prerequisite => ({ text: `${name} species trait`, requirement: name, type: "TRAIT" });
const darkSide: Prerequisite = { text: "Dark Side Score 1+", requirement: "1", type: "DARK SIDE SCORE" };
const any = (text: string, ...children: Prerequisite[]): Prerequisite => ({ text, type: "OR", count: 1, children });

/** `add`: the prerequisites that join the fork's. `is`: the ones that replace it; empty for a talent that has none. */
interface Printed { source: string; add?: Prerequisite[]; is?: Prerequisite[] }

const CORE = "Core Rulebook", KOTOR = "Knights of the Old Republic Campaign Guide", TFU = "The Force Unleashed Campaign Guide", JATM = "Jedi Academy Training Manual";
const LEGACY = "Legacy Era Campaign Guide", REBELLION = "Rebellion Era Campaign Guide", UNKNOWN = "The Unknown Regions", INTRIGUE = "Galaxy of Intrigue", CLONE = "Clone Wars Campaign Guide";
const acePilotTree = (tree: string): Prerequisite => ({ text: `Talent from the ${tree} Talent Tree`, requirement: `${tree} Talent Tree`, type: "TALENT" });

export const PRINTED_PREREQUISITES: Record<string, Printed> = {
  "Squadron Leader: Squadron Maneuvers": {
    source: "Starships of the Galaxy, page 18",
    is: [
      { text: "Charisma 13", requirement: "Charisma 13", type: "ATTRIBUTE" },
      any("Any other Ace Pilot Talent", ...["Blockade Runner", "Expert Pilot", "Gunner", "Spacer", "Squadron Leader", "Wingman"].map(acePilotTree)),
    ],
  },
  "Jensaarai Defender: Force Cloak Mastery": { source: "Core Rulebook, page 107", add: [talent("Force Cloak")] },
  "Jedi Battlemaster: Slashing Charge": { source: `${KOTOR}, page 39`, add: [feat("Weapon Proficiency (Lightsabers)")] },
  "Alter: Telepathic Link": { source: `${KOTOR}, page 53`, add: [trained("Use the Force")] },
  "Alter: Telepathic Influence": { source: `${KOTOR}, page 53`, add: [trained("Use the Force")] },
  // The later printing has the talent without the earlier one's Mind Trick.
  "Alter: Illusion": { source: `${JATM}, pages 15 and 16`, is: [] },
  "Sense: Motion of the Future": { source: `${JATM}, page 17`, is: [talent("Force Perception")] },
  "Commando: Coordinated Effort": { source: `${INTRIGUE}, page 23`, is: [talent("Dedicated Protector")] },
  "Master Scout: Quicktrap": { source: `${UNKNOWN}, page 22`, add: [trained("Mechanics")] },
  "Infamy: Master Manipulator": { source: `${UNKNOWN}, page 29`, add: [trained("Persuasion")] },
  "Weapon Master: Extended Threat": { source: `${UNKNOWN}, page 30`, add: [feat("Weapon Proficiency (#payload#)")] },
  "Superior Skills: Exceptional Skill": { source: `${INTRIGUE}, page 21`, add: [trained("Chosen Skill")] },
  "Superior Skills: Skill Boon": { source: `${INTRIGUE}, page 21`, add: [trained("Chosen Skill")] },
  "Superior Skills: Skillful Recovery": { source: `${INTRIGUE}, page 21`, add: [trained("Chosen Skill")] },

  "Dathomiri Witch: Command Beast": { source: `${CORE}, page 107`, add: [talent("Charm Beast")] },
  "Dathomiri Witch: Flight": { source: `${CORE}, page 107`, add: [talent("Adept Spellcaster")] },
  "Jal Shey: Action Exchange": { source: `${KOTOR}, page 57`, add: [talent("Force Delay")] },
  "Jal Shey: Force Delay": { source: `${KOTOR}, page 58`, add: [trained("Persuasion")] },
  "Keetael: Past Visions": { source: `${KOTOR}, page 58`, add: [talent("Visions")] },
  "Krath: Krath Illusions": { source: `${KOTOR}, page 60`, add: [talent("Illusion")] },
  "Luka Sene: Field Detection": { source: `${KOTOR}, page 60`, add: [trained("Use the Force")] },
  "Luka Sene: Improved Force Sight": { source: `${KOTOR}, page 60`, add: [trait("Force Sight"), trained("Use the Force")] },
  "Luka Sene: Luka Sene Master": { source: `${KOTOR}, page 60`, add: [talent("Field Detection"), power("Farseeing")] },
  "Luka Sene: Quickseeing": { source: `${KOTOR}, page 60`, add: [trained("Use the Force"), power("Farseeing")] },
  // No weapon group is the fira alone, so its Weapon Focus cannot be checked.
  "Order of Shasa: Greater Weapon Focus (Fira)": { source: `${KOTOR}, page 61`, add: [{ text: "Weapon Focus (Fira)", requirement: "Weapon Focus (Fira)", type: "SPECIAL" }] },
  "Imperial Inquisitor: Cower Enemies": { source: `${TFU}, page 42`, add: [darkSide, talent("Force Interrogation")] },
  "Imperial Inquisitor: Force Interrogation": { source: `${TFU}, page 42`, add: [darkSide] },
  "Imperial Inquisitor: Inquisition": { source: `${TFU}, pages 42 and 43`, add: [darkSide] },
  "Imperial Inquisitor: Unsettling Presence": { source: `${TFU}, pages 42 and 43`, add: [darkSide, talent("Force Interrogation")] },
  "Agent of Ossus: Conceal Other": { source: `${TFU}, page 92`, add: [talent("Buried Presence")] },
  "Agent of Ossus: Insightful Aim": {
    source: `${TFU}, page 92`, add: [any("Weapon Proficiency (Pistols or Rifles)", feat("Weapon Proficiency (Pistols)"), feat("Weapon Proficiency (Rifles)"))],
  },
  "Felucian Shaman: Command Beast": { source: `${TFU}, page 93`, add: [talent("Charm Beast")] },
  "Felucian Shaman: Detonate": { source: `${TFU}, page 93`, add: [power("Force Blast")] },
  "Felucian Shaman: Sickening Blast": { source: `${TFU}, page 93`, add: [power("Force Blast")] },
  "Korunnai Adept: Akk Dog Trainer's Actions": { source: `${CLONE}, page 57`, add: [talent("Akk Dog Master")] },
  "Korunnai Adept: Akk Dog Attack Training": { source: `${CLONE}, page 57`, add: [talent("Akk Dog Master")] },
  "Korunnai Adept: Protective Reaction": { source: `${CLONE}, page 57`, add: [talent("Akk Dog Master")] },
  // Printed "Cloak of Shadow"; the talent in the same tree is Cloak of Shadows.
  "Disciple of Twilight: Shadow Armor": { source: `${LEGACY}, page 58`, add: [talent("Cloak of Shadows")] },
  "Ember of Vahl: Reading the Flame": { source: `${LEGACY}, page 59`, add: [talent("Initiate of Vahl")] },
  "Ember of Vahl: Sword of Vahl": { source: `${LEGACY}, page 59`, add: [talent("Initiate of Vahl")] },
  "Ember of Vahl: Vahl's Flame": { source: `${LEGACY}, page 59`, add: [talent("Initiate of Vahl")] },
  "Ember of Vahl: Vahl's Brand": { source: `${LEGACY}, page 59`, add: [talent("Empower Weapon")] },
  "Aing-Tii Monk: Folded Space Mastery": { source: `${JATM}, page 73`, add: [power("Fold Space")] },
  "Aing-Tii Monk: Liberate": { source: `${JATM}, page 73`, add: [talent("Aura of Freedom")] },
  "Aing-Tii Monk: Many Shades of the Force": { source: `${JATM}, page 73`, add: [feat("Force Training")] },
  "Baran Do Sage: Knowledge and Defense": { source: `${JATM}, page 75`, add: [talent("Enhanced Danger Sense")] },
  "White Current Adept: Force Immersion": { source: `${JATM}, page 77`, add: [talent("White Current Adept"), trained("Stealth")] },
  "White Current Adept: Immerse Another": { source: `${JATM}, page 77`, add: [talent("White Current Adept"), trained("Stealth")] },
  "Iron Knight: Heal Droid": { source: `${JATM}, page 79`, add: [power("Vital Transfer")] },
  "Matukai Adept: Wan-Shen Defense": { source: `${JATM}, page 81`, add: [proficient("Wan-Shen")] },
  "Matukai Adept: Wan-Shen Kata": { source: `${JATM}, page 81`, add: [proficient("Wan-Shen")] },
  "Matukai Adept: Wan-Shen Mastery": { source: `${JATM}, page 81`, add: [proficient("Wan-Shen"), talent("Wan-Shen Kata"), baseAttack(5)] },
  "Seyugi Dervish: Mobile Whirlwind": { source: `${JATM}, page 83`, add: [talent("Seyugi Cyclone")] },
  "Seyugi Dervish: Repelling Whirlwind": { source: `${JATM}, page 83`, add: [talent("Seyugi Cyclone")] },
  "Seyugi Dervish: Sudden Storm": { source: `${JATM}, page 83`, add: [talent("Seyugi Cyclone")] },
  "Seyugi Dervish: Tempest Tossed": { source: `${JATM}, page 83`, add: [talent("Seyugi Cyclone")] },
  "Shaper of Kro Var: Combustion": { source: `${JATM}, page 85`, add: [feat("Force Training")] },
  "Shaper of Kro Var: Thunderclap": { source: `${JATM}, page 85`, add: [feat("Bantha Rush"), feat("Force Training")] },
  "Tyia Adept: Cycle of Harmony": { source: `${JATM}, page 87`, add: [talent("Tyia Adept")] },
  "Tyia Adept: Force Stabilize": { source: `${JATM}, page 87`, add: [talent("Tyia Adept")] },
  "Warden of the Sky: Brutal Unarmed Strike": { source: `${JATM}, page 89`, add: [talent("Telekinetic Strike")] },
  "Warden of the Sky: Simultaneous Strike": { source: `${JATM}, page 89`, add: [baseAttack(5)] },
  "Warden of the Sky: Telekinetic Throw": { source: `${JATM}, page 89`, add: [feat("Throw")] },
  "Kilian Ranger: Empower Siang Lance": { source: `${REBELLION}, page 37`, add: [talent("Siang Lance Mastery"), baseAttack(7)] },
  "Kilian Ranger: Shield Gauntlet Deflect": { source: `${REBELLION}, page 37`, add: [talent("Shield Gauntlet Defense")] },
  "Kilian Ranger: Shield Gauntlet Redirect": { source: `${REBELLION}, page 37`, add: [talent("Shield Gauntlet Defense"), talent("Shield Gauntlet Deflect"), baseAttack(5)] },
  "Blazing Chain: Force Directed Shot": { source: `${UNKNOWN}, page 33`, add: [feat("Force Sensitivity"), trained("Use the Force")] },
  "Blazing Chain: Negate and Redirect": { source: `${UNKNOWN}, page 33`, add: [power("Negate Energy"), feat("Force Sensitivity"), trained("Use the Force")] },
  "Blazing Chain: Rising Anger": { source: `${UNKNOWN}, page 33`, add: [feat("Force Sensitivity"), darkSide] },
  "Blazing Chain: Rising Panic": { source: `${UNKNOWN}, page 33`, add: [feat("Force Sensitivity"), darkSide] },
};

/** How many times a talent can be taken, where its book sets a limit its text in the fork leaves out. */
export const PRINTED_LIMITS: Record<string, { times: number; source: string }> = {
  "Disciple of Twilight: Shadow Armor": { times: 4, source: `${LEGACY}, page 58` },
  "Leadership: Coordinate": { times: 5, source: `${CORE}, page 44` },
  "Matukai Adept: Wan-Shen Defense": { times: 3, source: `${JATM}, page 81` },
};

/** The fork's prerequisite with the printed ones, as one list all of which must be met. */
export function printedPrerequisite(was: Prerequisite | null, { add, is }: Printed): Prerequisite | null {
  const old = was && Object.keys(was).length ? (was.type === "AND" ? was.children ?? [] : [was]) : [];
  const all = is ?? [...old, ...add ?? []];
  return all.length > 1 ? { text: all.map((p) => p.text).join(", and "), type: "AND", children: all } : all[0] ?? null;
}
