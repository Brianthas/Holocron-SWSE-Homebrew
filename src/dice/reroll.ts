import type { CharacterModel } from "../data/actor/character.ts";
import { attackOutcome, isCritical, type Outcome } from "../rules/damage.ts";
import { negates } from "../rules/dueling.ts";
import { tagHtml, type AttackFlag, type DamageFlag } from "./attack.ts";
import { setInitiative, type CheckFlag } from "./check.ts";
import { settleConcentration, settleKinetic } from "../kinetic/power.ts";
import { syncDenial } from "./against.ts";
import { syncBuff } from "./buffs.ts";
import { throwDice } from "./dice3d.ts";
import { powerBands, rejudge, type PowerFlag } from "./force.ts";
import type { ReactionFlag } from "./reaction.ts";
import { askCheckEntry, enteredD20, rollsAtTable, TABLE_TAG } from "./table.ts";

export const REROLL_LABEL = "Spend a Force Point: take a new roll";

/** A check or attack card the user can read, whose speaker the user owns and whose message the user may change. The author of a blind roll cannot read it. */
export function canReroll(message: ChatMessage.Implementation | undefined): message is ChatMessage.Implementation {
  if (!message?.rolls.length || !message.isContentVisible) return false;
  const flags = message.flags.holocron as Record<string, unknown> | undefined;
  return Boolean(flags?.["check"] || flags?.["attack"]) && message.speakerActor?.isOwner === true && message.canUserModify(game.user, "update");
}

/** Cards with a reroll under way: its table entry is open or its dice are in the air. */
const rolling = new Set<string>();

/**
 * Rolls a card's d20 again and puts the new roll in place, with a tag naming the total it replaced.
 * The roll is made the way the first was (advantage stays 2d20 keep the higher), from the stored
 * formula (a card from before it was stored uses the roll's own), or entered at the table the same
 * way the first roll could be. A power's bands, an attack's per-target results, a Block or Deflect's
 * success and an Initiative score follow the new total; so do the unapplied rows of a damage card
 * already rolled from the attack, where a new critical reads as a hit (its damage was rolled
 * already, so it is not multiplied). With 3D dice the card changes once they land. False when nothing
 * changed: the table entry was closed, the card was deleted meanwhile, or it already has a reroll
 * under way. `pay` runs once the roll is made, before its dice are thrown.
 */
async function rerollCard(
  message: ChatMessage.Implementation, actor: Actor.Implementation, why: string, tag: (was: number) => string,
  pay: () => Promise<unknown> = async () => undefined,
): Promise<boolean> {
  const key = message.id ?? "";
  if (rolling.has(key)) return false;
  rolling.add(key);
  try {
    const made = await newRoll(message, actor, why, pay);
    if (!made || !game.messages?.has(message.id ?? "")) return false;
    await replaceRoll(message, actor, made, tag);
    return true;
  } finally {
    rolling.delete(key);
  }
}

interface NewRoll { roll: Roll; atTable: boolean }

/** The new roll, entered at the table or made here, with its 3D dice landed. Null when the entry was closed. */
async function newRoll(message: ChatMessage.Implementation, actor: Actor.Implementation, why: string, pay: () => Promise<unknown>): Promise<NewRoll | null> {
  const old = message.rolls[0]!;
  const attack = message.getFlag("holocron", "attack") as AttackFlag | undefined;
  const check = message.getFlag("holocron", "check") as CheckFlag | undefined;
  const card = document.createElement("div");
  card.innerHTML = message.content ?? "";
  const formula = check?.formula ?? attack?.formula ?? old.formula;
  const atTable = rollsAtTable(actor) && check?.skill !== "initiative";
  const title = card.querySelector(".card-title h4")?.textContent?.trim() ?? "Roll";
  const entry = atTable ? await askCheckEntry(`${title}: ${why}`, check?.advantage === true || attack?.strike?.keepHigher === true || attack?.twice === true, check?.modifier ?? attack?.bonus ?? 0) : "foundry";
  if (!entry) return null;
  const roll = entry === "foundry" ? await new Roll(formula).evaluate() : await enteredD20(formula, entry);
  await pay();
  if (entry === "foundry") await throwDice(roll, message);
  return { roll, atTable: entry !== "foundry" };
}

