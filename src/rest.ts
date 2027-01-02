import type { CharacterModel } from "./data/actor/character.ts";
import type { NpcModel } from "./data/actor/npc.ts";
import { isStatted } from "./data/actor/kinds.ts";
import { dialogWindow } from "./apps/window.ts";
import { PERS } from "./rules/uses.ts";
import { restoreUses } from "./uses.ts";

/**
 * A long rest (rulings.md, Hit points and healing: Rest): hit points to full, temporary ones gone, Force Points to their
 * per-day number, every Force power and limited use ready, Second Wind restored. The sheet's Rest runs it for one
 * character; the GM's New Day runs it for every character a player owns. Each posts what it changed.
 */
export async function longRest(actor: Actor.Implementation, { chat = true }: { chat?: boolean } = {}): Promise<string[]> {
  const s = actor.system as CharacterModel;
  const changed: string[] = [];
  const update: Record<string, number> = {};
  const restore = (path: string, label: string, from: number, to: number) => {
    if (from === to) return;
    update[path] = to;
    changed.push(`${label} ${from} to ${to}`);
  };
  restore("system.hp.value", "Hit points", s.hp.value, s.hpMax.total);
  restore("system.hp.temp", "Temporary hit points", s.hp.temp, 0);
  restore("system.forcePoints.value", "Force Points", s.forcePoints.value, s.forcePointsPerDay.total);
  restore("system.secondWind.value", "Second Wind", s.secondWind.value, s.secondWindMax.total);
  if (Object.keys(update).length) await actor.update(update);

  const powers = actor.items.filter((i) => i.type === "forcePower")
    .map((i) => ({ item: i, sys: i.system as { copies: number; ready: number } }))
    .filter(({ sys }) => sys.ready !== sys.copies);
  if (powers.length) {
    await actor.updateEmbeddedDocuments("Item", powers.map(({ item, sys }) => ({ _id: item.id, "system.ready": sys.copies })));
    changed.push(`Force powers ready: ${powers.map(({ item }) => item.name).join(", ")}`);
  }

  const uses = await restoreUses(actor, PERS);
  if (uses.length) changed.push(`Uses back: ${uses.join(", ")}`);

  // Effects that last until a rest end now. Core expires effects only on the active GM's client
  // (ActiveEffectRegistry#refresh); a player's Rest reaches the GM through its chat message instead.
  if (game.users.activeGM?.isSelf) await expireRestEffects(actor);

  if (chat) {
    const escape = (text: string) => foundry.utils.escapeHTML(text);
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: actor as Actor.Stored }),
      flavor: "Long rest",
      content: changed.length ? `<ul>${changed.map((c) => `<li>${escape(c)}</li>`).join("")}</ul>` : "<p>Nothing to restore.</p>",
      flags: { holocron: { rest: changed } },
    } as never);
  }
  return changed;
}

/** The "rest" expiry event: an effect with a duration ending on a long rest. */
export function registerRestExpiry(): void {
  CONFIG.ActiveEffect.expiryEvents["rest"] = "Long rest";
}

function expireRestEffects(actor: Actor.Implementation): Promise<void> {
  return foundry.documents.ActiveEffect.registry.refresh("rest", { actors: new Set([actor]) });
}

/**
 * On the active GM's client, a long rest posted by someone else ends that character's rest effects.
 * The GM's own Rest and New Day expire them directly in longRest.
 */
export function onRestMessage(message: ChatMessage.Implementation): void {
  if (!game.users.activeGM?.isSelf || message.author?.isSelf) return;
  if (message.getFlag("holocron", "rest") === undefined) return;
  const actor = ChatMessage.getSpeakerActor(message.speaker);
  if (actor) void expireRestEffects(actor);
}

/** Whether it is a player's: they own it, or it is the companion of a character they own. */
function isPlayers(actor: Actor.Implementation): boolean {
  const owner = actor.type === "npc" ? game.actors.get((actor.system as unknown as NpcModel).npc.companionOf) : null;
  return actor.hasPlayerOwner || owner?.hasPlayerOwner === true;
}

/** Who a New Day rests: every player's character and companion that is not dead. */
const party = () => game.actors.filter((a) => isStatted(a as Actor.Implementation) && isPlayers(a as Actor.Implementation) && (a.system as unknown as CharacterModel).hpState !== "dead");

/** What a rest brings back, as the questions before one say it. */
const RESTORES = "Hit points, Force Points, Second Wind, Force powers and limited uses come back in full. Temporary hit points end.";

const ask = (title: string, text: string, yes: string) => foundry.applications.api.DialogV2.confirm({
  renderOptions: dialogWindow(), window: { title }, content: `<p>${foundry.utils.escapeHTML(text)}</p>`, yes: { label: yes }, no: { label: "Cancel" }, rejectClose: false,
} as never) as Promise<unknown>;

/** The character sheet's Rest. It has no undo, so it asks first. */
export async function askRest(actor: Actor.Implementation): Promise<void> {
  if (await ask("Rest", `${actor.name} takes a long rest. ${RESTORES}`, "Rest") === true) await longRest(actor);
}

/** The GM's New Day button, on the Actors sidebar. */
export async function askNewDay(): Promise<void> {
  const names = party().map((a) => a.name);
  if (!names.length) return void ui.notifications?.warn("New Day: no player owns a living character.");
  if (await ask("New Day", `A long rest for ${names.join(", ")}. ${RESTORES}`, "New Day") === true) await newDay();
}

/** New Day: a long rest for the party, posted as one summary. GM only. */
export async function newDay(): Promise<{ id: string; name: string; changed: string[] }[]> {
  if (!game.user.isGM) throw new Error("New Day is for the GM");
  const resting = party();
  const summary: { id: string; name: string; changed: string[] }[] = [];
  for (const actor of resting) summary.push({ id: actor.id ?? "", name: actor.name, changed: await longRest(actor, { chat: false }) });
  const escape = (text: string) => foundry.utils.escapeHTML(text);
  const rows = summary.map(({ name, changed }) => `<li><b>${escape(name)}</b>: ${changed.length ? escape(changed.join("; ")) : "nothing to restore"}</li>`);
  await ChatMessage.create({
    flavor: "New Day",
    content: resting.length ? `<ul>${rows.join("")}</ul>` : "<p>No player characters.</p>",
    flags: { holocron: { newDay: summary } },
  } as never);
  return summary;
}
