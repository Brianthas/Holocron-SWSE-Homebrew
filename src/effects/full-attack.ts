import type { CharacterModel } from "../data/actor/character.ts";
import { castStart } from "../dice/buffs.ts";
import type { FullAttackPicks } from "../rules/full-attack.ts";
import { inTurn } from "../sheets/in-turn.ts";

const effectsOf = (actor: Actor.Implementation) => actor.effects.filter((e) => e.getFlag("holocron", "fullAttack") === true);

/** The full attack under way, or undefined. */
export const fullAttackEffect = (actor: Actor.Implementation) => effectsOf(actor).find((e) => e.active);

const changesFor = (actor: Actor.Implementation) => {
  const { penalty } = (actor.system as CharacterModel).fullAttackPlan;
  return penalty.total ? [{ key: "attack.all", type: "bonus", value: penalty.total, phase: "derived" }] : [];
};

/**
 * Starts a full attack, or ends the one under way. It is an effect with the penalty on every attack
 * until the start of the character's next turn. The number is stored, so putting a weapon away after
 * attacking with it does not change the penalty. With one attack to make it does nothing.
 */
export async function toggleFullAttack(actor: Actor.Implementation): Promise<void> {
  await inTurn(actor, async () => {
    const on = fullAttackEffect(actor);
    const old = effectsOf(actor).map((e) => e.id ?? "");
    if (old.length) await actor.deleteEmbeddedDocuments("ActiveEffect", old);
    if (on || (actor.system as CharacterModel).fullAttackPlan.attacks < 2) return;
    await actor.createEmbeddedDocuments("ActiveEffect", [{
      name: "Full Attack",
      img: "icons/svg/sword.svg",
      duration: { expiry: "turnStart" },
      start: castStart(actor),
      flags: { holocron: { fullAttack: true } },
      system: { changes: changesFor(actor) },
    }] as never);
  });
}

/** Saves a pick, and gives a full attack under way the new picks' penalty; one that leaves a single attack ends it. */
export async function pickFullAttack(actor: Actor.Implementation, picks: Partial<FullAttackPicks>): Promise<void> {
  await inTurn(actor, async () => {
    await actor.update({ system: { fullAttack: picks } } as never);
    const on = fullAttackEffect(actor);
    if (!on) return;
    if ((actor.system as CharacterModel).fullAttackPlan.attacks < 2) await on.delete();
    else await on.update({ system: { changes: changesFor(actor) } } as never);
  });
}
