import type { CharacterModel } from "../data/actor/character.ts";
import { FLAT_FOOTED } from "../config/conditions.ts";
import { cannotReact, conditionsOf } from "../rules/conditions.ts";
import { duelingPenalty, negates, type ReactionKind } from "../rules/dueling.ts";
import { withBonuses, type Breakdown } from "../rules/modifiers.ts";
import { rollAttack, totalAgainst, type AttackFlag, type AttackTarget } from "./attack.ts";
import { rollCheck } from "./check.ts";
import { landed } from "./dice3d.ts";
import { soresuReroll } from "./reroll.ts";

/**
 * Dueling Stance as a reaction (mockup 2, item 4; rulings.md, Combat). When an attack card is
 * created, every client checks the targets it hit, those a miss still deals half damage, and those with
 * no Reflex Defense set (no verdict): one whose actor has Dueling Stance and a lightsaber
 * in hands (a wielded lightsaber is an ignited one, rulings.md) gets a prompt on the clients that
 * own it, its player's and the GM's. The first answer closes the others. The Block or Deflect
 * card records its success; the attack and damage cards read it when they are drawn, so the
 * attack card is never rewritten and a failed reroll puts the hit back.
 */

export interface ReactionFlag {
  attackId: string;
  /** The defender's token. */
  target: string;
  kind: ReactionKind;
  dc: number;
  success: boolean;
  /** Soresu's one reroll of a failed check, used. */
  soresuUsed: boolean;
}

/** Uses since the start of the defender's last turn, and Redirection Stance's counter-attack, used. */
interface DuelingState { uses?: number; counter?: boolean }

const stateOf = (actor: Actor.Implementation): DuelingState | undefined => actor.getFlag("holocron", "dueling") as DuelingState | undefined;

export const EVASION = "Evasion";
export const hasTalent = (actor: Actor.Implementation, name: string) => actor.items.some((i) => i.type === "talent" && i.name === name);

const lightsaber = (actor: Actor.Implementation, ...carried: string[]) => actor.items.find((i) => {
  const s = i.system as { group?: string; carry?: string };
  return i.type === "weapon" && s.group === "lightsabers" && carried.includes(s.carry ?? "");
});

/** A Lightsaber to Block or Deflect with: in hands, or floating with Kinetic Combat (rulings.md, The Force). */
export const wieldsLightsaber = (actor: Actor.Implementation): boolean => lightsaber(actor, "hands", "floating") !== undefined;

export const usesOf = (actor: Actor.Implementation): number => stateOf(actor)?.uses ?? 0;

function actorOf(uuid: string): Actor.Implementation | null {
  const doc = fromUuidSync(uuid) as unknown;
  if (doc instanceof foundry.documents.TokenDocument) return (doc.actor as Actor.Implementation | null) ?? null;
  return doc instanceof foundry.documents.Actor ? (doc as Actor.Implementation) : null;
}

/** The reaction made to one target of an attack, if any: the latest card for it. */
export function reactionTo(attackId: string, target: string): ReactionFlag | null {
  const found = game.messages?.contents.findLast((m) => {
    const r = m.getFlag("holocron", "reaction") as ReactionFlag | undefined;
    return r?.attackId === attackId && r.target === target;
  });
  return (found?.getFlag("holocron", "reaction") as ReactionFlag | undefined) ?? null;
}

/** A target's outcome with a successful Block or Deflect applied. */
export const outcomeAfterReaction = <T extends string>(attackId: string, target: string, outcome: T): T | "deflected" =>
  reactionTo(attackId, target)?.success ? "deflected" : outcome;

/** Whether its conditions leave a creature its reactions. */
const canReact = (actor: Actor.Implementation): boolean => !actor.statuses.has(FLAT_FOOTED) && !cannotReact(conditionsOf(actor.statuses));

/** The targets of an attack that may react: hit, or missed and still dealt half, with no condition against it, with Dueling Stance and a lightsaber in hands. */
export function reactors(flag: AttackFlag): { target: AttackTarget; actor: Actor.Implementation }[] {
  if (!flag.reaction) return [];
  return flag.targets.flatMap((target) => {
    const actor = actorOf(target.uuid);
    if (!actor) return [];
    const half = target.outcome === "miss" && (flag.strike?.halfOnMiss === true || (flag.halfOnMiss === true && !hasTalent(actor, EVASION)));
    if (!half && target.outcome !== "hit" && target.outcome !== "crit" && target.outcome !== "nodefense") return [];
    return hasTalent(actor, "Dueling Stance") && wieldsLightsaber(actor) && canReact(actor) ? [{ target, actor }] : [];
  });
}

const open = new Map<string, { close: () => unknown }>();
const promptKey = (attackId: string, target: string) => `${attackId}:${target}`;

