// Feats. The fork stores a feat's mechanics as changes on the item (survey, 2026-10-17: 41 keys
// over 365 feats). Each key below is mapped to a Holocron change, read into a field, or dropped
// with its reason; any other key fails the run. Mechanics the house rules give a feat and the fork
// does not carry come from HOUSE_CHANGES, each with the line that states it.

import { SKILL_KEYS, SKILLS, type SkillKey } from "../../../src/config/skills.ts";
import { actionCost } from "../action-cost.ts";
import {
  attachEffect, bonus, choiceListOf, dice, dropped, exact, flatOrSwap, grant, isFanContent, number, runChanges, skillSwap, swap,
  SAYS_REPEATABLE, type ChangeOut, type Context, type Mapper, type Prerequisite,
} from "../lib/changes.ts";
import { cleanDescription, rewriteParagraphs } from "../lib/html.ts";
import { idFor, slugify } from "../lib/ids.ts";
import { checkKeys, itemDoc, readPack, type OutputDoc, type Report } from "../lib/pack.ts";
import { pictureFor } from "../lib/pictures.ts";
import { REMOVED_ITEMS } from "../rules.ts";

const PACK = "feats";

/** The feats that give +3 to one skill; the +1 for each ally near who has the feat is added by hand. */
const TEAM_FEATS: [string, SkillKey, string?][] = [
  ["Aquatic Specialists", "athletics", "to Swim"], ["Ascension Specialists", "athletics", "to Climb"], ["Unhindered Approach", "athletics", "to Jump"],
  ["Covert Operatives", "stealth"], ["Medical Team", "treatInjury"], ["Mounted Regiment", "ride"], ["Nimble Team", "acrobatics"], ["Slicer Team", "useComputer"],
  ["Technical Experts", "mechanics"], ["Tireless Squad", "endurance"], ["Unified Squadron", "pilot"], ["Wary Sentries", "perception"], ["Wilderness Specialists", "survival"],
];

/** Changes the house rules or a feat's own text give it that the fork's data does not. */
export const HOUSE_CHANGES: Record<string, { changes: ChangeOut[]; source: string }> = {
  "Force Sensitivity": { changes: [bonus("forcePoints", 1)], source: 'episode-vii, The Force: "Characters with Force Sensitivity gain 1 extra Force Point per day."' },
  "Force Boon": { changes: [bonus("forcePoints", 2)], source: 'episode-vii, The Force: "Force Boon gain 2 extra Force Points per day."' },
  "Opportunistic Shooter": { changes: [bonus("attack.opportunity.ranged", 2)], source: 'its text: "You gain a +2 bonus on Attacks of Opportunity with ranged weapons."' },
  "Linguist": { changes: [bonus("languages.int", 4)], source: 'episode-vii, Languages: "Linguist effectively considers the Intelligence of the character to be 4 higher"' },
  "Thick Skin": { changes: [bonus("defense.fortitude", 2, "species")], source: 'its text: "You gain a +2 Species bonus to your Fortitude Defense."' },
  "Mind of Reason": {
    changes: SKILL_KEYS.filter((k) => SKILLS[k].ability === "int").map((k) => swap(`swap.skill.${k}`, "wis")),
    source: 'its text: "You may use your Wisdom bonus instead of your Intelligence bonus for all Intelligence-based Skill Checks."',
  },
  ...Object.fromEntries(TEAM_FEATS.map(([name, skill, use]) => [name, { changes: [bonus(`skill.${skill}`, 3, "competence", use)], source: 'its text: "You gain a +3 competence bonus"' }])),
  "Friends in Low Places": {
    changes: [swap("swap.skill.knowledgeBureaucracy", "gatherInformation", "to acquire a license for a Restricted or Military object")],
    source: 'its text: "Whenever you would acquire a license for a Restricted or Military object, you can substitute a Gather Information check for a Knowledge (Bureaucracy) check."',
  },
};
/** Feats the fork does not have, written from the ruling. */
export const HOUSE_FEATS = [
  {
    name: "Charismatic Force",
    description: "<p><b>Effect:</b> You can use Charisma in place of Wisdom for the Force: for your Use the Force checks, and for the damage of your Force Powers.</p><p><b>Special:</b> Your maximum Dark Side Score is still half your Wisdom score.</p>",
    changes: [swap("swap.skill.useTheForce", "cha")],
    source: 'rulings.md, The Force: Charismatic Force "allows you to use Charisma in place of Wisdom for the Force"',
  },
];
/**
 * Paragraphs the house rules rewrite: each entry replaces one paragraph of the cleaned text, and
 * the run fails if that paragraph is not there, so a change in the fork's text cannot slip past.
 * An empty replacement removes the paragraph.
 */
