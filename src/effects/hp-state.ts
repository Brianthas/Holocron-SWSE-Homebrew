import type { CharacterModel } from "../data/actor/character.ts";
import { isStatted } from "../data/actor/kinds.ts";
import { isWriter } from "../tokens.ts";

/**
 * Staggered, Unconscious, Dying and Dead as statuses, kept in step with hit points (rules/resources.ts, hpState).
 * Stored as an effect on the character, which is what core draws on the token and reads to mark a
 * combatant defeated. Dead is core's own status and Unconscious a condition (config/conditions.ts). The
 * other two are not in the token's status menu, since hit points set them.
 */
const STATUSES = [
  { id: "staggered", name: "Staggered", img: "systems/holocron/icons/staggered.svg", hud: false },
  { id: "dying", name: "Dying", img: "systems/holocron/icons/dying.svg", hud: false },
];

export const isHpState = (effect: Pick<ActiveEffect.Implementation, "getFlag">): boolean => effect.getFlag("holocron", "hpState") === true;

/**
 * Gives `actor` the status its hit points call for and takes away the one they no longer do. Only
 * effects made here are removed, so a GM's own Dead on a character with hit points left stays.
 */
async function sync(actor: Actor.Implementation): Promise<void> {
  const wanted = (actor.system as CharacterModel).hpStatus;
  const stale = actor.effects.filter((e) => isHpState(e) && !(wanted && e.statuses.has(wanted))).map((e) => e.id ?? "");
  if (stale.length) await actor.deleteEmbeddedDocuments("ActiveEffect", stale);
  if (!wanted || actor.effects.some((e) => e.statuses.has(wanted))) return;
  const effect = await ActiveEffect.implementation.fromStatusEffect(wanted, { parent: actor } as never);
  // Core's tracker draws a defeated combatant's Dead over the whole token; so does this.
  effect?.updateSource({ flags: { holocron: { hpState: true }, ...(wanted === "dead" ? { core: { overlay: true } } : {}) } } as never);
  if (effect) await actor.createEmbeddedDocuments("ActiveEffect", [effect.toObject()] as never);
}

/** One at a time: two quick changes would each find no effect, and make two. */
let queue: Promise<void> = Promise.resolve();

/** The character, then the unlinked tokens made from it, which inherit its effects and hit points until they have their own. */
export function syncHpState(actor: Actor.Implementation): Promise<void> {
  queue = queue.then(async () => {
    const copies = actor.isToken ? [] : actor.getDependentTokens({ concreteOnly: true } as never).filter((t) => !t.actorLink).map((t) => t.actor as Actor.Implementation | null);
    for (const each of [actor, ...copies]) {
      // Deleted while it waited its turn.
      const here = each?.isToken ? each.token?.parent?.tokens.has(each.token.id ?? "") : game.actors.has(each?.id ?? "");
      if (each && here && isStatted(each)) await sync(each);
    }
  }).catch((error: unknown) => console.error(`holocron | the hit point status of ${actor.name}`, error));
  return queue;
}

export function registerHpStates(): void {
  CONFIG.statusEffects.push(...STATUSES as never[]);
  // Hit points change on the actor; their maximum also with its items and effects.
  const on = (hook: string, actorOf: (doc: never) => Actor.Implementation | null | undefined) =>
    Hooks.on(hook as never, ((doc: never, ...rest: unknown[]) => {
      const actor = actorOf(doc);
      if (actor && !actor.pack && isWriter(rest.at(-1) as string)) void syncHpState(actor);
    }) as never);
  for (const event of ["create", "update"]) on(`${event}Actor`, (actor: Actor.Implementation) => actor);
  for (const event of ["create", "update", "delete"]) on(`${event}Item`, (item: Item.Implementation) => item.actor as Actor.Implementation | null);
  for (const event of ["create", "update"]) on(`${event}ActiveEffect`, (effect: ActiveEffect.Implementation) => effect.actor as Actor.Implementation | null);
  Hooks.on("deleteActiveEffect" as never, ((effect: ActiveEffect.Implementation, _options: object, userId: string) => {
    const actor = effect.actor as Actor.Implementation | null;
    if (!actor || actor.pack || !isWriter(userId)) return;
    // Taken off by hand, from the token or the Effects tab, while still knocked out: awake at 0, which is Staggered. The
    // Unconscious may be the GM's own, put on before the knock-out, when sync made none.
    const woken = effect.statuses.has("unconscious") && (actor.system as CharacterModel).hpState === "unconscious";
    void (woken ? actor.update({ system: { knockedOut: false } } as never) : syncHpState(actor));
  }) as never);
}

/** Migrations 5 and 16: those already at 0 hit points or below get the status the rules now call for. */
export async function migrateHpStates(): Promise<void> {
  for (const actor of game.actors ?? []) await syncHpState(actor as Actor.Implementation);
}
