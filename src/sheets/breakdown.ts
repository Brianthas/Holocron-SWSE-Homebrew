import type { Breakdown, Modifier } from "../rules/modifiers.ts";
import type { DiceRow } from "../rules/roll-rows.ts";

export const signed = (n: number): string => (n < 0 ? `${n}` : `+${n}`);
const escape = (s: string) => foundry.utils.escapeHTML(s);

/**
 * A breakdown as tooltip HTML: each counted term, then any typed bonus that did not stack, then the
 * conditional bonuses, which are not in the total; one still +0 at this level is left out. `dice`: conditional dice, listed the same way.
 */
export function breakdownHtml(title: string, b: Breakdown, dice: readonly DiceRow[] = []): string {
  const typed = (m: Modifier) => (m.type ? ` (${escape(m.type)})` : "");
  const rows = b.applied.map((m) => `<tr><td>${escape(m.label)}${typed(m)}</td><td>${signed(m.value)}</td></tr>`).join("");
  const unused = b.suppressed.map((m) => `<tr class="suppressed"><td>${escape(m.label)}${typed(m)}: does not stack</td><td>${signed(m.value)}</td></tr>`).join("");
  const when = b.situational.filter((m) => m.value !== 0).map((m) => `<tr class="situational"><td>${escape(m.label)}: ${escape(m.condition ?? "")}</td><td>${signed(m.value)}</td></tr>`).join("")
    + dice.filter((d) => d.condition).map((d) => `<tr class="situational"><td>${escape(d.label)}: ${escape(d.condition ?? "")}</td><td>+${d.dice}</td></tr>`).join("");
  return `<div class="holocron-breakdown"><strong>${escape(title)} ${b.total}</strong><table>${rows}${unused}${when}</table></div>`;
}
