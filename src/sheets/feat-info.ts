import { doesNothing, systemNote } from "../config/automated.ts";
import { describeChange } from "../effects/describe.ts";
import { fillChoice } from "../effects/selectors.ts";
import { prereqHtml, requirements, requirementState, withChoice, type PrereqNode } from "../rules/prerequisites.ts";
import { choiceLabel, choiceListOf, optionsFor } from "./choice.ts";
import { prereqCharacter, traditionTrees } from "./prereq-character.ts";

/** A feat's or talent's stored fields (src/data/item/models.ts). */
export interface FeatFields {
  tree?: string; action: string; repeatable: boolean; choice: string; choiceList: string; description: string;
  prerequisite: { text: string; nodes: PrereqNode | null };
}
export interface StoredChange { key: string; type: string; value: unknown; bonusType: string; condition: string; phase: string }

const escape = (s: string) => foundry.utils.escapeHTML(s);
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const fieldsOf = (item: Item.Implementation) => item.system as unknown as FeatFields;

/** Every change on the item's effects, as stored. */
export function changesOf(item: Item.Implementation): { effect: ActiveEffect.Implementation; index: number; change: StoredChange }[] {
  return (item.effects.contents as ActiveEffect.Implementation[]).flatMap((effect) =>
    (effect.toObject().system as unknown as { changes: StoredChange[] }).changes.map((change, index) => ({ effect, index, change })));
}

/**
 * What a feat or talent says about itself (templates/item/feat-info.hbs), in its window and in a row
 * opened on the character sheet: what it was taken for, what it adds, what the system does for it,
 * its prerequisites and its text. `owner` is the character that has it, or null.
 */
export async function featInfo(item: Item.Implementation, owner: Actor.Implementation | null) {
  return {
    taken: await takenContext(item, owner), adds: addsContext(item, owner), automated: systemNote(item.type, item.name, fieldsOf(item).description),
    prerequisites: await prerequisitesContext(item, owner),
    text: await foundry.applications.ux.TextEditor.implementation.enrichHTML(fieldsOf(item).description, { relativeTo: item } as never),
  };
}

/** "Taken for", on a character: the choices open to it, with the one made. */
async function takenContext(item: Item.Implementation, owner: Actor.Implementation | null) {
  const list = choiceListOf(item);
  if (!list) return null;
  const { choice } = fieldsOf(item);
  if (!owner) return { unowned: true };
  const { options, none } = await optionsFor(owner, item);
  const all = choice && !options.some((o) => o.value === choice) ? [{ value: choice, label: choiceLabel(choice) }, ...options] : options;
  return { options: all.map((o) => ({ ...o, selected: o.value === choice })), chosen: Boolean(choice), none: all.length ? "" : none };
}

/**
 * Each change in words, and whether it counts: not while it waits for a choice, is conditional, or is
 * switched off. `idle`: why none of them count, if the item is not in use.
 */
export function addsContext(item: Item.Implementation, owner: Actor.Implementation | null, idle = "") {
  const { choice } = fieldsOf(item);
  return changesOf(item).map(({ effect, change }) => {
    const key = fillChoice(change.key, choice);
    const why = effect.disabled ? "Switched off" : doesNothing(item.type, item.name) ? "Does nothing" : idle ? idle : key === null ? "Waits for the choice above" : !change.condition ? "" : /^(attack|damage|critical)\./.test(change.key) ? "Off in the roll popup until you tick it" : change.type === "bonus" ? "Listed with the total, not added to it" : "Offered when you roll the skill";
    return { text: capital(describeChange({ ...change, key: key ?? change.key })), why: owner ? why : "", counts: Boolean(owner) && !why };
  });
}

/**
 * One line for each requirement. A talent's are ticked or crossed against the character that has it;
 * one the rules here do not read is only listed. A feat's are never marked: they are negotiable at
 * this table (Bryan, 2026-09-23). An NPC's are never marked either.
 */
async function prerequisitesContext(item: Item.Implementation, owner: Actor.Implementation | null) {
  const { prerequisite: p, choice } = fieldsOf(item);
  const marked = item.type === "talent" && owner?.type === "character" ? prereqCharacter(owner, await traditionTrees(), item.id ?? "") : null;
  const node = p.nodes ?? (p.text ? { text: p.text, type: "TEXT" } : null);
  const list = requirements(node && withChoice(node, choice ? choiceLabel(choice) : ""))
    .map((n) => ({ html: prereqHtml(n.text, [], escape), state: marked ? requirementState(n, marked) : "" }));
  return {
    list, negotiable: item.type === "feat" && list.length > 0,
    missing: list.some((r) => r.state === "unmet") ? `${owner?.name} does not meet every prerequisite.` : "",
    unread: list.some((r) => r.state === "unread"),
  };
}
