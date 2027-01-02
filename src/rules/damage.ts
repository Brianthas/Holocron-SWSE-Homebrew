/**
 * Attack results and damage application (mockup 2, signed off 2026-09-24; rulings.md, Combat).
 * Pure: the chat cards read the live documents and pass plain values in.
 */

import { hitsSquare } from "./area.ts";

/** How an attack card judged one target, or how a damage card was told to treat it. `wide`: in the area of an attack that missed its square. */
export type Outcome = "hit" | "crit" | "miss" | "wide" | "nodefense" | "untargeted" | "selected" | "half" | "deflected" | "willing";

/**
 * A natural 20 always hits and is a critical; a natural 1 always misses (rulings.md, Combat).
 * Otherwise the attack hits when the total equals or beats Reflex Defense; with no Reflex Defense
 * known there is no verdict. A hit is a critical from the natural roll `from` up ("if you roll anything other than a
 * Natural 20 and still miss the target, you do not score a Critical Hit"), by `margin` over Reflex Defense (Tempered
 * Aggression), and on a Dying target ("Attacks against a Dying character are considered critical hits", episode-vii).
 * `caught`: in the area of an attack aimed at another creature, where no hit is a critical (rulings.md, Combat).
 * `square`: the attack's own total, when it is made at a square. That must hit first (rules/area.ts); then a natural 20
 * hits everyone in the area, any other roll is compared to each Reflex Defense, and nothing is a critical.
 */
export function attackOutcome(
  natural: number, total: number, reflex: number | null, { from = 20, margin, dying = false, caught = false, square }: { from?: number; margin?: number | undefined; dying?: boolean | undefined; caught?: boolean | undefined; square?: number | undefined } = {},
): "hit" | "crit" | "miss" | "wide" | "nodefense" {
  if (square !== undefined) {
    if (!hitsSquare(natural, square)) return "wide";
    if (natural !== 20 && reflex === null) return "nodefense";
    return natural === 20 || total >= (reflex ?? 0) ? "hit" : "miss";
  }
  if (natural === 20) return caught ? "hit" : "crit";
  if (natural === 1) return "miss";
  if (reflex === null) return "nodefense";
  if (total < reflex) return "miss";
  if (caught) return "hit";
  return natural >= from || dying || (margin !== undefined && total - reflex >= margin) ? "crit" : "hit";
}

/**
 * Whether an attack's damage is a critical's: on a natural 20, on a critical against any target, and from the
 * natural roll `from` up with nothing to compare it to, since it is one if it hits. Never at a square.
 */
export const isCritical = (natural: number, from: number, outcomes: readonly Outcome[], square = false): boolean =>
  !square && (natural === 20 || outcomes.includes("crit") || (natural >= from && outcomes.every((o) => o === "nodefense")));

/** The GM's line under a target: the margin, or the die that decided it. */
export function marginText(reflex: number | null, total: number, natural: number): string {
  if (reflex === null) return "no Reflex Defense set";
  if (natural === 20 || natural === 1) return `vs Reflex ${reflex}, natural ${natural}`;
  return total >= reflex ? `vs Reflex ${reflex}, by ${total - reflex}` : `vs Reflex ${reflex}, missed by ${reflex - total}`;
}

/** What a damage roll carries into each target's row. `group` is the weapon group key; `before`, a critical's damage before its multiplier; `evadable`, its half on a miss is a weapon's, which Evasion takes away; `area`, an area attack, which Evasion halves on a hit too. */
export interface DamageRoll { total: number; before?: number | undefined; type: string; group: string; groupLabel: string; halfOnMiss: boolean; evadable?: boolean | undefined; area?: boolean | undefined }

/**
 * What the card knows about a target. `organic` is null when the target has no statblock to say;
 * `reductions` is each Damage Reduction it has: worn armor's, a class's, a creature's own. `evasion`: it has that talent.
 */
export interface DamageTarget { organic: boolean | null; reductions: readonly Reduction[]; evasion?: boolean }

/** A Damage Reduction and what gives it. `bypass` is the weapon group that ignores it, blank when none does (a DR written /-). */
export interface Reduction { name: string; dr: number; bypass: string }

/** Every Damage Reduction that takes something off, the highest first. */
export const reductionsOf = (all: readonly Reduction[]): Reduction[] => all.filter((r) => r.dr > 0).sort((a, b) => b.dr - a.dr);

