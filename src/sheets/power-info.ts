import { systemNote } from "../config/automated.ts";
import { FORCE_DESCRIPTORS, type ForceDescriptorKey } from "../config/force.ts";
import { targetLine } from "../dice/force.ts";
import type { Band } from "../rules/force.ts";
import { powerText } from "../rules/power-text.ts";

/** A Force power's stored fields (src/data/item/models.ts). */
export interface PowerFields { description: string; descriptors: ForceDescriptorKey[]; action: string; target: string; bands: Band[]; copies: number; ready: number }

const enrich = (html: string, item: Item.Implementation) => foundry.applications.ux.TextEditor.implementation.enrichHTML(html, { relativeTo: item } as never);

/**
 * What a Force power says about itself (templates/item/power-info.hbs), in its window and in a row
 * opened on the character sheet. The target line is the one the power's card prints for `owner`: with
 * the range techniques that character has, each named.
 */
export async function powerInfo(item: Item.Implementation, owner: Actor.Implementation | null) {
  const d = item.system as unknown as PowerFields;
  const { line, used } = targetLine(item, owner);
  return {
    uses: Boolean(d.action || line), action: d.action, target: line, techniques: used.join(", "), bands: d.bands, automated: systemNote(item.type, item.name, d.description),
    text: await enrich(powerText(d.description, { ...d, descriptors: d.descriptors.map((k) => FORCE_DESCRIPTORS[k]) }), item),
  };
}

/** A technique's or secret's text, for the same template. */
export async function featureInfo(item: Item.Implementation) {
  const text = (item.system as { description?: string }).description ?? "";
  return { automated: systemNote(item.type, item.name, text), text: await enrich(text, item) };
}
