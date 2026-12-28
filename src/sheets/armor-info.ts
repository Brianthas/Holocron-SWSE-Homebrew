import type { CharacterModel } from "../data/actor/character.ts";
import { isStatted } from "../data/actor/kinds.ts";
import { ABILITIES, type AbilityKey } from "../config/abilities.ts";
import { armorFacts, armorText, type ArmorFields, type ItemFact } from "../rules/armor.ts";
import { addsContext } from "./feat-info.ts";

const fieldsOf = (item: Item.Implementation) => item.system as unknown as ArmorFields;

/**
 * What armor says about itself (templates/item/gear-info.hbs), in its window and in a row opened on
 * the character sheet: what it changes while worn, its bonuses, and the rest of its text. `owner` is
 * the character that has it, or null.
 */
export async function armorInfo(item: Item.Implementation, owner: Actor.Implementation | null) {
  const armor = fieldsOf(item);
  const character = isStatted(owner) ? (owner.system as CharacterModel) : null;
  const mods = character ? Object.fromEntries(ABILITIES.map((a) => [a, character.scores[a].mod])) as Record<AbilityKey, number> : null;
  const idle = !character ? "" : !armor.worn ? "Counts while worn" : !character.armorProficient ? "Needs Armor Proficiency" : "";
  return {
    heading: "While worn", unproficient: character && !character.armorProficient ? owner?.name : "", facts: armorFacts(armor, mods), adds: addsContext(item, owner, idle),
    text: await foundry.applications.ux.TextEditor.implementation.enrichHTML(armorText(armor), { relativeTo: item } as never),
  };
}

/** An item's lines, its bonuses and the rest of its text, as posted to chat. */
export function factsPost(item: Item.Implementation, facts: ItemFact[], text: string): string {
  const adds = addsContext(item, null).map((a) => a.text).join("; ");
  return [...facts, ...(adds ? [{ label: "Adds", text: adds }] : [])].map((f) => `<p><b>${f.label}:</b> ${foundry.utils.escapeHTML(f.text)}</p>`).join("") + text;
}

/** Armor sent to chat: the same lines, without the numbers of the character that has it. */
export const armorPost = (item: Item.Implementation): string => factsPost(item, armorFacts(fieldsOf(item), null), armorText(fieldsOf(item)));
