import type { SlotKind } from "../rules/slots.ts";
import { askChoice, choiceListOf } from "./choice.ts";
import { inTurn } from "./in-turn.ts";

/**
 * The level each copy of a Force power was taken at, for the copies that filled a level slot. Never
 * more than the copies left, so removing a copy drops the level taken last.
 */
export function powerLevels(power: Item.Implementation): number[] {
  const slot = power.getFlag("holocron", "slot");
  return slot ? [slot.level, ...(slot.more ?? [])].slice(0, (power.system as unknown as { copies: number }).copies) : [];
}

/**
 * Adds a compendium item to a character the way a drop does. A Force power the character knows gains
 * a ready copy (mockup 3: "adds a copy of a power already known"). A species replaces the
 * character's species: the new one is created first and the old one removed after, so a failure
 * leaves the character as it was. Anything else is created as a new item. An item that fills a level
 * slot records it in its `slot` flag; a further copy of a power adds its level to the flag's `more`.
 * A choice feat or talent asks its choice first (sheets/choice.ts); cancelled, or with nothing to
 * choose, nothing is added and this returns null.
 */
export async function addItem(actor: Actor.Implementation, source: Item.Implementation, slot?: { level: number; kind: SlotKind }): Promise<Item.Implementation | null> {
  if (source.type === "forcePower") {
    const known = actor.items.find((i) => i.type === "forcePower" && i.name === source.name);
    if (known) {
      await inTurn(known, () => {
        const d = known.system as unknown as { copies: number; ready: number };
        const [first, ...more] = [...powerLevels(known), ...(slot ? [slot.level] : [])];
        return known.update({ "system.copies": d.copies + 1, "system.ready": d.ready + 1, ...(slot && { "flags.holocron.slot": { level: first, kind: "power", more } }) } as never);
      });
      return known as Item.Implementation;
    }
  }
  let choice = {};
  if (choiceListOf(source)) {
    const picked = await askChoice(actor, source);
    if (!picked) return null;
    choice = { system: { choice: picked.value } };
  }
  const old = source.type === "species" ? actor.items.filter((i) => i.type === "species") : [];
  // An item dragged from another character carries that character's slot, which says nothing here.
  const bare = source.toObject();
  if (bare.flags.holocron) delete bare.flags.holocron.slot;
  const data = foundry.utils.mergeObject(foundry.utils.mergeObject(bare, slot ? { flags: { holocron: { slot } } } : {}, { inplace: false }), choice, { inplace: false });
  const [created] = await actor.createEmbeddedDocuments("Item", [data]);
  if (created && old.length) await actor.deleteEmbeddedDocuments("Item", old.map((i) => i.id ?? ""));
  return (created as Item.Implementation | undefined) ?? null;
}
