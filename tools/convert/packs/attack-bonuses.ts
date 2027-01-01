// What feats and talents add to an attack or its damage when something is true that the sheet cannot see: an
// Aim, a Charge, a kind of target. Each is a bonus or dice with a condition, so the roll popup offers it
// switched off (src/rules/roll-rows.ts). Changes of one item with one condition share a switch there. What widens a
// critical's range or raises its multiplier is here too (src/rules/criticals.ts).
//
// `text` is the line of the item that gives it. The run fails when that line is not in the item's text, and
// when an entry is for no item, so a change in the source cannot slip past.
//
// Left as text: bonuses for allies, vehicles and their weapons, Force powers alone, numbers that are counted
// or rolled at the table, bonuses of "your Class Level" where more than one class reaches the tree, and weapons
// the compendiums do not have.

import type { ChoiceListKey } from "../../../src/config/choices.ts";
import { addEffect, attachEffect, bonus, dice, grant, type ChangeOut } from "../lib/changes.ts";
import { slugify } from "../lib/ids.ts";
import type { OutputDoc, Report } from "../lib/pack.ts";

/** `choiceList`: the choice the item's text asks for, where the source has none; blank where the source has one and the text asks for none. */
export type AttackBonuses = Record<string, { text: string; changes: ChangeOut[]; choiceList?: ChoiceListKey | "" }>;

/** A bonus on attack rolls and one on damage rolls of one size, type and condition. */
const both = (scope: string, amount: number, bonusType: string, condition: string): ChangeOut[] =>
  [bonus(`attack.${scope}`, amount, bonusType, condition), bonus(`damage.${scope}`, amount, bonusType, condition)];

const HALF_LEVEL = "floor(@level / 2)";
const USED = "when you use it";
const FLAT_FOOTED = "against one Flat-Footed or denied DEX";
const PRIME_TARGET = "against your Prime Target";
const UNAWARE = "against a target unaware of you";
const HAS_FORCE = "against one with Force Sensitivity";
const CHARGE = "on a Charge";
const AIMED = "after you Aim";

