// Force power, feat, talent and equipment text that differed from its book or from the house rules. The converter applies the list to the
// compendium (tools/convert/errata.ts) and migration 18 to the copies characters have, so a note added by hand stays.

import { TALENT_TEXT } from "./talent-text.ts";
import { WEAPON_GROUP_TEXT } from "./weapon-group-text.ts";

/** `tree`: a talent's tree, since two talents can share a name. */
interface PrintedText { type: "forcePower" | "feat" | "talent" | "equipment"; name: string; tree?: string; find: string; replace: string; source: string }

/**
 * Each `find` is replaced wherever it stands in the item's text. Where `replace` holds its own `find` (words added beside it),
 * a text that has `replace` already is left alone, so a second pass changes nothing.
 */
export const PRINTED_TEXT_FIXES: readonly PrintedText[] = [
  {
    type: "forcePower", name: "Combustion", source: "Legacy Era Campaign Guide, page 53",
    find: "and catches on Fire. This is an Area Attack.",
    replace: "and catches on Fire. If the attack misses, the target takes half damage and does not catch on Fire. This is an Area Attack.",
  },
  { type: "forcePower", name: "Contentious Opportunity", source: "Jedi Academy Training Manual, page 29", find: "spend a Force Point as a Reaction to reduce", replace: "spend a Force Point to reduce" },
  {
    type: "forcePower", name: "Cryokinesis", source: "Jedi Academy Training Manual, page 25",
    find: "and you must make a new Use the Force check each round", replace: "and you do not make a new Use the Force check each round",
  },
  { type: "forcePower", name: "Deflecting Slash", source: "Jedi Academy Training Manual, page 30", find: "spend a Force Point as a Reaction to redirect", replace: "spend a Force Point to redirect" },
  {
    type: "forcePower", name: "Force Light", source: "Jedi Academy Training Manual, pages 25 and 26",
    find: "Until the start of your next turn, any creature with a Dark Side Score", replace: "Until the end of your next turn, any creature with a Dark Side Score",
  },
  { type: "forcePower", name: "Force Light", source: "Jedi Academy Training Manual, pages 25 and 26", find: "Force Power is a Swift Action", replace: "Force Power is a Standard Action" },
  {
    type: "forcePower", name: "Levitate", source: "Clone Wars Campaign Guide, page 50",
    find: "<i>Levitate</i>. </p>", replace: "<i>Levitate</i>. If you fail this Use the Force check, you immediately fall. </p>",
  },
  {
    type: "forcePower", name: "Obscure", source: "Legacy Era Campaign Guide, page 54",
    find: "One target within 12 squares of you and in your line of sight that just made", replace: "One enemy within 12 squares of you and in your line of sight that just made",
  },
  { type: "forcePower", name: "Plant Surge", source: "Jedi Academy Training Manual, page 28", find: "until the start of your next turn", replace: "until the end of your next turn" },
  { type: "forcePower", name: "Prescience", source: "Legacy Era Campaign Guide, page 54", find: "One target within your line of sight.", replace: "One enemy within your line of sight." },
  {
    type: "forcePower", name: "Prescience", source: "Legacy Era Campaign Guide, page 54",
    find: "one additional target in your line of sight", replace: "one additional enemy in your line of sight",
  },
  { type: "forcePower", name: "Pushing Slash", source: "Jedi Academy Training Manual, page 33", find: "This is an Area Attack.", replace: "This is an Area Effect." },
  { type: "forcePower", name: "Resist Force", source: "Knights of the Old Republic Campaign Guide, page 51", find: "You gain +3 to the Defense score", replace: "You gain +5 to the Defense score" },
  { type: "forcePower", name: "Stagger", source: "Legacy Era Campaign Guide, page 54", find: "One target adjacent to you.", replace: "One enemy adjacent to you." },
  {
    type: "forcePower", name: "Twin Strike", source: "Jedi Academy Training Manual, page 35",
    find: "add the base damage of your other Lightsaber", replace: "add the base damage dice of your other Lightsaber",
  },

  // Critical Strike works with any melee weapon the character has Weapon Focus in; the book chooses no group.
  {
    type: "feat", name: "Critical Strike", source: "Knights of the Old Republic Campaign Guide, page 32",
    find: "Base Attack Bonus +9, Weapon Focus (Chosen Weapon)", replace: "Base Attack Bonus +9, proficient with the melee weapon used, Weapon Focus for the melee weapon used",
  },
  { type: "feat", name: "Critical Strike", source: "Knights of the Old Republic Campaign Guide, page 32", find: "While wielding a weapon for which", replace: "While wielding a melee weapon for which" },
  {
    type: "feat", name: "Echani Training", source: "Knights of the Old Republic Campaign Guide, page 33",
    find: "no more than one size larger than you.</p><h2>",
    replace: "no more than one size larger than you. </p><p><b>Special:</b> The target adds a size modifier to its Fortitude Defense: Large +5, Huge +10, Gargantuan +20, Colossal +50. Unusually stable creatures, such as those with four legs, gain a +5 stability bonus to it.</p><h2>",
  },
  { type: "feat", name: "Expert Briber", source: "Galaxy of Intrigue, page 27", find: "Haggle or Bribery applications of", replace: "Haggle application of" },
  {
    type: "feat", name: "Extra Second Wind", source: "episode-vii, Healing: no limit of one per encounter",
    find: "per day, but you can still only catch a Second Wind once per encounter.", replace: "per day.",
  },
  {
    type: "feat", name: "Force Training", source: "Core Rulebook, page 85, and its errata; episode-vii counts Intelligence",
    find: "a number of new Force Powers equal to 1 + your Intelligence modifier.</p>",
    replace: "a number of new Force Powers equal to 1 + your Intelligence modifier (minimum 1). If your Intelligence modifier permanently increases, you immediately gain a number of Force Powers equal to the number of Force Training Feats you have taken.</p>",
  },
  { type: "feat", name: "Grand Army of the Republic Training", source: "episode-vii, Equipment: one Armor Proficiency feat", find: "Armor Proficiency (Light)", replace: "Armor Proficiency" },
  { type: "feat", name: "Ion Shielding", source: "Scavenger's Guide to Droids, page 22", find: "Cyborg Hybrid", replace: "Cyborg" },
  {
    type: "feat", name: "Sensor Link", source: "Scavenger's Guide to Droids, page 24",
    find: "Cyborg Hybrids with built-in Subcutaneous Comlink", replace: "Cyborgs with built-in cybernetic sensors and communications gear",
  },
  { type: "feat", name: "Sensor Link", source: "Scavenger's Guide to Droids, page 24", find: "Droid or Cyborg Hybrid", replace: "Droid or some Cyborgs (see below)" },
  { type: "feat", name: "Sensor Link", source: "Scavenger's Guide to Droids, page 24", find: "Cyborg Hybrid", replace: "Cyborg" },
  { type: "feat", name: "Shield Surge", source: "Scavenger's Guide to Droids, page 25", find: "Cyborg Hybrid", replace: "Cyborg" },
  {
    type: "feat", name: "Long Haft Strike", source: "Jedi Academy Training Manual, page 23",
    find: "or a Long-Handle Lightsaber, you can attack", replace: "or a Long-Handle Lightsaber with which you are proficient, you can attack",
  },
  {
    type: "feat", name: "Master of Disguise", source: "Galaxy of Intrigue, page 28",
    find: "when creating a Deceptive Appearance. In", replace: "when creating a Deceptive Appearance or a forged document. In",
  },
  {
    type: "feat", name: "Master of Disguise", source: "Galaxy of Intrigue, page 28",
    find: "rush the creation of a Deceptive Appearance, you", replace: "rush the creation of a Deceptive Appearance or forged document, you",
  },
  { type: "feat", name: "Pistoleer", source: "Galaxy at War, page 25", find: "until the target attacks.", replace: "until the target acts." },
  { type: "feat", name: "Rapport", source: "The Force Unleashed Campaign Guide, page 34: no prerequisite", find: "<p><b>Prerequisite:</b> Wisdom 13</p>", replace: "" },
  {
    type: "feat", name: "Sniper Shot", source: "Knights of the Old Republic Campaign Guide, page 35, and its clarifications",
    find: "When wielding only ranged weapons with which you are proficient, you gain a +2 bonus on all your ranged attacks until the beginning of your next turn, but you take a -5 penalty to Reflex Defense.",
    replace: "When wielding only weapons with which you are proficient, you can gain a +2 bonus on your ranged attacks until the beginning of your next turn, but you take a -5 penalty to Reflex Defense until the beginning of your next turn.",
  },
  { type: "feat", name: "Staggering Attack", source: "Scum and Villainy, page 24", find: "from a Feat or Talent that", replace: "from a Feat that" },
  {
    type: "feat", name: "Starship Designer", source: "Starships of the Galaxy, page 20",
    find: "to improve its class by 1 step. The hyperdrive obeys all the restrictions of its new class.",
    replace: "to improve its class by 1 step (x2 to x1, x1 to x.75, and so on). The hyperdrive obeys all the restrictions of its new class. (This is the primary way that class .75 and class .5 hyperdrives come into existence.)",
  },
  { type: "feat", name: "Starship Tactics", source: 'episode-vii, The Force: "Use Intelligence for \'number known\' abilities"', find: "your Wisdom modifier", replace: "your Intelligence modifier" },
  {
    type: "feat", name: "Starship Tactics", source: "Starships of the Galaxy, page 20",
    find: "modifier (minimum 1). A character with the Gunnery Specialist",
    replace: "modifier (minimum 1). If your Intelligence modifier permanently increases, you immediately gain a number of Starship Maneuvers equal to the number of Starship Tactics Feats you have taken. A character with the Gunnery Specialist",
  },
  {
    type: "forcePower", name: "Vital Transfer", source: "rulings.md, The Force: Vital Transfer",
    find: "Each time you use <i>Vital Transfer</i>, you take half as much damage as you heal (rounded down).",
    replace: "Using <i>Vital Transfer</i> does not damage you.",
  },
  {
    type: "forcePower", name: "Vital Transfer", source: "rulings.md, The Force: Vital Transfer",
    find: "<p><b>Special:</b> You may spend a Force Point to avoid taking any damage when you use this Force Power. You may",
    replace: "<p>Each time a creature is damaged, it can be healed once by <i>Vital Transfer</i> or by First Aid, not by both. It must be damaged again before either can heal it again. </p><p><b>Special:</b> You may",
  },
  {
    type: "forcePower", name: "Vital Transfer", source: "rulings.md, The Force: Vital Transfer",
    find: "<h2>Additional Variant Rules</h2><p>You might scale back the benefits of <i>Vital Transfer</i> so that groups with multiple Force-users aren't quite so far ahead of the rest. You might want to use either or both of the following variant rules: </p><h3>Vital Sacrifice</h3><p>A character that uses the <i><strong>Vital Transfer</strong></i> Force Power to heal another character cannot benefit from the use of <i><strong>Vital Transfer</strong></i> in the same 24- hour period. </p><h3>Vital Limits</h3><p>A character can benefit from <i><strong>Vital Transfer</strong></i> only once in a 24-hour period, but you can use a Force Point to overcome this restriction when you activate <i><strong>Vital Transfer</strong></i>. (Since you can spend only one Force Point per round, you cannot also spend a Force Point to avoid taking damage from the use of <i><strong>Vital Transfer</strong></i>.) </p>",
    replace: "",
  },
  {
    type: "talent", name: "Attune Armor", tree: "Jensaarai Defender", source: "rulings.md, Talent trees: a higher maximum Dexterity bonus",
    find: "permanently increasing its armor bonus by +2. In addition, the maximum Dexterity bonus of the attuned armor permanently improves by +1.",
    replace: "permanently increasing the Dexterity bonus it gives by +2 (the Strength modifier, for Assault Armor).",
  },
  {
    type: "feat", name: "Tech Specialist", source: "rulings.md, Talent trees: a higher maximum Dexterity bonus",
    find: "The Armor's Maximum Dexterity Bonus increases by 1.", replace: "The Dexterity bonus the Armor gives increases by 1 (the Strength modifier, for Assault Armor).",
  },
  {
    type: "feat", name: "Superior Tech", source: "rulings.md, Talent trees: a higher maximum Dexterity bonus",
    find: "The Armor's maximum Dexterity bonus increases by +2.", replace: "The Dexterity bonus the Armor gives increases by +2 (the Strength modifier, for Assault Armor).",
  },
  { type: "feat", name: "Zero Range", source: "Legacy Era Campaign Guide, page 37", find: "or in Vehicle Combat", replace: "or in starship combat" },
  {
    type: "talent", name: "Extra First Aid", tree: "Advanced Medicine", source: "rulings.md, The Force: Vital Transfer",
    find: "one additional time per day on a target that has already received First Aid for the day.",
    replace: "one additional time on a target that has already received First Aid for the same injury.",
  },
  // What named a Medpac names the Medical Kit, which First Aid takes (episode-vii, Healing).
  { type: "feat", name: "Wilderness First Aid", source: "rulings.md, Hit points and healing: there are no Medpacs", find: "considered to have a Medpac", replace: "considered to have a Medical Kit" },
  { type: "talent", name: "Medical Droid", tree: "1st-Degree Droid", source: "rulings.md, Hit points and healing: there are no Medpacs", find: "When you use a Medpac to", replace: "When you use a Medical Kit to" },
  { type: "talent", name: "Force Treatment", tree: "Force Adept", source: "rulings.md, Hit points and healing: there are no Medpacs", find: "Medical Kit or Medpac", replace: "Medical Kit" },
  { type: "talent", name: "Healing Mastery", tree: "Jedi Consular", source: "rulings.md, Hit points and healing: there are no Medpacs", find: "Medical Kit or Medpac", replace: "Medical Kit" },
  { type: "equipment", name: "Medical Kit", source: "rulings.md, Hit points and healing: there are no Medpacs", find: "expendable medical supplies, such as Medpacs.", replace: "expendable medical supplies." },
  { type: "equipment", name: "Medical Kit", source: 'episode-vii, Healing: First Aid "requires a Medical Kit"', find: "You need a Medical Kit to Revive", replace: "You need a Medical Kit to perform First Aid, Revive" },
  {
    type: "equipment", name: "Utility Belt", source: "rulings.md, Hit points and healing: there are no Medpacs",
    find: "<td>Medpac </td> \n   <td>100 </td> \n   <td>1 kg </td>", replace: "<td>Medical Kit </td> \n   <td>600 </td> \n   <td>20 kg </td>",
  },
  ...TALENT_TEXT.map((t) => ({ type: "talent" as const, ...t })),
  ...WEAPON_GROUP_TEXT,
];

