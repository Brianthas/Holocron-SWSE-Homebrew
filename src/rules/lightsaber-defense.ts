import { heldInTwo, type Grip, type WeaponHands } from "./inventory.ts";

/** A Lightsaber in hands, as far as the bonus is concerned. */
export interface HeldSaber { hands?: WeaponHands; grip?: Grip; double?: boolean }

export interface LightsaberDefense {
  /** Times the talent was taken. */
  ranks: number;
  /** The Lightsabers in hands (a wielded one is an ignited one, rulings.md). */
  sabers: readonly HeldSaber[];
  makashi?: boolean;
  jarKai?: boolean;
  /** Twin Strike with Jar'Kai: "you triple your deflection bonus ... instead of doubling it". */
  tripled?: boolean;
}

/**
 * Lightsaber Defense's deflection bonus to Reflex Defense while it is on (core rulebook, page 41): "+1 ...
 * each time you take this talent, the deflection bonus increases by +1 (maximum +3)", with "a
 * lightsaber drawn and ignited". A double-bladed Lightsaber counts as two (rulings.md, The Force).
 *
 * Jar'Kai (page 218): "you gain twice the normal deflection bonus to your Reflex Defense when you are
 * wielding two lightsabers." Makashi (page 218): "When wielding a single lightsaber in one hand, the
 * deflection bonus ... increases by 2 (to a maximum of +5)." The two never meet: one needs two
 * Lightsabers, the other a single one.
 */
export function deflectionBonus({ ranks, sabers, makashi = false, jarKai = false, tripled = false }: LightsaberDefense): number {
  if (!sabers.length || ranks < 1) return 0;
  const base = Math.min(ranks, 3);
  const blades = sabers.reduce((n, s) => n + (s.double ? 2 : 1), 0);
  if (blades >= 2) return jarKai ? base * (tripled ? 3 : 2) : base;
  return makashi && !heldInTwo(sabers[0]!) ? Math.min(base + 2, 5) : base;
}
