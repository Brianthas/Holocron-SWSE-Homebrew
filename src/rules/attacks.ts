import { total, untyped, type Breakdown, type Modifier } from "./modifiers.ts";

interface AbilityTerm { label: string; mod: number }

/**
 * An attack roll's bonus: base attack bonus + the attack ability's modifier + bonuses (core rulebook
 * p144). Ranged weapons use DEX (episode-vii: "Ranged weapons, including grenades, use DEX for attack
 * and damage"); melee weapons use STR, or DEX where the character chooses it (episode-vii: "Melee
 * weapons can use STR or DEX for attack and damage").
 */
export function weaponAttack({ bab, ability, bonuses = [] }: { bab: number; ability: AbilityTerm; bonuses?: readonly Modifier[] }): Breakdown {
  return total([untyped("Base attack bonus", bab), untyped(ability.label, ability.mod), ...bonuses]);
}

/**
 * A weapon's damage: weapon dice (plus any extra dice of the same size) + the damage ability's
 * modifier + half heroic level, rounded down, + bonuses (core rulebook p144; episode-vii, as above;
 * rulings.md: half level is added to damage on attacks). A two-handed weapon adds the ability twice
 * (episode-vii, Weapons: "Two-handed weapons cannot use DEX but provide STR x 2 damage instead of
 * STR"). Returns the flat part as a breakdown and the roll formula; zero terms are left out.
 */
export function weaponDamage({ dice, ability, heroicLevel, bonuses = [], extraDice = 0, twoHanded = false }: {
  dice: string;
  ability: AbilityTerm;
  heroicLevel: number;
  bonuses?: readonly Modifier[];
  extraDice?: number;
  twoHanded?: boolean;
}): { flat: Breakdown; formula: string } {
  const abilityTerm = twoHanded ? untyped(`${ability.label} x 2`, ability.mod * 2) : untyped(ability.label, ability.mod);
  const flat = total([abilityTerm, untyped("Half heroic level", Math.floor(heroicLevel / 2)), ...bonuses]);
  const terms = flat.applied.filter((m) => m.value !== 0).map((m) => (m.value > 0 ? ` + ${m.value}` : ` - ${-m.value}`));
  return { flat, formula: `${addDice(dice, extraDice)}${terms.join("")}` };
}

/**
 * A damage formula with another weapon's dice added (Twin Strike: "add the base damage of your other
 * Lightsaber"): dice of the same size join the leading term ("2d8 + 3" with "2d8" is "4d8 + 3"), so
 * the table enters one total; other dice follow it ("2d8 + 3" with "2d6" is "2d8 + 2d6 + 3").
 */
export function withDice(formula: string, dice: string): string {
  const lead = /^(\d+)d(\d+)/.exec(formula.trim());
  const add = /^(\d+)d(\d+)$/.exec(dice.trim());
  if (!lead || !add) throw new Error(`cannot add "${dice}" to "${formula}"`);
  const rest = formula.trim().slice(lead[0].length);
  return lead[2] === add[2] ? `${Number(lead[1]) + Number(add[1])}d${lead[2]}${rest}` : `${lead[0]} + ${add[0]}${rest}`;
}

/** "3d6" with one extra die is "4d6". A die expression that is not "NdM" cannot take extra dice. */
export function addDice(dice: string, extra: number): string {
  if (!extra) return dice;
  const match = /^(\d+)d(\d+)$/.exec(dice.trim());
  if (!match) throw new Error(`cannot add ${extra} dice to "${dice}"`);
  return `${Number(match[1]) + extra}d${match[2]}`;
}