export const FEAT_BONUSES: AttackBonuses = {
  "Aiming Accuracy": { text: "you gain a +5 bonus to your next attack", changes: [bonus("attack.all", 5, "", "on your next attack after you Aim as a Full-Round Action")] },
  "Anointed Hunter": { text: "you gain a +1 competence bonus on attacks made with Thrown Weapons", changes: [bonus("attack.all", 1, "competence", "with a thrown weapon after you end your move 2 squares from where you started")] },
  "Acrobatic Strike": { text: "you gain a +2 competence bonus on the next attack roll you make against that foe", changes: [bonus("attack.all", 2, "competence", "on your next attack after you Tumble past the target")] },
  "Attack Combo (Fire and Strike)": { text: "deal +1 die of damage on a hit", changes: [dice("damage.all", 1, "after two hits in a row on one target")] },
  "Attack Combo (Melee)": { text: "deal +1 die of damage on a hit", changes: [dice("damage.melee", 1, "after two hits in a row on one target")] },
  "Attack Combo (Ranged)": { text: "deal +1 die of damage on a hit", changes: [dice("damage.ranged", 1, "after two hits in a row on one target")] },
  "Autofire Assault": { text: "you deal +1 die of damage on a hit", changes: [dice("damage.group.{choice}", 1, "with Autofire on the area you attacked last turn")] },
  "Burst Fire": {
    text: "You take a -5 penalty on your attack roll, but deal +2 dice of damage.",
    changes: [bonus("attack.ranged", "@scores.str.value >= 13 ? -5 : -10", "", USED), dice("damage.ranged", 2, USED)],
  },
  "Careful Shot": { text: "If you Aim before making a ranged attack, you gain a +1 bonus on your attack roll.", changes: [bonus("attack.ranged", 1, "", AIMED)] },
  "Collateral Damage": { text: "make a second attack at a -2 penalty against a second target", changes: [bonus("attack.ranged", -2, "", "on its attack against the second target")] },
  "Cornered": { text: "you gain a +2 bonus on attack rolls against opponents that threaten you", changes: [bonus("attack.all", 2, "", "against one who threatens you while you cannot Withdraw")] },
  "Critical Strike": { text: "you can take two consecutive Swift Actions in the same round to increase the critical threat range of your next melee attack by 1", changes: [bonus("critical.range.melee", 1, "", "with a weapon you have Weapon Focus in, after two Swift Actions")], choiceList: "" },
  "Cunning Attack": { text: "You gain a +2 bonus on attack rolls against a Flat-Footed enemy", changes: [bonus("attack.all", 2, "", FLAT_FOOTED)] },
  "Deadeye": { text: "increase the damage you deal by an additional weapon die", changes: [dice("damage.ranged", 1, AIMED)] },
  "Deadly Sniper": {
    text: "you gain a +2 bonus on your attack roll and deal +1 die of damage on the first attack each turn",
    changes: [bonus("attack.ranged", 2, "", `${UNAWARE}, first attack of the turn`), dice("damage.ranged", 1, `${UNAWARE}, first attack of the turn`)],
  },
  "Dreadful Rage": { text: "your Rage bonus on melee attack rolls and melee damage rolls increases to +5", changes: both("melee", 5, "rage", "while Raging") },
  "Droid Hunter": {
    text: "you gain a +2 bonus on damage rolls against Droid enemies, or +4 if you are using a weapon that deals Ion Damage",
    changes: [bonus("damage.all", 2, "", "against droids"), bonus("damage.all", 2, "", "more against droids with Ion damage")],
  },
  "Flèche": { text: "Once per encounter, when you Charge, you can turn any natural attack roll of 17+ into a Critical Hit.", changes: [bonus("critical.range.all", 3, "", `${CHARGE}, once per encounter`)] },
  "Flurry": { text: "You take a -5 penalty to your Reflex Defense, but you gain a +2 bonus on your melee attack rolls.", changes: [bonus("attack.melee", 2, "", USED)] },
  "Hijkata Training": { text: "you can make an Attack of Opportunity with an Unarmed Attack at a -5 penalty against that enemy", changes: [bonus("attack.opportunity.unarmed", -5, "", "when an enemy's hit gave it to you")] },
  "Improved Disarm": { text: "You gain a +5 bonus on any melee attack roll made to Disarm an opponent.", changes: [bonus("attack.melee", 5, "", "to Disarm")] },
  "Improved Rapid Strike": {
    text: "you can take a -5 penalty to your attack roll to gain +2 dice of damage on a successful strike",
    changes: [bonus("attack.melee", "@scores.dex.value >= 13 ? -5 : -10", "", USED), dice("damage.melee", 2, USED)],
  },
  "Improvised Weapon Mastery": { text: "You also deal an additional 1d6 points of damage on a successful hit.", changes: [dice("damage.all", "1d6", "with an Improvised Weapon")] },
  "Justice Seeker": { text: "You gain a +2 bonus to damage rolls for attacks against targets that have damaged one of your allies", changes: [bonus("damage.all", 2, "", "against one who has damaged an ally since your last turn")] },
  "K'tara Training": { text: "You roll an extra die of damage against a Flat-Footed enemy on one Unarmed Attack during your turn.", changes: [dice("damage.unarmed", 1, "against the Flat-Footed, one attack a turn")] },
  "Mandalorian Training": { text: "you gain a +2 bonus to a ranged attack made at the end of a Charge", changes: [bonus("attack.ranged", 2, "", "on a Charge with Charging Fire")] },
  "Mighty Swing": { text: "You can spend two Swift Actions in the same round to deal +1 die of damage on your next melee attack", changes: [dice("damage.melee", 1, "after two Swift Actions")] },
  "Momentum Strike": { text: "you add +1 die of damage to any melee attacks if your Mount or Vehicle has already moved at least its speed this turn", changes: [dice("damage.melee", 1, "when your Mount or Speeder Bike has moved its speed this turn")] },
  "Pistoleer": { text: "If you fire a Hold-Out Blaster Pistol at a target that has not yet acted in combat, you gain a +2 bonus", changes: [bonus("attack.group.pistols", 2, "", "with a Hold-out Blaster against one who has not acted yet")] },
  "Powerful Charge": {
    text: "you gain an additional +2 bonus on your melee attack roll. If your melee attack hits, you deal additional damage equal to one-half your level.",
    changes: [bonus("attack.melee", 2, "", CHARGE), bonus("damage.melee", HALF_LEVEL, "", CHARGE)],
  },
  "Prime Shot": { text: "you gain a +1 circumstance bonus to the attack roll", changes: [bonus("attack.ranged", 1, "circumstance", "at Short Range or closer with no ally nearer the target")] },
  "Primitive Warrior": { text: "You deal +1 die of damage with Simple Weapons (Melee).", changes: [dice("damage.group.simple", 1, "with a melee weapon")] },
  "Rapid Shot": {
    text: "You take a -2 penalty on your attack roll, but you deal +1 die of damage with a successful attack.",
    changes: [bonus("attack.ranged", "@scores.str.value >= 13 ? -2 : -5", "", USED), dice("damage.ranged", 1, USED)],
  },
  "Rapid Strike": {
    text: "You take a -2 penalty on your attack roll, but deal +1 die of damage with a successful attack.",
    changes: [bonus("attack.melee", "@scores.dex.value >= 13 ? -2 : -5", "", `${USED} (a Light weapon is always at -2)`), dice("damage.melee", 1, `${USED} (a Light weapon is always at -2)`)],
  },
  "Relentless Attack": { text: "you gain a +2 competence bonus on your next attack roll made before the end of your next turn against the missed target", changes: [bonus("attack.group.{choice}", 2, "competence", "on your next attack against the target you missed")] },
  "Savage Attack": { text: "you deal +1 die of damage on each successful attack remaining in the Full Attack made against that target", changes: [dice("damage.group.{choice}", 1, "after the first attack of your Full Attack hit the target")] },
  "Separatist Military Training": { text: "you gain a +1 circumstance bonus on any one attack roll you make on your turn", changes: [bonus("attack.all", 1, "circumstance", "on one attack a turn while adjacent to an ally")] },
  "Sniper Shot": { text: "you can gain a +2 bonus on your ranged attacks until the beginning of your next turn", changes: [bonus("attack.ranged", 2, "", USED)] },
  "Staggering Attack (GaW)": {
    text: "You take a -2 penalty on your attack roll, and if your attack deals damage, the target takes a -2 penalty to Skill Checks",
    changes: [bonus("attack.melee", -2, "", "for -2 to the target's Skill Checks"), bonus("attack.melee", -5, "", "for -5 to the target's Skill Checks")],
  },
  "Tae-Jitsu Training": { text: "the damage dealt by your attack increases by one die step, to a maximum of d12", changes: [grant("flag", "taeJitsu")] },
  "Tool Frenzy": { text: "Make an Unarmed melee attack with a +2 bonus", changes: [bonus("attack.unarmed", 2, "", USED)] },
  "Trench Warrior": { text: "you gain a +1 circumstance bonus on your attack rolls against that target", changes: [bonus("attack.all", 1, "circumstance", "beside a wall or object that gives you Cover from the target")] },
  "Triple Crit": { text: "When you score a Critical Hit with a weapon from that group, you deal triple damage.", changes: [bonus("critical.multiplier.group.{choice}", 1)], choiceList: "tripleCrit" },
  "Wicked Strike": { text: "you can immediately make a second attack at a -2 penalty against a second target", changes: [bonus("attack.melee", -2, "", "on its attack against the second target")] },
  "Wookiee Grip": { text: "You take a -2 penalty to attack rolls with the weapon when it is used in this manner.", changes: [bonus("attack.all", -2, "", "with a two-handed weapon in one hand")] },
  "Withdrawal Strike": { text: "select a single Exotic Weapon (Melee) or melee weapon group with which you are proficient", changes: [], choiceList: "withdrawalStrike" },
  "Zero Range": {
    text: "you gain a +1 bonus on the attack roll and deal +1 die of damage on a hit",
    changes: [bonus("attack.ranged", 1, "", "against a target adjacent to you"), dice("damage.ranged", 1, "against a target adjacent to you")],
  },
};

