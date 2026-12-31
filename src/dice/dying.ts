import { unlessBusy } from "../sheets/in-turn.ts";
import type { CharacterModel } from "../data/actor/character.ts";
import { isCombatant, isStatted } from "../data/actor/kinds.ts";
import { dyingAfter, dyingRoll, dyingSwitched, NOT_DYING, outOfRounds, roundPassed, TREAT_DYING_DC, treatedDying, type Dying } from "../rules/dying.ts";
import { healingSkill } from "../rules/resources.ts";
import { cardHtml, chatMode } from "./attack.ts";
import { sustained } from "./buffs.ts";
import type { Verdict } from "./card-face.ts";
import { askTable, enteredD20, rollsAtTable, TABLE_TAG } from "./table.ts";

const systemOf = (actor: Actor.Implementation) => actor.system as CharacterModel;
const isDying = (actor: Actor.Implementation) => systemOf(actor).hpState === "dying";
const store = (actor: Actor.Implementation, dying: Dying, hp?: number) =>
  actor.update({ system: { dying: { ...dying }, ...(hp === undefined ? {} : { hp: { value: hp } }) } } as never);

/**
 * A Dying character's roll to rise (rules/dying.ts). `treated`: someone made Treat Injury DC 15 on them, a
 * roll at once that is not the round's own. At the table the kept face is asked for.
 */
export function rollDying(actor: Actor.Implementation, treated = false): Promise<ChatMessage.Implementation | null> {
  return unlessBusy(actor, () => dyingRound(actor, treated));
}

async function dyingRound(actor: Actor.Implementation, treated: boolean): Promise<ChatMessage.Implementation | null> {
  if (!isDying(actor)) return null;
  const { level, droid } = systemOf(actor);
  const now = treated ? treatedDying() : { ...systemOf(actor).dying };
  const { formula, how } = dyingRoll(now);
  const faceLabel = how === "advantage" ? "Higher d20 face" : how === "disadvantage" ? "Lower d20 face" : "d20 face";
  const entry = rollsAtTable(actor) ? await askTable({ title: "Dying", what: how ? `2d20, keep the ${how === "advantage" ? "higher" : "lower"}` : "1d20", faceLabel, faces: 20, modifier: 0, allowTotal: false }) : "foundry";
  // The entry can stay open while they are healed.
  if (!entry || !isDying(actor)) return null;
  const roll = entry === "foundry" ? await new Roll(formula).evaluate() : await enteredD20(formula, entry);
  const rose = roll.total === 20, after = treated ? now : roundPassed(now);
  await (rose ? store(actor, NOT_DYING, 1) : store(actor, after));
  const message = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: actor as Actor.Stored }),
    rolls: [roll],
    flavor: "Dying",
    content: await cardHtml("Dying", [
      ...(treated ? [`${healingSkill(droid)} DC ${TREAT_DYING_DC}`] : []), ...(how ? [how === "advantage" ? "Advantage" : "Disadvantage"] : []), ...(entry === "foundry" ? [] : [TABLE_TAG]),
    ], roll),
    flags: { holocron: { dying: { rose, rounds: after.rounds, level } } },
  } as never, chatMode());
  return (message as ChatMessage.Implementation | undefined) ?? null;
}

/** What the roll's card says of it. */
export function dyingVerdict({ rose, rounds, level }: { rose: boolean; rounds: number; level: number }): Verdict {
  if (rose) return { tone: "hit", word: "No longer Dying", sub: "Up with 1 hit point" };
  if (rounds >= level) return { tone: "miss", word: "Dies", sub: `Not healed in ${level} ${level === 1 ? "round" : "rounds"}` };
  return { word: "Still Dying", sub: `Next: round ${rounds + 1} of ${level}` };
}

/** The card's switches, to correct what hit points did not show: healed or damaged since the last roll, and the round. */
export async function setDying(actor: Actor.Implementation, part: string): Promise<void> {
  const now = { ...systemOf(actor).dying }, { level } = systemOf(actor);
  if (!isDying(actor)) return;
  if (part === "healed" || part === "damaged") await store(actor, dyingSwitched(now, part));
  else if (part === "round") await store(actor, { ...now, rounds: outOfRounds(now, level) ? 0 : now.rounds + 1 });
}

/** What a sheet's Dying card shows, or null when not Dying. */
export function dyingContext(actor: Actor.Implementation): object | null {
  if (!isDying(actor)) return null;
  const { dying, level, hpMax, droid } = systemOf(actor), { formula, how } = dyingRoll(dying);
  const over = outOfRounds(dying, level);
  return {
    over, round: over ? "Out of rounds" : `Round ${dying.rounds + 1} of ${level}`, healed: dying.healed || dying.treated, damaged: dying.damaged,
    roll: `Roll ${formula.startsWith("1") ? "d20" : "2d20"}`, how: how ? `with ${how}` : "", skill: `${healingSkill(droid)} DC ${TREAT_DYING_DC}`, dead: `below -${hpMax.total}`,
    canRoll: actor.isOwner && !over,
  };
}

/** Hooked to preUpdateActor: a change of hit points, made anywhere, carries what it does to Dying, and ends being knocked out when it leaves 0. */
export function onHitPoints(actor: Actor.Implementation, changed: { system?: { hp?: { value?: unknown }; dying?: object; knockedOut?: boolean } }): void {
  const hp = changed.system?.hp?.value;
  if (typeof hp !== "number" || !changed.system || changed.system.dying || !isStatted(actor)) return;
  if (hp !== 0) changed.system.knockedOut = false;
  const { dying, hp: { value } } = systemOf(actor);
  const combat = [...game.combats ?? []].find((c) => c.started && c.combatants.some((each) => isCombatant(each, actor)));
  const next = dyingAfter(dying, value, hp, combat?.id ?? "");
  if (next) changed.system.dying = next;
}

/**
 * Hooked to updateActor, for the user who made the change: a Dying character "cannot activate or sustain any
 * abilities" (episode-vii, Healing), and neither can one knocked out or dead. Their power buffs and Lightsaber Defense are
 * switched off, not deleted: the Effects tab turns one back on. Kinetic Combat ends itself (kinetic/power.ts).
 */
export async function endSustained(actor: Actor.Implementation, userId: string): Promise<void> {
  if (userId !== game.user.id || !isStatted(actor) || !["unconscious", "dying", "dead"].includes(systemOf(actor).hpState)) return;
  const updates = sustained(actor);
  if (updates.length) await actor.updateEmbeddedDocuments("ActiveEffect", updates as never);
}

/** Hooked to combatTurnChange: healed "since the end of their last turn" is over for one who stood through their turn (active GM, one writer). */
export async function onDyingTurn(combat: Combat.Implementation, previous: { combatantId?: string | null }): Promise<void> {
  const actor = combat.combatants.get(previous.combatantId ?? "")?.actor as Actor.Implementation | null | undefined;
  if (!game.user.isActiveGM || !actor || !isStatted(actor) || isDying(actor) || !systemOf(actor).dying.healed) return;
  await store(actor, NOT_DYING);
}
