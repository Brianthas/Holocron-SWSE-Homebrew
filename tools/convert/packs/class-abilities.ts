// The class abilities of the Agent, Engineer and Operative: "may select one of the following class abilities for
// free. The others may be taken as talents" (episode-vii, New Prestige Classes). Each class has them as a tree of
// its own (src/config/talents.ts). The text is the printed one, with
// "your class level" as the level of the class the ability belongs to here. What they add to an attack is in
// attack-bonuses.ts.

import { CLASS_ABILITY_TREES } from "../../../src/config/talents.ts";

export interface ClassAbility { cls: keyof typeof CLASS_ABILITY_TREES; name: string; book: string; page: number; text: string[] }

const FORCE_UNLEASHED = "Star Wars Saga Edition Force Unleashed Campaign Guide";
const CLONE_WARS = "Star Wars Saga Edition Clone Wars Campaign Guide";
const REBELLION = "Star Wars Saga Edition Rebellion Era Campaign Guide";
const OLD_REPUBLIC = "Star Wars Saga Edition Knights of the Old Republic Campaign Guide";
const SCUM = "Star Wars Saga Edition Scum and Villainy";

export const CLASS_ABILITIES: readonly ClassAbility[] = [
  {
    cls: "Agent", name: "Create Cover", book: REBELLION, page: 45,
    text: [
      "Starting at 2nd level, as a Standard Action you can designate a number of squares equal to or less than one-half your Agent level, all within 6 squares of you. They are filled with low objects and give anyone adjacent to them Cover against distant attackers. At least one of the squares must be adjacent to you.",
      "You can use this ability more than once per encounter, provided the squares you designate across all uses never exceed one-half your Agent level.",
    ],
  },
  {
    cls: "Agent", name: "Executive Leadership", book: OLD_REPUBLIC, page: 43,
    text: ["As a Swift Action, a number of times per encounter equal to half your Agent level, you can grant an ally within line of sight one of these until the end of their turn, your choice: base speed increased by 2 squares, a +2 morale bonus to attack rolls, or a +2 morale bonus to all Defenses."],
  },
  {
    cls: "Agent", name: "Targeted Suspect", book: FORCE_UNLEASHED, page: 46,
    text: [
      "If you spend a Full-Round Action observing an opponent in combat, you gain a bonus on attack rolls and Deception, Perception and Persuasion checks against that opponent equal to one-half your Agent level (rounded down). The benefits last for the remainder of the encounter.",
      "You cannot use this ability until after your opponent has acted during combat.",
    ],
  },
  {
    cls: "Agent", name: "Veteran Privateer", book: SCUM, page: 34,
    text: ["When you make an attack roll, you can gain a +2 competence bonus to that attack roll. You can do this a number of times per encounter equal to one-half your Agent level (rounded down)."],
  },
  {
    cls: "Engineer", name: "Destructive Saboteur", book: FORCE_UNLEASHED, page: 58,
    text: ["Starting at 2nd level, you always deal double damage to unattended objects and Vehicles."],
  },
  {
    cls: "Engineer", name: "Field-Created Weapon", book: CLONE_WARS, page: 46,
    text: [
      "As a Standard Action, you make a Mechanics check (DC 20) to create a melee or ranged weapon of your choice from the parts of other technological objects. The parts are useless afterward. The base value of the weapon can be no more than 600 credits x your Engineer level, and you may only create weapons you are proficient with. If it needs an energy cell, you create one with it at no cost.",
      "The weapon grants you, and only you, an equipment bonus on attack rolls equal to one-half your Engineer level. You can use this ability once per encounter, and at the end of the encounter the weapon is destroyed.",
    ],
  },
  {
    cls: "Engineer", name: "Fugitive", book: SCUM, page: 35,
    text: ["Once per encounter, starting at 2nd level, you can move 1 additional square when you use the Withdraw action. The bonus increases by 1 at every even Engineer level after that (+2 squares at 4th, +3 at 6th, +4 at 8th, and +5 at 10th)."],
  },
  {
    cls: "Engineer", name: "No Tools Required", book: REBELLION, page: 42,
    text: ["You can use parts of machines and electronics as tools, so you need no Security Kit or Tool Kit for Mechanics or Use Computer checks that would normally require one. You are always considered to be using a Tool Kit or Security Kit, even when you do not have one."],
  },
  {
    cls: "Operative", name: "Lead Infiltrator", book: FORCE_UNLEASHED, page: 51,
    text: [
      "Starting at 4th level, you can make a Stealth check for a number of allies within line of sight equal to your Charisma bonus (minimum one), using your check result in place of their Stealth checks. At 8th level you double the number of allies.",
      "Allies must stay within your line of sight to keep this bonus.",
    ],
  },
  {
    cls: "Operative", name: "Mark", book: SCUM, page: 30,
    text: [
      "At the start of the encounter, you can select a single target within line of sight to be your mark. For the duration of the encounter, you gain a bonus equal to one-half your Operative level (rounded down) on damage rolls against that opponent. This damage is doubled on a Critical Hit. If you reduce your target to 0 Hit Points, you may place your mark on another target within line of sight as a Free Action.",
      "As a Swift Action, you can sacrifice the bonus to render your target Flat-Footed against your next attack made before the end of your turn. Once you sacrifice this bonus, it is lost for the remainder of the encounter.",
    ],
  },
  {
    cls: "Operative", name: "Surprise Attack", book: CLONE_WARS, page: 46,
    text: ["When you attack a target that is unaware of you or otherwise Flat-Footed, you gain a bonus on your first attack roll in a round against that target equal to one-half your Operative level."],
  },
  {
    cls: "Operative", name: "Unarmed Stun", book: FORCE_UNLEASHED, page: 51,
    text: ["Starting at 2nd level, you can use your Unarmed attacks to deal Stun damage. You must say so before the attack is made, and you deal +1 die of damage on that Unarmed attack, which deals Stun damage. At 6th level the extra damage increases to +2 dice, and at 10th level to +3 dice."],
  },
];
