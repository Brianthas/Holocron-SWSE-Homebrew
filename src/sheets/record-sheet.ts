import { CATEGORY_LABELS, featureLabel, type ClassFields, type DroidSystemFields, type FeatureFields, type SpeciesFields } from "../rules/records.ts";
import { ChangesSheet } from "./changes-sheet.ts";
import { capital } from "./feat-info.ts";
import { ITEM_TEMPLATES } from "./item-sheet.ts";
import { recordInfo } from "./record-info.ts";

/**
 * The window of a species, class, droid system or feature: what the compendium says about it. Its
 * name, bonuses and text can be edited; the lines come from the compendium and are not.
 */
export class RecordSheet extends ChangesSheet {
  static override PARTS = {
    band: { template: `${ITEM_TEMPLATES}/band.hbs` },
    body: { template: `${ITEM_TEMPLATES}/record.hbs`, templates: [`${ITEM_TEMPLATES}/gear-info.hbs`, `${ITEM_TEMPLATES}/changes.hbs`, `${ITEM_TEMPLATES}/uses.hbs`], scrollable: [""] },
  };

  /** A class joins a character by Level up, which records the level with it. */
  protected override get givable(): boolean {
    return this.item.type !== "class";
  }

  protected override tags(): string[] {
    const system: unknown = this.item.system;
    if (this.item.type === "species") {
      const { size, sizeChoices, droid } = system as SpeciesFields;
      return ["Species", ...(sizeChoices.length ? [] : [capital(size)]), ...(droid ? ["Droid"] : [])];
    }
    if (this.item.type === "class") return [CATEGORY_LABELS[(system as ClassFields).category]];
    if (this.item.type === "droidSystem") return ["Droid system", ...(this.owner ? [(system as DroidSystemFields).installed ? "Installed" : "Removed"] : [])];
    return [featureLabel((system as FeatureFields).category)];
  }

  override async _prepareContext(options: never) {
    const context = await super._prepareContext(options);
    return Object.assign(context, this.editing ? { edit: { changes: this.changesContext(null), uses: this.item.type === "feature" ? this.usesContext() : null } } : { info: await recordInfo(this.item as Item.Implementation, this.owner) });
  }
}
