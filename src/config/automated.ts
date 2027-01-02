import { MULTIATTACK } from "../rules/full-attack.ts";
import { FORCE_SENSITIVITY_TREES } from "./talents.ts";

const trees = [...FORCE_SENSITIVITY_TREES];

/**
 * Nothing is left of these: all they do is move someone on the Condition Track, act on such a move, or change the Recover
 * action or the Damage Threshold for it (rulings.md, Combat). One with another effect is not here.
 */
const noTrack = (...names: string[]) => Object.fromEntries(names.map((name) => [name, "Does nothing: there is no Condition Track."]));

/** A full attack costs a Standard Action for everyone (episode-vii, Combat), which is all these give. */
const standardFullAttack = (...names: string[]) => Object.fromEntries(names.map((name) => [name, "Does nothing: a full attack already takes only a Standard Action."]));
/** These improve, or use the result of, the die a Force Point adds in the books: it adds none (rulings.md, The Force). */
const noForceDie = (...names: string[]) => Object.fromEntries(names.map((name) => [name, "Does nothing: a Force Point does not roll a die to add."]));
/** All these do is act on Biotech weapons, armor, devices or ships (rulings.md, Combat). One that also works on an implant is not here. */
const noBiotech = (...names: string[]) => Object.fromEntries(names.map((name) => [name, "Does nothing: there are no Biotech weapons, armor, devices or ships."]));
/** The Cloak power and the technique that improves it. The talent Force Cloak is another thing, and works (rulings.md, The Force). */
const CLOAK = "Does nothing: the Cloak power is banned.";
/** These keep someone from being seen at all (rulings.md, The Force). One that only gives Concealment, or hides in a crowd, is not here. */
const noInvisibility = (...names: string[]) => Object.fromEntries(names.map((name) => [name, "Does nothing: there is no invisibility."]));
/** All these do is make, improve or brace an Autofire attack (rulings.md, Combat). One with another effect is not here: its text gets a note. */
const noAutofire = (...names: string[]) => Object.fromEntries(names.map((name) => [name, "Does nothing: there is no Autofire."]));
/** One sentence of these is about that die; the rest counts. */
const PART_FORCE_DIE: Record<string, readonly string[]> = { feat: ["Instinctive Attack", "Risk Taker"], talent: ["Apprentice Boon", "Infuse Weapon"] };

/**
 * What the system does for a feat or talent beyond the bonuses it carries, in words for its window
 * (mockup 4, "What the system does"). Each is code that looks for the name; the file is beside it. A
 * feat or talent missing here and carrying no bonus is played from its text. A Force power, technique,
 * secret, droid system, species trait or piece of gear is here only when it does nothing.
 */