/**
 * Hooked to createChatMessage: an attack card raises the prompts, once its 3D dice have landed; a
 * reaction card closes the others. The prompt names the attack's total, so a private attack raises it only for who may
 * read the card.
 */
export async function onReactionMessage(message: ChatMessage.Implementation): Promise<void> {
  const reaction = message.getFlag("holocron", "reaction") as ReactionFlag | undefined;
  if (reaction) {
    void open.get(promptKey(reaction.attackId, reaction.target))?.close();
    return;
  }
  if (!message.getFlag("holocron", "attack") || !message.isContentVisible) return;
  await landed(message);
  // Read after the dice land: another owner may have answered, or the attack been rerolled.
  const flag = message.getFlag("holocron", "attack") as AttackFlag | undefined;
  if (!flag || !game.messages?.has(message.id ?? "")) return;
  for (const { target, actor } of reactors(flag)) {
    if (actor.isOwner && !reactionTo(message.id ?? "", target.uuid)) void prompt(message, flag, target, actor);
  }
}

/** Use the Force to Block or Deflect, with what the crystals of this character's Lightsabers add (rules/crystals.ts). */
function reactionSkill(actor: Actor.Implementation, kind: ReactionKind): Breakdown {
  const system = actor.system as CharacterModel;
  return withBonuses(system.skillTotals.useTheForce, system.wieldedBonuses(kind === "Block" ? "block" : "deflect"));
}

async function prompt(message: ChatMessage.Implementation, flag: AttackFlag, target: AttackTarget, actor: Actor.Implementation): Promise<void> {
  const kind = flag.reaction!;
  const key = promptKey(message.id ?? "", target.uuid);
  const shiiCho = hasTalent(actor, "Shii-Cho");
  const uses = usesOf(actor);
  const penalty = duelingPenalty(uses, shiiCho);
  const dc = totalAgainst(flag, target);
  const utf = reactionSkill(actor, kind).total;
  const attacker = message.speakerActor?.name ?? message.speaker.alias ?? "Attacker";
  const signed = (n: number) => (n < 0 ? `${n}` : `+${n}`);
  const escape = (s: string) => foundry.utils.escapeHTML(s);
  const content = `
    <div class="hc-reaction">
      <p>${escape(attacker)}'s ${escape(flag.weapon)}: attack <b>${dc}</b> against ${escape(target.name)}.${target.outcome === "miss" ? " It missed, and still deals half damage." : ""}</p>
      <p>${kind}: Use the Force <b>${signed(utf)}</b>${penalty ? ` <span class="penalty">-${penalty}</span>` : ""}${flag.block ? ` <span class="penalty">${flag.block.value}</span> (${escape(flag.block.label)})` : ""} against DC <b>${dc}</b>.</p>
      <p class="hint">Uses since your last turn: ${uses}${shiiCho ? " (Shii-Cho: -2 each)" : ""}. Success negates the attack: no damage.${hasTalent(actor, "Soresu") ? " Soresu: a failed check is rerolled." : ""}</p>
      <p class="hint">Only ${escape(actor.name)}'s owners and the GM see this.</p>
    </div>`;
  const dialog = new foundry.applications.api.DialogV2({
    classes: ["holocron", "hc-reaction-prompt"],
    window: { title: "Reaction: Dueling Stance" },
    content,
    buttons: [
      { action: "no", label: "Don't react" },
      { action: "react", label: kind, default: true, callback: () => void react(message, flag, target, actor) },
    ],
  } as never);
  open.set(key, dialog as never);
  dialog.addEventListener("close", () => { if (open.get(key) === (dialog as never)) open.delete(key); });
  await dialog.render({ force: true });
}

/**
 * Block or Deflect: Use the Force against the attack total, with the penalty for each use since the
 * start of the defender's last turn. A use is counted once the roll is made (closing a table entry
 * makes none). Soresu rerolls a failed check once, for free.
 */
export async function react(message: ChatMessage.Implementation, flag: AttackFlag, target: AttackTarget, actor: Actor.Implementation): Promise<ChatMessage.Implementation | null> {
  const attackId = message.id ?? "";
  if (reactionTo(attackId, target.uuid)) return null;
  const kind = flag.reaction!;
  const shiiCho = hasTalent(actor, "Shii-Cho");
  const uses = usesOf(actor);
  const penalty = duelingPenalty(uses, shiiCho);
  const dc = totalAgainst(flag, target);
  const card = await rollCheck(actor, "useTheForce", {
    using: reactionSkill(actor, kind),
    terms: [...(penalty ? [{ label: `Dueling Stance, used ${uses} ${uses === 1 ? "time" : "times"}${shiiCho ? " (Shii-Cho)" : ""}`, value: -penalty }] : []), ...(flag.block ? [flag.block] : [])],
  }, (total) => ({
    title: `Dueling Stance: ${kind}`, tags: ["Reaction"], extra: "", flavor: `Dueling Stance: ${kind}`,
    flags: { reaction: { attackId, target: target.uuid, kind, dc, success: negates(total, dc), soresuUsed: false } satisfies ReactionFlag },
  }));
  if (!card) return null;
  await actor.setFlag("holocron", "dueling", { uses: uses + 1 });
  await soresuReroll(card);
  return card;
}

