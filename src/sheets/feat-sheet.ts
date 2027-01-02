import { ACTION_COSTS } from "../config/actions.ts";
import { CHOICE_LISTS, CHOICE_LIST_KEYS, type ChoiceListKey } from "../config/choices.ts";
import { CHOICE_TOKEN } from "../effects/selectors.ts";
import { ChangesSheet, option } from "./changes-sheet.ts";
import { nameWithChoice } from "./choice.ts";
import { capital, featInfo, type FeatFields } from "./feat-info.ts";
import { ITEM_TEMPLATES } from "./item-sheet.ts";

/** Where a stored prerequisite names the item's own choice; the edit view shows it as "{choice}". */
const STORED_CHOICE = "#payload#";
/** "greaterWeaponFocus" as "Greater Weapon Focus". */
const words = (key: string) => capital(key.replace(/([A-Z])/g, " $1"));

/**
 * A feat's or talent's window (mockup 4): what it was taken for, what it adds in words, what the
 * system does for it, its prerequisites and its text. The words come from the effects themselves
 * (effects/describe.ts), so they cannot differ from the totals. The edit view writes those effects.
 */
export class FeatSheet extends ChangesSheet {
  static override PARTS = {
    band: { template: `${ITEM_TEMPLATES}/band.hbs` },
    body: { template: `${ITEM_TEMPLATES}/feat.hbs`, templates: [`${ITEM_TEMPLATES}/feat-info.hbs`, `${ITEM_TEMPLATES}/changes.hbs`, `${ITEM_TEMPLATES}/uses.hbs`], scrollable: [""] },
  };

  /** With several open, the title says which Weapon Focus this is. */
  override get title(): string {
    return nameWithChoice(this.item);
  }

  /** Foundry rewrites the title bar only when the name changes; here the choice changes it too. */
  override _configureRenderOptions(options: { window?: object; isFirstRender?: boolean }): void {
    super._configureRenderOptions(options as never);
    if (!options.isFirstRender) options.window = Object.assign(options.window ?? {}, { title: this.title });
  }

  get #fields(): FeatFields {
    return this.item.system as unknown as FeatFields;
  }

  protected override tags(): string[] {
    const s = this.#fields;
    return [this.item.type === "talent" ? s.tree || "Talent" : "Feat", s.action, s.repeatable ? "Repeatable" : ""].filter(Boolean);
  }

  override async _prepareContext(options: never) {
    const context = await super._prepareContext(options);
    const s = this.#fields;
    const noun = this.item.type === "talent" ? "talent" : "feat";
    return Object.assign(context, {
      noun, info: this.editing ? null : await featInfo(this.item as Item.Implementation, this.owner), edit: this.editing ? this.#editContext(s) : null,
    });
  }

  #editContext(s: FeatFields) {
    const from = s.choiceList ? CHOICE_LISTS[s.choiceList as ChoiceListKey]?.from : undefined;
    const picks = !s.choiceList ? null : from === "trainedSkills" ? "skill" : from === "lightsaberForms" ? null : "group";
    const actions = s.action && !ACTION_COSTS.includes(s.action) ? [s.action, ...ACTION_COSTS] : ACTION_COSTS;
    return {
      talent: this.item.type === "talent", tree: s.tree ?? "", prerequisite: s.prerequisite.text.replaceAll(STORED_CHOICE, CHOICE_TOKEN), repeatable: s.repeatable,
      actions: actions.map((a) => option(a, a, s.action)),
      choiceLists: CHOICE_LIST_KEYS.map((key) => option(key, words(key), s.choiceList)),
      changes: this.changesContext(picks), uses: this.usesContext(),
    };
  }

  protected override async saveField(input: HTMLInputElement): Promise<void> {
    const { field } = input.dataset;
    if (field === "system.prerequisite.text") {
      // The stored tree is what the check reads. Typed text has none, so it is shown and not checked.
      const text = input.value.trim().replaceAll(CHOICE_TOKEN, STORED_CHOICE);
      if (text !== this.#fields.prerequisite.text) await this.item.update({ "system.prerequisite": { text, nodes: null } } as never);
      return;
    }
    // What was chosen from another list means nothing in this one.
    if (field === "system.choiceList") {
      await this.item.update({ "system.choiceList": input.value, "system.choice": "" } as never);
      return;
    }
    await super.saveField(input);
  }
}
