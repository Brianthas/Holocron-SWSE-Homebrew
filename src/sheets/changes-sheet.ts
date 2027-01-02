import { describeChange, targetText } from "../effects/describe.ts";
import { isSwap, phaseOf } from "../effects/selectors.ts";
import { CHANGE_KINDS, kindOf, NEW_CHANGE, readAmount, swapOptions, targetGroups, targetIsValue, type ChangeKind } from "../effects/targets.ts";
import { useTotal, type Use } from "../rules/uses.ts";
import { capital, changesOf, type StoredChange } from "./feat-info.ts";
import { inTurn } from "./in-turn.ts";
import { HolocronItemSheet } from "./item-sheet.ts";

export const option = (value: string, label: string, current: string) => ({ value, label, selected: value === current });

/**
 * An item window whose edit view holds the bonus editor (templates/item/changes.hbs), which writes the item's own effects,
 * and for a feat, talent or trait the limited uses (templates/item/uses.hbs).
 */
export abstract class ChangesSheet extends HolocronItemSheet {
  static override DEFAULT_OPTIONS: typeof HolocronItemSheet.DEFAULT_OPTIONS = {
    actions: { addChange: ChangesSheet.#addChange, removeChange: ChangesSheet.#removeChange, addUse: ChangesSheet.#addUse, removeUse: ChangesSheet.#removeUse },
  };

  /** The editor's rows. `picks`: what the item's own choice picks, if it has one. */
  protected changesContext(picks: "group" | "skill" | null) {
    return changesOf(this.item as Item.Implementation).map(({ effect, index, change }) => {
      const kind = kindOf(change);
      const id = `${effect.id}.${index}`;
      if (!kind) return { id, other: describeChange(change) };
      const current = String(targetIsValue(kind) ? change.value : change.key);
      const groups = targetGroups(kind, picks);
      // A key the editor does not offer (speed, a choice the item no longer has) stays until changed.
      if (!groups.some((g) => g.options.some((o) => o.value === current))) groups.unshift({ label: "Set now", options: [{ value: current, label: targetText(current) ?? current }] });
      return {
        id, amount: kind === "bonus" || kind === "dice" ? { value: String(change.value) } : null, typed: kind === "bonus" ? { type: change.bonusType } : null,
        when: kind === "bonus" || kind === "dice" ? { condition: change.condition } : null,
        swap: kind === "swap" ? { options: swapOptions(change.key).map((o) => option(o.value, `using ${o.label}`, String(change.value))), scope: change.key.startsWith("swap.skill.") ? { text: change.condition } : null } : null,
        kinds: Object.entries(CHANGE_KINDS).map(([value, label]) => option(value, label, kind)),
        groups: groups.map((g) => ({ label: g.label, options: g.options.map((o) => option(o.value, capital(o.label), current)) })),
      };
    });
  }

  /**
   * Writes one change, or with null takes it away; an effect left with none goes too. If one has been
   * taken away since the click, the rows have moved and this one is no longer known, so nothing changes.
   */
  async #writeChange(id: string, patch: Partial<StoredChange> | null): Promise<void> {
    const [effectId = "", index] = id.split(".");
    const stored = () => (this.item.effects.get(effectId)?.toObject().system as unknown as { changes: StoredChange[] } | undefined)?.changes ?? [];
    const shown = stored().length;
    await inTurn(this.item, async () => {
      const changes = stored();
      const change = changes[Number(index)];
      const effect = this.item.effects.get(effectId);
      if (!effect || !change || changes.length < shown) return;
      if (patch) Object.assign(change, patch, { phase: phaseOf(patch.type ?? change.type, patch.key ?? change.key) });
      else changes.splice(Number(index), 1);
      await (changes.length ? effect.update({ "system.changes": changes } as never) : effect.delete());
    });
  }

  /** The editor's rows for limited uses. */
  protected usesContext() {
    return (this.item.system as unknown as { uses: Use[] }).uses.map((u, index) => ({ ...u, index }));
  }

