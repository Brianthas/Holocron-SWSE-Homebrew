import { POWER_STRIKES, strikeBand } from "../config/power-strikes.ts";
import type { WeaponData } from "../data/actor/character.ts";
import { crystalDamage } from "../rules/crystals.ts";
import type { Band } from "../rules/force.ts";
import { rollAttack, type StrikeFlag } from "./attack.ts";
import type { PowerFlag } from "./force.ts";

/** The Lightsabers in the actor's hands (a wielded Lightsaber is an ignited one, rulings.md). */
export const sabersInHands = (actor: Actor.Implementation): Item.Implementation[] => actor.items.filter((i) => {
  const s = i.system as { group?: string; carry?: string };
  return i.type === "weapon" && s.group === "lightsabers" && s.carry === "hands";
}) as Item.Implementation[];

/** The DC of the highest band the card reached; null for a power with no bands; undefined when none is reached. */
function reachedDc(actor: Actor.Implementation, flag: PowerFlag): number | null | undefined {
  const bands = (actor.items.get(flag.itemId)?.system as { bands?: Band[] } | undefined)?.bands ?? [];
  if (!bands.length) return null;
  if (!flag.reached.length) return undefined;
  return Math.max(...flag.reached.map((i) => bands[i]?.dc ?? 0));
}

/**
 * What a Lightsaber Form power lacks: "You must be wielding an activated lightsaber to use any power
 * with the [lightsaber form] descriptor", and two of them for some. A double-bladed one counts as two.
 * Null when nothing is missing.
 */
export function sabersMissing(actor: Actor.Implementation, power: string): string | null {
  const blades = sabersInHands(actor).reduce((n, i) => n + ((i.system as { double?: boolean }).double ? 2 : 1), 0);
  if (POWER_STRIKES[power]?.twoSabers) return blades < 2 ? `${power} needs two Lightsabers, or a double-bladed one, in hands.` : null;
  return blades < 1 ? `${power} needs a Lightsaber in hands.` : null;
}

/**
 * What a power card offers for its Lightsaber attack (config/power-strikes.ts): a button per
 * Lightsaber in hands, labelled with the attack's place in the power's count; a line naming what is
 * missing; or nothing, when the power makes no attack, no band is reached, or every attack is made.
 */
export function strikeOffer(actor: Actor.Implementation, flag: PowerFlag): { sabers: Item.Implementation[]; label: string } | { missing: string } | null {
  const strike = POWER_STRIKES[flag.name];
  if (!strike || reachedDc(actor, flag) === undefined) return null;
  const attacks = strike.attacks ?? 1;
  const made = flag.strikes ?? 0;
  if (made >= attacks) return null;
  const missing = sabersMissing(actor, flag.name);
  if (missing) return { missing };
  return { sabers: sabersInHands(actor), label: attacks > 1 ? `Attack ${made + 1} of ${attacks}` : "Attack" };
}

/**
 * Rolls the power's attack with the Lightsaber `weaponId`, at the band the card reached, against the
 * user's targets, and counts it on the card. The band read is the card's current one, so a reroll of
 * the power before the attack changes it; an attack already rolled keeps what it was rolled with.
 */
export async function strikeFromPower(message: ChatMessage.Implementation, weaponId: string): Promise<void> {
  const flag = message.getFlag("holocron", "power") as PowerFlag | undefined;
  const actor = message.speakerActor as Actor.Implementation | null;
  const strike = flag ? POWER_STRIKES[flag.name] : undefined;
  if (!flag || !actor || !strike) return;
  const offer = strikeOffer(actor, flag);
  const weapon = offer && "sabers" in offer ? offer.sabers.find((i) => i.id === weaponId) : undefined;
  if (!weapon) {
    ui.notifications?.warn(offer && "missing" in offer ? offer.missing : `${flag.name}: that Lightsaber is no longer in hands.`);
    return;
  }
  const band = strikeBand(strike, reachedDc(actor, flag) ?? null);
  // Twin Strike's other Lightsaber: with one weapon in hands, a double-bladed one, its other blade.
  const other = strike.otherSaber ? sabersInHands(actor).find((i) => i.id !== weapon.id) ?? weapon : undefined;
  const spec: StrikeFlag = {
    power: flag.name, keepHigher: strike.keepHigher === true, attack: band.attack ?? 0, attackType: strike.attackType ?? null,
    damage: band.damage ?? 0, dice: band.dice ?? 0, otherDice: other ? crystalDamage(other.system as WeaponData, (other.system as WeaponData).damage) : null,
    halfOnMiss: strike.halfOnMiss === true, ...(band.critical ? { critical: band.critical } : {}),
  };
  const attack = await rollAttack(actor, weapon, { strike: spec, opportunity: strike.opportunity === true });
  if (attack) await message.update({ "flags.holocron.power.strikes": (flag.strikes ?? 0) + 1 } as never);
}
