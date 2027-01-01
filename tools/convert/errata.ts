// WotC's official errata that the converted text lacks. The fork's text carries most of the errata
// already; a survey of the 329 entries in the transcription (2026-11-01) found these missing. Each
// entry is applied to its document's text and must match exactly once, or the run fails, so
// an entry the source text has absorbed or reworded is caught instead of skipped. Entries the house
// rules override are not here (rulings.md, General: the house rules supersede the errata). Brutal Attack's
// weapon group is a ruling, not an erratum.

import { PRINTED_TEXT_FIXES, printedText } from "../../src/rules/printed-text.ts";
import { actionCost } from "./action-cost.ts";
import type { OutputDoc, Report } from "./lib/pack.ts";

/**
 * `field` is the text changed: the description by default, a feat's printed prerequisite, or a
 * power's target line (the card prints it, so a corrected target needs this as well as the description).
 */
interface Erratum { pack: string; name: string; find: string; replace: string; source: string; field?: "prerequisite.text" | "target" }

export const ERRATA: Erratum[] = [
  // Not errata: two talents that give up a recovery the house rules do not have. The rest of each stands.
  {
    pack: "talents", name: "Wrath of the Dark Side",
    find: "you can choose not to regain all of your spent Force Powers as normal and instead the targets damaged by the Force Power take",
    replace: "you can choose to have the targets damaged by the Force Power take",
    source: 'episode-vii, Force Power Changes: "You DO NOT regain all expended force powers when you roll a natural 20."',
  },
  {
    pack: "talents", name: "Telepathic Influence",
    find: "instead of regaining all your spent Force Powers, you may instead choose to grant",
    replace: "you may choose to grant",
    source: 'episode-vii, Force Power Changes: "You DO NOT regain all expended force powers when you roll a natural 20."',
  },
  {
    pack: "talents", name: "Fool's Luck",
    // The wiki copy lost the list of benefits; it is the printed list (Core p46), with the errata applied.
    find: "for the rest of the encounter:<br><br>",
    replace: "for the rest of the encounter: a +1 competence bonus on attack rolls, a +5 competence bonus on skill checks, or a +1 competence bonus to all your Defenses.<br><br>",
    source: 'Core p46 and Core errata p46: Change reference to "luck bonus" to "competence bonus"',
  },
  {
    pack: "talents", name: "Fool's Luck",
    find: "grant yourself a luck bonus to your Defenses",
    replace: "grant yourself a competence bonus to your Defenses",
    source: 'Core errata p46: Change reference to "luck bonus" to "competence bonus"',
  },
  // Printed (Core p82): "Strength 13, Weapon Proficiency (heavy weapons), proficient with weapon".
  // The fork already dropped Strength 13 for the errata's -10 penalty but lost "proficient with
  // weapon", the autofire weapon in hand, which the prerequisite tree cannot test; text only.
  {
    pack: "feats", name: "Burst Fire",
    find: "<b>Prerequisite:</b> Proficient with Heavy Weapons",
    replace: "<b>Prerequisite:</b> Proficient with Heavy Weapons, proficient with weapon",
    source: 'Core errata p82: Change the Prerequisites for the feat to "Proficient with heavy weapons, proficient with weapon"',
  },
  {
    pack: "feats", name: "Burst Fire", field: "prerequisite.text",
    find: "Proficient with Heavy Weapons",
    replace: "Proficient with Heavy Weapons, proficient with weapon",
    source: 'Core errata p82: Change the Prerequisites for the feat to "Proficient with heavy weapons, proficient with weapon"',
  },
  {
    pack: "force-powers", name: "Rebuke",
    find: "expending a use of the <i>Rebuke</i> Force Power and using your Use the Force check as its target DC",
    replace: "expending a use of the <i>Rebuke</i> Force Power and using your <i>Rebuke</i> Use the Force check result as its target DC",
    source: "Core errata p100: \"expending a use of the rebuke power and using your rebuke Use the Force check result as its target DC\"",
  },
  // The transcription's words are out of order ("before the start of your next by one of your allies
  // turn that hits"); Bryan, 2026-11-01: "its the next attack against the target that hits".
  {
    pack: "talents", name: "Damaging Deception",
    find: "If successful, the next attack made by one of your allies made before the start of your next turn against that target deals 2 additional dice of damage.",
    replace: "If successful, the next attack made by one of your allies before the start of your next turn that hits your target deals an additional +2 dice of damage.",
    source: "Scum and Villainy errata p31: Damaging Deception (word order repaired, Bryan 2026-11-01)",
  },
  {
    pack: "talents", name: "Brutal Attack",
    find: "exceeding an opponent's Damage Threshold deals +1 die of damage on that attack.",
    // The errata's sentence, without its "(including doubling damage from a critical hit)", which the text already has.
    replace: "exceeding an opponent's Damage Threshold deals +1 die of damage on that attack. You determine damage and compare it to your target's Damage Threshold first, then add the extra die of damage when applicable.",
    source: "Knights of the Old Republic errata p44: Brutal Attack",
  },
  {
    pack: "talents", name: "Brutal Attack",
    find: "Choose a single weapon with which you posses the Weapon Focus feat.",
    replace: "Choose a single weapon group with which you possess the Weapon Focus feat.",
    source: "rulings.md, Attacks: one weapon is one weapon group",
  },
  {
    pack: "talents", name: "Brutal Attack",
    find: "it applies to a different weapon.",
    replace: "it applies to a different weapon group.",
    source: "rulings.md, Attacks: one weapon is one weapon group",
  },
];

