import { accentOf, applyAccent } from "../appearance.ts";
import { dialogWindow } from "../apps/window.ts";
import { idleMark } from "../config/automated.ts";
import { isStatted } from "../data/actor/kinds.ts";
import { addItem } from "./add-item.ts";
import { giveTyping, holdTyping, reportTyping } from "./typing.ts";

const { HandlebarsApplicationMixin } = foundry.applications.api;
export const ITEM_TEMPLATES = "systems/holocron/templates/item";

/** The band's drawings, one per item type that has a window: each path on a 24 by 24 grid. */
const ICONS: Record<string, string[]> = {
  species: ["M12 4a4 4 0 1 0 0 8 4 4 0 1 0 0-8", "M4 21c0-4 3.500-6.500 8-6.500s8 2.500 8 6.500"],
  class: ["M12 3l9 5-9 5-9-5z", "M3 12.500l9 5 9-5M3 17l9 5 9-5"],
  droidSystem: ["M7 7h10v10H7z", "M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4"],
  feature: ["M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18", "M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8"],
  armor: ["M12 3l8 3v5.500c0 4.800-3.300 8-8 9.500-4.700-1.500-8-4.700-8-9.500V6z"],
  equipment: ["M6 8h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z", "M9 8V5h6v3M4 13h16"],
  weapon: ["M4 20l5-5M7 13l4 4M10 14L20 4", "M6 18l-2 2"],
  talent: ["M12 3l2.6 5.8 6.4.7-4.8 4.2 1.4 6.3L12 16.7 6.4 20l1.4-6.3L3 9.5l6.4-.7z"],
  forcePower: ["M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6", "M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.200 2.200M16.200 16.200l2.200 2.200M18.400 5.600l-2.200 2.200M7.800 16.200l-2.200 2.200"],
  feat: ["M12 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 1 0 0-11", "M8.5 13.5L7 21l5-3 5 3-1.500-7.500"],
};

/** An item's picture, or "" for Foundry's own placeholder. */
export const ownPicture = (img: string | null | undefined): string => (img && img !== foundry.documents.BaseItem.DEFAULT_ICON ? img : "");

/** The options a window here sets; Foundry merges a subclass's into its parent's. */
interface ItemSheetOptions {
  classes?: string[];
  position?: { width: number; height: number };
  window?: { resizable: boolean };
  form?: { submitOnChange: boolean };
  actions?: Record<string, (this: never, event: PointerEvent, target: HTMLElement) => Promise<void>>;
}

/**
 * What every item window shares (mockup 4): the band with the name, tags and padlock, the character
 * it belongs to or can be given to, and controls that each save the one field they name (data-field).
 * Only the name and the text go through Foundry's form.
 */
