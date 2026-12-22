import type { ItemFact } from "./armor.ts";
import { SLOT_LABELS, slotsUsed, type Carry, type SlotSize } from "./inventory.ts";

/** Equipment's stored fields (src/data/item/models.ts). */
export interface EquipmentFields {
  description: string; quantity: number; cost: number | null; slot: SlotSize; carry: Carry; integrated: boolean;
  unarmed: string; worn: boolean; switchedOff: boolean;
}

/** Why equipment's bonuses do not count now, or blank: gloves count while worn, anything else while it is on the character. */
export function equipmentIdle(item: Pick<EquipmentFields, "carry" | "quantity" | "unarmed" | "worn">): string {
  if (item.unarmed) return item.worn ? "" : "Counts while worn";
  if (!item.quantity) return "None left";
  return item.carry === "stowed" ? "Not while stowed" : "";
}

const slotCount = (n: number, label: string) => (n ? [`${n} ${label} slot${n === 1 ? "" : "s"}`] : []);

/** What equipment is, a line for each field. `owned`: a character has it, so what it uses now is told too. */
export function equipmentFacts(item: EquipmentFields, owned: boolean): ItemFact[] {
  const facts: ItemFact[] = [];
  if (item.unarmed) {
    const off = "Switched off: Physical damage and no extra die. The damage type on the Play tab switches them on.";
    facts.push({ label: "Unarmed attacks", text: `+1 die, ${item.unarmed} damage`, hint: !owned ? "" : !item.worn ? "Counts while worn." : item.switchedOff ? off : "" });
  }
  const used = slotsUsed([item]);
  const now = [...slotCount(used.light, "Light"), ...slotCount(used.kit, "Kit")].join(" and ") || "no slots";
  if (item.slot === "none") facts.push({ label: "Size", text: "None set, so it uses no slots" });
  else facts.push({ label: "Size", text: `${SLOT_LABELS[item.slot]}${item.integrated ? ", integrated: twice the slots" : ""}`, hint: owned ? `Uses ${now} now.` : "" });
  if (item.cost === null) facts.push({ label: "Cost", text: "Varies; the text gives it" });
  else if (item.cost) facts.push({ label: "Cost", text: `${item.cost.toLocaleString("en-US")} credits${owned && item.quantity > 1 ? " each" : ""}` });
  return facts;
}

/** Equipment's text without the gloves' one sentence, which their line already says. */
export const equipmentText = (item: EquipmentFields): string =>
  (item.unarmed ? item.description.replace("<p>Adds one die to your unarmed damage.</p>", "") : item.description);
