/** A character or an NPC: an actor with hit points, Defenses, skills and the rest (data/actor/character.ts). */
export const isStatted = (actor: Actor.Implementation | null | undefined): actor is Actor.Implementation =>
  actor?.type === "character" || (actor?.type as string) === "npc";

/** Whether a combatant is this actor. An unlinked token's own actor has the id of the one it came from, so it goes by its token. */
export const isCombatant = (combatant: { actorId?: string | null; tokenId?: string | null }, actor: Actor.Implementation): boolean =>
  (actor.isToken ? combatant.tokenId === actor.token?.id : combatant.actorId === actor.id);
