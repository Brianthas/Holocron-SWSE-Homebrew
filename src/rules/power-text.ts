import type { Band } from "./force.ts";

export interface PowerFacts { action: string; target: string; descriptors: readonly string[]; bands: readonly Band[] }

const plain = (html: string) => html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const cells = (row: string) => [...row.matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map((m) => plain(m[1] ?? "")).filter(Boolean);

/**
 * A power's text without the lines its fields already show: the descriptors, Time, Targets and the DC
 * table. A line is left out only while it says the same as the field, so one that has come to differ
 * from an edited field is still read. `descriptors` are the labels; the text may name fewer of them
 * (Force Grip, a Dark Side power by house rule).
 */
export function powerText(html: string, power: PowerFacts): string {
  const repeated = (line: string) => {
    const tags = /^\[(.*)\]$/.exec(line)?.[1];
    if (tags !== undefined) return tags.split(",").every((t) => power.descriptors.includes(t.trim()));
    const [, label, rest] = /^(Time|Targets?):?\s*(.*)$/.exec(line) ?? [];
    return label !== undefined && rest !== "" && rest === (label === "Time" ? power.action : power.target);
  };
  const table = JSON.stringify(power.bands.map((b) => [String(b.dc), plain(b.text)]));
  return html
    .replace(/<p[^>]*>(.*?)<\/p>/gs, (all, inner: string) => (repeated(plain(inner)) ? "" : all))
    .replace(/<table.*?<\/table>/gs, (all) => {
      const rows = [...all.matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)].map((m) => cells(m[1] ?? "")).filter((row) => row.length);
      return rows.length && JSON.stringify(rows) === table ? "" : all;
    })
    .trim();
}