export const AUTOMATED: Record<"feat" | "talent" | "forcePower" | "feature" | "droidSystem" | "equipment" | "trait", Record<string, string>> = {
  forcePower: { ...noTrack("Force Stun", "Malacia", "Morichro"), Cloak: CLOAK },
  droidSystem: noTrack("Audio-Radial Stunner"),
  equipment: noBiotech("Ooglith Masquer", "Spy Bug"),
  trait: {
    ...noTrack("Pacifism", "Pheromones", "Poison (Species)", "Resilience", "Unsettling"),
    ...noBiotech("Biotech Proficiency"),
    ...noInvisibility("Partial Invisibility"),
    ...Object.fromEntries(["Climb", "Gather Information", "Mechanics", "Stealth", "Survival"].map((skill) => [`Bonus Class Skill (${skill})`, "Does nothing: there are no Class Skills."])),
  },
  feature: {
    ...noTrack("Debilitating Power", "Improved Malacia", "Unconditional Power"),
    "Improved Cloak": CLOAK,
    "Improved Ionize": "Does nothing: Ion damage is not halved.",
  },
  feat: {
    ...noTrack("Bone Crusher", "Damage Conversion", "Fortifying Recovery", "Galactic Alliance Military Training", "Ion Shielding", "Pinpoint Accuracy", "Quick Comeback",
      "Rancor Crush", "Recovering Surge", "Sadistic Strike", "Shake It Off", "Strong Bellow"),
    "Force Regimen Mastery": "Does nothing: there are no Force regimens.",
    ...standardFullAttack("Accelerated Strike"),
    ...noForceDie("Bowcaster Marksman", "Gungan Weapon Master", "Imperceptible Liar", "Master Tracker", "Nature Specialist", "Sharp Senses", "Strong in the Force"),
    ...noBiotech("Biotech Specialist", "Returning Bug"),
    ...noAutofire("Autofire Assault", "Autofire Sweep", "Blaster Barrage", "Burst Fire", "Flood of Fire", "Spray Shot", "Strafe"),
    // rules/proficiency.ts armorProficient
    "Armor Proficiency": "Armor you wear gives its Reflex number, Damage Reduction and special properties. Without this feat you only take its penalties.",
    // rules/opportunity.ts
    "Combat Reflexes": "Adds your Dexterity modifier to the Attacks of Opportunity you can make each round, and lets you make them while flat-footed.",
    // rules/full-attack.ts, for these and Triple Attack
    "Double Attack": "Adds an extra attack to pick on Play's Full Attack row when either weapon is of the group it was taken for, at -5 to every attack.",
    "Dual Weapon Mastery I": "A full attack with two weapons you are proficient with, or both ends of a double weapon, starts at -5 instead of -10.",
    "Dual Weapon Mastery II": "A full attack with two weapons you are proficient with, or both ends of a double weapon, starts at -2 instead of -10.",
    "Dual Weapon Mastery III": "A full attack with two weapons you are proficient with, or both ends of a double weapon, has no two-weapon penalty.",
    // src/uses.ts, tools/convert/uses.ts
    "Channel Rage": "Using it takes one of your uses of Rage too.",
    "Extra Rage": "Adds a use of Rage per day, each time you take it.",
    "Tech Specialist": "Pick what it gave a weapon or armor in that item's window, under Modification. Devices, droids and vehicles are by hand.",
    "Superior Tech": "Pick what it gave a weapon or armor in that item's window, under Modification. Devices, droids and vehicles are by hand.",
    "Recurring Success": "By hand: in the window of the feat or talent you chose, in Edit mode, raise its limited uses by 1.",
    // rules/talent-access.ts
    "Force Sensitivity": `Opens the general Force talent trees: ${trees.slice(0, -1).join(", ")} and ${trees.at(-1)}.`,
    // rules/force.ts forcePowersKnown, rules/slots.ts
    "Force Training": "Adds Force powers to learn, 1 plus your Intelligence modifier and at least 1, each time you take it.",
    // rules/build.ts trainedSkillsAllowed
    "Skill Training": "Adds one trained skill to mark, each time you take it.",
    "Triple Attack": "With Double Attack, adds a second extra attack to pick on Play's Full Attack row, at another -5 to every attack.",
    // rules/unarmed.ts unarmedDie
    "Teräs Käsi Training": "With the talent Teräs Käsi Basics, your unarmed damage die is one size larger.",
    // rules/proficiency.ts weaponGroups
    "Weapon Proficiency": "Removes the -5 to attacks with the weapon group it was taken for.",
  },
  talent: {
    ...noTrack("Adept Negotiator", "Bando Gora Surge", "Battlefield Remedy", "Crippling Hit", "Crushing Power", "Dark Dream", "Dark Preservation", "Dastardly Strike", "Debilitating Shot",
      "Dull the Pain", "Durable", "Fear Me", "Focus Terror", "Force Crush", "Hardiness", "Hold Steady", "Hunter's Mark", "Improved Stunning Strike", "Indomitable", "Inspire Zeal",
      "Keep it Together", "Lingering Debilitation", "Maintain Focus", "Master Mender", "Master Negotiator", "Mettle", "Regroup", "Relentless", "Resilience", "Resist Enervation",
      "Retaliation", "Retribution", "Rising Panic", "Set for Stun", "Sickening Blast", "Slowing Shot", "Slowing Stun", "Soft Reset", "Soothe", "Stunning Strike", "System Hit",
      "Tae-Jitsu Expertise", "Tested in Battle", "Unstoppable", "Wicked Strike"),
    "Regimen Mastery": "Does nothing: there are no Force regimens.",
    ...standardFullAttack("Blaster and Blade III", "Dual Weapon Flourish II", "Fast Attack Specialist", "Flanking Fire", "Single Weapon Flourish II", "Teräs Käsi Mastery"),
    ...noForceDie("Dark Side Manipulation", "Defensive Protection", "Force Direction", "Force Fighter", "Force Momentum", "Perfect Attunement", "Power of the Dark Side", "Reliable Boon",
      "Skill Boon", "Tactical Savvy", "Telekinetic Strike"),
    ...noBiotech("Biotech Adept", "Biotech Mastery", "Bugbite", "Curved Throw", "Expedient Mending", "Expert Shaper", "Surprising Weapons"),
    ...noAutofire("Autofire Assault", "Controlled Burst", "Cover Bracing", "Ferocious Assault", "Hailfire", "Heavy Gunner"),
    ...noInvisibility("Force Haze", "Persistent Haze", "Unseen Eyes", "Vanish"),
    // data/actor/character.ts weaponModifiers
    "Advantageous Strike": "The bonus counts only with a melee weapon you are proficient with; everyone is proficient with unarmed attacks.",
    // dice/buffs.ts, config/power-buffs.ts
    "Combat Trance": "In combat, Battle Strike's attack bonus counts on your first melee attack each round, until a round with no attack or the end of the combat.",
    "Makashi": "Lightsaber Defense gives 2 more, to +5, while you hold a single Lightsaber in one hand. After Contentious Opportunity, your Attacks of Opportunity get +2 until the end of your next turn, the one it is used with included.",
    // effects/lightsaber-defense.ts, data/actor/character.ts deflection
    "Lightsaber Defense": "Use it on Play: your Reflex Defense goes up by 1 for each time you have taken it, to +3, until the start of your next turn, while a Lightsaber is in your hands. It gives nothing while you are flat-footed. Being unaware of an attack is not tracked: leave the bonus out yourself.",
    "Jar'Kai": "Lightsaber Defense gives twice as much while you hold two Lightsabers or a double-bladed one, and three times as much after Twin Strike, until the end of your next turn.",
    // Defensive Stance stops attacks, actions and reactions (rules/conditions.ts cannotReact)
    ...Object.fromEntries(["Counterpunch", "Defensive Jab", "Unarmed Parry"].map((name) => [name, "Does nothing: you cannot attack or react in Defensive Stance."])),
    "Unarmed Counterstrike": "Does nothing: it follows Unarmed Parry, which does nothing.",
    // data/actor/character.ts
    "Uncanny Dodge I": "Being flat-footed does not take your Dexterity bonus off your Reflex Defense.",
    // rules/skills.ts
    "Exceptional Skill": "A 2 to 7 on the die of a check with the skill it was taken for counts as 8, a reroll and Initiative in the combat tracker included. A 1 stays 1.",
    // rules/full-attack.ts
    ...Object.fromEntries(Object.keys(MULTIATTACK).map((name) => [name, "A full attack made only with these weapons takes 2 less off every attack, for each time you have taken this, to no penalty at best."])),
    "Shoto Focus": "Adds 2 to attacks with a Shotosaber while a one-handed Lightsaber is in your other hand, in a full attack or not.",
    "Shoto Master": "A full attack with a one-handed Lightsaber and a Shotosaber takes 2 less off every attack, besides the Shotosaber's own 2. That Lightsaber Defense costs a Free Action is not tracked.",
    // rules/speed.ts
    "Juggernaut": "With Armor Proficiency, armor you wear takes nothing off your speed or your skills. Running is played from the text.",
    // data/actor/character.ts
    "Armor Mastery": "With Armor Proficiency, wearing armor adds 1 to your Reflex Defense.",
    "Attune Armor": "By hand: in the armor's window, in Edit mode, raise its Number by 2. Assault Armor has no Number: add a +2 bonus to Reflex Defense there.",
    "Second Skin": "With Armor Proficiency, wearing armor adds 1 to your Reflex Defense and 1 to your Fortitude Defense.",
    "Long Stride": "Your speed is 10 feet higher in Mesh Armor or no armor.",
    "Sokan": "After High Ground Defense, your Attacks of Opportunity deal one more die of damage until the start of your next turn.",
    // dice/reaction.ts
    "Dueling Stance": "While you hold a Lightsaber, an attack that hits you, or misses and still deals half damage, asks whether to Block or Deflect it, unless you are flat-footed, helpless, pinned or in Defensive Stance. The system rolls Use the Force, takes off the penalty for each use, and you take no damage when it works. A Grenade, a Flamethrower and Sonic damage cannot be deflected.",
    // rules/damage.ts damageFor
    "Evasion": "An area attack deals you half damage on a hit and none on a miss: a Flamethrower, a Grenade, a burst, a beast's area attack, and a Force power whose text says it is one. A weapon that deals half damage on a miss deals you none when it misses. By hand: Whirlwind Attack, and a Vehicle you pilot.",
    "Shii-Cho": "Each Block or Deflect since your last turn costs -2 instead of -5.",
    "Redirection Stance": "After a Block or Deflect that works, its card offers one free counter-attack each turn: Riposte or Redirect Shot.",
    // dice/reroll.ts soresuReroll
    "Soresu": "Rerolls a failed Block or Deflect once, without being asked.",
  },
};

