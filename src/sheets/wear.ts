const kindOf = (item: { type: string; system: unknown }): "armor" | "gloves" | null =>
  (item.type === "armor" ? "armor" : item.type === "equipment" && (item.system as { unarmed?: string }).unarmed ? "gloves" : null);

/** Whether armor or gloves are worn; null for anything else, which is not worn. */
export const worn = (item: { type: string; system: unknown }): boolean | null => (kindOf(item) ? (item.system as { worn?: boolean }).worn === true : null);

/** Armor or gloves on or off. Putting one on takes off any other worn armor, or other worn gloves: one of each counts. */
export async function wear(actor: Actor.Implementation, item: Item.Implementation, on: boolean): Promise<void> {
  if (!kindOf(item)) return;
  const others = on ? actor.items.filter((i) => i.id !== item.id && kindOf(i) === kindOf(item) && worn(i) === true) : [];
  await actor.updateEmbeddedDocuments("Item", [{ _id: item.id, "system.worn": on }, ...others.map((i) => ({ _id: i.id, "system.worn": false }))] as never);
}
