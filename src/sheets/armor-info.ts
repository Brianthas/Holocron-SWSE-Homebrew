import type { CharacterModel } from "../data/actor/character.ts";
import { ABILITIES, type AbilityKey } from "../config/abilities.ts";
import { armorFacts, armorText, type ArmorFields } from "../rules/armor.ts";
import { addsContext } from "./feat-info.ts";

const fieldsOf = (item: Item.Implementation) => item.system as unknown as ArmorFields;

/**
 * What armor says about itself (templates/item/armor-info.hbs), in its window and in a row opened on
 * the character sheet: what it changes while worn, its bonuses, and the rest of its text. `owner` is
 * the character that has it, or null.
 */
export async function armorInfo(item: Item.Implementation, owner: Actor.Implementation | null) {
  const armor = fieldsOf(item);
  const character = owner?.type === "character" ? (owner.system as CharacterModel) : null;
  const mods = character ? Object.fromEntries(ABILITIES.map((a) => [a, character.scores[a].mod])) as Record<AbilityKey, number> : null;
  const idle = !character ? "" : !armor.worn ? "Counts while worn" : !character.armorProficient ? "Needs Armor Proficiency" : "";
  return {
    unproficient: character && !character.armorProficient ? owner?.name : "", facts: armorFacts(armor, mods), adds: addsContext(item, owner, idle),
    text: await foundry.applications.ux.TextEditor.implementation.enrichHTML(armorText(armor), { relativeTo: item } as never),
  };
}

/** Armor sent to chat: the same lines, without the numbers of the character that has it. */
export function armorPost(item: Item.Implementation): string {
  const armor = fieldsOf(item);
  const adds = addsContext(item, null).map((a) => a.text).join("; ");
  const lines = [...armorFacts(armor, null), ...(adds ? [{ label: "Adds", text: adds }] : [])];
  return lines.map((f) => `<p><b>${f.label}:</b> ${foundry.utils.escapeHTML(f.text)}</p>`).join("") + armorText(armor);
}
