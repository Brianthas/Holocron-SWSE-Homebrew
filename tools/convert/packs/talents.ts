// Talents. Each sits in a tree folder, and its system.talentTree repeats the folder's name (all
// 1398, survey 2026-11-01). The fork stores mechanics as changes on the item: 45 keys. Each key
// below is mapped to a Holocron change, read into a field, or dropped with its reason; any other
// key fails the run. Tree access does not come from pack data (Holocron CLAUDE.md), so categories,
// possibleProviders and bonusTalentTree are dropped; the trees each class reaches are rulings.

import { CLASS_ABILITY_TREES } from "../../../src/config/talents.ts";
import { SKILLS } from "../../../src/config/skills.ts";
import { WEAPON_GROUPS } from "../../../src/config/weapons.ts";
import { actionCost } from "../action-cost.ts";
import {
  attachEffect, bonus, choiceListOf, dice, dropped, exact, flatOrSwap, grant, isFanContent, number, runChanges, shortDescriptionCarry, skillSwap, swap,
  SAYS_REPEATABLE, withoutRemoved, type ChangeOut, type Context, type Mapper, type Prerequisite,
} from "../lib/changes.ts";
import { cleanDescription } from "../lib/html.ts";
import { idFor, slugify } from "../lib/ids.ts";
import { checkKeys, itemDoc, readPack, type OutputDoc, type Report, type SourceDoc } from "../lib/pack.ts";
import { pictureFor } from "../lib/pictures.ts";
import { REMOVED_ITEMS, removedItem } from "../rules.ts";
import { CLASS_ABILITIES } from "./class-abilities.ts";
import { PRINTED_LIMITS, PRINTED_PREREQUISITES, printedPrerequisite } from "./talent-prerequisites.ts";

const PACK = "talents";

/** "Lightsaber Combat Talent Tree" to "Lightsaber Combat". */
export const treeName = (folderName: string): string => folderName.replace(/ Talent Tree$/, "");

/**
 * The name without a tree suffix the wiki adds where names repeat across trees: "Charm Beast
 * (Beastwarden Talent Tree)" is Charm Beast in the Beastwarden tree. Only the talent's own tree is
 * stripped, so "Weapon Specialization (Lightsabers)" keeps its bracket.
 */
export const plainName = (name: string, folderName: string): string => name.replace(` (${folderName})`, "");

const GROUP_BY_LABEL = new Map(Object.entries(WEAPON_GROUPS).map(([key, label]) => [label as string, key]));
/**
 * A talent naming a weapon group ("Lightsabers") gets the bonus on that group; "#payload#" is a
 * choice, and gets it on the chosen group, filled in when the effect applies (src/effects/selectors.ts).
 */
const groupBonus = (selector: "attack" | "damage", amount: number, source: string): Mapper => (value, ctx) => {
  if (value === "#payload#") {
    ctx.changes.push(bonus(`${selector}.group.{choice}`, amount));
    return ctx.drop(`${source} on the chosen group (mapped)`);
  }
  const group = GROUP_BY_LABEL.get(String(value));
  if (!group) return ctx.fail(`no weapon group ${JSON.stringify(value)}`);
  ctx.changes.push(bonus(`${selector}.group.${group}`, amount));
  ctx.drop(`${source} (mapped)`);
};

const STR_SKILLS = Object.entries(SKILLS).filter(([, s]) => s.ability === "str").map(([key]) => key);

