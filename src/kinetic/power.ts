import { dialogWindow } from "../apps/window.ts";
import type { CharacterModel } from "../data/actor/character.ts";
import { checkDialog, rollCheck } from "../dice/check.ts";
import type { Verdict } from "../dice/card-face.ts";
import { rollPower, type PowerFlag } from "../dice/force.ts";
import { forceLeft, spendForce } from "../dice/points.ts";
import { CARRY_LABELS, type Carry } from "../rules/inventory.ts";
import { concentrationDc, FIRST_MOVE, KINETIC_DC } from "../rules/kinetic-combat.ts";
import { crystalName, crystalOf, type CrystalWeapon } from "../rules/crystals.ts";
import { weaponModification } from "../rules/modifications.ts";
import { openSabers } from "./sabers-window.ts";
import { endKinetic, floatable, kineticOf, raiseSabers, renewMoves, saberLimit, tokenOf } from "./sabers.ts";

/** Kinetic Combat's use, its upkeep at the start of a turn, and the check to keep it when damaged (rulings.md, The Force). */

type Owner = Actor.Implementation;
type Message = ChatMessage.Implementation;

/** What a Kinetic Combat card is for: the Lightsabers picked, whether its Force Point is wanted, and whether they are up. */
export interface KineticUse { items: string[]; point: boolean; raised: boolean }
/** A reminder or prompt: at the start of a turn, or after damage. `done` is what was answered. */
export interface KineticPrompt { damage: number | null; done?: string }
/** A check to keep the power. */
export interface Concentration { dc: number; dropped?: boolean }

const escape = (s: string) => foundry.utils.escapeHTML(s);
const statsOf = (actor: Owner) => actor.system as CharacterModel;
const signed = (n: number) => (n < 0 ? `- ${-n}` : `+ ${n}`);

/** "Attuned, Ilum crystal, +1 to attack, Superior Damage": what a Lightsaber adds of its own. */
export function saberText(item: Item.Implementation): string {
  const weapon = item.system as unknown as CrystalWeapon & { modification: string };
  const name = crystalName(weapon), listed = crystalOf(weapon), { attack = 0, damage = 0 } = weapon.crystal ?? {};
  const effect = listed ? [listed.effect || "does nothing"] : name ? [attack && `${signed(attack)} attack`, damage && `${signed(damage)} damage`] : [];
  return [weapon.attuned && "Attuned", name, ...effect, weaponModification(weapon.modification)?.label].filter(Boolean).join(", ");
}

/** Kinetic Combat's use with no saber up: the choice of which to raise, then the check. Whether a check was rolled. */
export async function useKinetic(actor: Owner, power: Item.Implementation): Promise<boolean> {
  if (kineticOf(actor)) await endKinetic(actor, "Its sabers are gone.");
  const lack = lacking(actor);
  if (lack) ui.notifications?.warn(lack);
  const choice = lack ? null : await askSabers(actor);
  if (!choice) return false;
  const { items, point, ...options } = choice;
  const message = await rollPower(actor, power, { ...options, kinetic: { items, point, raised: false } });
  if (message) await settleKinetic(actor, message);
  return message !== null;
}

function lacking(actor: Owner): string {
  if (!floatable(actor).length) return "Kinetic Combat needs a one-handed Lightsaber.";
  if (!tokenOf(actor, canvas?.scene)) return `Kinetic Combat needs ${actor.name}'s token on this scene.`;
  if (!game.user.can("TOKEN_CREATE") || !game.user.can("TOKEN_DELETE")) return "Kinetic Combat places tokens. Your GM can allow it in User Permissions: Create Tokens and Delete Tokens.";
  return "";
}

/** Asks which Lightsabers to raise and how to roll. Starts on those in hands, up to the limit. Null when cancelled. */
async function askSabers(actor: Owner): Promise<{ items: string[]; point: boolean; advantage: boolean; other: number } | null> {
  const limit = saberLimit(actor);
  const carryOf = (i: Item.Implementation) => (i.system as unknown as { carry: Carry }).carry;
  const sabers = floatable(actor).sort((a, b) => Number(carryOf(b) === "hands") - Number(carryOf(a) === "hands") || a.name.localeCompare(b.name));
  const points = forceLeft(actor);
  const use = statsOf(actor).skillTotals.useTheForce.total;
  const rows = sabers.map((s, i) => `<label class="pick"><input type="${limit > 1 ? "checkbox" : "radio"}" name="saber" value="${s.id}" ${i < limit ? "checked" : ""}><img src="${escape(s.img ?? "")}" alt=""><span>${escape(s.name)} <span class="hint">${escape([CARRY_LABELS[carryOf(s)], saberText(s)].filter(Boolean).join(", "))}</span></span></label>`).join("");
  const result = await foundry.applications.api.DialogV2.wait({
    renderOptions: dialogWindow(),
    classes: ["holocron", "hc-table"],
    window: { title: "Kinetic Combat" },
    content: `<div class="hc-summon">
      <p>Standard Action, DC ${KINETIC_DC}. ${limit > 1 ? `Up to ${limit} Lightsabers: each moves` : "One Lightsaber: it moves"} up to ${FIRST_MOVE} squares and attacks.</p>
      <div class="picks">${rows}</div>
      <label><input type="checkbox" name="point" ${points ? "" : "disabled"}> Force Point: +1 on every saber attack until it ends</label>
      <label><input type="checkbox" name="advantage" ${points ? "" : "disabled"}> Force Point: 2d20 on this check, keep the higher</label>
      <label class="number">Other modifier <input type="number" name="other" value="0" step="1"></label>
      <p class="hint">Force Points left: ${points}. The +1 is spent only if the check succeeds.</p>
    </div>`,
    buttons: [
      {
        action: "roll", label: `Roll Use the Force (1d20 ${signed(use)})`, default: true,
        callback: (_event: Event, button: HTMLButtonElement) => {
          const data = new FormData(button.form!);
          return { items: data.getAll("saber").map(String), point: data.has("point"), advantage: data.has("advantage"), other: Number(data.get("other")) || 0 };
        },
      },
      { action: "cancel", label: "Cancel" },
    ],
    render: (_event: Event, dialog: { element: HTMLElement }) => limitPicks(dialog.element, limit, points),
    rejectClose: false,
  } as never) as unknown;
  return result && typeof result === "object" ? (result as { items: string[]; point: boolean; advantage: boolean; other: number }) : null;
}

