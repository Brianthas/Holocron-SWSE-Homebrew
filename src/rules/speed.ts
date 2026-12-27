import type { SizeKey } from "../config/sizes.ts";
import { total, untyped, type Breakdown, type Modifier } from "./modifiers.ts";

/** Speed in feet by size (episode-vii, Species). No species has another size. */
const SIZE_SPEED: Partial<Record<SizeKey, number>> = { small: 25, medium: 30, large: 30 };
/** A flying droid's: 9 squares, 12 from Medium up (core rulebook, page 188, table 11-3); the droid rules give no other. */
const FLYING_SPEED: Partial<Record<SizeKey, number>> = { small: 45, medium: 60, large: 60 };
/**
 * "Hovering operates at a reduced speed (-5 feet)"; "Wheeled provides a boost to speed (+10 feet)"
 * (droids, Systems). Walking is "as if the Droid is an organic being", and Tracked is as fast as
 * Walking at every size (table 11-3). Stationary does not move. The packs' other locomotion systems
 * (Magnetic Feet, Jump Servos) add to one of these and are not a speed.
 */
const LOCOMOTION: Record<string, number> = { Walking: 0, Tracked: 0, Hovering: -5, Wheeled: 10, Flying: 0, Stationary: 0 };

export interface SpeedInput {
  size: SizeKey;
  /** The worn armor and what it takes off, proficient or not (rulings.md, Equipment). */
  armor: { name: string; penalty: number } | null;
  /** A droid's installed systems; it "can have more than one locomotion system" (core rulebook, page 188). */
  systems: readonly string[];
  /** Juggernaut: "Your Armor does not reduce your Speed". */
  juggernaut: boolean;
  /** Long Stride: "+2 squares if you are wearing Light Armor or no Armor". No armor here has a weight, so in armor it is conditional. */
  longStride: boolean;
  bonuses: readonly Modifier[];
  /** The condition that stops the character moving, or null (rules/conditions.ts). */
  stopped?: string | null;
}

/** One way of moving: a droid's locomotion system, or "" for a character without one. */
export interface Speed { name: string; breakdown: Breakdown }

/** The character's speeds in feet, one for each installed locomotion system; none for a size with no speed. */
export function speeds(input: SpeedInput): Speed[] {
  const { armor } = input;
  const changes: Modifier[] = [
    ...(armor?.penalty && !input.juggernaut ? [untyped(armor.name, -armor.penalty)] : []),
    ...(input.longStride ? [{ ...untyped("Long Stride", 10), condition: armor ? "in Light Armor" : null }] : []),
    ...input.bonuses,
  ];
  const locomotion = input.systems.filter((name) => Object.hasOwn(LOCOMOTION, name));
  return (locomotion.length ? locomotion : [""]).flatMap((name) => {
    if (name === "Stationary") return [{ name, breakdown: total([untyped(name, 0)]) }];
    if (input.stopped) return [{ name, breakdown: total([untyped(input.stopped, 0)]) }];
    const base = (name === "Flying" ? FLYING_SPEED : SIZE_SPEED)[input.size];
    if (base === undefined) return [];
    const change = LOCOMOTION[name];
    const breakdown = total([untyped(name === "Flying" ? name : "Size", base), ...(change ? [untyped(name, change)] : []), ...changes]);
    return [{ name, breakdown: { ...breakdown, total: Math.max(0, breakdown.total) } }];
  });
}