/** Applies every erratum to its document; a document missing, or a phrase not found exactly once, is a problem. */
export function applyErrata(packs: Map<string, OutputDoc[]>, report: Report, errata: Erratum[] = ERRATA): void {
  for (const e of errata) {
    const doc = packs.get(e.pack)?.find((d) => d.name === e.name);
    const holder = (e.field === "prerequisite.text" ? doc?.system["prerequisite"] : doc?.system) as Record<string, unknown> | undefined;
    const key = e.field === "prerequisite.text" ? "text" : e.field === "target" ? "target" : "description";
    const text = typeof holder?.[key] === "string" ? holder[key] : "";
    const count = text.split(e.find).length - 1;
    if (!holder || count !== 1) {
      report.problems.push({ pack: e.pack, name: e.name, message: `erratum (${e.source}) matches ${count} times, expected 1` });
      continue;
    }
    holder[key] = text.replace(e.find, () => e.replace);
    report.note("errata applied", `${e.pack}/${e.name}: ${e.source}`);
  }
}

/** Applies the corrections migration 18 shares (src/rules/printed-text.ts); an entry that matches nothing is a problem. A talent's action is read off its text again. */
export function applyPrintedText(packs: Map<string, OutputDoc[]>, report: Report): void {
  for (const [pack, type] of [["force-powers", "forcePower"], ["feats", "feat"], ["talents", "talent"], ["equipment", "equipment"]] as const) {
    const named = new Map(PRINTED_TEXT_FIXES.filter((f) => f.type === type).map((f) => [`${f.tree}: ${f.name}`, f]));
    for (const { name, tree } of named.values()) {
      const doc = packs.get(pack)?.find((d) => d.name === name && (!tree || d.system["tree"] === tree)), unused: { find: string }[] = [];
      if (!doc) { report.problems.push({ pack, name, message: "printed-text.ts: no document of that name" }); continue; }
      Object.assign(doc.system, printedText(type, name, doc.system, unused as never));
      for (const { find } of unused) report.problems.push({ pack, name, message: `printed-text.ts: its text does not say "${find}"` });
      if (type === "talent") doc.system["action"] = actionCost(name, String(doc.system["description"]));
      report.note("printed text", `${pack}/${name}`);
    }
  }
}
