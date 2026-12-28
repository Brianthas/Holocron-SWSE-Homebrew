import { buffDice, buffValue, POWER_BUFFS } from "../config/power-buffs.ts";
import type { CharacterModel } from "../data/actor/character.ts";
import { isCombatant } from "../data/actor/kinds.ts";
import { withDice } from "../rules/attacks.ts";
import type { PowerFlag } from "./force.ts";

/**
 * The flag on a buff effect: the power card that made it, and the power's name. A next-attack buff
 * (Battle Strike) also carries its damage dice until an attack uses them (`dice`), and `used` once
 * one has. With Combat Trance (`trance`) it carries the rounds it was cast in and last attacked in,
 * and `melee` once re-armed for the first melee attack of a round; `ended` when a round passes with
 * no attack.
 */
export interface BuffFlag {
  message: string; name: string;
  dice?: string | null; used?: boolean;
  trance?: boolean; castRound?: number | null; attackedRound?: number | null; melee?: boolean; ended?: boolean;
}

// fvtt-types gives a stored effect and ActiveEffect.Implementation different `changes` types; only getFlag is read.
const flagOf = (effect: object) => (effect as { getFlag(scope: string, key: string): unknown }).getFlag("holocron", "powerBuff") as BuffFlag | undefined;
const buffOf = (actor: Actor.Implementation, name: string) => actor.effects.filter((e) => flagOf(e)?.name === name);
/**
 * The started combat the actor fights in. Not game.combat: that is the combat the tracker shows
 * (ui.combat.viewed), which can be another one.
 */
export const combatOf = (actor: Actor.Implementation): Combat.Implementation | null =>
  game.combats.find((c) => c.started && c.getCombatantsByActor(actor as Actor.Stored).length > 0) ?? null;
const combatRound = (actor: Actor.Implementation) => combatOf(actor)?.round ?? null;

/**
 * When an effect the actor makes starts. Core ends a turn-timed effect on the turn of the combatant
 * named here, which it takes to be whoever is acting; a power used on another creature's turn (an
 * Attack of Opportunity) would end with that creature's turn, not its caster's.
 */
export function castStart(actor: Actor.Implementation): object {
  const combat = combatOf(actor);
  const own = combat?.getCombatantsByActor(actor as Actor.Stored)[0];
  return { ...ActiveEffect.getEffectStart(combat), ...(own ? { combatant: own.id, initiative: own.initiative } : {}) };
}

/** Whether the actor's turn is still to come this round: its next turn then ends in this round, not the next. */
function turnToCome(actor: Actor.Implementation): boolean {
  const combat = combatOf(actor);
  const own = combat?.turns.findIndex((c) => isCombatant(c, actor)) ?? -1;
  return own > (combat?.turn ?? 0);
}

/**
 * Puts a buff power's bonus on its caster (config/power-buffs.ts) at the highest band its card
 * reached: one effect per power, replaced by a new cast and changed or removed by a reroll. It ends
 * at the caster's turn end (core expiry "turnEnd"; out of combat, when world time advances), or at
 * the end of the combat once the card's Force Point extension is spent (`power.extended`).
 *
 * A next-attack buff lasts `next.rounds` rounds and ends at the caster's turn end once they have
 * passed (core's rounds duration with expiry "turnEnd": cast in round 1, it ends at the caster's turn
 * end in round 2). Its name carries the band's dice, with the Force Point option's added once spent
 * (`power.boosted`). With the `trance` talent, cast in combat, it lasts the encounter (rulings.md, The Force). A reroll
 * after an attack used it changes nothing.
 *
 * A buff with `expiry` "turnStart" ends at the start of the caster's next turn (out of combat, when
 * world time advances). An unarmed one (Convection) carries no bonus, only the band's dice, named on
 * the effect. A `form` one adds the talent's damage dice (High Ground Defense) or its bonus
 * (Contentious Opportunity), or its flag (Twin Strike), at any band reached, the ones with no bonus included.
 *
 * An `against` one (Prescience) carries its bonuses with a condition naming the creatures on the card
 * (`power.against`), and makes no effect while there are none. Two casts on two creatures both last.
 */