const MARTIAL_ARTS_SPECIAL = "<p><b>Special:</b> A situation that makes you lose your Dexterity bonus to Reflex Defense (";
export const HOUSE_TEXT: Record<string, { replace: [string, string][]; source: string }> = {
  "Force Sensitivity": {
    replace: [
      ["<p><b>Prerequisite:</b> Cannot be a Droid", "<p><b>Prerequisite:</b> None. Anyone can take it, Droids included.</p>"],
      ["<p><b>Effect:</b> You can make Use the Force checks, and Use the Force is considered a Class Skill", "<p><b>Effect:</b> You can make Use the Force checks, and you gain 1 extra Force Point per day. In addition, whenever you gain a Talent, you have the option of selecting a Force Talent instead. You must meet the prerequisites of the Force Talent to select it.</p>"],
    ],
    source: 'episode-vii, Feats: "Ignore the prerequisite for Force Sensitivity. Anyone can take it, including non-force sensitives and Droids."; Classes: no list of skills per class',
  },
  "Linguist": {
    replace: [
      ["<p><b>Effect:</b> You gain a number of additional Languages", "<p><b>Effect:</b> Your Intelligence counts as 4 higher for the purposes of understanding languages. You can also speak another language of your choice, if you are physically capable of it.</p>"],
      ["<p><b>Special:</b> You can take this Feat more than once.", "<p><b>Special:</b> You can take this Feat more than once.</p>"],
    ],
    source: 'episode-vii, Languages: "Linguist effectively considers the Intelligence of the character to be 4 higher for the purposes of understanding languages. It also grants the character the ability to speak another language of their choice. Assuming they are physically capable."',
  },
  "Skill Training": {
    replace: [
      ["<p><b>Effect:</b> Choose one Untrained Skill from your list of Class Skills.", "<p><b>Effect:</b> Choose one Untrained Skill. You become Trained in that Skill.</p>"],
      ["<p><b>Special:</b> This Feat may be selected multiple times.", "<p><b>Special:</b> This Feat may be selected multiple times. Each time you take this Feat, it applies to a different Skill.</p>"],
    ],
    source: 'episode-vii, Classes: "There is no longer a list of skills per class. Characters may choose to train in any skills they wish."',
  },
  "Armor Proficiency": {
    replace: [
      ["<p>You are proficient with Light Armor", "<p>You are proficient with armor.</p>"],
      ["<p><b>Effect:</b> When you wear Light Armor", "<p><b>Effect:</b> You gain the benefits of the armor you wear: its Reflex number, its Damage Reduction and its special properties. Its speed and Armor Check Penalties still apply.</p>"],
      ["<p><b>Normal:</b> A character who wears Light Armor", "<p><b>Normal:</b> Without this feat, armor you wear gives you no benefit, and its penalties still apply.</p>"],
    ],
    source: "rulings.md, Equipment: armor without proficiency",
  },
  "Martial Arts I": {
    replace: [
      ["<p><b>Effect:</b> Damage dealt by your Unarmed Attacks increases by one die step.", "<p><b>Effect:</b> Your Unarmed attacks deal one more die of damage. Additionally, you do not provoke Attacks of Opportunity with Unarmed Attacks.</p>"],
      [MARTIAL_ARTS_SPECIAL, ""],
    ],
    source: "rulings.md, Attacks: no dodge bonus, one die per feat",
  },
  "Martial Arts II": {
    replace: [
      ["<p><b>Effect:</b> Damage dealt by your Unarmed attacks increases by one die step.", "<p><b>Effect:</b> Your Unarmed attacks deal one more die of damage, in addition to Martial Arts I.</p>"],
      [MARTIAL_ARTS_SPECIAL, ""],
    ],
    source: "rulings.md, Attacks: no dodge bonus, one die per feat",
  },
  "Martial Arts III": {
    replace: [
      ["<p><b>Effect:</b> Damage dealt by your Unarmed attacks increases by one die step.", "<p><b>Effect:</b> Your Unarmed attacks deal one more die of damage, in addition to Martial Arts I and II.</p>"],
      [MARTIAL_ARTS_SPECIAL, ""],
    ],
    source: "rulings.md, Attacks: no dodge bonus, one die per feat",
  },
  "Triple Crit": {
    replace: [
      ["<p>Choose one type of Weapon", "<p>You deal more damage on a Critical Hit with the weapons of one group.</p>"],
      ["<p><b>Effect:</b> Choose one Weapon with which", "<p><b>Effect:</b> Choose one weapon group with which you are proficient. When you score a Critical Hit with a weapon from that group, you deal triple damage. Unarmed attacks are Simple Weapons.</p>"],
      ["<p><b>Special:</b> You can gain this Feat multiple times.", "<p><b>Special:</b> You can gain this Feat multiple times. The effects do not stack. Each time you take this Feat, it applies to a different weapon group.</p>"],
    ],
    source: "rulings.md, Attacks: one weapon is one weapon group",
  },
};