  async #writeUses(change: (uses: Use[]) => Use[]): Promise<void> {
    await inTurn(this.item, () => this.item.update({ "system.uses": change((this.item.toObject().system as unknown as { uses: Use[] }).uses) } as never));
  }

  async #saveUse(index: number, part: string, value: string): Promise<void> {
    // A formula is tried at level 20, where each of those the packs have gives at least one.
    const all = { level: 20, levelIn: new Proxy({}, { get: () => 20 }), dex: 5, has: new Proxy({}, { get: () => 1 }) };
    if (part === "max" && useTotal(value, all, (expression) => Roll.safeEval(expression)) < 1) {
      ui.notifications?.warn(`How many uses is a whole number, or a formula with @level like floor(@level / 2); "${value}" is neither.`);
      await this.render();
      return;
    }
    await this.#writeUses((uses) => uses.map((u, i) => (i === index ? { ...u, [part]: value } : u)));
  }

  protected override async saveField(input: HTMLInputElement): Promise<void> {
    const { part, usePart } = input.dataset;
    if (usePart) await this.#saveUse(Number(input.closest<HTMLElement>("[data-use]")?.dataset["use"]), usePart, input.value.trim());
    else if (part) await this.#saveChange(input.closest<HTMLElement>("[data-change]")?.dataset["change"] ?? "", part, input.value.trim());
    else await super.saveField(input);
  }

  async #saveChange(id: string, part: string, value: string): Promise<void> {
    const change = changesOf(this.item as Item.Implementation).find((c) => `${c.effect.id}.${c.index}` === id)?.change;
    const kind = change && kindOf(change);
    if (!kind) return;
    if (part === "kind") return this.#writeChange(id, { ...NEW_CHANGE[value as ChangeKind], bonusType: "", condition: "" });
    // A new target may not take what stood in for the old one, and only a skill's swap has a condition.
    if (part === "target" && kind === "swap") {
      return this.#writeChange(id, { key: value, ...(isSwap(value, change.value) ? {} : { value: swapOptions(value)[0]?.value }), ...(value.startsWith("swap.skill.") ? {} : { condition: "" }) });
    }
    if (part === "with") return this.#writeChange(id, { value });
    if (part === "target") return this.#writeChange(id, targetIsValue(kind) ? { value } : { key: value });
    if (part === "bonusType" || part === "condition") return this.#writeChange(id, { [part]: value });
    if (part !== "amount" || (kind !== "bonus" && kind !== "dice")) return;
    const amount = readAmount(kind, value, (expression) => Roll.safeEval(expression));
    if (amount === null) {
      ui.notifications?.warn(kind === "dice" ? `Extra dice are a whole number of the weapon's own, like 1, or dice like 1d6; "${value}" is neither.`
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

  static async #addChange(this: ChangesSheet): Promise<void> {
    const { bonus } = NEW_CHANGE;
    const change = { ...bonus, phase: phaseOf(bonus.type, bonus.key), bonusType: "", condition: "" };
    await inTurn(this.item, async () => {
      const effect = this.item.effects.contents.at(-1);
      if (effect) await effect.update({ "system.changes": [...(effect.toObject().system as unknown as { changes: StoredChange[] }).changes, change] } as never);
      else await this.item.createEmbeddedDocuments("ActiveEffect", [{ name: this.item.name, img: "icons/svg/aura.svg", transfer: true, system: { changes: [change] } }] as never);
    });
  }

  static async #addUse(this: ChangesSheet): Promise<void> {
    await this.#writeUses((uses) => [...uses, { name: "", max: "1", per: "encounter", action: "", spent: 0 }]);
  }

  static async #removeUse(this: ChangesSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const index = Number(target.closest<HTMLElement>("[data-use]")?.dataset["use"]);
    await this.#writeUses((uses) => uses.filter((_u, i) => i !== index));
  }

  static async #removeChange(this: ChangesSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    await this.#writeChange(target.closest<HTMLElement>("[data-change]")?.dataset["change"] ?? "", null);
  }
}