/** Changes the house rules or a talent's own text give it that the fork's data does not. */
export const HOUSE_CHANGES: Record<string, { changes: ChangeOut[]; source: string }> = {
  "Teräs Käsi Basics": {
    changes: [dice("damage.unarmed", 1)],
    source: 'its text: "You deal an additional die of damage with your Unarmed attacks."',
  },
  "Ataru": {
    changes: [grant("flag", "ataru")],
    source: 'its text: "When you wield a Lightsaber two-handed, you may apply double your Dexterity bonus (instead of double your Strength bonus) to the damage."',
  },
  "Intuit Danger": {
    changes: [swap("swap.defense.reflex", "wis")],
    source: 'its text: "You may substitute your Wisdom modifier for your Dexterity modifier when determining your Reflex Defense."',
  },
  "Interrogator": {
    changes: [swap("swap.skill.persuasion", "treatInjury", "to change an adjacent creature's Attitude, or to Intimidate it")],
    source: 'its text: "You can use your Treat Injury modifier on a Persuasion check made to change a creature\'s Attitude, or to Intimidate. You must be adjacent to your target"',
  },
  "Swindle": {
    changes: [swap("swap.skill.stealth", "deception", "to Pick Pocket")],
    source: 'its text: "You can substitute Deception checks for Stealth checks made to Pick Pocket."',
  },
  "Trace": {
    changes: [swap("swap.skill.gatherInformation", "useComputer", "with access to a computer network")],
    source: 'its text: "You can substitute your Use Computer Skill for any Gather Information check as long as you have access to a computer network."',
  },
  "Virus": {
    changes: [swap("swap.skill.mechanics", "useComputer", "to disable a computerized device")],
    source: 'its text: "You can substitute a Use Computer check for a Mechanics check when disabling a computerized device."',
  },
  "Hyperspace Savant": {
    changes: [swap("swap.skill.useComputer", "pilot", "to Astrogate, or Use Sensors while you pilot")],
    source: 'its text: "You can substitute your Pilot skill for the Use Computer check made to Astrogate, or Use Sensors while you are the Pilot of a Vehicle."',
  },
  "Instinctive Navigation": {
    changes: [swap("swap.skill.useComputer", "useTheForce", "to Astrogate, or Use Sensors while you pilot")],
    source: 'its text: "You can substitute your Use the Force skill for any Use Computer check made to Astrogate or Use Sensors while you are the Pilot of a Vehicle."',
  },
  "Opportunity Fire": {
    changes: [bonus("attack.opportunity.group.rifles", 2)],
    source: 'its text: "You gain a +2 bonus on Attacks of Opportunity made with Rifles."',
  },
  "Advantageous Strike": {
    changes: [bonus("attack.opportunity.melee", 5)],
    source: 'its text: "You gain a +5 bonus on Attacks of Opportunity with melee weapons you are proficient with." (proficiency is not checked: no attack reads it yet)',
  },
  "Murderous Arts": {
    changes: [dice("damage.all", 1)],
    source: 'episode-vii, New Prestige Classes: "Murderous Arts, which has no prerequisites, has the effect of +1 die, unless you have Mark in which case it is +2 dice." (the die for Mark is in attack-bonuses.ts)',
  },
};

const CHOICE = "choice talent: its option is used by the action that takes it, not a standing bonus";
const CARD = "applied by the card or dialog that uses it";
const CONDITIONAL = "conditional: applies only in a situation the sheet cannot see";

