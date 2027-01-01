import { systemNote } from "../config/automated.ts";
import { equipmentFacts, equipmentIdle, equipmentText, type EquipmentFields } from "../rules/equipment.ts";
import { factsPost } from "./armor-info.ts";
import { addsContext } from "./feat-info.ts";
import { inTurn } from "./in-turn.ts";

const fieldsOf = (item: Item.Implementation) => item.system as unknown as EquipmentFields;

/**
 * What equipment says about itself (templates/item/gear-info.hbs), in its window and in a row opened
 * on the character sheet: how many there are, what it is, its bonuses and its text. `owner` is the
 * character that has it, or null.
 */
export async function equipmentInfo(item: Item.Implementation, owner: Actor.Implementation | null) {
  const gear = fieldsOf(item);
  return {
    heading: "The item", itemId: item.id, quantity: owner ? { value: gear.quantity, none: gear.quantity === 0 } : null,
    facts: equipmentFacts(gear, owner !== null), adds: addsContext(item, owner, equipmentIdle(gear)), automated: systemNote(item.type, item.name, gear.description),
    text: await foundry.applications.ux.TextEditor.implementation.enrichHTML(equipmentText(gear), { relativeTo: item } as never),
  };
}

/** Equipment sent to chat: the same lines, without what the character that has it uses. */
export const equipmentPost = (item: Item.Implementation): string => factsPost(item, equipmentFacts(fieldsOf(item), false), equipmentText(fieldsOf(item)));

/** One more or one fewer; none left stays on the sheet. */
export const stepQuantity = (item: Item.Implementation, step: number): Promise<void> => inTurn(item, async () => {
  const next = fieldsOf(item).quantity + step;
  if (next >= 0) await item.update({ "system.quantity": next } as never);
});