// @ts-expect-error fvtt-types beta: TS2321 on HandlebarsApplicationMixin over a document sheet, reported
// once per compile on the first such class checked; types/probes.ts explains.
export abstract class HolocronItemSheet extends HandlebarsApplicationMixin(foundry.applications.sheets.ItemSheetV2) {
  static override DEFAULT_OPTIONS: ItemSheetOptions = {
    classes: ["holocron", "hc-item"],
    position: { width: 560, height: 640 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: { toggleMode: HolocronItemSheet.#toggleMode, setValue: HolocronItemSheet.#setValue, give: HolocronItemSheet.#give },
  };

  #editMode = false;
  /** The character the Add button gives a compendium item to; blank uses the user's own. */
  #recipient: Actor.Implementation | null = null;

  /** Opens an item's window in the window being used, or brings it forward. */
  static async open(item: Item.Implementation, recipient: Actor.Implementation | null = null): Promise<void> {
    const sheet = item.sheet as unknown as HolocronItemSheet | null;
    if (!sheet) return;
    sheet.#recipient = recipient;
    await sheet.render({ force: true, ...(sheet.rendered ? {} : dialogWindow()) } as never);
  }

  override get title(): string {
    return this.item.name;
  }

  /** The character that has the item. */
  protected get owner(): Actor.Implementation | null {
    return this.actor as Actor.Implementation | null;
  }

  protected get editing(): boolean {
    return this.#editMode && this.isEditable;
  }

  /** The words under the name. */
  protected abstract tags(): string[];

  /** Whether the Add button can give this item to a character. */
  protected get givable(): boolean {
    return true;
  }

  /** Who the Add button gives the item to: a character this user owns, for an item no one has. */
  get #receiver(): Actor.Implementation | null {
    const actor = this.#recipient ?? (game.user.character as Actor.Implementation | null);
    return this.givable && !this.owner && isStatted(actor) && actor.isOwner ? actor : null;
  }

  override async _prepareContext(options: never) {
    const context = await super._prepareContext(options);
    const description = (this.item.system as { description?: string }).description ?? "";
    return Object.assign(context, {
      name: this.item.name, idle: idleMark(this.item.type, this.item.name), editable: this.isEditable, editMode: this.editing, receiver: this.#receiver?.name ?? "", tags: this.tags(), picture: ownPicture(this.item.img), icon: ICONS[this.item.type] ?? [],
      description: { source: description, enriched: await foundry.applications.ux.TextEditor.implementation.enrichHTML(description, { relativeTo: this.item } as never) },
    });
  }

  /** A redraw keeps what is being typed (typing.ts). */
  override _preSyncPartState(partId: string, newElement: HTMLElement, priorElement: HTMLElement, state: object): void {
    super._preSyncPartState(partId, newElement as never, priorElement as never, state as never);
    holdTyping(priorElement, state);
  }

  override _syncPartState(partId: string, newElement: HTMLElement, priorElement: HTMLElement, state: object): void {
    super._syncPartState(partId, newElement as never, priorElement as never, state as never);
    giveTyping(newElement, state);
  }

  /** What the window says follows the character, so its changes redraw this window too. */
  override async _onFirstRender(context: object, options: object): Promise<void> {
    await super._onFirstRender(context as never, options as never);
    if (this.owner) (this.owner.apps as Record<string, unknown>)[this.id] = this;
    reportTyping(this.element);
    this.element.addEventListener("change", (event) => {
      if (this.isEditable) void this.saveField(event.target as HTMLInputElement);
    });
  }

  override _onClose(options: object): void {
    super._onClose(options as never);
    if (this.owner) delete (this.owner.apps as Record<string, unknown>)[this.id];
  }

  override async _onRender(context: object, options: object): Promise<void> {
    await super._onRender(context as never, options as never);
    applyAccent(this.element, accentOf(this.owner ?? this.#receiver));
    // Foundry disables every control on a sheet the user cannot edit; giving a copy does not edit it.
    const give = this.element.querySelector<HTMLButtonElement>('[data-action="give"]');
    if (give) give.disabled = false;
  }

  /**
   * Saves the field a control names. A checkbox is told by its type, never instanceof: a detached
   * window's controls can belong to either window.
   */
  protected async saveField(input: HTMLInputElement): Promise<void> {
    const { field } = input.dataset;
    if (field) await this.item.update({ [field]: input.type === "checkbox" ? input.checked : input.value.trim() } as never);
  }

  static async #toggleMode(this: HolocronItemSheet): Promise<void> {
    if (!this.isEditable) return;
    this.#editMode = !this.#editMode;
    await this.render();
  }

  /** A button that sets one field; a colour's "" is the character's own. */
  static async #setValue(this: HolocronItemSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const { field, value = "" } = target.dataset;
    if (field) await this.item.update({ [field]: field === "system.fx.color" ? value || null : value } as never);
  }

  static async #give(this: HolocronItemSheet): Promise<void> {
    const actor = this.#receiver;
    if (actor && await addItem(actor, this.item as Item.Implementation)) ui.notifications?.info(`${this.item.name} added to ${actor.name}.`);
  }
}
