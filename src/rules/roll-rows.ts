import { addDice, withDice, type Damage } from "./attacks.ts";
import { largerDice } from "./criticals.ts";
import { total, type Breakdown, type Modifier } from "./modifiers.ts";

/**
 * A roll taken apart for its popup (apps/roll-popup.ts): each term and each set of dice is a row with a
 * switch, and the roll is put together again from the rows that are on. Pure.
 */

/** A flat term. `id` is its label and which one of that label it is, so its switch keeps when the rest is worked out again. */
export interface RollRow extends Modifier { id: string; on: boolean; added?: true }
/**
 * Dice of a damage roll. `base` are the weapon's own, which cannot be switched off; `sized` are more of their size. `copies`: how many times the
 * talent that gives them was taken, all on one row. `critical`: rolled on a critical alone and added after the multiplier, a crystal's (rules/crystals.ts).
 */
export interface DiceRow { id: string; label: string; dice: string; on: boolean; condition?: string; copies?: number; base?: true; sized?: true; added?: true; critical?: true }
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

/** What the switches of one feat or talent share: the attack penalty and the extra die of Rapid Shot are one choice. Null for a row on its own. */
export const linkOf = (row: { label: string; condition?: string | null }): string | null => (row.condition ? `${row.label}|${row.condition}` : null);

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
 * A weapon's damage as rows: its own dice, then `extra` dice by what gives them, of the weapon's size or
 * their own, then `more`: a power's or another weapon's dice. `damage` already counts the extra dice with no
 * condition; one with a condition starts off, for the player to judge, unless that is a critical, which the card knows. A talent taken more than once is one
 * row (rulings.md, Attacks).
 */
export function damageRows(
  damage: Damage, weapon: string, extra: readonly { label: string; value: number | string; condition?: string; critical?: true }[] = [], more: readonly { label: string; dice: string }[] = [],
): DamageRows {
  const id = numbered();
  const faces = /\d+d(\d+)/.exec(damage.dice)?.[1] ?? damage.faces ?? "1";
  // Damage typed over is one set of dice, whatever it was made of (rules/npc.ts, typedDamage).
  const given = damage.own === undefined ? extra.filter((e) => e.condition) : extra;
  const fewer = given.reduce((n, e) => (typeof e.value === "number" && e.value < 0 ? n + e.value : n), 0);
  const joined = new Map<string, { label: string; condition?: string | undefined; n: number; faces: string; copies: number; sized: boolean; critical: boolean }>();
  for (const { label, value, condition, critical = false } of given) {
    const [n, size] = typeof value === "number" ? [value, null] : value.split("d");
    if (Number(n) < 0) continue;
    const key = [label, condition, size].join("|"), row = joined.get(key);
    if (row) Object.assign(row, { n: row.n + Number(n), copies: row.copies + 1 });
    else joined.set(key, { label, condition, n: Number(n), faces: size ?? faces, copies: 1, sized: !size, critical });
  }
  // Typed damage with no dice has its number in the place of the dice, and a flat total of 0.
  const flat = damage.flat.total === total(damage.flat.applied).total ? rowsOf(damage.flat) : [];
  return {
    dice: [
      { id: id(weapon), label: weapon, dice: damage.own === undefined ? damage.dice : addDice(damage.own, fewer), on: true, base: true },
      ...[...joined.values()].map((e): DiceRow => ({
        id: id(e.label), label: e.label, dice: `${e.n}d${e.faces}`, on: !e.condition || e.critical, ...(e.condition ? { condition: e.condition } : {}), ...(e.copies > 1 ? { copies: e.copies } : {}), ...(e.sized ? { sized: true } : {}), ...(e.critical ? { critical: true } : {}),
      })),
      ...more.map((m): DiceRow => ({ id: id(m.label), label: m.label, dice: m.dice, on: true })),
    ],
    flat,
  };
}

/** The damage roll of the rows that are on: its formula, without the dice only a critical adds, and the flat part. */
export function damageOf({ dice, flat }: DamageRows): { formula: string; flat: Breakdown } {
  const sum = rowTotal(flat);
  const numbers = sum.applied.filter((m) => m.value !== 0).map((m) => (m.value > 0 ? ` + ${m.value}` : ` - ${-m.value}`)).join("");
  const base = dice.find((d) => d.base)?.dice ?? "0";
  return { formula: dice.filter((d) => d.on && !d.base && !d.critical).map((d) => d.dice).reduce(withDice, `${base}${numbers}`), flat: sum };
}

/** The rows of an unarmed critical with Tae-Jitsu Training: the attack's own dice one step larger. */
export const largerRows = ({ dice, flat }: DamageRows): DamageRows => ({ dice: dice.map((d) => (d.base || d.sized ? { ...d, dice: largerDice(d.dice) } : d)), flat });

/** A label as a roll's formula takes one: square brackets would end it. */
export const rollLabel = (label: string): string => label.replace(/\[/g, "(").replace(/\]/g, ")");

const PLAIN_DICE = /^\d+(d\d+)?$/;

/** Dice as a formula with what each set is from: "2d8[Lightsaber] + 1d6[Sentinel Strike]". Damage typed over can be several sets. */
export const labelledDice = (dice: readonly { label: string; dice: string }[]): string =>
  dice.map((d) => `${PLAIN_DICE.test(d.dice) ? d.dice : `(${d.dice})`}[${rollLabel(d.label)}]`).join(" + ");

/**
 * What is typed for a row of one's own: "2", "+2", "-1", or for damage dice as well, "2d6". Null for
 * anything else, and for 0.
 */
export function rowEntry(text: string, diceToo: boolean): { value: number } | { dice: string } | null {
  const t = text.replace(/\s+/g, "").replace(/\u2212/g, "-").toLowerCase();
  if (diceToo && /^\+?[1-9]\d*d[1-9]\d*$/.test(t)) return { dice: t.replace("+", "") };
  return /^[+-]?\d+$/.test(t) && Number(t) !== 0 ? { value: Number(t) } : null;
}
