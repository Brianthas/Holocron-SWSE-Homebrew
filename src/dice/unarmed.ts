import type { CharacterModel } from "../data/actor/character.ts";

/** The unarmed attack's id on the sheet and on attack cards (16 characters, as a document id must be). */
export const UNARMED_ID = "holocronUnarmed0";

/** The unarmed attack's picture, one of Foundry's own. */
export const UNARMED_PICTURE = "icons/skills/melee/unarmed-punch-fist.webp";

/**
 * The unarmed attack's name on the sheet, its pin and its cards: the worn gloves, if any, in brackets,
 * with "off" when switched off. Combat Gloves are Physical either way, so the type tag cannot show it.
 */
export const unarmedName = (unarmed: { glove: string | null; gloveOff: boolean }): string =>
  unarmed.glove ? `Unarmed (${unarmed.glove}${unarmed.gloveOff ? ", off" : ""})` : "Unarmed";

/**
 * The character's unarmed attack as a weapon Item built in memory and never stored, so the attack and
 * damage cards, next-attack buffs and pins treat it as a weapon. Null for a size with no unarmed die.
 */
export function unarmedItem(actor: Actor.Implementation): Item.Implementation | null {
  const unarmed = (actor.system as CharacterModel).unarmed;
  if (!unarmed) return null;
  const { category, group, damage, damageTypes, damageType } = unarmed;
  const system = { category, group, damage, damageTypes, damageType, unarmed: true };
  return new Item.implementation(
    { _id: UNARMED_ID, name: unarmedName(unarmed), type: "weapon", img: UNARMED_PICTURE, system } as never,
    { parent: actor } as never,
  ) as Item.Implementation;
}

/** An item by id, the unarmed attack's id included. */
export const weaponOf = (actor: Actor.Implementation | null | undefined, id: string): Item.Implementation | null =>
  !actor ? null : id === UNARMED_ID ? unarmedItem(actor) : ((actor.items.get(id) as Item.Implementation | undefined) ?? null);