/** A name two trees share has its tree after it. */
export const TALENT_BONUSES: AttackBonuses = {
  // The class abilities (class-abilities.ts), whose class level is always that class's.
  "Targeted Suspect": { text: "you gain a bonus on attack rolls and Deception, Perception and Persuasion checks against that opponent equal to one-half your Agent level", changes: [bonus("attack.all", "floor(@levelIn.agent / 2)", "", "against the suspect you observed")] },
  "Veteran Privateer": { text: "you can gain a +2 competence bonus to that attack roll", changes: [bonus("attack.all", 2, "competence", USED)] },
  "Field-Created Weapon": { text: "an equipment bonus on attack rolls equal to one-half your Engineer level", changes: [bonus("attack.all", "floor(@levelIn.engineer / 2)", "equipment", "with the weapon you created")] },
  "Mark": { text: "you gain a bonus equal to one-half your Operative level (rounded down) on damage rolls against that opponent", changes: [bonus("damage.all", "floor(@levelIn.operative / 2)", "", "against your mark")] },
  "Surprise Attack": { text: "you gain a bonus on your first attack roll in a round against that target equal to one-half your Operative level", changes: [bonus("attack.all", "floor(@levelIn.operative / 2)", "", `${FLAT_FOOTED} or unaware of you, first attack of the round`)] },
  "Unarmed Stun": { text: "you deal +1 die of damage on that Unarmed attack", changes: [dice("damage.unarmed", "floor((@levelIn.operative + 2) / 4)", "when it deals Stun damage")] },
  "Vaapad": { text: "When attacking with a Lightsaber, you score a critical hit on a natural roll of 19 or 20.", changes: [bonus("critical.range.group.lightsabers", 1)] },
  "Echani Expertise": { text: "When making an Unarmed attack, you extend your critical threat range by 1", changes: [bonus("critical.range.unarmed", 1)] },
  "Extended Critical Range (Heavy Weapons)": { text: "you extend the weapon's critical range by 1 (for example, 19-20 instead of 20)", changes: [bonus("critical.range.group.heavyWeapons", 1)] },
  "Extended Critical Range (Rifles)": { text: "you extend the weapon's critical range by 1 (for example, 19-20 instead of 20)", changes: [bonus("critical.range.group.rifles", 1)] },
  "Extended Critical Range (Simple Weapons)": { text: "you extend the weapon's critical range by 1 (for example, 19-20 instead of 20)", changes: [bonus("critical.range.group.simple", 1)] },
  "Extended Critical Range (Pistols)": { text: "you extend the weapon's critical range by 1 (for example, 19-20 instead of 20)", changes: [bonus("critical.range.group.pistols", 1)] },
  "Flurry Attack": { text: "Choose a single Weapon Group or Exotic Weapon you are proficient with.", changes: [], choiceList: "flurryAttack" },
  "Mandalorian Ferocity": { text: "when making more than one attack in a round, you can add one damage die to each successful hit with the selected weapon group", changes: [dice("damage.group.{choice}", 1, "once per encounter, in a round you make more than one attack")], choiceList: "mandalorianFerocity" },
  "Twin Attack": { text: "Choose one Exotic Weapon or one of the following weapon groups: Advanced Melee, Lightsabers, or Simple Weapons.", changes: [], choiceList: "twinAttack" },
  "Knowledge is Power": { text: "for the remainder of the encounter you score a Critical Hit against that target on a natural roll of 19 or 20", changes: [bonus("critical.range.all", 1, "", "against the target you designated")] },
  "Accurate Blow": { text: "the attack roll exceeds the target's Reflex Defense by 5 or more, you deal +1 die of damage with the attack", changes: [dice("damage.group.{choice}", 1, "on a melee attack that beats Reflex by 5")], choiceList: "accurateBlow" },
  "Ambush (Republic Commando)": { text: "you deal +2 dice of damage with the attack", changes: [dice("damage.all", 2, "against one who has not acted yet")] },
  "Ambush Specialist": { text: "You gain a +2 morale bonus to attack rolls against your Prime Target until the end of the encounter.", changes: [bonus("attack.all", 2, "morale", PRIME_TARGET)] },
  "Assault Tactics": { text: "deal an additional 1d6 points of damage to the target with each successful melee or ranged attack", changes: [dice("damage.all", "1d6", "against the target you designated")] },
  "Attune Weapon": { text: "whenever you wield the attuned weapon, you gain a +1 Force bonus on attack rolls", changes: [bonus("attack.melee", 1, "force", "with the attuned weapon")] },
  "Battle Meditation": { text: "a +1 insight bonus on attack rolls that lasts until the end of the encounter", changes: [bonus("attack.all", 1, "insight", "while it lasts")] },
  "Bigger Bang": { text: "the Grenade deals an additional die of damage when used", changes: [dice("damage.ranged", 1, "with a Grenade you made with Improvised Device")] },
  "Bolstered Numbers": { text: "gain a +2 morale bonus to attack rolls until the end of the encounter", changes: [bonus("attack.all", 2, "morale", "after you use Recruit Enemy")] },
  "Brutal Attack": { text: "deals +1 die of damage on that attack", changes: [dice("damage.group.{choice}", 1, "when the damage beats the Damage Threshold")], choiceList: "brutalAttack" },
  "Cantina Brawler": { text: "While Flanked, you gain a +2 bonus on Unarmed attack rolls and damage rolls.", changes: both("unarmed", 2, "", "while Flanked") },
  "Close-Quarters Fighter": { text: "you gain a +1 circumstance bonus to your melee attack rolls against that target", changes: [bonus("attack.melee", 1, "circumstance", "against a target adjacent to you")] },
  "Combined Fire (Mercenary)": { text: "You gain a +2 bonus to damage rolls on attacks against targets that have been damaged by an ally", changes: [bonus("damage.all", 2, "", "against one an ally has damaged since your last turn")] },
  "Comrades in Arms": { text: "you gain a +1 circumstance bonus on all melee and ranged attack rolls", changes: [bonus("attack.all", 1, "circumstance", "within 3 squares of an ally")] },
  "Consumed by Darkness": { text: "you can take a -5 penalty to your Will Defense to gain a +2 Force bonus on attack rolls", changes: [bonus("attack.all", 2, "force", USED)] },
  "Crushing Assault": { text: "gains a +2 bonus on the attack roll and to the damage roll", changes: both("all", 2, "", "on your next attack after damaging the target with a Bludgeoning weapon") },
  "Dark Scourge": { text: "you gain a +1 Dark Side bonus on attack rolls", changes: [bonus("attack.all", 1, "", "against the Jedi")] },
  "Dark Side Scourge": { text: "you deal extra damage on melee attacks equal to your Charisma bonus (minimum +1)", changes: [bonus("damage.melee", "max(1, @scores.cha.mod)", "", "against one with a Dark Side Score")] },
  "Defensive Acuity": { text: "you deal +1 die of damage with Lightsaber attacks", changes: [dice("damage.group.lightsabers", 1, "when you Fight Defensively")] },
  "Destructive Ambusher": { text: "you deal +1 die of damage on attacks against the Prime Target", changes: [dice("damage.all", 1, PRIME_TARGET)] },
  "Devastating Melee Smash": { text: "add half your level to the damage, instead of the normal +1 bonus for the Melee Smash Talent", changes: [bonus("damage.melee", `${HALF_LEVEL} - 1`, "", `${USED}, with Melee Smash's +1`)] },
  "Disarming Attack": { text: "you can grant yourself a +10 bonus on your attack roll when attempting to Disarm an opponent", changes: [bonus("attack.group.{choice}", 10, "", "to Disarm, once per encounter")] },
  "Draw a Bead": { text: "add your Dexterity bonus (minimum +1) to the damage roll", changes: [bonus("damage.ranged", "max(1, @scores.dex.mod)", "", "against the enemy you designated")] },
  "Empower Weapon": { text: "the Empowered Weapon deals an additional die of damage, but only when wielded by you", changes: [dice("damage.melee", 1, "with the Empowered Weapon")] },
  "Face the Foe": { text: "you gain a +1 morale bonus to attack rolls against that target", changes: [bonus("attack.all", 1, "morale", "when you have no Cover from the target")] },
  "Find Openings": { text: "you gain a +2 morale bonus to your next attack roll", changes: [bonus("attack.all", 2, "morale", "on your next attack after one misses you")] },
  "Fool's Luck": { text: "a +1 competence bonus on attack rolls", changes: [bonus("attack.all", 1, "competence", "when you chose attacks for it")] },
  "For the Cause": { text: "gain a +2 bonus to attack rolls and damage rolls until the end of your next turn", changes: both("all", 2, "", "after damage beats your Damage Threshold or a near ally's") },
  "Grenadier": { text: "You add an additional die of damage when attacking with any weapon that has a Burst radius.", changes: [dice("damage.all", 1, "with a weapon that has a Burst radius")] },
  "Heavy Gunner": { text: "When attacking with an Autofire-capable weapon, you may deal +1 die of damage.", changes: [dice("damage.ranged", 1, "with a weapon capable of Autofire")] },
  "Higher Yield": { text: "you can choose to deal +1 die of damage with a single Grenade, Mine, or other Explosive", changes: [dice("damage.all", 1, "with one Explosive per encounter")] },
  "Inquisition": { text: "You gain a +1 bonus on attack rolls and deal +1 die of damage against targets that have the Force Sensitivity feat.", changes: [bonus("attack.all", 1, "", HAS_FORCE), dice("damage.all", 1, HAS_FORCE)] },
  "Invisible Attacker": { text: "your ranged attacks deal +1 die of damage against that target", changes: [dice("damage.ranged", 1, UNAWARE)] },
  "Ion Mastery": { text: "When attacking with Ion weapons, you gain a +1 bonus on attack rolls and deal +1 die of Ion damage.", changes: [bonus("attack.all", 1, "", "with an Ion weapon"), dice("damage.all", 1, "with an Ion weapon")] },
  "Jedi Battle Commander": { text: "Your Battle Meditation grants a +2 insight bonus on attack rolls instead of the normal +1.", changes: [bonus("attack.all", 2, "insight", "while Battle Meditation lasts")] },
  "Jedi Hunter": { text: "deal +1 die of damage against characters who have the Force Sensitivity feat", changes: [dice("damage.all", 1, HAS_FORCE)] },
  "Know Weakness": { text: "that target also takes an additional 1d6 points of damage from any successful attack made against it", changes: [dice("damage.all", "1d6", "after you use Adversary Lore on the target")] },
  "Knowledge is Strength": { text: "you gain a +2 morale bonus on attack rolls against that target", changes: [bonus("attack.all", 2, "morale", "against the target of your Knowledge check")] },
  "Mandalorian Glory": { text: "you gain a +5 attack bonus with your next attack roll during the same encounter", changes: [bonus("attack.all", 5, "", "on your next attack after dropping a foe, once per encounter")] },
  "Manifest Guardian Spirit": { text: "you gain a +1 morale bonus on attack rolls", changes: [bonus("attack.all", 1, "morale", "while your Guardian Spirit is within 12 squares")] },
  "Master of the Great Hunt": {
    text: "You gain a +1 Force bonus on attack rolls and deal +1 die of damage on Lightsaber attacks made against a Beast with a Dark Side Score of 1+.",
    changes: [bonus("attack.group.lightsabers", 1, "force", "against a Beast with a Dark Side Score"), dice("damage.group.lightsabers", 1, "against a Beast with a Dark Side Score")],
  },
  "Melee Assault": { text: "If the attack hits both Defenses, the attack deals +1 die of damage", changes: [dice("damage.melee", 1, "against one beside an ally when it hits Fortitude too")] },
  "Melee Opportunist": { text: "you can make a melee attack against that target as a Reaction, with a +2 bonus on the attack roll", changes: [bonus("attack.melee", 2, "", "on the Reaction it gives")] },
  "Melee Smash": { text: "You deal +1 point of damage with melee attacks.", changes: [bonus("damage.melee", 1)] },
  "Murderous Arts": { text: "If the target is Marked (per the Mark ability), this increases to +2 dice instead.", changes: [dice("damage.all", 1, "more against a Marked target")] },
  "Nonlethal Tactics": { text: "you gain a +1 bonus on your attack roll and deal +1 die of Stun Damage", changes: [bonus("attack.all", 1, "", "with a stunning weapon or a Net"), dice("damage.all", 1, "with a stunning weapon or a Net")] },
  "Omens": { text: "you gain a +2 insight bonus to either your next attack roll", changes: [bonus("attack.all", 2, "insight", "on your next attack after an ally's natural 1 or 20")] },
  "Personalized Modifications": {
    text: "you gain a +1 Equipment bonus on attack rolls, and a +2 Equipment bonus on damage rolls with that weapon",
    changes: [bonus("attack.all", 1, "equipment", "with the weapon you tweaked"), bonus("damage.all", 2, "equipment", "with the weapon you tweaked")],
  },
  "Pick a Fight": { text: "gain a +1 morale bonus on attack rolls", changes: [bonus("attack.all", 1, "morale", "in the Surprise Round, then against those damaged in it")] },
  "Praetoria Vonil": { text: "When wielding a single Lightsaber with two hands, you deal +1 die of damage if you move at least 1 square on your turn before making the attack.", changes: [dice("damage.group.lightsabers", 1, "with one Lightsaber in two hands after moving")] },
  "Prime Targets": { text: "if the target has not been attacked since the end of your last turn, you deal +1 die of damage", changes: [dice("damage.group.lightsabers", 1, "against one not attacked since your last turn")] },
  "Quick Strike (Misfortune)": { text: "When attacking with a Light Melee weapon, a Lightsaber, or any other weapon that benefits from the Weapon Finesse Feat, you may add an additional point of damage on a successful attack.", changes: [bonus("damage.group.lightsabers", 1), bonus("damage.group.advancedMelee", 1, "", "with a Light weapon"), bonus("damage.group.simple", 1, "", "with a Light melee weapon")] },
  "Quickseeing": { text: "you gain a +2 insight bonus on attack rolls against that target until the end of your turn", changes: [bonus("attack.all", 2, "insight", "against the target you read this turn")] },
  "Rapid Alchemy": {
    text: "you gain a +2 Equipment bonus on attack rolls with that Weapon",
    changes: [bonus("attack.melee", 2, "equipment", "with the altered weapon"), bonus("damage.melee", 5, "equipment", "on one damage roll, ending its attack bonus")],
  },
  "Reap Retribution": { text: "you deal an extra 2 points of damage against the creature that used the Force Power against you", changes: [bonus("damage.all", 2, "", "against one whose Force power damaged you")] },
  // Class Level with no class named: "the combined number of levels in all classes that grant access to that talent" (Core errata, p. 36).
  "Sniping Assassin": {
    text: "you add half your Class Level to your damage roll",
    changes: [bonus("damage.ranged", "floor((@levelIn.agent + @levelIn.operative) / 2)", "", "at a target beyond Point-Blank Range")],
  },
  "Psychic Citadel": { text: "You gain a Force bonus to your Will Defense equal to your Class Level.", changes: [bonus("defense.will", "@levelIn.forceAdept", "force")] },
  "Strong-Willed": { text: "You add your Class Level to your Will Defense against Use the Force checks.", changes: [bonus("defense.will", "@levelIn.bountyHunter", "", "against Use the Force")] },
  "Hunter's Target": { text: "you gain a bonus on damage equal to your Class Level", changes: [bonus("damage.all", "@levelIn.bountyHunter", "", "against your Hunter's Target")] },
  "Reckless": { text: "You can add your Wisdom bonus (minimum +1) to the damage roll when you make a successful Charge attack.", changes: [bonus("damage.all", "max(1, @scores.wis.mod)", "", CHARGE)] },
  "Revenge": { text: "you gain a +2 Force bonus on attack rolls and damage rolls until the end of the encounter", changes: both("all", 2, "force", "after an ally of your level or higher falls") },
  "Ruthless (Mercenary)": { text: "you gain a +2 bonus on damage rolls against that target for the remainder of the encounter", changes: [bonus("damage.all", 2, "", "against one whose Damage Threshold you have beaten")] },
  "Seize Object": { text: "with a +10 bonus on your attack roll", changes: [bonus("attack.melee", 10, "", "to Disarm for an object, once per encounter")] },
  "Sentinel Strike": { text: "you deal an extra +1d6 points of damage with that attack", changes: [dice("damage.group.lightsabers", "1d6", FLAT_FOOTED)] },
  "Sentinel's Observation": { text: "you gain a +2 circumstance bonus on attack rolls against that target", changes: [bonus("attack.all", 2, "circumstance", "when you have Concealment from the target")] },
  "Sith Reverence": { text: "You gain a +1 morale bonus on your attack rolls while you are within 20 squares", changes: [bonus("attack.all", 1, "morale", "near an ally with a Dark Side Score as high as yours")] },
  "Sizing Up": { text: "you gain a +2 insight bonus to all Skill Checks and attack rolls against the target until the end of the encounter", changes: [bonus("attack.all", 2, "insight", "against the target you sized up")] },
  "Skirmisher": { text: "you gain a +1 bonus on attack rolls until the start of your next turn", changes: [bonus("attack.all", 1, "", "after moving at least 2 squares")] },
  "Sneak Attack": { text: "you deal one additional die of your weapon's damage with a successful melee or ranged attack", changes: [dice("damage.all", 1, FLAT_FOOTED)] },
  "Spotter": { text: "gain a +1 insight bonus on attack rolls against that target until the end of your next turn", changes: [bonus("attack.all", 1, "insight", "against the target you spotted")] },
  "Starship Raider": { text: "You gain a +1 bonus on attack rolls made while aboard a Starship.", changes: [bonus("attack.all", 1, "", "aboard a Starship")] },
  "Strength of the Empire": { text: "you deal +1 die of damage with the next Lightsaber attack you make", changes: [dice("damage.group.lightsabers", 1, "after an ally's Lightsaber attack hits")] },
  "Surveillance": { text: "a +2 insight bonus on attack rolls against that target until the end of your next turn", changes: [bonus("attack.all", 2, "insight", "against the target you surveyed")] },
  "Sword of Vahl": { text: "You gain a +1 Force bonus on attack rolls made with Simple Weapons.", changes: [bonus("attack.group.simple", 1, "force")] },
  "Target Acquisition": { text: "You gain a +1 circumstance bonus to attack rolls and damage rolls for all attacks against that target", changes: both("all", 1, "circumstance", "against the acquired target") },
  "Targeting Package": { text: "you gain a +2 bonus on attack rolls and damage rolls on your next attack", changes: both("all", 2, "", "on your next attack after two Swift Actions, at Point-Blank Range") },
  "Twin Shot": { text: "When you are wielding two Pistols, you gain a +2 bonus to damage rolls when using the Rapid Shot feat.", changes: [bonus("damage.group.pistols", 2, "", "with Rapid Shot and two Pistols")] },
  "Vahl's Flame": { text: "any successful attack you make with a Melee Weapon deals an additional 1d6 points of Fire damage", changes: [dice("damage.melee", "1d6", "while it lasts")] },
  "Vindication": { text: "your next attack made before the end of the encounter deals +1 die of damage", changes: [dice("damage.all", 1, "on your next attack after a foe you damaged falls")] },
  "Weapon Shift": { text: "you gain a +2 bonus to melee attack rolls with that Weapon", changes: [bonus("attack.ranged", 2, "", "when you strike with it as a melee weapon")] },
};