export const TALENT_KEYS: Record<string, Mapper> = {
  takeMultipleTimes: (value, ctx) => {
    const n = number(value);
    if (value === true || value === "true") ctx.repeatable = true;
    else if (n !== null && n > 1) { ctx.repeatable = true; ctx.maxTimes = n; }
    else ctx.fail(`takeMultipleTimes ${JSON.stringify(value)}`);
  },
  takeMultipleTimesMax: (value, ctx) => {
    const n = number(value);
    if (n === null || n < 2) return ctx.fail(`takeMultipleTimesMax ${JSON.stringify(value)}`);
    ctx.maxTimes = n;
  },
  // Force of Will: "You gain a +2 insight bonus to your Will Defense"; the ally half is a table call.
  willDefenseBonus: (value, ctx) => flatOrSwap("defense.will", ctx.name === "Force of Will" ? "insight" : "")(value, ctx),
  reflexDefenseBonus: flatOrSwap("defense.reflex"),
  fortitudeDefenseBonus: flatOrSwap("defense.fortitude"),
  // Amounts from the talents' own text: Greater Weapon Focus "+1 bonus on melee attack rolls",
  // Weapon Specialization and Greater Weapon Specialization "+2 bonus on melee damage rolls".
  greaterWeaponFocus: groupBonus("attack", 1, "Greater Weapon Focus +1"),
  weaponSpecialization: groupBonus("damage", 2, "Weapon Specialization +2"),
  greaterWeaponSpecialization: groupBonus("damage", 2, "Greater Weapon Specialization +2"),
  // Tough as Nails: "You can catch a Second Wind one extra time per day."
  bonusSecondWind: exact("1", (_v, ctx) => ctx.changes.push(bonus("secondWind", 1))),
  // Cargo Hauler: "+5 bonus on Strength-based Skill Checks" and "double your Carrying Capacity".
  skillBonus: exact("str:5", (_v, ctx) => { for (const skill of STR_SKILLS) ctx.changes.push(bonus(`skill.${skill}`, 5)); }),
  carryCapacityMultiplier: exact("2", (_v, ctx) => ctx.changes.push(grant("flag", "extendedCapacity"))),
  skillReRoll: dropped("rerolls are text until the roll dialog applies them"),
  skillSubstitution: skillSwap,
  skillSubstitutionAlways: skillSwap,
  action: dropped("a summary of the description; the cost is read off the text (action-cost.ts)"),
  note: dropped("a summary of the description"),
  // Usually a flattened copy of the description; shortDescriptionCarry checks it below.
  shortDescription: () => undefined,
  actsAs: dropped("names the same talent in another tree; decided with the shared names"),
  rollable: dropped(`Dueling Stance's checks are ${CARD}`),
  createFollower: dropped("followers are not modelled yet"),
  followerProvides: dropped("followers are not modelled yet"),
  followerCreationProvides: dropped("followers are not modelled yet"),
  armoredDefense: dropped("worn armor replaces the DEX term of Reflex, so there is no armor bonus to apply (episode-vii, Equipment)"),
  improvedArmoredDefense: dropped("worn armor replaces the DEX term of Reflex, so there is no armor bonus to apply (episode-vii, Equipment)"),
  lightsaberDefense: dropped(`Lightsaber Defense is a Swift Action bonus, ${CARD}`),
  lightsabersDamageStat: dropped("an attack ability choice, made per attack on the sheet"),
  lightsaberAtaru: dropped("an attack ability choice, made per attack on the sheet"),
  lightsaberNobleFencing: dropped("an attack ability choice, made per attack on the sheet"),
  telekineticProdigy: dropped(`a Force power option, ${CARD}`),
  redirectedShotBonus: dropped(`a Redirection Stance option, ${CARD}`),
  dualWieldPenaltyReduction: dropped(`an attack option, ${CARD}`),
  sneakAttack: dropped(CONDITIONAL),
  sentinelStrike: dropped(CONDITIONAL),
  spacehound: dropped("gravity and starship weapons are not modelled"),
  devastatingAttack: dropped(CHOICE),
  disarmingAttack: dropped(CHOICE),
  exceptionalSkill: dropped(CHOICE),
  greaterDevastatingAttack: dropped(CHOICE),
  greaterPenetratingAttack: dropped(CHOICE),
  penetratingAttack: dropped(CHOICE),
};

/**
 * Talents the rules allow, or keep and mark, that the fork does not have, written from the ruling's or the printed text. Who
 * may take one is the class's access (rulings.md, Talent trees), not the item's.
 */
