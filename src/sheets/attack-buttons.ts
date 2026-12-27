import { askCritical, rollAttack, rollDamage } from "../dice/attack.ts";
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

/** An Attack button: attacks with the Attack of Opportunity switch as it stands; an attack made clears a click on it. */
export async function attackButton(actor: Actor.Implementation, weapon: Item.Implementation): Promise<void> {
  if (floats(weapon)) return openSabers(actor);
  if (!await rollAttack(actor, weapon, { opportunity: opportunitySwitch(actor).on })) return;
  clearOpportunityClick(actor);
  redrawAttacks();
}

/** A Damage button: with no attack card it cannot know whether it was a critical, so it asks (mockup 2). */
export async function damageButton(actor: Actor.Implementation, weapon: Item.Implementation): Promise<void> {
  if (floats(weapon)) return openSabers(actor);
  const opportunity = opportunitySwitch(actor).on;
  const crit = await askCritical(weapon.name);
  if (crit !== null) await rollDamage(actor, weapon, { crit, opportunity });
}