/** What a class's features add as its level goes up, each an effect of its own on the class. */
export const CLASS_FEATURES: Record<string, { feature: string; text: string; changes: ChangeOut[] }[]> = {
  "Bounty Hunter": [{
    feature: "Familiar Foe", text: "you gain a bonus on attack rolls against that opponent, and a bonus to your Reflex Defense against attacks made by that opponent equal to one-half your Class Level",
    changes: [bonus("attack.all", "floor(@levelIn.bountyHunter / 2)", "", "against a foe you observed"), bonus("defense.reflex", "floor(@levelIn.bountyHunter / 2)", "", "against a foe you observed")],
  }],
  "Elite Trooper": [{ feature: "Elite Trooper Damage Reduction", text: "At every even-numbered level after 2nd, your Damage Reduction improves by 1", changes: [bonus("dr", "floor(@levelIn.eliteTrooper / 2)")] }],
  "Gunslinger": [{ feature: "Trusty Sidearm", text: "a bonus on Damage rolls equal to one-half their Class Level (rounded down) when using a ranged weapon", changes: [bonus("damage.ranged", "floor(@levelIn.gunslinger / 2)")] }],
};

/** An item's text as a line of it reads: no tags, one space between words. */
const plain = (html: string): string => html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").replace(/ ([.,;:)])/g, "$1");

