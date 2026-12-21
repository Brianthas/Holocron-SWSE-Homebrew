import { FORCE_DESCRIPTORS, FORCE_DESCRIPTOR_KEYS } from "../config/force.ts";
import type { Band } from "../rules/force.ts";
import { inTurn } from "./in-turn.ts";
import { HolocronItemSheet, ITEM_TEMPLATES } from "./item-sheet.ts";
import { powerInfo, type PowerFields } from "./power-info.ts";

/** A Force power's window (mockup 4): what its row on the Force tab shows, and an edit view of its fields. */
export class PowerSheet extends HolocronItemSheet {
  static override DEFAULT_OPTIONS: typeof HolocronItemSheet.DEFAULT_OPTIONS = {
    actions: { addBand: PowerSheet.#addBand, removeBand: PowerSheet.#removeBand },
  };

  static override PARTS = {
    band: { template: `${ITEM_TEMPLATES}/band.hbs` },
    body: { template: `${ITEM_TEMPLATES}/power.hbs`, templates: [`${ITEM_TEMPLATES}/power-info.hbs`], scrollable: [""] },
  };

  get #power(): PowerFields {
    return this.item.system as unknown as PowerFields;
  }

  protected override tags(): string[] {
    return this.#power.descriptors.map((k) => FORCE_DESCRIPTORS[k]);
  }

  override async _prepareContext(options: never) {
    const context = await super._prepareContext(options);
    const { action, target, bands, descriptors } = this.#power;
    return Object.assign(context, this.editing
      ? { edit: { action, target, bands, descriptors: FORCE_DESCRIPTOR_KEYS.map((key) => ({ key, label: FORCE_DESCRIPTORS[key], on: descriptors.includes(key) })) } }
      : { info: await powerInfo(this.item as Item.Implementation, this.owner) });
  }

  /** Bands are kept lowest first, as the card and the check read them. */
  #writeBands(change: (bands: Band[]) => void): Promise<void> {
    return inTurn(this.item, () => {
      const bands = this.#power.bands.map((b) => ({ ...b }));
      change(bands);
      return this.item.update({ "system.bands": bands.sort((a, b) => a.dc - b.dc) } as never);
    });
  }

  /** Changes the row a control is in, or with null removes it. A new DC can move rows, so it is found by what it showed. */
  async #writeBand(control: HTMLElement, patch: Partial<Band> | null): Promise<void> {
    const shown = this.#power.bands[Number(control.closest<HTMLElement>("[data-band]")?.dataset["band"])];
    if (!shown) return;
    const { dc, text } = shown;
    await this.#writeBands((bands) => {
      const at = bands.findIndex((b) => b.dc === dc && b.text === text);
      if (at >= 0) bands.splice(at, 1, ...(patch ? [{ dc, text, ...patch }] : []));
    });
  }

  protected override async saveField(input: HTMLInputElement): Promise<void> {
    const { descriptor, part } = input.dataset;
    if (descriptor) {
      const { checked } = input;
      return inTurn(this.item, () => this.item.update({ "system.descriptors": FORCE_DESCRIPTOR_KEYS.filter((k) => (k === descriptor ? checked : this.#power.descriptors.includes(k))) } as never));
    }
    if (!part) return super.saveField(input);
    const value = input.value.trim();
    if (part === "dc" && !/^[0-9]+$/.test(value)) {
      ui.notifications?.warn(`A DC is a whole number, like 15; "${value}" is not.`);
      await this.render();
      return;
    }
    await this.#writeBand(input, part === "dc" ? { dc: Number(value) } : { text: value });
  }

  static async #addBand(this: PowerSheet): Promise<void> {
    await this.#writeBands((bands) => { bands.push({ dc: (bands.at(-1)?.dc ?? 10) + 5, text: "" }); });
  }

  static async #removeBand(this: PowerSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    await this.#writeBand(target, null);
  }
}
