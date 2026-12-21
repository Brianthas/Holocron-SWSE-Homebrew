import type { CharacterModel } from "../data/actor/character.ts";
import { opportunityOn } from "../rules/opportunity.ts";
import { combatOf } from "./buffs.ts";

const usedBy = (actor: Actor.Implementation): number => (actor.getFlag("holocron", "opportunities") as number | undefined) ?? 0;

/**
 * An actor's Attacks of Opportunity now: how many a round, how many are left, and whether it is
 * another combatant's turn. `moment` names the current turn, so a click on the switch can lapse when
 * the turn changes; it is blank out of combat, where nothing is counted.
 */
export function opportunities(actor: Actor.Implementation): { limit: number; left: number; othersTurn: boolean; moment: string } {
  const limit = (actor.system as CharacterModel).opportunities.total;
  const combat = combatOf(actor);
  if (!combat) return { limit, left: limit, othersTurn: false, moment: "" };
  const current = combat.combatant?.id;
  const mine = combat.getCombatantsByActor(actor as Actor.Stored).some((c) => c.id === current);
  return { limit, left: Math.max(0, limit - usedBy(actor)), othersTurn: Boolean(current) && !mine, moment: `${combat.id}.${combat.round}.${combat.turn}` };
}

/**
 * Clicks on the Attack of Opportunity switch on this client, by actor uuid, shared by every window
 * that attacks. A click holds for one attack, or until the turn it was made in ends.
 */
const clicks = new Map<string, { on: boolean; moment: string }>();

/** The switch as it stands, with the counts it shows. */
export function opportunitySwitch(actor: Actor.Implementation): ReturnType<typeof opportunities> & { on: boolean } {
  const now = opportunities(actor);
  const click = clicks.get(actor.uuid ?? "");
  return { ...now, on: opportunityOn({ ...now, clicked: click?.moment === now.moment ? click.on : null }) };
}

export function clickOpportunity(actor: Actor.Implementation): void {
  const { on, moment } = opportunitySwitch(actor);
  clicks.set(actor.uuid ?? "", { on: !on, moment });
}

export const clearOpportunityClick = (actor: Actor.Implementation): void => void clicks.delete(actor.uuid ?? "");

/** Counts one Attack of Opportunity against the round. Out of combat there is no round to count. */
export async function spendOpportunity(actor: Actor.Implementation): Promise<void> {
  if (combatOf(actor)) await actor.setFlag("holocron", "opportunities", usedBy(actor) + 1);
}

/** The count starts again at the start of the actor's turn (active GM, one writer), and at the end of combat. */
export async function onOpportunityTurn(combat: Combat.Implementation, current: { combatantId?: string | null }): Promise<void> {
  const actor = combat.combatants.get(current.combatantId ?? "")?.actor as Actor.Implementation | null | undefined;
  if (game.user.isActiveGM && actor) await resetOpportunities([actor]);
}

export async function resetOpportunities(actors: Iterable<Actor.Implementation>): Promise<void> {
  for (const actor of actors) if (usedBy(actor)) await actor.unsetFlag("holocron", "opportunities");
}