/** Repeatable by the house rules though the fork does not mark it. */
const HOUSE_REPEATABLE: Record<string, string> = {
  "Toughness": 'episode-vii, Feats: "You can take Toughness more than once."',
};

/** A choice feat's standing bonus, on the chosen group or skill; the fork marks the choice "#payload#". */
const choiceBonus = (selector: string, amount: number, bonusType: string, source: string): Mapper => exact("#payload#", (_v, ctx) => {
  ctx.changes.push(bonus(selector, amount, bonusType));
  ctx.drop(`${source} (mapped)`);
});
const ACTION = "an attack or action option, applied by the card that uses it";

export const FEAT_KEYS: Record<string, Mapper> = {
  reflexDefenseBonus: flatOrSwap("defense.reflex"),
  fortitudeDefenseBonus: flatOrSwap("defense.fortitude"),
  willDefenseBonus: flatOrSwap("defense.will"),
  damageThresholdBonus: flatOrSwap("dt"),
  bonusDodgeReflexDefense: dropped("Martial Arts gives no dodge bonus (rulings.md, Attacks)"),
  bonusUnarmedDamageDieCount: (value, ctx) => {
    const n = number(value);
    if (n === null) return ctx.fail(`bonusUnarmedDamageDieCount ${JSON.stringify(value)}`);
    ctx.changes.push(dice("damage.unarmed", n));
  },
  // Toughness: 5 once however many times it is taken (typed, so copies do not stack), 1 per level
  // per copy, and +1 to healing received (episode-vii, Feats).
  hitPointFlatBonus: exact(5, (_v, ctx) => ctx.changes.push(bonus("hp.max", 5, "toughness"))),
  hitPointEq: exact("@charLevel", (_v, ctx) => ctx.changes.push(bonus("hp.max", "@level"))),
  healingReceivedBonus: exact(1, (_v, ctx) => ctx.changes.push(bonus("healing.received", 1))),
  bonusSecondWind: exact("1", (_v, ctx) => ctx.changes.push(bonus("secondWind", 1))),
  capacitySlotMultiplier: exact(2, (_v, ctx) => ctx.changes.push(grant("flag", "extendedCapacity"))),
  takeMultipleTimes: (value, ctx) => {
    if (value === true || value === "true") ctx.repeatable = true;
    else ctx.fail(`takeMultipleTimes ${JSON.stringify(value)}`);
  },
  // The fork's own homebrew marker; isFanContent excludes these by category before mapping.
  isHomebrew: (_v, ctx) => ctx.fail("isHomebrew on a feat that is not excluded"),
  // Amounts from each feat's text: Weapon Focus and Greater Weapon Focus "+1 bonus on ... attack
  // rolls", Weapon Specialization and Greater Weapon Specialization "+2 bonus on damage rolls",
  // Skill Focus "+5 competence bonus on all Skill Checks made with that Skill". The group or skill is
  // the item's choice, filled in when the effect applies (src/effects/selectors.ts).
  weaponFocus: choiceBonus("attack.group.{choice}", 1, "", "Weapon Focus +1"),
  greaterWeaponFocus: choiceBonus("attack.group.{choice}", 1, "", "Greater Weapon Focus +1"),
  weaponSpecialization: choiceBonus("damage.group.{choice}", 2, "", "Weapon Specialization +2"),
  greaterWeaponSpecialization: choiceBonus("damage.group.{choice}", 2, "", "Greater Weapon Specialization +2"),
  skillFocus: choiceBonus("skill.{choice}", 5, "competence", "Skill Focus +5 competence"),
  weaponProficiency: dropped("Weapon Proficiency: its chosen group is read by the choice lists and the prerequisite check, not a bonus"),
  trainedSkills: dropped("Skill Training: the skill is the player's choice, made on the sheet"),
  armorProficiency: dropped("nothing reads armor proficiency yet"),
  skillReRoll: dropped("rerolls are text until the roll dialog applies them"),
  skillSubstitutionAlways: skillSwap,
  skillAttribute: dropped("Force of Personality swaps Will Defense, not Use the Force (rulings.md)"),
  applyBonusTo: dropped("redirects an armor Fortitude bonus; the house armor table gives none (episode-vii, Equipment)"),
  tempForcePoint: dropped("a per-use effect, applied by the card that uses it"),
  implantTraining: dropped("implants are not modelled yet"),
  forceSensitivity: dropped("Force Sensitivity's access and Force Points come from the rules (HOUSE_CHANGES, rulings.md)"),
  bonusTalentTree: dropped("tree access comes from rulings.md, not pack data"),
  forceTraining: dropped("Force power slots are counted by the sheet (Mockup 3)"),
  provides: dropped("Force power and regimen slots are counted by the sheet (Mockup 3)"),
  dualWeaponModifier: dropped(ACTION),
  relentlessAttack: dropped(ACTION),
  autofireAssault: dropped(ACTION),
  autofireSweep: dropped(ACTION),
  criticalStrike: dropped(ACTION),
  doubleAttack: dropped(ACTION),
  tripleAttack: dropped(ACTION),
  savageAttack: dropped(ACTION),
  halt: dropped(ACTION),
  returnFire: dropped(ACTION),
};