export const HOUSE_TALENTS: { name: string; tree: string; cls?: string; description: string; prerequisite: { text: string; nodes: Prerequisite | null }; sourceBook: string; source: string }[] = [
  {
    name: "Telekinetic Vigilance",
    tree: "Zeison Sha",
    description: "<p><b>Prerequisite:</b> Intercept</p><p>You can return the Intercept Force Power to your Force Power Suite as a Swift Action, without spending a Force Point.</p>",
    prerequisite: { text: "Intercept", nodes: { text: "Intercept", requirement: "Intercept", type: "FORCE POWER" } },
    sourceBook: "Star Wars Saga Edition Jedi Academy Training Manual",
    source: "rulings.md, Talent trees: Zeison Sha (Bryan, from tovec, 2026-11-01)",
  },
  {
    name: "Force Cloak",
    tree: "Jensaarai Defender",
    description: "<p>As a Swift Action, you can surround yourself with an invisible bubble of Force power that shields you and anything you're carrying from electronic surveillance. The bubble also blocks all electronic sensors and communications. The Force Cloak lasts for as long as you concentrate (a Standard Action) or until the start of your next turn.</p>",
    prerequisite: { text: "a member of The Jensaarai", nodes: { text: "a member of The Jensaarai", requirement: "The Jensaarai", type: "TRADITION" } },
    sourceBook: "Star Wars Saga Edition Core Rulebook",
    source: "Core Rulebook, page 107; rulings.md, The Force: kept, and marked as doing nothing (Bryan, 2027-01-01)",
  },
  ...CLASS_ABILITIES.map(({ cls, name, book, page, text }) => ({
    name, tree: CLASS_ABILITY_TREES[cls], cls, description: text.map((t) => `<p>${t}</p>`).join(""),
    prerequisite: { text: "", nodes: null }, sourceBook: book, source: `episode-vii, New Prestige Classes; ${book}, page ${page}`,
  })),
];

function houseTalent(entry: (typeof HOUSE_TALENTS)[number], report: Report): OutputDoc {
  const seed = `${PACK}:${slugify(entry.tree)}:${slugify(entry.name)}`;
  const id = idFor(seed);
  const img = entry.cls ? pictureFor("class", entry.cls) : pictureFor("talent", entry.name, entry.tree);
  report.note("house talents", `${entry.tree}/${entry.name}: ${entry.source}`);
  return {
    _id: id, _key: `!items!${id}`, name: entry.name, type: "talent", img, effects: [], folder: null, sort: 0,
    system: { description: entry.description, tree: entry.tree, prerequisite: entry.prerequisite, repeatable: false, maxTimes: 0, choice: "", choiceList: "", action: actionCost(entry.name, entry.description) },
    flags: { holocron: { sourceBook: entry.sourceBook } },
  };
}

/** Prerequisites whose tree in the fork leaves out part of the printed text, or whose text says less than its tree. */
const PREREQUISITE_TREES: Record<string, { apply: (p: Prerequisite) => Prerequisite; reason: string }> = {
  "Dull the Pain": {
    apply: () => ({ text: "Medical Droid", requirement: "Medical Droid", type: "TALENT" }),
    reason: 'The Force Unleashed, page 102: "Prerequisite: Medical Droid.", the talent in the same tree; the fork had a species. Medical Analyzer and Triage Scan keep theirs: "medical droid" there is the kind of droid (Scavenger\'s Guide to Droids)',
  },
  "SpyNet Agent": {
    apply: (p) => ({
      ...p, count: 1,
      children: [{ text: "Bothan species", requirement: "Bothan", type: "SPECIES" }, { ...p, text: "two Talents from the Infiltration Talent Tree" }],
    }),
    reason: 'the text is "Bothan, or two Talents from the Infiltration Talent Tree"; the tree had only the talents',
  },
  "Weapon Specialization": {
    apply: (p) => ({ ...p, text: "Weapon Focus (#payload#)" }),
    reason: 'episode-vii, Feats: "Weapon Specialization is considered a Feat or Talent, requiring Weapon Focus as prerequisite."; the text still offered one Exotic Weapon',
  },
};

/** Effects the fork embeds on a talent, each read and dropped by name. */
const EMBEDDED_EFFECTS: Record<string, string> = {
  "Spacehound": "Low Gravity, a disabled status effect; gravity is not modelled",
};

/**
 * The fork's tree groups ("Jedi Talent Trees", "Force Tradition Talent Trees"): each group, and the
 * trees whose non-fan talents list it in categories or possibleProviders. Classes provide groups.
 */
