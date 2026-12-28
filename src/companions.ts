import type { NpcModel } from "./data/actor/npc.ts";
import { inTurn } from "./sheets/in-turn.ts";
import { isWriter } from "./tokens.ts";

const npcOf = (actor: Actor.Implementation) => actor.system as unknown as NpcModel;

/** The companions of a character. */
const companionsOf = (owner: Actor.Implementation): Actor.Implementation[] =>
  (game.actors.contents as Actor.Implementation[]).filter((a) => a.type === "npc" && npcOf(a).npc.companionOf === owner.id);

/**
 * A companion's level is read off its owner's (data/actor/npc.ts, companionLevel), so a level the owner
 * takes or loses works its companions out again, on every client. One client then moves their current hit
 * points by as much as the maximum did, as a change on their own sheet does.
 */
function follow(owner: Actor.Implementation, userId: string): void {
  for (const companion of companionsOf(owner)) {
    const unlinked = companion.getDependentTokens({ linked: false }).map((t) => t.actor as Actor.Implementation | null);
    for (const actor of [companion, ...unlinked]) {
      if (!actor) continue;
      const before = npcOf(actor).hpMax.total;
      actor.reset();
      void actor.render(false);
      const moved = npcOf(actor).hpMax.total - before;
      if (moved && isWriter(userId) && actor.isOwner) void inTurn(actor, () => actor.update({ "system.hp.value": npcOf(actor).hp.value + moved } as never));
    }
  }
}

export function registerCompanions(): void {
  Hooks.on("updateActor", ((owner: Actor.Implementation, changed: { system?: { progression?: unknown } }, _options: unknown, userId: string) => {
    if (owner.type === "character" && changed.system?.progression) follow(owner, userId);
  }) as never);
  // Without its owner a companion keeps the level it had.
  Hooks.on("deleteActor", ((owner: Actor.Implementation, _options: unknown, userId: string) => {
    if (owner.type !== "character" || !isWriter(userId)) return;
    for (const companion of companionsOf(owner)) if (companion.isOwner) void companion.update({ "system.npc.level": Math.max(1, npcOf(companion).level) } as never);
  }) as never);
}