/** Prerequisites the house rules or the feat's printed entry change. */
const HOUSE_PREREQUISITES: Record<string, { apply: (p: Prerequisite | null) => Prerequisite | null; source: string }> = {
  "Force Sensitivity": {
    apply: () => null,
    source: 'episode-vii, Feats: "Ignore the prerequisite for Force Sensitivity. Anyone can take it, including non-force sensitives and Droids."',
  },
  // Tumble Defense, whose table and entry disagree the same way, follows its entry too.
  "Rapport": { apply: () => null, source: "The Force Unleashed Campaign Guide, page 34: the entry has no prerequisite, only the table on page 32 does" },
  // Text only: the check against level 10 is the sheet's, and the justification is the GM's.
  "Skill Focus": {
    apply: (p) => ({ ...(p ?? {}), text: `${p?.text ?? ""}; for Use the Force, also level 10 and a justification`.replace(/^; /, "") }),
    source: 'episode-vii, Jedi: "Skill Focus for Use the Force requires level 10 and a justification."',
  },
};

/** Documents in the fork's feats pack that are not feats. */
const NOT_FEATS: Record<string, string> = {
  "Bonus Feats by Class": "a wiki category page, not a feat; the house rules drop per-class feat lists",
};

function houseFeat(entry: (typeof HOUSE_FEATS)[number], report: Report): OutputDoc {
  const seed = `${PACK}:${slugify(entry.name)}`;
  const id = idFor(seed);
  report.note("house feats", `${entry.name}: ${entry.source}`);
  const item: OutputDoc = {
    _id: id, _key: `!items!${id}`, name: entry.name, type: "feat", img: pictureFor("feat", entry.name), effects: [], folder: null, sort: 0,
    system: { description: entry.description, prerequisite: { text: "", nodes: null }, repeatable: false, choice: "", choiceList: "", action: actionCost(entry.name, entry.description) },
    flags: { holocron: { sourceBook: "" } },
  };
  attachEffect(item, seed, entry.changes);
  return item;
}

