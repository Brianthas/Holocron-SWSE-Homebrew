/** Force power damage (config/power-damage.ts; rulings.md, The Force). Pure. */

/** The first "NdM" in a band's text: Force Blast's "deals 3d6 points of damage" is 3d6. */
export function bandDice(text: string): string | null {
  const m = /(\d+)d(\d+)/.exec(text);
  return m ? `${m[1]}d${m[2]}` : null;
}

/** Move Object's band size: "Can move object up to Large size" is "Large". */
export function bandSize(text: string): string | null {
  return /up to (\w+) size/i.exec(text)?.[1] ?? null;
}

/** "Colossal, +50; Gargantuan, +20; Huge, +10; Large, +5; Medium and smaller, +0." */
const FORTITUDE_SIZE_BONUS: Record<string, number> = { large: 5, huge: 10, gargantuan: 20, colossal: 50 };
export const fortitudeSizeBonus = (size: string): number => FORTITUDE_SIZE_BONUS[size] ?? 0;

/** A Force power's check against a target's defense: meeting it counts (rulings.md, General). */
export function powerOutcome(total: number, defense: number | null): "hit" | "miss" | "nodefense" {
  if (defense === null) return "nodefense";
  return total >= defense ? "hit" : "miss";
}
