// Content the rules take out, each with the line that says so. The converter leaves these out and
// names every document in its report; Bryan signs the list off before a pack ships.

/** Force powers the house rules remove; techniques that improve them go with them. */
export const REMOVED_POWERS = new Map([
  ["Dark Transfer", 'episode-vii, Force Power Changes: "Dark Transfer is removed."'],
  ["Cloak", 'episode-vii, Force Power Changes: "Force Cloak is removed."; rulings.md, Force: it means the Cloak power'],
  ["Shatterpoint", "rulings.md, The Force: it lowers Damage Threshold, which does nothing here"],
]);

const NO_ARMOR_BONUS = "rulings.md, Talent trees: the Armor Specialist tree has no Armored Defense";
const TRACK_WAS_THE_COST = "rulings.md, Combat: its cost was a move on the Condition Track, which there is none of";
const NOT_IN_PLAY = "rulings.md, Hit points and healing: there are no Medpacs or healing stims";
const NO_HEALER_DAMAGE = "rulings.md, The Force: Vital Transfer does not damage the healer";
const MADE_BY_A_FAN = "rulings.md, Content: its text credits a wiki or forum user";
/** Feats, talents and equipment the rules remove, by name, or "Tree: Name" for one of two talents that share a name. A prerequisite that names one loses that part. */
export const REMOVED_ITEMS = new Map([
  ["Armored Defense", NO_ARMOR_BONUS], ["Improved Armored Defense", NO_ARMOR_BONUS], ["Knight's Armor: Armor Mastery", NO_ARMOR_BONUS],
  ...["Adrenaline Surge", "Burst of Speed", "Channel Anger", "Channel Vitality", "Force Exertion", "Hotwired Processor", "Mercenary's Grit",
    "Power Boost", "Power Surge", "Stay Up", "Weapons Power Surge"].map((name): [string, string] => [name, TRACK_WAS_THE_COST]),
  ...["Medpac", "FastFlesh Medpac", "Healing Stimulant"].map((name): [string, string] => [name, NOT_IN_PLAY]),
  ["Vital Synchronism", NO_HEALER_DAMAGE],
  ...["Brain Surgeon", "Expect the Unexpected", "Extended Critical Range (Pistols)", "Fira Mastery", "Force Bond", "Maho-Kai", "Malicious Glitches",
    "Skullblade Mastery", "Tripzest"].map((name): [string, string] => [name, MADE_BY_A_FAN]),
]);

/** Why the rules remove this feat, talent or item of equipment, or undefined when they do not. */
export const removedItem = (name: string, tree = ""): string | undefined => REMOVED_ITEMS.get(name) ?? REMOVED_ITEMS.get(`${tree}: ${name}`);

/** The banned talent trees; src/config/talents.ts holds the list, which the sheet also reads. */
export { BANNED_TREES } from "../../src/config/talents.ts";