/** Feats that had no effect before migration 18, though their text gives a bonus. */
export const GAINED_EFFECTS = [
  "Aiming Accuracy", "Anointed Hunter", "Aquatic Specialists", "Ascension Specialists", "Covert Operatives", "Mandalorian Training", "Medical Team", "Mind of Reason", "Mounted Regiment",
  "Nimble Team", "Slicer Team", "Sniper Shot", "Staggering Attack (GaW)", "Technical Experts", "Thick Skin", "Tireless Squad", "Tool Frenzy", "Unhindered Approach", "Unified Squadron",
  "Wary Sentries", "Wicked Strike", "Wilderness Specialists", "Wookiee Grip",
];
/** What a feat's text alone does not correct: the field the compendium has right. */
export const FEAT_FIELDS: Record<string, string> = { "Critical Strike": "choiceList", "Deft Charge": "action", "Echani Training": "action", "Rapport": "prerequisite" };

/** Force powers two books print under one name, which carry their book in it: the old name and the new one (Bryan, 2026-12-31). */
export const RENAMED_POWERS: Readonly<Record<string, string>> = { "Force Storm": "Force Storm (Jedi Academy)" };

const FIELDS = ["description", "target", "bands", "prerequisite"] as const;

/** `value` with `find` replaced in every string it holds. */
function swapText<T>(value: T, find: string, replace: string): T {
  if (typeof value === "string") return (replace.includes(find) && value.includes(replace) ? value : value.replaceAll(find, () => replace)) as T;
  if (Array.isArray(value)) return value.map((v: unknown) => swapText(v, find, replace)) as T;
  return value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, swapText(v as unknown, find, replace)])) as T : value;
}

/** The fields of an item whose text the list changes, corrected; null when none does. `unused` takes each entry that matched nothing. */
export function printedText(type: string, name: string, system: object, unused?: PrintedText[]): Record<string, unknown> | null {
  const old = system as Record<string, unknown>, now: Record<string, unknown> = {};
  for (const fix of PRINTED_TEXT_FIXES) {
    if (fix.type !== type || fix.name !== name || (fix.tree && fix.tree !== old["tree"])) continue;
    let used = false;
    for (const field of FIELDS) {
      const was = now[field] ?? old[field], is = swapText(was, fix.find, fix.replace);
      if (JSON.stringify(is) === JSON.stringify(was)) continue;
      now[field] = is;
      used = true;
    }
    if (!used) unused?.push(fix);
  }
  return Object.keys(now).length ? now : null;
}