export async function syncBuff(actor: Actor.Implementation, message: ChatMessage.Implementation): Promise<void> {
  const flag = message.getFlag("holocron", "power") as PowerFlag | undefined;
  const buff = flag ? POWER_BUFFS[flag.name] : undefined;
  const power = flag ? actor.items.get(flag.itemId) : undefined;
  if (!flag || !buff || !power) return;
  const bands = (power.system as unknown as { bands: { text: string }[] }).bands;
  const text = flag.reached.length ? bands[Math.max(...flag.reached)]?.text ?? "" : "";
  const against = flag.against ?? [];
  const value = flag.reached.length && (!buff.against || against.length) ? buffValue(buff, text) : null;
  const existing = buffOf(actor, flag.name);
  const mine = existing.find((e) => flagOf(e)?.message === message.id);
  if (mine && flagOf(mine)?.used) return;
  const others = existing.filter((e) => e !== mine && !(buff.against && e.active)).map((e) => e.id ?? "");
  if (others.length) await actor.deleteEmbeddedDocuments("ActiveEffect", others);
  const form = buff.form && flag.reached.length && actor.items.some((i) => i.type === "talent" && i.name === buff.form?.talent) ? buff.form : null;
  if (value === null && !form) {
    if (mine) await mine.delete();
    return;
  }
  const changes = [
    ...(value === null ? [] : buff.selectors.map((key) => ({
      key, type: "bonus", value, phase: "derived", bonusType: buff.bonusType,
      ...(buff.against ? { condition: `against ${against.map((t) => t.name).join(" and ")}`, against: against.map((t) => t.uuid) } : {}),
    }))),
    ...(form?.dice ? [{ key: form.selector, type: "dice", value: form.dice, phase: "derived", bonusType: "" }] : []),
    ...(form?.bonus ? [{ key: form.selector, type: "bonus", value: form.bonus, phase: "derived", bonusType: buff.bonusType }] : []),
    ...(form?.grant ? [{ key: "flag", type: "grant", value: form.grant, phase: "derived" }] : []),
  ];
  const { next, unarmed } = buff;
  const banded = next || unarmed ? buffDice(buff, text) : null;
  const dice = next && banded && flag.boosted ? withDice(banded, next.forceDice) : banded;
  // The talent lasts "until the end of the encounter": out of combat the power's own duration applies.
  const trance = Boolean(next && combatOf(actor) && actor.items.some((i) => i.type === "talent" && i.name === next.trance));
  const powerBuff: BuffFlag = {
    message: message.id ?? "", name: flag.name,
    ...(next || unarmed ? { dice } : {}),
    ...(trance ? { trance, castRound: combatRound(actor), attackedRound: null } : {}),
  };
  const rounds = next?.rounds ?? (buff.expiry === "nextTurnEnd" && !turnToCome(actor) ? 1 : 0);
  const duration = trance || flag.extended ? { expiry: "combatEnd" }
    : rounds ? { value: rounds, units: "rounds", expiry: "turnEnd" } : { expiry: buff.expiry === "turnStart" ? "turnStart" : "turnEnd" };
  const data = {
    name: unarmed ? `${flag.name}, ${dice} ${unarmed.type}`
      : `${flag.name}${value === null ? "" : ` +${value}`}${dice ? `, ${dice}` : ""}${form?.dice ? `, +${form.dice} die` : ""}${form?.bonus ? ` +${form.bonus}` : ""}`,
    img: power.img,
    duration,
    // Core counts a duration in rounds from `start`, taken from game.combat unless given.
    ...(mine ? {} : { start: castStart(actor) }),
    flags: { holocron: { powerBuff } },
    system: { changes },
  };
  if (mine) await mine.update(data as never);
  else await actor.createEmbeddedDocuments("ActiveEffect", [data] as never);
}

/**
 * The next-attack buffs an attack roll uses: active ones, and a Combat Trance buff re-armed for melee
 * only on a melee attack. Read before the attack's card is made; their attack bonus is already in the
 * roll, as an active effect's change.
 */
export const nextAttackBuffs = (actor: Actor.Implementation, category: string): ActiveEffect.Implementation[] =>
  actor.effects.filter((e) => {
    const f = flagOf(e);
    return Boolean(f && POWER_BUFFS[f.name]?.next && e.active && (!f.melee || category === "melee"));
  }) as ActiveEffect.Implementation[];

/**
 * The active unarmed buffs (Convection) on an unarmed attack, by name, with their dice. None for any
 * other weapon. They are not used up.
 */
export function unarmedBuffs(actor: Actor.Implementation, weapon: { unarmed?: boolean }): { names: string[]; dice: string[] } {
  if (weapon.unarmed !== true) return { names: [], dice: [] };
  const flags = actor.effects.contents.flatMap((e): BuffFlag[] => {
    const f = flagOf(e);
    return f && POWER_BUFFS[f.name]?.unarmed && e.active && f.dice ? [f] : [];
  });
  return { names: flags.map((f) => f.name), dice: flags.map((f) => f.dice ?? "") };
}

/**
 * After an attack card: each buff it used switches off and gives up its dice. A Combat Trance buff
 * notes the round of every attack the caster makes; one it used comes back for the next round's first
 * melee attack (onTranceRound).
 */
export async function spendNextAttack(actor: Actor.Implementation, used: readonly ActiveEffect.Implementation[]): Promise<void> {
  const round = combatRound(actor);
  for (const effect of actor.effects) {
    const f = flagOf(effect);
    if (!f || !POWER_BUFFS[f.name]?.next || f.ended) continue;
    const update: Record<string, unknown> = {};
    if (f.trance) update["flags.holocron.powerBuff.attackedRound"] = round;
    if (used.includes(effect as ActiveEffect.Implementation)) Object.assign(update, { disabled: true, "flags.holocron.powerBuff.dice": null, "flags.holocron.powerBuff.used": true });
    if (Object.keys(update).length) await effect.update(update as never);
  }
}

/**
 * Combat Trance at a new round (active GM, one writer): a buff whose caster attacked in the round
 * that ended, or cast it then, comes back for the first melee attack of this round; one whose caster
 * did not attack ends ("If you do not attack in a round, this effect ends"). Hooked to combatTurnChange.
 */
