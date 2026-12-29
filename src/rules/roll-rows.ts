import { addDice, withDice, type weaponDamage } from "./attacks.ts";
import { total, type Breakdown, type Modifier } from "./modifiers.ts";
import { TYPED } from "./npc.ts";

/**
 * A roll taken apart for its popup (apps/roll-popup.ts): each term and each set of dice is a row with a
 * switch, and the roll is put together again from the rows that are on. Pure.
 */

/** A flat term. `id` is its label and which one of that label it is, so its switch keeps when the rest is worked out again. */
export interface RollRow extends Modifier { id: string; on: boolean; added?: true }
/** Dice of a damage roll. `base` are the weapon's own, which cannot be switched off. */
export interface DiceRow { id: string; label: string; dice: string; on: boolean; base?: true; added?: true }
export interface DamageRows { dice: DiceRow[]; flat: RollRow[] }

const numbered = () => {
  const seen = new Map<string, number>();
  return (label: string): string => {
    const n = (seen.get(label) ?? 0) + 1;
    seen.set(label, n);
    return `${label}#${n}`;
  };
};

/**
 * A breakdown's rows. A conditional bonus starts off, for the player to judge. One that names creatures is no
 * row: each target's own total has it (modifiers.ts, versus).
 */
export function rowsOf(b: Breakdown): RollRow[] {
  const id = numbered();
  return [...b.applied, ...b.suppressed, ...b.situational].filter((m) => m.value !== 0 && !m.against).map((m) => ({ ...m, id: id(m.label), on: !m.condition }));
}

/** The rows that are on, as terms: a condition the player switched on is met. */
const terms = (rows: readonly RollRow[]): Modifier[] => rows.filter((r) => r.on).map(({ label, value, type }) => ({ label, value, type }));

/** The total of the rows that are on, stacked by type. `versus`: the bonuses against named creatures, kept beside it. */
export const rowTotal = (rows: readonly RollRow[], versus: readonly Modifier[] = []): Breakdown => total([...terms(rows), ...versus]);

/** The ids of rows that are on and add nothing, since a higher bonus of their type is on too. */
export function beaten(rows: readonly RollRow[]): Set<string> {
  const on = rows.filter((r) => r.on), list = terms(rows), { suppressed } = total(list);
  return new Set(on.filter((_, i) => suppressed.includes(list[i]!)).map((r) => r.id));
}

/**
 * A weapon's damage as rows: its own dice, then `extra` dice of its size by what gives them, which
 * `damage` already counts, then `more`: a power's or another weapon's dice, which it does not.
 */
export function damageRows(
  damage: ReturnType<typeof weaponDamage>, weapon: string, extra: readonly { label: string; value: number }[] = [], more: readonly { label: string; dice: string }[] = [],
): DamageRows {
  const id = numbered();
  const faces = /^\d+d(\d+)$/.exec(damage.dice)?.[1];
  const given = extra.filter((e) => e.value > 0), n = given.reduce((sum, e) => sum + e.value, 0);
  // Damage typed over is one set of dice, whatever it was made of (rules/npc.ts, typedDamage).
  const split = n > 0 && !damage.flat.applied.some((m) => m.label === TYPED);
  const row = (label: string, dice: string): DiceRow => ({ id: id(label), label, dice, on: true });
  // Typed damage with no dice has its number in the place of the dice, and a flat total of 0.
  const flat = damage.flat.total === total(damage.flat.applied).total ? rowsOf(damage.flat) : [];
  return {
    dice: [
      { ...row(weapon, split ? addDice(damage.dice, -n) : damage.dice), base: true },
      ...(split ? given.map((e) => row(e.label, `${e.value}d${faces}`)) : []),
      ...more.map((m) => row(m.label, m.dice)),
    ],
    flat,
  };
}

/** The damage roll of the rows that are on: its formula, and the flat part. */
export function damageOf({ dice, flat }: DamageRows): { formula: string; flat: Breakdown } {
  const sum = rowTotal(flat);
  const numbers = sum.applied.filter((m) => m.value !== 0).map((m) => (m.value > 0 ? ` + ${m.value}` : ` - ${-m.value}`)).join("");
  const base = dice.find((d) => d.base)?.dice ?? "0";
  return { formula: dice.filter((d) => d.on && !d.base).map((d) => d.dice).reduce(withDice, `${base}${numbers}`), flat: sum };
}

/**
 * What is typed for a row of one's own: "2", "+2", "-1", or for damage dice as well, "2d6". Null for
 * anything else, and for 0.
 */
export function rowEntry(text: string, diceToo: boolean): { value: number } | { dice: string } | null {
  const t = text.replace(/\s+/g, "").replace(/\u2212/g, "-").toLowerCase();
  if (diceToo && /^\+?[1-9]\d*d[1-9]\d*$/.test(t)) return { dice: t.replace("+", "") };
  return /^[+-]?\d+$/.test(t) && Number(t) !== 0 ? { value: Number(t) } : null;
}
