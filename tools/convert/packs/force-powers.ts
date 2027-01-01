// Force powers. The fork stores a power's fields as Active Effect changes on the item (survey,
// 2026-10-17): action, target, rollType, tag (descriptors), check ("DC:text", one per band),
// cumulative, takeMultipleTimes, shortDescription, and on one power each healing and
// lightsaberKineticCombat. Every change key is mapped, checked, or dropped with its reason here; any
// other key or value fails the run.

import { FORCE_DESCRIPTORS, type ForceDescriptorKey } from "../../../src/config/force.ts";
import { RENAMED_POWERS } from "../../../src/rules/printed-text.ts";
import { shortDescriptionCarry } from "../lib/changes.ts";
import { cleanDescription, rewriteParagraphs } from "../lib/html.ts";
import { idFor, slugify } from "../lib/ids.ts";
import { checkKeys, itemDoc, readPack, type OutputDoc, type Report, type SourceDoc } from "../lib/pack.ts";
import { pictureFor } from "../lib/pictures.ts";
import { REMOVED_POWERS } from "../rules.ts";

const PACK = "force-powers";
const DESCRIPTOR_BY_LABEL = new Map(Object.entries(FORCE_DESCRIPTORS).map(([key, label]) => [label as string, key as ForceDescriptorKey]));
/** Categories that name no descriptor: the pack itself, and Move Object's "Optional Rules". */
const PLAIN_CATEGORIES = new Set(["Force Powers", "Optional Rules"]);

interface Change { key: string; value: unknown }
export interface Band { dc: number; text: string }

const changesOf = (doc: SourceDoc): Change[] => {
  const raw = doc.system["changes"];
  return (Array.isArray(raw) ? raw : Object.values((raw ?? {}) as object)) as Change[];
};

/**
 * The house maintain DC (episode-vii, Force Power Changes: "In order to maintain a power, you must
 * succeed on a DC 10 + damage taken (after DR and SR)", which "Applies to concentration effects,
 * such as Force Grip or Move Object"). The printed text, errata included, says DC 15.
 */
const PRINTED_MAINTAIN = "(DC = 15 + damage taken)";
const HOUSE_MAINTAIN = "(DC = 10 + damage taken, after DR and SR)";

/** Paragraphs the house rules rewrite, on powers and techniques: each names one by how it starts, and "" removes it. */
const HOUSE_TEXT: Record<string, { replace: [string, string][]; source: string }> = {
  "Kinetic Combat": {
    replace: [
      ["<p>Replaces the RAW telekinetic-weapon effect.", ""],
      ["<p>The attack uses your Base Attack Bonus", "<p>The attack uses your Base Attack Bonus modified by your Use the Force ability modifier as the attack bonus for the attack roll. A successful attack deals normal melee damage, adding one-half your Heroic Level to damage as normal, but substituting your Use the Force ability modifier in place of your Strength modifier as the bonus toward damage.</p>"],
      ["<p><b>Special:</b> You can spend a Force Point", "<p><b>Special:</b> When you activate this power, you can spend a Force Point to gain a +1 bonus on all attack rolls made with it until it ends.</p>"],
    ],
    source: "rulings.md, The Force: Kinetic Combat",
  },
  "Improved Kinetic Combat": {
    replace: [["<p>You can wield up to three Weapons", "<p>You can wield up to three Weapons simultaneously using the <i>Kinetic Combat</i> Force Power. Each Standard Action moves all of them and makes one attack with each.</p>"]],
    source: "rulings.md, The Force: Kinetic Combat",
  },
};

/** A power's or technique's text with its house paragraphs. A paragraph that is not there fails the run. */
export function houseText(pack: string, doc: SourceDoc, html: string, report: Report): string {
  const house = HOUSE_TEXT[doc.name];
  if (!house) return html;
  const rewritten = rewriteParagraphs(html, house.replace);
  for (const prefix of rewritten.missing) report.problem(pack, doc, `house text: no paragraph starts ${JSON.stringify(prefix.slice(0, 60))}`);
  report.note("house text", `${doc.name}: ${house.source}`);
  return rewritten.html;
}

/** "15:The target heals..." to { dc: 15, text: "The target heals..." }; null when it is not that shape. */
export function parseBand(value: unknown): Band | null {
  const match = /^(\d+):([\s\S]*)$/.exec(String(value));
  return match ? { dc: Number(match[1]), text: (match[2] ?? "").trim() } : null;
}

/** The Force Unleashed's Force Storm (page 86), which the fork does not have: it has the Jedi Academy one (Bryan, 2026-12-31: "Both"). */
function forceStorm(): OutputDoc {
  const name = "Force Storm (Force Unleashed)", id = idFor(`${PACK}:${slugify(name)}`);
  const bands: Band[] = [[20, 2], [25, 4], [30, 6], [35, 8]].map(([dc = 0, rounds]) => ({
    dc, text: `You create a vortex of debris and Dark Side energy around yourself that deals 2d6 points of damage to all adjacent targets at the end of your turn, for ${rounds} rounds.`,
  }));
  const description = [
    "<p>You use The Force to create a swirling whirlwind of Dark Side energy around yourself.</p><p><b>[<i>Dark Side, Telekinetic</i>]</b></p>",
    "<p><b>Time:</b> Standard Action</p><p><b>Targets:</b> Self</p><p><b>Make a Use the Force check.</b> The result of the check determines the duration of the effect, if any:</p>",
    `<table><tbody><tr><th>DC</th><th>EFFECT</th></tr>${bands.map((b) => `<tr><td>${b.dc}</td><td>${b.text}</td></tr>`).join("")}</tbody></table>`,
    "<p><b>Special:</b> You can spend a Force Point to deal an extra 2d6 points of damage with <i>Force Storm</i>.</p>",
  ].join("");
  return {
    _id: id, _key: `!items!${id}`, name, type: "forcePower", img: pictureFor("forcePower", "Force Storm"), effects: [], folder: null, sort: 0,
    system: { description, descriptors: ["darkSide", "telekinetic"], action: "Standard Action", target: "Self", skill: "useTheForce", bands, copies: 1, ready: 1 },
    flags: { holocron: { sourceBook: "Star Wars Saga Edition Force Unleashed Campaign Guide" } },
  };
}