/** Adds the bonuses to the converted feats, talents and classes, once each one's finished text is seen to say so. Runs after the errata, which change that text. */
export function applyAttackBonuses(packs: Map<string, OutputDoc[]>, report: Report): void {
  for (const [pack, table] of [["feats", FEAT_BONUSES], ["talents", TALENT_BONUSES]] as const) {
    for (const [name, entry] of Object.entries(table)) {
      const fail = (message: string) => report.problems.push({ pack, name, message: `attack-bonuses.ts: ${message}` });
      const named = (packs.get(pack) ?? []).filter((d) => name === d.name || name === `${d.name} (${String(d.system["tree"])})`);
      const [item] = named;
      if (!item || named.length > 1) { fail(`${named.length} documents of that name, expected 1`); continue; }
      if (!plain(String(item.system["description"])).includes(entry.text)) { fail(`its text does not say "${entry.text}"`); continue; }
      if (entry.choiceList !== undefined) item.system["choiceList"] = entry.choiceList;
      const [effect] = item.effects as { system: { changes: ChangeOut[] } }[];
      if (effect) effect.system.changes.push(...entry.changes);
      else attachEffect(item, [pack, ...(pack === "talents" ? [slugify(String(item.system["tree"]))] : []), slugify(item.name)].join(":"), entry.changes);
    }
  }
  for (const [name, features] of Object.entries(CLASS_FEATURES)) {
    const item = (packs.get("classes") ?? []).find((d) => d.name === name);
    for (const { feature, text, changes } of features) {
      if (!item || !plain(String(item.system["description"])).includes(text)) report.problems.push({ pack: "classes", name, message: `attack-bonuses.ts: ${item ? `its text does not say "${text}"` : "no class of that name"}` });
      else addEffect(item, `classes:${slugify(name)}:${slugify(feature)}`, feature, changes);
    }
  }
}
