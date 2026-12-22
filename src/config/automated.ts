import { FORCE_SENSITIVITY_TREES } from "./talents.ts";

const trees = [...FORCE_SENSITIVITY_TREES];

/**
 * What the system does for a feat or talent beyond the bonuses it carries, in words for its window
 * (mockup 4, "What the system does"). Each is code that looks for the name; the file is beside it. A
 * feat or talent missing here and carrying no bonus is played from its text.
 */
export const AUTOMATED: { feat: Record<string, string>; talent: Record<string, string> } = {
  feat: {
    // rules/proficiency.ts armorProficient
    "Armor Proficiency": "Armor you wear gives its Reflex number, Damage Reduction and special properties. Without this feat you only take its penalties.",
    // rules/opportunity.ts
    "Combat Reflexes": "Adds your Dexterity modifier to the Attacks of Opportunity you can make each round.",
    // rules/talent-access.ts
    "Force Sensitivity": `Opens the general Force talent trees: ${trees.slice(0, -1).join(", ")} and ${trees.at(-1)}.`,
    // rules/force.ts forcePowersKnown, rules/slots.ts
    "Force Training": "Adds Force powers to learn, 1 plus your Intelligence modifier and at least 1, each time you take it.",
    // rules/build.ts trainedSkillsAllowed
    "Skill Training": "Adds one trained skill to mark, each time you take it.",
    // rules/unarmed.ts unarmedDie
    "Teräs Käsi Training": "With the talent Teräs Käsi Basics, your unarmed damage die is one size larger.",
    // rules/proficiency.ts weaponGroups
    "Weapon Proficiency": "Removes the -5 to attacks with the weapon group it was taken for.",
  },
  talent: {
    // data/actor/character.ts weaponModifiers
    "Advantageous Strike": "The bonus counts only with a melee weapon you are proficient with; everyone is proficient with unarmed attacks.",
    // dice/buffs.ts, config/power-buffs.ts
    "Combat Trance": "In combat, Battle Strike's attack bonus counts on your first melee attack each round, until a round with no attack or the end of the combat.",
    "Makashi": "After Contentious Opportunity, your Attacks of Opportunity get +2 until the end of your next turn, the one it is used with included.",
    "Sokan": "After High Ground Defense, your Attacks of Opportunity deal one more die of damage until the start of your next turn.",
    // dice/reaction.ts
    "Dueling Stance": "While you hold a Lightsaber, an attack that hits you asks whether to Block or Deflect it. The system rolls Use the Force, takes off the penalty for each use, and turns the hit into a miss when it works.",
    "Shii-Cho": "Each Block or Deflect since your last turn costs -2 instead of -5.",
    "Redirection Stance": "After a Block or Deflect that works, its card offers one free counter-attack each turn: Riposte or Redirect Shot.",
    // dice/reroll.ts soresuReroll
    "Soresu": "Rerolls a failed Block or Deflect once, without being asked.",
  },
};