export function talentTreeGroups(): Map<string, Set<string>> {
  const all = readPack(PACK);
  const folders = new Map(all.filter((d) => String(d["_key"]).startsWith("!folders!")).map((f) => [f._id, f.name]));
  const groups = new Map<string, Set<string>>();
  for (const talent of all.filter((d) => !String(d["_key"]).startsWith("!folders!") && !isFanContent(d))) {
    const tree = treeName(folders.get(talent.folder ?? "") ?? "");
    const tags = [
      ...((talent.system["categories"] ?? []) as { value?: string }[]).map((c) => c.value ?? ""),
      ...((talent.system["possibleProviders"] ?? []) as unknown[]).map(String),
    ];
    for (const tag of tags.filter((t) => / Talent Trees$/.test(t))) (groups.get(tag) ?? groups.set(tag, new Set()).get(tag))?.add(tree);
  }
  return groups;
}

/** Text of the fork's put in the words of rulings.md (Attacks). */
const REWORDED: Record<string, [string, string]> = {
  "Armor Mastery (Armor Specialist Talent Tree)": ["The maximum Dexterity bonus of your Armor improves by +1.", "You gain a +1 bonus to your Reflex Defense while wearing Armor."],
  "Attune Armor": ["In addition, the maximum Dexterity bonus of the attuned armor permanently improves by +1.", "In addition, treat the Strength or Dexterity it uses for your Reflex Defense as 2 higher."],
  "Juggernaut": ["the distance you can move while Running.", "the distance you can move while Running, and you ignore its Armor Check Penalty."],
  "Noble Fencing Style": [
    "<p>This talent now applies to both attack AND damage rolls (not attack-only), and is selected as a per-attack toggle rather than automatic. It works only on a weapon wielded single-handed.</p>",
    "<p>Charisma counts for damage as well as attack. Choose it as the weapon's attack ability. It works only on a weapon held in one hand; with a weapon in each hand it works on both.</p>",
  ],
};