export function convertForcePowers(report: Report): OutputDoc[] {
  const out: OutputDoc[] = [];
  for (const doc of readPack(PACK)) {
    const removed = REMOVED_POWERS.get(doc.name);
    if (removed) {
      report.exclude(PACK, doc, `removed (${removed})`);
      continue;
    }
    checkKeys(PACK, doc, { mapped: ["description", "changes", "categories"], constant: { cost: "0" } }, report);
    const fail = (message: string) => report.problem(PACK, doc, message);

    let action = "";
    let target = "";
    const descriptors: ForceDescriptorKey[] = [];
    const bands: Band[] = [];
    const healingDcs: number[] = [];
    for (const change of changesOf(doc)) {
      const { key, value } = change;
      switch (key) {
        case "action": action = String(value).trim(); break;
        case "target": target = String(value).trim(); break;
        // A check gives the highest band it reaches, on every power (Bryan, 2026-12-21; rulings.md, The Force).
        case "cumulative": report.note("dropped cumulative", doc.name); break;
        case "tag": {
          const descriptor = DESCRIPTOR_BY_LABEL.get(String(value));
          if (descriptor) descriptors.push(descriptor);
          else fail(`unknown tag ${JSON.stringify(value)}`);
          break;
        }
        case "check": {
          const band = parseBand(value);
          if (band) bands.push(band);
          else fail(`check is not "DC:text": ${JSON.stringify(value).slice(0, 80)}`);
          break;
        }
        // Every power rolls Use the Force; the model's default.
        case "rollType": if (value !== "Use the Force") fail(`rollType ${JSON.stringify(value)}`); break;
        // Any power can be known more than once: copies.
        case "takeMultipleTimes": if (value !== "true") fail(`takeMultipleTimes ${JSON.stringify(value)}`); break;
        // Usually a flattened copy of the description; shortDescriptionCarry checks it below.
        case "shortDescription": break;
        // Vital Transfer's healing amounts; its check bands state the same amounts (checked below).
        case "healing": {
          const band = parseBand(value);
          if (band) healingDcs.push(band.dc);
          else fail(`healing is not "DC:formula": ${JSON.stringify(value)}`);
          break;
        }
        // A switch the fork's own code reads for Kinetic Combat; nothing here uses it.
        case "lightsaberKineticCombat": report.note("dropped lightsaberKineticCombat", doc.name); break;
        default: fail(`unmapped change ${key}: ${JSON.stringify(value).slice(0, 80)}`);
      }
    }
    for (const dc of healingDcs) if (!bands.some((b) => b.dc === dc)) fail(`healing at DC ${dc} has no check band`);

    // Categories repeat the tags as "<tag> Force Powers"; one that does not is reported.
    for (const { value } of (doc.system["categories"] ?? []) as { value: string }[]) {
      if (PLAIN_CATEGORIES.has(value)) continue;
      const descriptor = DESCRIPTOR_BY_LABEL.get(value.replace(/ Force Powers$/, ""));
      if (!descriptor || !descriptors.includes(descriptor)) fail(`category ${JSON.stringify(value)} is not one of its tags`);
    }

    const cleaned = cleanDescription(String(doc.system["description"] ?? ""));
    report.sections(PACK, doc, cleaned);
    const { sourceBook } = cleaned;
    const printed = shortDescriptionCarry(doc, report, PACK) + cleaned.html;
    const maintained = printed.replaceAll(PRINTED_MAINTAIN, HOUSE_MAINTAIN);
    for (const band of bands) band.text = band.text.replaceAll(PRINTED_MAINTAIN, HOUSE_MAINTAIN);
    if (maintained !== printed) report.note("house maintain DC (episode-vii, Force Power Changes: DC 10 + damage taken)", doc.name);
    const html = houseText(PACK, doc, maintained, report);
    if (/15 \+ damage taken/.test(html) || bands.some((b) => /15 \+ damage taken/.test(b.text))) fail("a DC 15 maintain check the house replacement did not match");
    if (!bands.length && /\bDC\s*\d+/.test(html)) report.note("powers with a DC in the text but no bands", doc.name);
    // The fork left Kinetic Combat's action and target out of its changes; its text has both lines.
    const line = (label: string) => new RegExp(`<p><b>${label}:</b>\\s*(.*?)\\s*</p>`).exec(html)?.[1] ?? "";
    action ||= line("Time");
    target ||= line("Targets");
    if (!action || !target) fail("no action or target in its changes or its text");
    bands.sort((a, b) => a.dc - b.dc);
    // A renamed power keeps its id, which copies link to, and its picture: both go by the fork's name.
    const item = itemDoc(`${PACK}:${slugify(doc.name)}`, doc.name, "forcePower",
      { description: html, descriptors: [...new Set(descriptors)].sort(), action, target, skill: "useTheForce", bands, copies: 1, ready: 1 },
      doc, { sourceBook });
    out.push({ ...item, name: RENAMED_POWERS[doc.name] ?? doc.name });
  }
  return [...out, forceStorm()];
}