/** Each defender's count starts again at the start of its turn (active GM, one writer), and at the end of combat. */
export async function onTurnChange(combat: Combat.Implementation, _previous: unknown, current: { combatantId?: string | null }): Promise<void> {
  if (!game.user.isActiveGM || !current.combatantId) return;
  const actor = combat.combatants.get(current.combatantId)?.actor as Actor.Implementation | null | undefined;
  if (actor && stateOf(actor)) await actor.unsetFlag("holocron", "dueling");
}

export async function resetDueling(actors: Iterable<Actor.Implementation>): Promise<void> {
  for (const actor of actors) if (stateOf(actor)) await actor.unsetFlag("holocron", "dueling");
}

/** What a Deflect can send back: a single blaster bolt (Redirection Stance), here a ranged Energy, Stun or Ion attack. */
const BOLT_TYPES = ["Energy", "Stun", "Ion"];

export type Counter = "redirect" | "riposte";

/**
 * The counter-attack a successful reaction allows (Redirection Stance: "one free counter-attack per
 * turn, assuming you manage to negate the attack"): Redirect Shot after deflecting a single blaster
 * bolt, which a burst is not, Riposte after blocking a non-area melee attack, with a Lightsaber in hands. Null once this turn's is used.
 */
export function counterFor(reaction: ReactionFlag): Counter | null {
  if (!reaction.success) return null;
  const actor = actorOf(reaction.target);
  if (!actor || !hasTalent(actor, "Redirection Stance") || stateOf(actor)?.counter) return null;
  const attack = game.messages?.get(reaction.attackId)?.getFlag("holocron", "attack") as AttackFlag | undefined;
  if (!attack) return null;
  if (reaction.kind === "Deflect") return attack.category === "ranged" && !attack.square && BOLT_TYPES.includes(attack.type) ? "redirect" : null;
  return lightsaber(actor, "hands") ? "riposte" : null;
}

/** The defender, when this user may make its counter-attack. */
export const counterActor = (reaction: ReactionFlag): Actor.Implementation | null => {
  const actor = actorOf(reaction.target);
  return actor?.isOwner && counterFor(reaction) ? actor : null;
};

/**
 * Makes the counter-attack. Redirect Shot: this character's ranged attack against the creatures the
 * user has targeted (not the defender), and a hit deals the bolt's weapon damage. Riposte: an attack
 * with the lightsaber in hands against the attacker's token. Marks this turn's counter used.
 */
export async function counterAttack(reactionMessage: ChatMessage.Implementation, reaction: ReactionFlag): Promise<ChatMessage.Implementation | null> {
  const which = counterFor(reaction);
  const actor = counterActor(reaction);
  const attackMessage = game.messages?.get(reaction.attackId);
  const attack = attackMessage?.getFlag("holocron", "attack") as AttackFlag | undefined;
  if (!which || !actor || !attackMessage || !attack) return null;
  let card: ChatMessage.Implementation | null;
  if (which === "redirect") {
    const shooter = attackMessage.speakerActor as Actor.Implementation | null;
    const weapon = shooter?.items.get(attack.weaponId);
    const targets = [...game.user.targets].map((t) => t.document as TokenDocument.Implementation).filter((t) => t.uuid !== reaction.target);
    if (!shooter || !weapon) {
      ui.notifications?.warn("The deflected bolt's weapon is gone.");
      return null;
    }
    if (!targets.length) {
      ui.notifications?.warn("Target the creature to send the bolt at, then press again.");
      return null;
    }
    card = await rollAttack(actor, weapon as Item.Implementation, { targets, redirectFrom: shooter });
  } else {
    const saber = lightsaber(actor, "hands");
    const { scene, token } = attackMessage.speaker;
    const attacker = scene && token ? (game.scenes?.get(scene)?.tokens.get(token) as TokenDocument.Implementation | undefined) : undefined;
    if (!saber || !attacker) {
      ui.notifications?.warn(saber ? "The attacker has no token to riposte against." : "Riposte needs a lightsaber in hands.");
      return null;
    }
    card = await rollAttack(actor, saber as Item.Implementation, { targets: [attacker] });
  }
  if (!card) return null;
  await actor.setFlag("holocron", "dueling", { counter: true });
  void ui.chat?.updateMessage(reactionMessage);
  return card;
}
