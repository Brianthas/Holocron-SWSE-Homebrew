import { ABILITIES, ABILITY_NAMES } from "../config/abilities.ts";
import { WEAPON_GROUPS } from "../config/weapons.ts";
import { BESKAR, type ArmorFields } from "../rules/armor.ts";
import { ARMOR_MODIFICATIONS, armorModification, modificationGroups, notForArmor } from "../rules/modifications.ts";
import { armorInfo } from "./armor-info.ts";
import { ChangesSheet } from "./changes-sheet.ts";
import { ITEM_TEMPLATES } from "./item-sheet.ts";

/** The fields that hold a whole number, by the name a warning gives them. */
const NUMBERS: Record<string, string> = {
  "system.reflex.flat": "The Reflex number", "system.damageReduction": "Damage Reduction", "system.beskarReduction": "Beskar'gam's Damage Reduction", "system.speedPenalty": "The speed penalty", "system.armorCheckPenalty": "The check penalty",
};

/** Armor's window (mockup 4): what its row on the Inventory tab shows, and an edit view of its fields and bonuses. */
export class ArmorSheet extends ChangesSheet {
  static override PARTS = {
    band: { template: `${ITEM_TEMPLATES}/band.hbs` },
    body: { template: `${ITEM_TEMPLATES}/armor.hbs`, templates: [`${ITEM_TEMPLATES}/gear-info.hbs`, `${ITEM_TEMPLATES}/changes.hbs`], scrollable: [""] },
  };

  get #armor(): ArmorFields {
    return this.item.system as unknown as ArmorFields;
  }

  protected override tags(): string[] {
    return ["Armor", ...(this.#armor.material === "beskar" ? [BESKAR] : []), ...(this.owner ? [this.#armor.worn ? "Worn" : "Not worn"] : [])];
  }

  override async _prepareContext(options: never) {
    const context = await super._prepareContext(options);
    const { reflex, damageReduction, drBypass, material, beskarReduction, modification = "", speedPenalty, armorCheckPenalty } = this.#armor;
    return Object.assign(context, this.editing ? {
      edit: {
        flat: reflex.ability ? null : { value: reflex.flat }, damageReduction, speedPenalty, armorCheckPenalty, changes: this.changesContext(null),
        abilities: ABILITIES.map((a) => ({ value: a, label: `${ABILITY_NAMES[a]} modifier`, selected: reflex.ability === a })),
        materials: [["", "Standard"], ["beskar", BESKAR]].map(([value, label]) => ({ value, label, selected: material === value })),
        modifications: modificationGroups(ARMOR_MODIFICATIONS, modification, (key) => notForArmor(key, this.#armor)),
        modified: { reflex: armorModification(this.#armor)?.reflex },
        beskar: material === "beskar" ? { value: beskarReduction } : null,
        groups: Object.entries(WEAPON_GROUPS).map(([value, label]) => ({ value, label, selected: drBypass === value })),
      },
    } : { info: await armorInfo(this.item as Item.Implementation, this.owner) });
  }

  protected override async saveField(input: HTMLInputElement): Promise<void> {
    const name = NUMBERS[input.dataset["field"] ?? ""];
    if (name && !/^[0-9]+$/.test(input.value.trim())) {
      ui.notifications?.warn(`${name} is a whole number, like 2; "${input.value.trim()}" is not.`);
      await this.render();
      return;
    }
    await super.saveField(input);
  }
}
