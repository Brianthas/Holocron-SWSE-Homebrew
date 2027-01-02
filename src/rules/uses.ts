/** What limits a use: it comes back when a combat ends or on a rest, or only on a rest. */
export type Per = "encounter" | "day";
export const PERS: readonly Per[] = ["encounter", "day"];

/**
 * A limited use, as stored on a feat, talent, feature, species or class. `name`: one action of several ("Hold the Line!"),
 * or the species trait or class ability it is for; blank when it is the item's own. `max`: how many, a number or a formula
 * (useTotal). `action`: what it costs, for a trait or class ability, whose item has no cost of its own.
 */
export interface Use { name: string; max: string; per: Per; action: string; spent: number }

/** Feats and talents a count of uses can depend on, by the key its formula names ("@has.extraRage"). */
export const USE_ITEMS = {
  combatReflexes: "Combat Reflexes", extraRage: "Extra Rage", hijkataExpertise: "Hijkata Expertise", kthriExpertise: "K'thri Expertise",
} as const;

/** What a formula reads: the level, the levels in a class, the Dexterity modifier, and how many times an item was taken. */
export interface UseData { level: number; levelIn: Record<string, number>; dex: number; has: Record<string, number> }

/**
 * How many uses there are in all. A term the character has nothing for counts 0, and text that is no formula gives none.
 * `evaluate` is Foundry's Roll.safeEval.
 */
export function useTotal(max: string, data: UseData, evaluate: (expression: string) => unknown): number {
  const filled = max.trim().replace(/@(level|dex)\b(?!\.)|@(levelIn|has)\.(\w+)/g, (_all, own: "level" | "dex" | undefined, group: "levelIn" | "has", key: string) =>
    String(own ? data[own] : data[group][key] ?? 0));
  if (/^\d+$/.test(filled)) return Number(filled);
  try {
    const total = Number(evaluate(filled));
    return Number.isFinite(total) ? Math.max(0, Math.floor(total)) : 0;
  } catch {
    return 0;
  }
}

/** Uses left. One whose count has gone down since it was spent has none left, not fewer than none. */
export const usesLeft = (total: number, spent: number): number => Math.max(0, total - spent);

/** What is spent after a mark is clicked: one `lit` is used up, a dark one is given back. */
export const afterClick = (total: number, spent: number, lit: boolean): number => Math.min(total, Math.max(0, Math.min(total, spent) + (lit ? 1 : -1)));

/** The text of one ability in a class's description: what stands under the heading with its name. */
export function abilityText(html: string, name: string): string {
  for (const m of html.matchAll(/<h([2-4])[^>]*>([\s\S]*?)<\/h\1>([\s\S]*?)(?=<h[2-4][\s>]|$)/g)) {
    if ((m[2] ?? "").replace(/<[^>]*>|&nbsp;/g, " ").trim() === name) return (m[3] ?? "").trim();
  }
  return "";
}