/** Puts a new roll on its card, and carries its total to everything that followed the old one. */
async function replaceRoll(
  message: ChatMessage.Implementation, actor: Actor.Implementation, { roll, atTable }: NewRoll, tag: (was: number) => string,
): Promise<void> {
  // Read after the dice land: the card can change while they roll.
  const old = message.rolls[0]!;
  const attack = message.getFlag("holocron", "attack") as AttackFlag | undefined;
  const check = message.getFlag("holocron", "check") as CheckFlag | undefined;
  const power = message.getFlag("holocron", "power") as PowerFlag | undefined;
  const reaction = message.getFlag("holocron", "reaction") as ReactionFlag | undefined;
  const card = document.createElement("div");
  card.innerHTML = message.content ?? "";
  const total = roll.total ?? 0;
  card.querySelector(".dice-roll")?.replaceWith(foundry.utils.parseHTML(await roll.render()) as HTMLElement);
  const tags = card.querySelector(".card-title .tags");
  tags?.insertAdjacentHTML("beforeend", tagHtml(tag(old.total ?? 0)));
  if (atTable && ![...(tags?.children ?? [])].some((t) => t.textContent === TABLE_TAG)) tags?.insertAdjacentHTML("beforeend", tagHtml(TABLE_TAG));

  const update: Record<string, unknown> = {};
  if (check) update["flags.holocron.check.total"] = total;
  if (reaction) update["flags.holocron.reaction.success"] = negates(total, reaction.dc);
  if (power) {
    const item = actor.items.get(power.itemId);
    const extra = card.querySelector(".hc-extra");
    if (item && extra) {
      // The line the card shows stays: techniques and secrets spent are not undone by a new roll.
      const bands = powerBands(item as Item.Implementation, total, power.target === undefined ? undefined : { target: power.target, notes: power.notes ?? [] });
      extra.innerHTML = bands.html;
      update["flags.holocron.power.reached"] = bands.reached;
    }
  }
  // The targets a damage card already rolled from this card should follow: an attack's, or a power's.
  let followed: { uuid: string; outcome: Outcome }[] | null = null;
  if (attack) {
    const natural = roll.dice[0]?.total ?? 0, from = attack.critical?.from ?? 20;
    const targets = attack.targets.map((t) => {
      const outcome = attackOutcome(natural, total + (t.bonus ?? 0), t.reflex, { from, margin: attack.critical?.margin, dying: t.dying, caught: t.caught, ...(attack.square ? { square: total } : {}) });
      return { ...t, outcome, hit: outcome === "hit" || outcome === "crit" };
    });
    followed = targets;
    Object.assign(update, { "flags.holocron.attack.natural": natural, "flags.holocron.attack.total": total, "flags.holocron.attack.crit": isCritical(natural, from, targets.map((t) => t.outcome), attack.square), "flags.holocron.attack.targets": targets });
  }
  if (power?.targets) {
    const targets = rejudge(power.targets, power.name, total, power.willing === true);
    followed = targets;
    update["flags.holocron.power.targets"] = targets;
  }
  await message.update({ content: card.innerHTML, rolls: [roll], ...update } as never);
  // A buff power's bonus follows the new band, or ends below the first; a denied Dexterity bonus ends with the hit.
  if (power) {
    await syncBuff(actor, message);
    await syncDenial(actor, message);
  }
  if (power?.kinetic) await settleKinetic(actor, message);
  await settleConcentration(actor, message);
  if (check?.skill === "initiative") await setInitiative(actor, total);
  if (followed) await followDamage(message.id ?? "", followed);
}

/**
 * The unapplied rows of every damage card rolled from a card take that card's new outcomes. A new
 * critical reads as a hit on damage rolled without one: it was rolled already, so it is not multiplied.
 */
export async function followDamage(sourceId: string, outcomes: { uuid: string; outcome: Outcome }[]): Promise<void> {
  for (const m of game.messages?.contents ?? []) {
    const damage = m.getFlag("holocron", "damage") as DamageFlag | undefined;
    if (damage?.attackId !== sourceId || !m.canUserModify(game.user, "update")) continue;
    const targets = damage.targets.map((t) => {
      const now = outcomes.find((a) => a.uuid === t.uuid);
      if (!now || damage.applied.some((a) => a.uuid === t.uuid)) return t;
      return { ...t, outcome: now.outcome === "crit" && !damage.crit ? "hit" as const : now.outcome };
    });
    await m.update({ "flags.holocron.damage.targets": targets } as never);
  }
}

/**
 * Move Object: marks the moved creature willing, or not. A willing creature does not resist and
 * takes no damage (Bryan, 2026-12-09); the card's targets are judged again and damage already rolled
 * follows.
 */
export async function toggleWilling(message: ChatMessage.Implementation): Promise<void> {
  const power = message.getFlag("holocron", "power") as PowerFlag | undefined;
  if (!power?.targets?.length || !message.canUserModify(game.user, "update")) return;
  const willing = !power.willing;
  const targets = rejudge(power.targets, power.name, message.rolls[0]?.total ?? 0, willing);
  await message.update({ "flags.holocron.power.willing": willing, "flags.holocron.power.targets": targets } as never);
  await followDamage(message.id ?? "", targets);
}

/**
 * Soresu: "You may reroll a failed Use the Force check when using the Block or Deflect Talents."
 * Made for the player, once per check, free, when a Block or Deflect fails (also after a Force
 * Point reroll fails).
 */
export async function soresuReroll(message: ChatMessage.Implementation): Promise<void> {
  const actor = message.speakerActor as Actor.Implementation | null;
  const reaction = message.getFlag("holocron", "reaction") as ReactionFlag | undefined;
  const soresu = actor?.items.some((i) => i.type === "talent" && i.name === "Soresu");
  if (!actor || !reaction || reaction.success || reaction.soresuUsed || !soresu || !message.canUserModify(game.user, "update")) return;
  await message.update({ "flags.holocron.reaction.soresuUsed": true } as never);
  await rerollCard(message, actor, "Soresu reroll", (was) => `Soresu reroll, was ${was}`);
}

/**
 * A Force Point after a roll: "reroll and take the new roll" (rulings.md, The Force). Costs one
 * Force Point once the roll is made; with none left it warns and changes nothing.
 */
export async function forcePointReroll(message: ChatMessage.Implementation): Promise<void> {
  const actor = message.speakerActor as Actor.Implementation | null;
  if (!actor || !canReroll(message)) return;
  const left = (actor.system as CharacterModel).forcePoints.value;
  if (left < 1) {
    ui.notifications?.warn(`${actor.name} has no Force Points left.`);
    return;
  }
  const spend = () => actor.update({ system: { forcePoints: { value: (actor.system as CharacterModel).forcePoints.value - 1 } } } as never);
  if (!(await rerollCard(message, actor, "Force Point reroll", (was) => `Rerolled, was ${was}`, spend))) return;
  await soresuReroll(message);
}
