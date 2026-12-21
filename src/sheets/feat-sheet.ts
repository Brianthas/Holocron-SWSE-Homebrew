import { ACTION_COSTS } from "../config/actions.ts";
import { AUTOMATED } from "../config/automated.ts";
import { CHOICE_LISTS, CHOICE_LIST_KEYS, type ChoiceListKey } from "../config/choices.ts";
import { describeChange, targetText } from "../effects/describe.ts";
import { CHOICE_TOKEN, fillChoice } from "../effects/selectors.ts";
import { CHANGE_KINDS, kindOf, NEW_CHANGE, readAmount, targetGroups, type ChangeKind } from "../effects/targets.ts";
import { prereqHtml, requirements, requirementState, withChoice, type PrereqNode } from "../rules/prerequisites.ts";
import { choiceLabel, choiceListOf, nameWithChoice, optionsFor } from "./choice.ts";
import { HolocronItemSheet, ITEM_TEMPLATES } from "./item-sheet.ts";
import { prereqCharacter, traditionTrees } from "./prereq-character.ts";

/** A feat's or talent's stored fields (src/data/item/models.ts). */
interface FeatFields {
  tree?: string; action: string; repeatable: boolean; choice: string; choiceList: string;
  prerequisite: { text: string; nodes: PrereqNode | null };
}
interface StoredChange { key: string; type: string; value: unknown; bonusType: string; condition: string; phase: string }

/** Where a stored prerequisite names the item's own choice; the edit view shows it as "{choice}". */
const STORED_CHOICE = "#payload#";
const escape = (s: string) => foundry.utils.escapeHTML(s);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "greaterWeaponFocus" as "Greater Weapon Focus". */
const words = (key: string) => capital(key.replace(/([A-Z])/g, " $1"));

/**
 * A feat's or talent's window (mockup 4): what it was taken for, what it adds in words, what the
 * system does for it, its prerequisites and its text. The words come from the effects themselves
 * (effects/describe.ts), so they cannot differ from the totals. The edit view writes those effects.
 */