/** The words for an item, blank with none. */
export const automatedFor = (type: string, name: string): string => (AUTOMATED as Record<string, Record<string, string>>)[type]?.[name] ?? "";

/** Whether nothing is left of an item under these rules. */
export const doesNothing = (type: string, name: string): boolean => automatedFor(type, name).startsWith("Does nothing");

/** The red mark beside the name of what does nothing, wherever it is listed; blank for the rest. A trait can say so in its own text. */
export const idleMark = (type: string, name: string, text = ""): string =>
  doesNothing(type, name) || /^(?:<p>)?Does nothing/.test(text) ? '<span class="does-nothing">(does nothing)</span>' : "";

/** What to ignore in an item's or trait's text, for a chat card: all of it, its part about a rule not in use, or blank. */
export function ignoreNote(type: string, name: string, text: string): string {
  if (doesNothing(type, name)) return automatedFor(type, name);
  if (PART_FORCE_DIE[type]?.includes(name)) return "A Force Point does not roll a die to add: ignore that part.";
  if (/Condition Track/i.test(text)) return "There is no Condition Track: ignore that part.";
  // "you have to use barrier of blades then", of a burst (rulings.md, Combat).
  if (type === "forcePower" && ["Barrier of Blades", "Intercept"].includes(name)) return "There is no Autofire: spend the Force Point against a Repeating Cannon's burst instead.";
  if (/autofire/i.test(text)) return "There is no Autofire: ignore that part.";
  if (/Persistent Condition/i.test(text)) return "There are no Persistent Conditions: ignore that part.";
  return /Class Skill/i.test(text) ? "There are no Class Skills: any skill can be trained." : "";
}

/** What the system does for an item and what to ignore in its text, for its window. */
export const systemNote = (type: string, name: string, text: string): string =>
  [...new Set([automatedFor(type, name), ignoreNote(type, name, text)])].filter(Boolean).join(" ");
