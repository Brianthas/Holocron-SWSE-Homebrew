import { buffValue, POWER_BUFFS } from "../config/power-buffs.ts";
import type { CharacterModel } from "../data/actor/character.ts";
import type { PowerFlag } from "./force.ts";

/** The flag on a buff effect: the power card that made it, and the power's name. */
export interface BuffFlag { message: string; name: string }

const buffOf = (actor: Actor.Implementation, name: string) =>
  actor.effects.filter((e) => (e.getFlag("holocron", "powerBuff") as BuffFlag | undefined)?.name === name);

/**
 * Puts a buff power's bonus on its caster (config/power-buffs.ts) at the highest band its card
 * reached: one effect per power, replaced by a new cast and changed or removed by a reroll. It ends
 * at the caster's turn end (core expiry "turnEnd"; out of combat, when world time advances), or at
 * the end of the combat once the card's Force Point extension is spent (`power.extended`).
 */
export async function syncBuff(actor: Actor.Implementation, message: ChatMessage.Implementation): Promise<void> {
  const flag = message.getFlag("holocron", "power") as PowerFlag | undefined;
  const buff = flag ? POWER_BUFFS[flag.name] : undefined;
  const power = flag ? actor.items.get(flag.itemId) : undefined;
  if (!flag || !buff || !power) return;
  const bands = (power.system as unknown as { bands: { text: string }[] }).bands;
  const value = flag.reached.length ? buffValue(buff, bands[Math.max(...flag.reached)]?.text ?? "") : null;
  const existing = buffOf(actor, flag.name);
  const mine = existing.find((e) => (e.getFlag("holocron", "powerBuff") as BuffFlag).message === message.id);
  const others = existing.filter((e) => e !== mine).map((e) => e.id ?? "");
  if (others.length) await actor.deleteEmbeddedDocuments("ActiveEffect", others);
  if (value === null) {
    if (mine) await mine.delete();
    return;
  }
  const changes = buff.selectors.map((key) => ({ key, type: "bonus", value, phase: "derived", bonusType: buff.bonusType }));
  const data = {
    name: `${flag.name} +${value}`,
    img: power.img,
    duration: { expiry: flag.extended ? "combatEnd" : "turnEnd" },
    flags: { holocron: { powerBuff: { message: message.id ?? "", name: flag.name } satisfies BuffFlag } },
    system: { changes },
  };
  if (mine) await mine.update(data as never);
  else await actor.createEmbeddedDocuments("ActiveEffect", [data] as never);
}

/** The card offers the Force Point extension: a buff with `extend`, a band reached, not extended yet. */
export const offersExtend = (flag: PowerFlag): boolean => Boolean(POWER_BUFFS[flag.name]?.extend && flag.reached.length && !flag.extended);

/**
 * Spends a Force Point to make the buff last the encounter ("You can spend a Force Point to extend
 * the duration of your Dark Rage until the end of the encounter"): the card is marked, the effect's
 * expiry becomes the end of the combat, then the point is spent. Warns and changes nothing with none.
 */
export async function extendBuff(message: ChatMessage.Implementation): Promise<boolean> {
  const flag = message.getFlag("holocron", "power") as PowerFlag | undefined;
  const actor = message.speakerActor as Actor.Implementation | null;
  if (!flag || !actor || !offersExtend(flag)) return false;
  if (!buffOf(actor, flag.name).some((e) => (e.getFlag("holocron", "powerBuff") as BuffFlag).message === message.id)) {
    ui.notifications?.warn(`A later ${flag.name} has replaced this one.`);
    return false;
  }
  const left = (actor.system as CharacterModel).forcePoints.value;
  if (left < 1) {
    ui.notifications?.warn(`${actor.name} has no Force Points left.`);
    return false;
  }
  await message.update({ "flags.holocron.power.extended": true } as never);
  await syncBuff(actor, message);
  await actor.update({ system: { forcePoints: { value: left - 1 } } } as never);
  return true;
}
