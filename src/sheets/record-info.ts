import { idleMark, ignoreNote, systemNote } from "../config/automated.ts";
import type { ItemFact } from "../rules/armor.ts";
import { classFacts, droidSystemFacts, featureFacts, speciesFacts, type ClassFields, type DroidSystemFields, type FeatureFields, type SpeciesFields } from "../rules/records.ts";
import { factsPost } from "./armor-info.ts";
import { addsContext } from "./feat-info.ts";

const enrich = (html: string, item: Item.Implementation) => foundry.applications.ux.TextEditor.implementation.enrichHTML(html, { relativeTo: item } as never);

/** A species', class's, droid system's or Force technique's lines, by its type. */
export const recordFacts = (item: Item.Implementation): ItemFact[] => {
  const system: unknown = item.system;
  if (item.type === "species") return speciesFacts(item.name, system as SpeciesFields);
  if (item.type === "class") return classFacts(system as ClassFields);
  if (item.type === "droidSystem") return droidSystemFacts(system as DroidSystemFields);
  return featureFacts(system as FeatureFields);
};

/** A droid system sent to chat. */
export const droidSystemPost = (item: Item.Implementation): string => factsPost(item, recordFacts(item), (item.system as { description?: string }).description ?? "");

const HEADINGS: Record<string, string> = { species: "The species", class: "The class", droidSystem: "The system" };

/**
 * What a species, class, droid system or feature (a Force technique, secret or regimen) says about
 * itself (templates/item/gear-info.hbs): its lines, its bonuses, a species' traits, and its text.
 */
export async function recordInfo(item: Item.Implementation, owner: Actor.Implementation | null) {
  const system = item.system as { description?: string; traits?: { name: string; description: string }[]; installed?: boolean };
  return {
    heading: HEADINGS[item.type] ?? "Using it", facts: recordFacts(item), adds: addsContext(item, owner, system.installed === false ? "Counts while installed" : ""), automated: systemNote(item.type, item.name, system.description ?? ""),
    traits: await Promise.all((system.traits ?? []).map(async (t) => ({ name: t.name, idle: idleMark("trait", t.name, t.description), text: await enrich(t.description, item), note: ignoreNote("trait", t.name, t.description) }))),
    text: await enrich(system.description ?? "", item),
  };
}
