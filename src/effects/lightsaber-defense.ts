import { castStart } from "../dice/buffs.ts";
import { sabersInHands } from "../dice/strike.ts";

export const LIGHTSABER_DEFENSE = "Lightsaber Defense";

/**
 * Lightsaber Defense used: an effect until the start of the character's next turn, replaced when used
 * again. It carries a flag, not a number: the character works the bonus out from its ranks and what is
 * in its hands on every prepare (rules/lightsaber-defense.ts), so putting the Lightsaber away ends it.
 * False, with a notice, when no Lightsaber is in hands.
 */
export async function useLightsaberDefense(actor: Actor.Implementation, talent: Item.Implementation): Promise<boolean> {
  if (!sabersInHands(actor).length) {
    ui.notifications?.warn(`${LIGHTSABER_DEFENSE} needs a Lightsaber in hands.`);
    return false;
  }
  const old = actor.effects.filter((e) => e.getFlag("holocron", "lightsaberDefense") === true).map((e) => e.id ?? "");
  await actor.createEmbeddedDocuments("ActiveEffect", [{
    name: LIGHTSABER_DEFENSE,
    img: talent.img,
    duration: { expiry: "turnStart" },
    start: castStart(actor),
    flags: { holocron: { lightsaberDefense: true } },
    system: { changes: [{ key: "flag", type: "grant", value: "lightsaberDefense", phase: "derived" }] },
  }] as never);
  if (old.length) await actor.deleteEmbeddedDocuments("ActiveEffect", old);
  return true;
}
