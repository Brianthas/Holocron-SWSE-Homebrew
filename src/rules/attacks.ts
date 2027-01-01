import type { AbilityKey } from "../config/abilities.ts";
import { heldInTwo, type Grip, type WeaponHands } from "./inventory.ts";
import { total, untyped, type Breakdown, type Modifier } from "./modifiers.ts";

interface AbilityTerm { label: string; mod: number }

/** A weapon's damage. `own`: the weapon's dice before any extra; none for damage typed over (rules/npc.ts, typedDamage), which is one set. */
export interface Damage {
  dice: string;
  own?: string;
  /** The faces of the weapon's die, where a typed number stands in the place of the dice. */
  faces?: string;
  flat: Breakdown;
  formula: string;
}

/** What a weapon can use beyond STR and DEX, "as feats and Force talents allow" (rulings.md, Attacks). */
export const OTHER_ABILITIES: readonly AbilityKey[] = ["int", "wis", "cha"];

export interface WieldedWeapon {
  category: string; group: string; thrown?: boolean; hands?: WeaponHands; grip?: Grip;
  /** The player's choices; blank is automatic for the attack, and the attack's ability for the damage. */
  attackAbility?: string; damageAbility?: string;
}

/**
 * The abilities a weapon's attack and damage use. episode-vii, Weapons: "Melee weapons can use STR or
 * DEX for attack and damage"; "Two-handed weapons cannot use DEX but provide STR x 2 damage instead
 * of STR"; "Ranged weapons, including grenades, use DEX for attack and damage"; "Thrown weapons ...
 * may use STR or DEX". With Ataru a Lightsaber held in two hands may use DEX as well, twice for
 * damage. `legal` lists what the weapon takes by itself; `automatic` is the higher of those, STR on a
 * tie. A chosen ability that is `barred` does not count: DEX in two hands, and CHA in two hands for one with Noble
 * Fencing Style ("This effect only works on weapons wielded single handed"). `doubled`: the damage adds its ability twice.
 */
export function weaponAbilities(weapon: WieldedWeapon, mods: Record<AbilityKey, number>, hasAtaru: boolean, nobleFencing = false) {
  const melee = weapon.category === "melee";
  const twoHanded = melee && heldInTwo(weapon);
  const ataru = twoHanded && hasAtaru && weapon.group === "lightsabers";
  const dexBarred = twoHanded && !ataru;
  const legal: AbilityKey[] = dexBarred ? ["str"] : melee || weapon.thrown ? ["str", "dex"] : ["dex"];
  const automatic = legal.reduce((best, a) => (mods[a] > mods[best] ? a : best));
  const barred: AbilityKey[] = [...(dexBarred ? ["dex" as const] : []), ...(twoHanded && nobleFencing ? ["cha" as const] : [])];
  const chosen = (a = "") => (a && !barred.includes(a as AbilityKey) ? (a as AbilityKey) : null);
  const attack = chosen(weapon.attackAbility) ?? automatic;
  const damage = chosen(weapon.damageAbility) ?? attack;
  return { twoHanded, ataru, dexBarred, barred, legal, automatic, attack, damage, doubled: twoHanded && legal.includes(damage) };
}

/** An attack roll's bonus: base attack bonus + the attack ability's modifier + bonuses (core rulebook p144). */
export function weaponAttack({ bab, ability, bonuses = [] }: { bab: number; ability: AbilityTerm; bonuses?: readonly Modifier[] }): Breakdown {
  return total([untyped("Base attack bonus", bab), untyped(ability.label, ability.mod), ...bonuses]);
}

/**
 * A weapon's damage: weapon dice (plus any extra dice of the same size, and any of their own) + the damage ability's
 * modifier + half heroic level, rounded down, + bonuses (core rulebook p144; episode-vii, as above;
 * rulings.md: half level is added to damage on attacks). `doubled` adds the ability twice
 * (weaponAbilities). Returns the dice, the flat part as a breakdown, and the roll formula; zero terms are left out.
 */
export function weaponDamage({ dice, ability, heroicLevel, bonuses = [], extraDice = 0, fixedDice = [], doubled = false, levelLabel = "Half heroic level" }: {
  dice: string;
  ability: AbilityTerm;
  heroicLevel: number;
  bonuses?: readonly Modifier[];
  extraDice?: number;
  /** Extra dice of their own size, like "1d6". */
  fixedDice?: readonly string[];
  doubled?: boolean;
  levelLabel?: string;
}): Damage {
  const abilityTerm = doubled ? untyped(`${ability.label} x2 (${ability.mod})`, ability.mod * 2) : untyped(ability.label, ability.mod);
  const flat = total([abilityTerm, untyped(levelLabel, Math.floor(heroicLevel / 2)), ...bonuses]);
  const terms = flat.applied.filter((m) => m.value !== 0).map((m) => (m.value > 0 ? ` + ${m.value}` : ` - ${-m.value}`));
  const all = fixedDice.reduce(withDice, addDice(dice, extraDice));
  // The flat 1 of a tiny natural weapon is a die as soon as another joins it.
  return { dice: all, own: extraDice ? addDice(addDice(dice, 1), -1) : dice, flat, formula: `${all}${terms.join("")}` };
}

/**
 * A damage formula with another weapon's dice added (Twin Strike: "add the base damage dice of your
 * other Lightsaber"): dice of the same size join the leading term ("2d8 + 3" with "2d8" is "4d8 + 3"), so
 * the table enters one total; other dice follow it ("2d8 + 3" with "2d6" is "2d8 + 2d6 + 3"), and lead a
 * formula with none ("1 + 3").
 */
export function withDice(formula: string, dice: string): string {
  const lead = /^(\d+)d(\d+)/.exec(formula.trim());
  const add = /^(\d+)d(\d+)$/.exec(dice.trim());
  if (!add) throw new Error(`cannot add "${dice}" to "${formula}"`);
  if (!lead) return `${add[0]} + ${formula.trim()}`;
  const rest = formula.trim().slice(lead[0].length);
  return lead[2] === add[2] ? `${Number(lead[1]) + Number(add[1])}d${lead[2]}${rest}` : `${lead[0]} + ${add[0]}${rest}`;
}

/** "3d6" with one extra die is "4d6"; the flat 1 of a tiny natural weapon (rules/npc.ts) is a die with one face. A die expression that is not "NdM" cannot take extra dice. */
export function addDice(dice: string, extra: number): string {
  if (!extra) return dice;
  const match = /^(\d+)d(\d+)$/.exec(dice.trim() === "1" ? "1d1" : dice.trim());
  if (!match) throw new Error(`cannot add ${extra} dice to "${dice}"`);
  return `${Number(match[1]) + extra}d${match[2]}`;
}
