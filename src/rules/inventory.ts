/**
 * Carrying (episode-vii, Equipment). Items take Light or Kit slots by size; carried items use them.
 * An item in hands uses none (Bryan, 2026-12-10: "if its in hands its not stowed, and the weight is
 * specifically for stowed items"); of a stack in hands, one is held and the rest are carried.
 * "Integrated Equipment takes up twice as many slots." Worn armor uses none. A Lightsaber floating with Kinetic Combat is in no hand and uses
 * none either; it goes in and out of that state with its token (src/kinetic/sabers.ts), never by hand.
 */

export const SLOT_SIZES = ["light", "twoLight", "kit", "twoKits", "none"] as const;
export const CARRY_STATES = ["carried", "hands", "stowed"] as const;
export type SlotSize = (typeof SLOT_SIZES)[number];
export type Carry = (typeof CARRY_STATES)[number] | "floating";

const UNITS: Record<SlotSize, { light: number; kit: number }> = {
  light: { light: 1, kit: 0 },
  twoLight: { light: 2, kit: 0 },
  kit: { light: 0, kit: 1 },
  twoKits: { light: 0, kit: 2 },
  none: { light: 0, kit: 0 },
};

export const CARRY_LABELS: Record<Carry, string> = { carried: "Carried", hands: "In hands", stowed: "Stowed", floating: "Floating" };
export const SLOT_LABELS: Record<SlotSize, string> = { light: "Light", twoLight: "2 Light", kit: "Kit", twoKits: "2 Kits", none: "" };

/** The hands a weapon is made for; one made for either is held as its grip says. */
export const WEAPON_HANDS = ["one", "two", "either"] as const;
export type WeaponHands = (typeof WEAPON_HANDS)[number];
export type Grip = "one" | "two";
export const heldInTwo = (weapon: { hands?: WeaponHands; grip?: Grip }): boolean =>
  weapon.hands === "two" || (weapon.hands === "either" && weapon.grip === "two");

export interface CarriedItem { slot: SlotSize; carry: Carry; quantity?: number; integrated?: boolean; hands?: WeaponHands; grip?: Grip; double?: boolean }

/** Light and Kit slots the carried items use, and a stack in hands beyond the one held. */
export function slotsUsed(items: readonly CarriedItem[]): { light: number; kit: number } {
  let light = 0;
  let kit = 0;
  for (const item of items) {
    if (item.carry === "stowed" || item.carry === "floating") continue;
    const units = UNITS[item.slot] ?? UNITS.light;
    const count = Math.max(0, (item.quantity ?? 1) - (item.carry === "hands" ? 1 : 0)) * (item.integrated ? 2 : 1);
    light += units.light * count;
    kit += units.kit * count;
  }
  return { light, kit };
}

/**
 * A droid's installed system: "Each System takes up, at least, one Light slot per system. Hidden Systems take
 * up twice as many slots as normal." A frame or locomotion element has no size: "Do not factor in frame and
 * locomotion elements into carrying capacity" (droids page, Systems). A removed one uses nothing.
 */
export interface DroidSystemSize { slot: SlotSize; hidden: boolean; installed: boolean }
export const systemCarried = ({ slot, hidden, installed }: DroidSystemSize): CarriedItem => ({ slot, integrated: hidden, carry: installed ? "carried" : "stowed" });

/**
 * An equipment item's or droid system's size, cycled by hand: none, Light, Kit, none (the SWSE fork's equipment tab).
 * Gear the house tables do not list converts as "none", and the player sets it.
 */
export function nextSize(current: SlotSize): SlotSize {
  return current === "none" ? "light" : current === "light" ? "kit" : "none";
}

/** A character's hands. */
export const HANDS = 2;

/**
 * The hands an item takes. A Light item is "any item you can easily grasp in one hand", as is gear
 * with no size. Kits "are assumed to require both hands to carry", as are 2 Kit items, weapons held in
 * two hands and double weapons, the Light Lightsaber Staff among them (rulings.md, Equipment). A double
 * weapon's `hands` stay "one": it uses STR or DEX as two single-handed weapons do (rules/attacks.ts).
 */
export function handsFor(item: { slot?: SlotSize; hands?: WeaponHands; grip?: Grip; double?: boolean }): number {
  return heldInTwo(item) || item.double || item.slot === "kit" || item.slot === "twoKits" ? 2 : 1;
}

/** The hands free beside the items already in hands. */
export function handsFree(items: readonly CarriedItem[]): number {
  return HANDS - items.filter((i) => i.carry === "hands").reduce((n, i) => n + handsFor(i), 0);
}

/** The carry state after Carried, In hands, Stowed: an item goes to the hands if they have room for it. */
export function nextCarry(current: Carry, hands: number, free: number): Carry {
  if (current === "carried") return hands <= free ? "hands" : "stowed";
  if (current === "hands") return "stowed";
  return "carried";
}