export class FeatSheet extends HolocronItemSheet {
  static override DEFAULT_OPTIONS: typeof HolocronItemSheet.DEFAULT_OPTIONS = {
    actions: { addChange: FeatSheet.#addChange, removeChange: FeatSheet.#removeChange },
  };

  static override PARTS = {
    band: { template: `${ITEM_TEMPLATES}/band.hbs` },
    body: { template: `${ITEM_TEMPLATES}/feat.hbs`, scrollable: [""] },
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
      noun, taken: this.editing ? null : await this.#takenContext(), adds: this.#addsContext(),
      automated: AUTOMATED[noun][this.item.name] ?? "",
      prerequisites: await this.#prerequisitesContext(),
      edit: this.editing ? this.#editContext(s) : null,
    });
  }

  /** "Taken for", on a character: the choices open to it, with the one made. */
  async #takenContext() {
    const list = choiceListOf(this.item);
    if (!list) return null;
    const { choice } = this.#fields;
    if (!this.owner) return { unowned: true };
    const { options, none } = await optionsFor(this.owner, this.item);
    const all = choice && !options.some((o) => o.value === choice) ? [{ value: choice, label: choiceLabel(choice) }, ...options] : options;
    return { options: all.map((o) => ({ ...o, selected: o.value === choice })), chosen: Boolean(choice), none: all.length ? "" : none };
  }

  /** Each change in words, and whether it counts: not while it waits for a choice, is conditional, or is switched off. */
  #addsContext() {
    const { choice } = this.#fields;
    return this.#changes().map(({ effect, change }) => {
      const key = fillChoice(change.key, choice);
      const why = effect.disabled ? "Switched off" : key === null ? "Waits for the choice above" : change.type === "bonus" && change.condition ? "Listed with the total, not added to it" : "";
      return { text: capital(describeChange({ ...change, key: key ?? change.key })), why: this.owner ? why : "", counts: Boolean(this.owner) && !why };
    });
  }

  /**
   * One line for each requirement. A talent's are ticked or crossed against the character that has it;
   * one the rules here do not read is only listed. A feat's are never marked: they are negotiable at
   * this table (Bryan, 2026-09-23).
   */
  async #prerequisitesContext() {
    const { prerequisite: p, choice } = this.#fields;
    const marked = this.item.type === "talent" && this.owner ? prereqCharacter(this.owner, await traditionTrees(), this.item.id ?? "") : null;
    const node = p.nodes ?? (p.text ? { text: p.text, type: "TEXT" } : null);
    const list = requirements(node && withChoice(node, choice ? choiceLabel(choice) : ""))
      .map((n) => ({ html: prereqHtml(n.text, [], escape), state: marked ? requirementState(n, marked) : "" }));
    return {
      list, negotiable: this.item.type === "feat" && list.length > 0,
      missing: list.some((r) => r.state === "unmet") ? `${this.owner?.name} does not meet every prerequisite.` : "",
      unread: list.some((r) => r.state === "unread"),
    };
  }

  #editContext(s: FeatFields) {
    const option = (value: string, label: string, current: string) => ({ value, label, selected: value === current });
    const from = s.choiceList ? CHOICE_LISTS[s.choiceList as ChoiceListKey]?.from : undefined;
    const picks = !s.choiceList ? null : from === "trainedSkills" ? "skill" : from === "lightsaberForms" ? null : "group";
    const actions = s.action && !ACTION_COSTS.includes(s.action) ? [s.action, ...ACTION_COSTS] : ACTION_COSTS;
    return {
      talent: this.item.type === "talent", tree: s.tree ?? "", prerequisite: s.prerequisite.text.replaceAll(STORED_CHOICE, CHOICE_TOKEN), repeatable: s.repeatable,
      actions: actions.map((a) => option(a, a, s.action)),
      choiceLists: CHOICE_LIST_KEYS.map((key) => option(key, words(key), s.choiceList)),
      changes: this.#changes().map(({ effect, index, change }) => {
        const kind = kindOf(change);
        const id = `${effect.id}.${index}`;
        if (!kind) return { id, other: describeChange(change) };
        const current = String(kind === "trained" || kind === "rule" ? change.value : change.key);
        const groups = targetGroups(kind, picks);
        // A key the editor does not offer (speed, a choice the item no longer has) stays until changed.
        if (!groups.some((g) => g.options.some((o) => o.value === current))) groups.unshift({ label: "Set now", options: [{ value: current, label: targetText(current) ?? current }] });
        return {
          id, amount: kind === "bonus" || kind === "dice" ? { value: String(change.value) } : null, typed: kind === "bonus" ? { type: change.bonusType, condition: change.condition } : null,
          kinds: Object.entries(CHANGE_KINDS).map(([value, label]) => option(value, label, kind)),
          groups: groups.map((g) => ({ label: g.label, options: g.options.map((o) => option(o.value, capital(o.label), current)) })),
        };
      }),
    };
  }

  /** Every change on the item's effects, as stored. */
  #changes(): { effect: ActiveEffect.Implementation; index: number; change: StoredChange }[] {
    return (this.item.effects.contents as ActiveEffect.Implementation[]).flatMap((effect) =>
      (effect.toObject().system as unknown as { changes: StoredChange[] }).changes.map((change, index) => ({ effect, index, change })));
  }

  /** Writes one change, or with null takes it away; an effect left with none goes too. */
  async #writeChange(id: string, patch: Partial<StoredChange> | null): Promise<void> {
    const [effectId = "", index] = id.split(".");
    const effect = this.item.effects.get(effectId);
    if (!effect) return;
    const { changes } = effect.toObject().system as unknown as { changes: StoredChange[] };
    if (patch) Object.assign(changes[Number(index)] ?? {}, patch);
    else changes.splice(Number(index), 1);
    if (changes.length) await effect.update({ "system.changes": changes } as never);
    else await effect.delete();
  }

  protected override async saveField(input: HTMLInputElement): Promise<void> {
    const { part, field } = input.dataset;
    if (part) return this.#saveChange(input.closest<HTMLElement>("[data-change]")?.dataset["change"] ?? "", part, input.value.trim());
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

  async #saveChange(id: string, part: string, value: string): Promise<void> {
    const kind = this.#changes().filter((c) => `${c.effect.id}.${c.index}` === id).map((c) => kindOf(c.change))[0];
    if (!kind) return;
    if (part === "kind") return this.#writeChange(id, { ...NEW_CHANGE[value as ChangeKind], bonusType: "", condition: "" });
    if (part === "target") return this.#writeChange(id, kind === "trained" || kind === "rule" ? { value } : { key: value });
    if (part === "bonusType" || part === "condition") return this.#writeChange(id, { [part]: value });
    if (part !== "amount" || (kind !== "bonus" && kind !== "dice")) return;
    const amount = readAmount(kind, value, (expression) => Roll.safeEval(expression));
    if (amount === null) {
      ui.notifications?.warn(kind === "dice" ? `Extra dice are a whole number, like 1; "${value}" is not.`
        : `A bonus is a whole number, or a formula with @level that gives one at every level, like floor(@level / 2); "${value}" is not.`);
      await this.render();
      return;
    }
    await this.#writeChange(id, { value: amount });
  }

  /** A bonus is labelled by its effect's name in every total, so an effect named for the item is renamed with it. */
  override async _processSubmitData(event: never, form: never, submitData: never, options: never) {
    const was = this.item.name;
    const result = await super._processSubmitData(event, form, submitData, options);
    const named = this.item.name === was ? [] : this.item.effects.filter((e) => e.name === was);
    if (named.length) await this.item.updateEmbeddedDocuments("ActiveEffect", named.map((e) => ({ _id: e.id, name: this.item.name })) as never);
    return result;
  }

  static async #addChange(this: FeatSheet): Promise<void> {
    const change = { ...NEW_CHANGE.bonus, phase: "derived", bonusType: "", condition: "" };
    const effect = this.item.effects.contents.at(-1);
    if (effect) await effect.update({ "system.changes": [...(effect.toObject().system as unknown as { changes: StoredChange[] }).changes, change] } as never);
    else await this.item.createEmbeddedDocuments("ActiveEffect", [{ name: this.item.name, img: "icons/svg/aura.svg", transfer: true, system: { changes: [change] } }] as never);
  }

  static async #removeChange(this: FeatSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    await this.#writeChange(target.closest<HTMLElement>("[data-change]")?.dataset["change"] ?? "", null);
  }
}