export async function onTranceRound(combat: Combat.Implementation, previous: { round?: number | null }, current: { round?: number | null }): Promise<void> {
  const ended = previous.round ?? 0;
  if (!game.user.isActiveGM || ended < 1 || (current.round ?? 0) <= ended) return;
  for (const combatant of combat.combatants) {
    for (const effect of combatant.actor?.effects ?? []) {
      const f = flagOf(effect as ActiveEffect.Implementation);
      if (!f?.trance || f.ended) continue;
      if (f.attackedRound !== ended && f.castRound !== ended) {
        await effect.update({ disabled: true, "flags.holocron.powerBuff.ended": true } as never);
        continue;
      }
      if (!f.used) continue;
      const changes = (effect.system as unknown as { changes: { key: string }[] }).changes.map((c) => ({ ...c, key: c.key.replace(/^attack\.all$/, "attack.melee") }));
      await effect.update({ disabled: false, "system.changes": changes, "flags.holocron.powerBuff.melee": true } as never);
    }
  }
}

/** The user's first targeted creature that is not the caster and not already listed. */
export function userTarget(caster: Actor.Implementation, listed: readonly { uuid: string }[] = []): { uuid: string; name: string } | null {
  for (const token of game.user.targets) {
    const uuid = token.actor?.uuid;
    if (uuid && uuid !== caster.uuid && !listed.some((t) => t.uuid === uuid)) return { uuid, name: token.name ?? token.actor?.name ?? "" };
  }
  return null;
}

/**
 * Uses an `against` buff on the creature the user has targeted: the first is the power's own target,
 * the second costs a Force Point ("to affect one additional target"). Warns and changes nothing with
 * no new target, or no point left for the second.
 */
async function aimBuff(message: ChatMessage.Implementation, flag: PowerFlag, actor: Actor.Implementation): Promise<boolean> {
  const listed = flag.against ?? [];
  const next = userTarget(actor, listed);
  if (!next) {
    ui.notifications?.warn(`Target the creature to use ${flag.name} on, then press again.`);
    return false;
  }
  const left = (actor.system as CharacterModel).forcePoints.value;
  if (listed.length && left < 1) {
    ui.notifications?.warn(`${actor.name} has no Force Points left.`);
    return false;
  }
  await message.update({ "flags.holocron.power.against": [...listed, next] } as never);
  await syncBuff(actor, message);
  if (listed.length) await actor.update({ system: { forcePoints: { value: left - 1 } } } as never);
  return true;
}

/**
 * The buff's Force Point option the card offers, as its button reads, while a band is reached and
 * the option is unspent: Dark Rage's extension to the end of the encounter, Battle Strike's extra
 * dice on the next attack, Prescience's second creature. Prescience cast with nothing targeted offers
 * its first creature here, free. Null when there is none.
 */
export function buffOption(flag: PowerFlag): string | null {
  const buff = POWER_BUFFS[flag.name];
  if (!buff || !flag.reached.length) return null;
  if (buff.against) {
    const n = flag.against?.length ?? 0;
    return n === 0 ? `${flag.name}: use it on your target` : n === 1 ? `${flag.name}: one more target, Force Point` : null;
  }
  if (buff.extend && !flag.extended) return `${flag.name}: until the end of the encounter, Force Point`;
  if (buff.next && !flag.boosted) return `${flag.name}: +${buff.next.forceDice} on your next attack, Force Point`;
  return null;
}

/**
 * Spends a Force Point on the buff's option: "You can spend a Force Point to extend the duration of
 * your Dark Rage until the end of the encounter" (the expiry becomes the end of the combat); "You can
 * spend a Force Point to deal an additional 2d6 points of damage on your next attack" (the dice join
 * the effect's). The card is marked, the effect changed, then the point spent. Warns and changes
 * nothing with no point left, or when the effect is another card's or already used.
 */
export async function extendBuff(message: ChatMessage.Implementation): Promise<boolean> {
  const flag = message.getFlag("holocron", "power") as PowerFlag | undefined;
  const actor = message.speakerActor as Actor.Implementation | null;
  if (!flag || !actor || !buffOption(flag)) return false;
  if (POWER_BUFFS[flag.name]?.against) return aimBuff(message, flag, actor);
  const mine = buffOf(actor, flag.name).find((e) => flagOf(e)?.message === message.id);
  if (!mine || flagOf(mine)?.used) {
    ui.notifications?.warn(mine ? `${flag.name} is already used.` : `A later ${flag.name} has replaced this one.`);
    return false;
  }
  const left = (actor.system as CharacterModel).forcePoints.value;
  if (left < 1) {
    ui.notifications?.warn(`${actor.name} has no Force Points left.`);
    return false;
  }
  await message.update({ [POWER_BUFFS[flag.name]?.next ? "flags.holocron.power.boosted" : "flags.holocron.power.extended"]: true } as never);
  await syncBuff(actor, message);
  await actor.update({ system: { forcePoints: { value: left - 1 } } } as never);
  return true;
}