/** Keeps the dialog to what can be had: no more Lightsabers than the limit, at least one, and no more Force Points than are left. */
function limitPicks(element: HTMLElement, limit: number, points: number): void {
  const boxes = [...element.querySelectorAll<HTMLInputElement>('input[name="saber"]')];
  const spends = [...element.querySelectorAll<HTMLInputElement>('input[name="point"], input[name="advantage"]')];
  const roll = element.querySelector<HTMLButtonElement>('button[data-action="roll"]');
  const check = () => {
    const picked = boxes.filter((b) => b.checked).length;
    if (limit > 1) for (const b of boxes) b.disabled = !b.checked && picked >= limit;
    const spent = spends.filter((b) => b.checked).length;
    for (const b of spends) b.disabled = !b.checked && spent >= points;
    if (roll) roll.disabled = !picked;
  };
  element.addEventListener("change", check);
  check();
}

/** Raises the sabers of a Kinetic Combat card once its check succeeds, on the first roll or a new one. */
export async function settleKinetic(actor: Owner, message: Message): Promise<void> {
  const use = (message.getFlag("holocron", "power") as PowerFlag | undefined)?.kinetic;
  if (!use || use.raised || kineticOf(actor) || (message.rolls[0]?.total ?? 0) < KINETIC_DC) return;
  const items = floatable(actor).filter((i) => use.items.includes(i.id ?? ""));
  const lack = lacking(actor);
  if (lack || !items.length) return void ui.notifications?.warn(lack || "The Lightsabers picked are gone.");
  const point = use.point && forceLeft(actor) > 0;
  await raiseSabers(actor, items, point);
  if (point) await spendForce(actor);
  await message.update({ "flags.holocron.power.kinetic.raised": true } as never);
  openSabers(actor);
}

const checkVerdict = (total: number, dc: number, held: string, lost: string): Verdict =>
  (total >= dc ? { tone: "hit", word: "Success", sub: `DC ${dc}: ${held}` } : { tone: "miss", word: "Failed", sub: `DC ${dc}: ${lost}` });

/** The use card's result. */
export const kineticVerdict = (total: number): Verdict => checkVerdict(total, KINETIC_DC, "the sabers rise", "no saber leaves your hands");

// Upkeep and concentration.

/** The user who answers for a character: a player who owns it, or the GM with none here. */
const answers = (actor: Owner): boolean =>
  (game.users.getDesignatedUser((u) => u.active && !u.isGM && actor.testUserPermission(u, "OWNER")) ?? game.users.activeGM)?.isSelf === true;

/** Who takes sabers down when nobody pressed a button: a GM, who may always delete tokens, or who answers. */
const clears = (actor: Owner): boolean => (game.users.activeGM ? game.users.activeGM.isSelf : answers(actor));

async function ask(actor: Owner, title: string, prompt: KineticPrompt): Promise<void> {
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: actor as Actor.Stored }),
    content: `<div class="holocron holocron-card"><div class="card-title"><h4>${escape(title)}</h4></div><div class="hc-live"></div></div>`,
    flags: { holocron: { kinetic: prompt } },
  } as never);
}

const mayAnswer = (message: Message) => message.speakerActor?.isOwner === true && message.canUserModify(game.user, "update");

/** A reminder's or prompt's live part. */
export function promptLive(message: Message, { damage, done }: KineticPrompt): string {
  const actor = message.speakerActor as Owner | null;
  const line = damage === null ? "One Swift Action keeps every saber floating." : `DC ${concentrationDc(damage)}: 10 + ${damage} damage, after DR and SR. One roll for every saber.`;
  if (done) return `<div>${line}</div><div class="hint">${escape(done)}</div>`;
  if (!actor || !mayAnswer(message)) return `<div>${line}</div>`;
  const buttons = damage === null
    ? '<button type="button" class="btn primary" data-hc="maintain">Maintain</button><button type="button" class="btn" data-hc="let-end">Let it end</button>'
    : `<button type="button" class="btn primary" data-hc="concentrate">Roll Use the Force (1d20 ${signed(statsOf(actor).skillTotals.useTheForce.total)})</button>`;
  return `<div>${line}</div><div class="btns">${buttons}</div>`;
}