export function convertTalents(report: Report): OutputDoc[] {
  const converted = new Set<string>();
  const all = readPack(PACK);
  const folders = new Map(all.filter((d) => String(d["_key"]).startsWith("!folders!")).map((f) => [f._id, f.name]));
  const out: OutputDoc[] = [];
  for (const doc of all.filter((d) => !String(d["_key"]).startsWith("!folders!"))) {
    const folder = folders.get(doc.folder ?? "");
    if (!folder || doc.system["talentTree"] !== folder) {
      report.problem(PACK, doc, `tree folder ${JSON.stringify(folder)} and talentTree ${JSON.stringify(doc.system["talentTree"])} disagree`);
      continue;
    }
    if (isFanContent(doc)) {
      report.exclude(PACK, doc, `Homebrew Content or a fan creator's tag (rulings.md, Content); tree ${folder}`);
      continue;
    }
    const removed = removedItem(plainName(doc.name, folder), treeName(folder));
    if (removed) {
      report.exclude(PACK, doc, `removed (${removed})`);
      continue;
    }
    converted.add(doc.name);
    const embedded = EMBEDDED_EFFECTS[doc.name];
    const source: SourceDoc = embedded ? { ...doc, effects: [] } : doc;
    if (embedded) report.note(`dropped: ${embedded}`, doc.name);
    // talentTreeUrl is the wiki page; textDescription repeats the description as text (Dueling and
    // Redirection Stance); providedItems are the lightsaber forms' equipped-weapon traits and Stolen
    // Form's choice, all read off the description at the table.
    checkKeys(PACK, source, {
      mapped: ["description", "changes", "categories", "possibleProviders", "choices", "prerequisite", "source", "talentTree", "talentTreeUrl", "bonusTalentTree", "textDescription", "providedItems"],
      constant: { cost: "0" },
    }, report);
    const ctx: Context = {
      name: doc.name, changes: [], repeatable: false, maxTimes: 0,
      drop: (reason) => report.note(`dropped: ${reason}`, doc.name),
      fail: (message) => report.problem(PACK, doc, message),
    };
    runChanges(doc, TALENT_KEYS, ctx);
    const house = HOUSE_CHANGES[doc.name];
    if (house) {
      ctx.changes.push(...house.changes);
      report.note("house changes", `${doc.name}: ${house.source}`);
    }

    const cleaned = cleanDescription(String(doc.system["description"] ?? ""));
    report.sections(PACK, doc, cleaned);
    const reworded = REWORDED[doc.name];
    if (reworded) {
      if (!cleaned.html.includes(reworded[0])) report.problem(PACK, doc, "the text to reword is not there");
      cleaned.html = cleaned.html.replace(reworded[0], () => reworded[1]);
    }
    const name = plainName(doc.name, folder);
    if (name !== doc.name) report.note("shared names", `${name}: ${treeName(folder)}`);
    const tree = treeName(folder);
    let prerequisite = (doc.system["prerequisite"] ?? null) as Prerequisite | null;
    const whole = PREREQUISITE_TREES[doc.name];
    if (whole && prerequisite) {
      prerequisite = whole.apply(prerequisite);
      report.note("prerequisite trees", `${doc.name}: ${whole.reason}`);
    }
    const kept = withoutRemoved(prerequisite, REMOVED_ITEMS);
    if (kept !== prerequisite) report.note("prerequisites without a removed item", `${doc.name}: ${prerequisite?.text} -> ${kept?.text ?? "none"}`);
    prerequisite = kept;
    const place = `${tree}: ${name}`, printed = PRINTED_PREREQUISITES[place], limit = PRINTED_LIMITS[place];
    if (printed) {
      prerequisite = printedPrerequisite(kept, printed);
      report.note("printed prerequisites", `${place}: ${kept?.text || "none"} -> ${prerequisite?.text ?? "none"} (${printed.source})`);
    }
    if (limit) report.note("printed limits", `${place}: ${ctx.maxTimes} -> ${limit.times} (${limit.source})`);
    const seed = `${PACK}:${slugify(tree)}:${slugify(name)}`;
    const item = itemDoc(seed, name, "talent", {
      description: shortDescriptionCarry(doc, report, PACK) + cleaned.html,
      tree,
      prerequisite: { text: prerequisite?.text ?? "", nodes: prerequisite && Object.keys(prerequisite).length ? prerequisite : null },
      repeatable: ctx.repeatable || SAYS_REPEATABLE.test(cleaned.html),
      maxTimes: limit?.times ?? (ctx.maxTimes || (/this Talent up to two times/i.test(cleaned.html) ? 2 : 0)),
      choice: "",
      choiceList: choiceListOf(doc, report, PACK),
      action: actionCost(doc.name, cleaned.html),
    }, doc, { sourceBook: String(doc.system["source"] ?? "") || cleaned.sourceBook });
    attachEffect(item, seed, ctx.changes);
    out.push(item);
  }
  for (const key of [EMBEDDED_EFFECTS, HOUSE_CHANGES, REWORDED, PREREQUISITE_TREES].flatMap(Object.keys)) {
    if (!converted.has(key)) report.problems.push({ pack: PACK, name: key, message: "named in talents.ts, but no converted talent has this name" });
  }
  for (const place of [PRINTED_PREREQUISITES, PRINTED_LIMITS].flatMap(Object.keys)) {
    if (!out.some((t) => `${String(t.system["tree"])}: ${t.name}` === place)) report.problems.push({ pack: PACK, name: place, message: "named in talent-prerequisites.ts, but no converted talent is" });
  }
  for (const entry of HOUSE_TALENTS) {
    if (out.some((t) => t.name === entry.name && t.system["tree"] === entry.tree)) report.problems.push({ pack: PACK, name: entry.name, message: "house talent also converted from the fork" });
    out.push(houseTalent(entry, report));
  }
  return out;
}
