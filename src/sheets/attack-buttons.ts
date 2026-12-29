import { askAttack, askDamage } from "../apps/roll-popup.ts";
import { rollAttack, rollDamage } from "../dice/attack.ts";
import { clearOpportunityClick, opportunitySwitch } from "../dice/opportunity.ts";
import { openSabers } from "../kinetic/sabers-window.ts";

/** A window that shows attack numbers: the character sheet and a weapon's own sheet. */
interface AttackView { redrawAttacks(): void }

/** Redraws every open window that shows attack numbers. */
export function redrawAttacks(): void {
  for (const app of foundry.applications.instances.values()) if ("redrawAttacks" in app) (app as unknown as AttackView).redrawAttacks();
}

/** A floating Lightsaber attacks from its own window, against someone next to it (kinetic/sabers-window.ts). */
const floats = (weapon: Item.Implementation): boolean => (weapon.system as unknown as { carry?: string }).carry === "floating";

/** A click asks first on a character and rolls at once on an NPC; with Shift, the other way round (Bryan, 2026-12-28). */
const asks = (actor: Actor.Implementation, shift: boolean): boolean => (actor.type === "character") !== shift;

/** An Attack button: its popup, or the attack with the Flanking and Attack of Opportunity switches as they stand. An attack made clears a click on the latter. */
export async function attackButton(actor: Actor.Implementation, weapon: Item.Implementation, shift: boolean): Promise<void> {
  if (floats(weapon)) return openSabers(actor);
  const choices = asks(actor, shift) ? await askAttack(actor, weapon) : undefined;
  if (choices === null) return;
  if (!await rollAttack(actor, weapon, choices ? { choices } : { opportunity: opportunitySwitch(actor).on })) return;
  clearOpportunityClick(actor);
  redrawAttacks();
}

/** A Damage button, with no attack card: its popup, which has the critical too, or a normal roll. */
export async function damageButton(actor: Actor.Implementation, weapon: Item.Implementation, shift: boolean): Promise<void> {
  if (floats(weapon)) return openSabers(actor);
  const choices = asks(actor, shift) ? await askDamage(actor, weapon) : { crit: false };
  if (choices) await rollDamage(actor, weapon, { ...choices, opportunity: opportunitySwitch(actor).on });
}