/** A concentration check's result: failed, it waits for a new roll or for the sabers to be let go. */
export function concentrationFace(message: Message, { dc, dropped }: Concentration): { verdict: Verdict; body: string } {
  const total = message.rolls[0]?.total ?? 0;
  return {
    verdict: checkVerdict(total, dc, "every saber stays up", "every saber drops"),
    body: total >= dc || dropped || !mayAnswer(message) ? "" : '<div class="btns"><button type="button" class="btn primary" data-hc="drop">Let the sabers drop</button></div>',
  };
}

export async function onKineticAction(message: Message, action: string): Promise<void> {
  const actor = message.speakerActor as Owner | null;
  const prompt = message.getFlag("holocron", "kinetic") as KineticPrompt | undefined;
  if (!actor) return;
  if (action === "drop") return drop(actor, message);
  const answer = (done: string) => message.update({ "flags.holocron.kinetic.done": done } as never);
  if (!prompt || prompt.done) return;
  if (!kineticOf(actor)) return void await answer("Kinetic Combat has already ended.");
  if (action === "maintain") {
    await answer("Maintained with a Swift Action.");
    openSabers(actor);
  } else if (action === "let-end") {
    await answer("Not maintained.");
    await endKinetic(actor, "It was not maintained.");
  } else if (action === "concentrate" && prompt.damage !== null) {
    const dc = concentrationDc(prompt.damage);
    const choice = await checkDialog(actor, "useTheForce");
    const roll = choice && await rollCheck(actor, "useTheForce", choice, () => ({
      title: "Kinetic Combat: concentration", tags: [], extra: "", flavor: "Use the Force (keeping Kinetic Combat)", flags: { concentration: { dc } satisfies Concentration },
    }));
    if (!roll) return;
    await answer(`Rolled ${roll.rolls[0]?.total ?? 0}.`);
    await settleConcentration(actor, roll);
  }
}

/** After a concentration roll: a failure drops the sabers at once when no Force Point is left to roll again with. */
export async function settleConcentration(actor: Owner, message: Message): Promise<void> {
  const check = message.getFlag("holocron", "concentration") as Concentration | undefined;
  if (check && !check.dropped && (message.rolls[0]?.total ?? 0) < check.dc && forceLeft(actor) < 1) await drop(actor, message);
}

async function drop(actor: Owner, message: Message): Promise<void> {
  await message.update({ "flags.holocron.concentration.dropped": true } as never);
  await endKinetic(actor, "Concentration was lost.");
}

interface HpOptions { holocron?: { hpLost?: number } }

export function registerKinetic(): void {
  const on = (name: string, step: (...args: never[]) => unknown) => Hooks.on(name as never, step as never);

  // What a change takes off hit points, temporary ones included, however it was made: a card's Apply, the sheet or the token's bar.
  on("preUpdateActor", (actor: Owner, changed: { system?: { hp?: { value?: number; temp?: number } } }, options: HpOptions) => {
    const hp = changed.system?.hp;
    if (!hp || !kineticOf(actor)) return;
    const { value, temp } = statsOf(actor).hp;
    const hpLost = value + temp - (hp.value ?? value) - (hp.temp ?? temp);
    if (hpLost > 0) options.holocron = { ...options.holocron, hpLost };
  });
  on("updateActor", (actor: Owner, _changed: unknown, options: HpOptions) => {
    if (!kineticOf(actor)) return;
    const { hpState } = statsOf(actor);
    const down = { unconscious: "Unconscious", dying: "Dying", dead: "Dead" }[hpState as string];
    if (down) {
      if (clears(actor)) void endKinetic(actor, `${actor.name} is ${down}.`);
    } else if (options.holocron?.hpLost && answers(actor)) void ask(actor, `Took ${options.holocron.hpLost} damage: keep Kinetic Combat up?`, { damage: options.holocron.hpLost });
  });
  on("combatTurnChange", (combat: Combat.Implementation, previous: { round: number | null; turn: number | null }, current: { round: number | null; turn: number | null; combatantId?: string | null }) => {
    // Going back a turn is a correction, not a new turn.
    if ((current.round ?? 0) < (previous.round ?? 0) || (current.round === previous.round && (current.turn ?? 0) < (previous.turn ?? 0))) return;
    const actor = combat.combatants.get(current.combatantId ?? "")?.actor as Owner | null | undefined;
    if (!actor || !kineticOf(actor) || !answers(actor)) return;
    void renewMoves(actor);
    void ask(actor, "Your turn: keep Kinetic Combat up?", { damage: null });
  });
  on("deleteCombat", (combat: Combat.Implementation) => {
    for (const { actor } of combat.combatants) if (actor && clears(actor as Owner)) void endKinetic(actor as Owner, "The combat is over.");
  });
}