export function convertFeats(report: Report): OutputDoc[] {
  const out: OutputDoc[] = [];
  for (const doc of readPack(PACK)) {
    if (isFanContent(doc)) {
      report.exclude(PACK, doc, "Homebrew Content or a fan creator's tag (rulings.md, Content)");
      continue;
    }
    const removed = REMOVED_ITEMS.get(doc.name);
    if (removed) {
      report.exclude(PACK, doc, `removed (${removed})`);
      continue;
    }
    const notFeat = NOT_FEATS[doc.name];
    if (notFeat) {
      report.exclude(PACK, doc, notFeat);
      continue;
    }
    // possibleProviders and categories list class bonus-feat lists, which the house rules drop
    // ("There is no longer a list of feats per class", episode-vii, Feats); choices describes the
    // fork's choice dialog, which the sheet replaces.
    checkKeys(PACK, doc, { mapped: ["description", "changes", "categories", "possibleProviders", "choices", "prerequisite", "source"], constant: { cost: "0" } }, report);
    const ctx: Context = {
      name: doc.name, changes: [], repeatable: false, maxTimes: 0,
      drop: (reason) => report.note(`dropped: ${reason}`, doc.name),
      fail: (message) => report.problem(PACK, doc, message),
    };
    runChanges(doc, FEAT_KEYS, ctx);
    const house = HOUSE_CHANGES[doc.name];
    if (house) {
      ctx.changes.push(...house.changes);
      report.note("house changes", `${doc.name}: ${house.source}`);
    }
    if (HOUSE_REPEATABLE[doc.name]) ctx.repeatable = true;

    const cleaned = cleanDescription(String(doc.system["description"] ?? ""));
    report.sections(PACK, doc, cleaned);
    let { html } = cleaned;
    const { sourceBook } = cleaned;
    const houseText = HOUSE_TEXT[doc.name];
    if (houseText) {
      const rewritten = rewriteParagraphs(html, houseText.replace);
      for (const prefix of rewritten.missing) report.problem(PACK, doc, `house text: no paragraph starts ${JSON.stringify(prefix.slice(0, 60))}`);
      html = rewritten.html;
      report.note("house text", `${doc.name}: ${houseText.source}`);
    }
    let prerequisite = (doc.system["prerequisite"] ?? null) as Prerequisite | null;
    const housePrerequisite = HOUSE_PREREQUISITES[doc.name];
    if (housePrerequisite) {
      prerequisite = housePrerequisite.apply(prerequisite);
      report.note("house prerequisites", `${doc.name}: ${housePrerequisite.source}`);
    }
    const seed = `${PACK}:${slugify(doc.name)}`;
    const item = itemDoc(seed, doc.name, "feat", {
      description: html,
      prerequisite: { text: prerequisite?.text ?? "", nodes: prerequisite && Object.keys(prerequisite).length ? prerequisite : null },
      repeatable: ctx.repeatable || SAYS_REPEATABLE.test(html),
      choice: "",
      choiceList: choiceListOf(doc, report, PACK),
      action: actionCost(doc.name, html),
    }, doc, { sourceBook: String(doc.system["source"] ?? "") || sourceBook });
    attachEffect(item, seed, ctx.changes);
    out.push(item);
  }
  for (const entry of HOUSE_FEATS) {
    if (out.some((f) => f.name === entry.name)) report.problems.push({ pack: PACK, name: entry.name, message: "house feat also converted from the fork" });
    out.push(houseFeat(entry, report));
  }
  return out;
}