export interface Chip { text: string; immune?: boolean }

const halve = (n: number) => Math.floor(n / 2);

/**
 * One target's damage, with a chip for each step that changed it, in this order: a miss (none, or
 * half for a half-on-a-miss weapon, which a target with Evasion does not take) or a half, chosen by hand or Evasion's of an area attack that hit, of the damage before the multiplier where a
 * critical was another target's, immunity by type ("Droids and all
 * other non-organic targets are immune to Stun Damage. Organic targets are immune to Ion Damage.",
 * episode-vii), then Damage Reduction unless the weapon's group bypasses it: "When a character with multiple types of
 * damage reduction takes damage, use whichever damage reduction value most benefits the character" (core rulebook, page
 * 158). Halving comes before DR, and DR applies to every type, Stun included (rulings.md, Combat).
 */
export function damageFor(target: DamageTarget, outcome: Outcome, roll: DamageRoll): { n: number; chips: Chip[] } {
  let n = (outcome === "hit" || outcome === "miss") && roll.before !== undefined ? roll.before : roll.total;
  const chips: Chip[] = [];
  // A successful Block or Deflect negates the attack (rulings.md, Dueling Stance).
  if (outcome === "deflected") return { n: 0, chips: [{ text: "Dueling Stance: negated" }] };
  // A willing creature only moved by Move Object takes none of its damage (Bryan, 2026-12-09).
  if (outcome === "willing") return { n: 0, chips: [{ text: "Willing: no damage" }] };
  if (outcome === "wide") return { n: 0, chips: [{ text: "Missed the area: no damage" }] };
  if (outcome === "miss" && !roll.halfOnMiss) return { n: 0, chips: [{ text: "Miss: no damage" }] };
  // "if they have evasion they take no damage" (rulings.md, Combat).
  if (outcome === "miss" && (roll.evadable || roll.area) && target.evasion) return { n: 0, chips: [{ text: "Evasion: no damage" }] };
  if (outcome === "hit" && n !== roll.total) chips.push({ text: `No critical (${roll.total} to ${n})` });
  if (outcome === "miss" || outcome === "half") {
    chips.push({ text: `${outcome === "miss" ? "Miss: half" : "Half"} (${n} to ${halve(n)})` });
    n = halve(n);
  } else if (roll.area && target.evasion) {
    // Evasion: "If you are hit by an Area Attack, you take half damage if the attack hit you."
    chips.push({ text: `Evasion: half (${n} to ${halve(n)})` });
    n = halve(n);
  }
  if (roll.type === "Stun" && target.organic === false) return { n: 0, chips: [...chips, { text: "Droid: immune to Stun", immune: true }] };
  if (roll.type === "Ion" && target.organic === true) return { n: 0, chips: [...chips, { text: "Organic: immune to Ion", immune: true }] };
  const all = reductionsOf(target.reductions), bypassed = (r: Reduction) => Boolean(r.bypass) && r.bypass === roll.group;
  const best = all.find((r) => !bypassed(r));
  if (best) {
    const after = Math.max(0, n - best.dr);
    chips.push({ text: `${best.name} DR ${best.dr} (${n} to ${after})` });
    n = after;
  } else for (const r of all) chips.push({ text: `${r.name} DR ${r.dr}: bypassed by ${roll.groupLabel.toLowerCase()}` });
  return { n, chips };
}

/**
 * Damage taken: temporary hit points absorb it first (rulings.md, Hit points and healing), the rest
 * comes off hit points, which may go below 0 (Dying, then Dead below minus the maximum; Death). With
 * `knocks` it stops at 0, where it knocks the target out, and takes nothing from one already below.
 */
export function takeDamage(hp: number, temp: number, n: number, knocks = false): { hp: number; temp: number; fromTemp: number; fromHp: number; out: boolean } {
  const fromTemp = Math.min(Math.max(temp, 0), n), rest = n - fromTemp;
  const fromHp = knocks ? Math.min(rest, Math.max(hp, 0)) : rest;
  return { hp: hp - fromHp, temp: temp - fromTemp, fromTemp, fromHp, out: knocks && rest > 0 && hp >= 0 && hp === fromHp };
}

/** Whether damage of this type knocks out in place of killing: Stun a person, Ion a droid (rulings.md, Combat). Each does nothing to the other. */
export const knocksOut = (type: string): boolean => type === "Stun" || type === "Ion";
