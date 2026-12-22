import { DAMAGE_TYPES } from "../config/weapons.ts";
import type { EquipmentFields } from "../rules/equipment.ts";
import { CARRY_LABELS, SLOT_LABELS } from "../rules/inventory.ts";
import { ChangesSheet, option } from "./changes-sheet.ts";
import { equipmentInfo, stepQuantity } from "./equipment-info.ts";
import { ITEM_TEMPLATES } from "./item-sheet.ts";

/** Equipment's window (mockup 4): what its row on the Inventory tab shows, and an edit view of its fields and bonuses. */
export class EquipmentSheet extends ChangesSheet {
  static override DEFAULT_OPTIONS: typeof ChangesSheet.DEFAULT_OPTIONS = { actions: { stepQuantity: EquipmentSheet.#stepQuantity } };

  static override PARTS = {
    band: { template: `${ITEM_TEMPLATES}/band.hbs` },
    body: { template: `${ITEM_TEMPLATES}/equipment.hbs`, templates: [`${ITEM_TEMPLATES}/gear-info.hbs`, `${ITEM_TEMPLATES}/changes.hbs`], scrollable: [""] },
  };

  get #gear(): EquipmentFields {
    return this.item.system as unknown as EquipmentFields;
  }

  protected override tags(): string[] {
    const { slot, carry, unarmed, worn } = this.#gear;
    return ["Equipment", SLOT_LABELS[slot], unarmed && "Gloves", this.owner && (unarmed && worn ? "Worn" : CARRY_LABELS[carry])].filter((tag): tag is string => Boolean(tag));
  }

  override async _prepareContext(options: never) {
    const context = await super._prepareContext(options);
    const { quantity, cost, slot, unarmed, integrated } = this.#gear;
    return Object.assign(context, this.editing ? {
      edit: {
        quantity, cost: cost ?? "", integrated, changes: this.changesContext(null),
        sizes: Object.entries(SLOT_LABELS).map(([value, label]) => option(value, label || "No size", slot)),
        types: DAMAGE_TYPES.map((type) => option(type, `Gloves, ${type} damage`, unarmed)),
      },
    } : { info: await equipmentInfo(this.item as Item.Implementation, this.owner) });
  }

  protected override async saveField(input: HTMLInputElement): Promise<void> {
    const { field } = input.dataset;
    const value = input.value.trim();
    if (field !== "system.quantity" && field !== "system.cost") return super.saveField(input);
    const varies = field === "system.cost" && value === "";
    if (!varies && !/^[0-9]+$/.test(value)) {
      ui.notifications?.warn(`${field === "system.cost" ? "The cost is a whole number of credits, like 250, or blank if it varies" : "The quantity is a whole number, like 2"}; "${value}" is not.`);
      await this.render();
      return;
    }
    await this.item.update({ [field]: varies ? null : Number(value) } as never);
  }

  static async #stepQuantity(this: EquipmentSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    if (this.isEditable) await stepQuantity(this.item as Item.Implementation, Number(target.dataset["step"]));
  }
}
