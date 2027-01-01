import { unlessBusy } from "../sheets/in-turn.ts";
import { dialogWindow } from "../apps/window.ts";
import { SKILLS, type SkillKey } from "../config/skills.ts";
import type { CharacterModel } from "../data/actor/character.ts";
import { isCombatant } from "../data/actor/kinds.ts";
import type { Breakdown } from "../rules/modifiers.ts";
import { cannotWind } from "../rules/conditions.ts";
import { firstAidDc, firstAidTo, healingSkill, healTo } from "../rules/resources.ts";
import { highest } from "../rules/swaps.ts";
import { cardHtml, chatMode, labelledFormula } from "./attack.ts";
import { forceLeft, spendForce } from "./points.ts";
import { askCheckEntry, enteredD20, enteredDice, rollsAtTable, TABLE_TAG } from "./table.ts";

const escape = (s: string) => foundry.utils.escapeHTML(s);

/** What a check card records. */
export interface CheckFlag { skill: SkillKey; advantage: boolean; other: number; total: number; formula: string; modifier: number }

/** What a check card shows besides the roll: a Force power's title, tags and bands (force.ts). */
export interface CheckCard { title: string; mark?: string; tags: string[]; extra: string; flavor: string; flags: Record<string, unknown> }

/** Sets the character's initiative in every active combat it is in, not only the one on the scene being viewed. */
export async function setInitiative(actor: Actor.Implementation, total: number): Promise<void> {
  for (const combat of game.combats ?? []) {
    if (!combat.active) continue;
    for (const combatant of combat.combatants) {
      if (isCombatant(combatant, actor) && combatant.id) await combat.setInitiative(combatant.id, total);
    }
  }
}

/**
 * A skill check: 1d20, or with a Force Point spent before the roll 2d20 keeping the higher
 * (rulings.md, The Force), plus the skill's terms and any other modifier. The Force Point is spent
 * once the roll is made. An Initiative check also sets the character's initiative. `terms` adds
 * labelled modifiers (Dueling Stance's penalty). `using` is what stands in for the skill's total, picked
 * in the check dialog. `card` replaces the title and flavor and adds tags, an extra block and flags from
 * the total (a Force power, a reaction).
 */
export async function rollCheck(
  actor: Actor.Implementation, key: SkillKey,
  { advantage = false, other = 0, terms = [], using }: { advantage?: boolean; other?: number; terms?: { label: string; value: number }[]; using?: Breakdown | undefined } = {},
  card?: (total: number) => CheckCard,
): Promise<ChatMessage.Implementation | null> {
  const system = actor.system as CharacterModel;
  const skill = using ?? system.skillTotals[key];
  const spend = advantage && forceLeft(actor) > 0;
  const term = (value: number, label: string) => (value ? ` ${value < 0 ? "-" : "+"} ${Math.abs(value)}[${label}]` : "");
  const die = system.checkDie(key, skill);
  const formula = labelledFormula(spend ? die.replace("1d20", "2d20kh") : die, skill) + term(other, "Other modifier") + terms.map((t) => term(t.value, t.label)).join("");
  const modifier = skill.total + other + terms.reduce((n, t) => n + t.value, 0);
  // Initiative always rolls in Foundry (table.ts). Closing the entry rolls nothing and spends nothing.
  const entry = key !== "initiative" && rollsAtTable(actor) ? await askCheckEntry(`${SKILLS[key].label} check`, spend, modifier) : "foundry";
  if (!entry) return null;
  const roll = entry === "foundry" ? await new Roll(formula).evaluate() : await enteredD20(formula, entry);
  if (spend) await spendForce(actor);
  const flag: CheckFlag = { skill: key, advantage: spend, other, total: roll.total ?? 0, formula, modifier };
  const custom = card?.(roll.total ?? 0);
  const tags = [...(spend ? ["Force Point"] : []), ...(custom?.tags ?? ["Skill check"]), ...(entry === "foundry" ? [] : [TABLE_TAG])];
  const message = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: actor as Actor.Stored }),
    rolls: [roll],
    flavor: `${custom?.flavor ?? `${escape(SKILLS[key].label)} check`}${spend ? " (Force Point: 2d20, keep the higher)" : ""}`,
    content: await cardHtml(custom?.title ?? SKILLS[key].label, tags, roll, custom?.extra ?? "", custom?.mark),
    // Core's own initiative rolls carry this flag; Dice So Nice reads it to hide the tracker's number until the dice land.
    flags: { ...(key === "initiative" && { core: { initiativeRoll: true } }), holocron: { check: flag, ...custom?.flags } },
  } as never, chatMode());
  if (key === "initiative") await setInitiative(actor, roll.total ?? 0);
  return (message as ChatMessage.Implementation | undefined) ?? null;
}

/**
 * Asks how to roll a check: normally, or spending a Force Point for 2d20 keep the higher, with an
 * other modifier (mockup 2's check dialog). Where a feat or talent lets something stand in for some uses
 * of the skill, it asks which to roll, starting on the highest. Null when cancelled.
 */
export async function checkDialog(actor: Actor.Implementation, key: SkillKey): Promise<{ advantage: boolean; other: number; using?: Breakdown | undefined } | null> {
  const system = actor.system as CharacterModel;
  const swaps = system.skillSwaps[key];
  const best = highest(system.skillTotals[key], swaps.map((s) => s.skill), (b) => b.total);
  const signed = ({ total }: Breakdown) => (total < 0 ? total : `+${total}`);
  const pick = (value: number, skill: Breakdown, text: string) => `<label><input type="radio" name="using" value="${value}" ${skill === best ? "checked" : ""}> ${text}</label>`;
  const left = forceLeft(actor);
  const content = `
    <div class="holocron-check-dialog">
      ${swaps.length ? `<fieldset><legend>Roll with</legend>
        ${pick(-1, system.skillTotals[key], `${escape(SKILLS[key].label)} ${signed(system.skillTotals[key])}`)}
        ${swaps.map((s, i) => pick(i, s.skill, `${escape(s.label)} ${signed(s.skill)} <span class="hint">${escape(`${s.source}: ${s.scope}`)}</span>`)).join("")}
      </fieldset>` : `<p><b>${escape(SKILLS[key].label)}</b> ${signed(system.skillTotals[key])}</p>`}
      <label><input type="radio" name="mode" value="normal" checked> Normal: 1d20</label>
      <label><input type="radio" name="mode" value="advantage" ${left > 0 ? "" : "disabled"}> Advantage: spend a Force Point, roll 2d20 and keep the higher</label>
      <p class="hint">${left > 0 ? `Force Points left: ${left}` : "No Force Points left"}</p>
      <label>Other modifier <input type="number" name="other" value="0" step="1"></label>
    </div>`;
  const result = await foundry.applications.api.DialogV2.wait({
    renderOptions: dialogWindow(),
    window: { title: `${SKILLS[key].label} check` },
    content,
    buttons: [
      {
        action: "roll", label: "Roll", default: true,
        callback: (_event: Event, button: HTMLButtonElement) => {
          const form = button.form as HTMLFormElement;
          const mode = (form.elements.namedItem("mode") as RadioNodeList).value;
          const using = swaps[Number((form.elements.namedItem("using") as RadioNodeList | null)?.value ?? -1)]?.skill;
          return { advantage: mode === "advantage", other: Number((form.elements.namedItem("other") as HTMLInputElement).value) || 0, using };
        },
      },
      { action: "cancel", label: "Cancel" },
    ],
    rejectClose: false,
  } as never) as unknown;
  return result && typeof result === "object" ? (result as { advantage: boolean; other: number; using?: Breakdown }) : null;
}

/**
 * Second Wind (episode-vii: a Swift Action, in or out of combat, regardless of hit points, while
 * conscious and not helpless): uses one, rolls the healing (the highest Hit Die + CON + level + healing received) and
 * heals up to the maximum.
 */
export function useSecondWind(actor: Actor.Implementation): Promise<ChatMessage.Implementation | null> {
  return unlessBusy(actor, () => secondWind(actor));
}

async function secondWind(actor: Actor.Implementation): Promise<ChatMessage.Implementation | null> {
  const system = actor.system as CharacterModel;
  if (system.secondWind.value < 1 || system.hpState === "dying" || system.hpState === "dead" || cannotWind(system.conditions) || !system.healing.die) return null;
  const roll = await new Roll(labelledFormula(`1d${system.healing.die}`, system.healing.flat)).evaluate();
  const before = system.hp.value;
  const after = healTo(before, roll.total ?? 0, system.hpMax.total);
  await actor.update({ system: { hp: { value: after }, secondWind: { value: system.secondWind.value - 1 } } } as never);
  const message = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: actor as Actor.Stored }),
    rolls: [roll],
    flavor: `Second Wind: heals ${after - before} (${before} to ${after})`,
    content: await cardHtml("Second Wind", ["Swift Action"], roll),
    flags: { holocron: { secondWind: { before, after, rolled: roll.total ?? 0 } } },
  } as never, chatMode());
  return (message as ChatMessage.Implementation | undefined) ?? null;
}

/**
 * First Aid from someone else (mockup 1, "Healed by someone"; episode-vii, Healing): this character's
 * healing (Hit Die + CON + level + healing received) plus the amount the healer's Treat Injury check
 * beat the DC by, 20, or 30 while Dying, when healing starts from 0 hit points. A failed check needs
 * nothing here (Bryan, 2026-09-24): the button is not pressed. A droid's healer rolls Mechanics. At the table the die's face is asked
 * for in the same dialog; left blank, Foundry rolls it.
 */
export async function firstAid(actor: Actor.Implementation): Promise<ChatMessage.Implementation | null> {
  const system = actor.system as CharacterModel;
  if (!system.healing.die || system.hpState === "dead") return null;
  const dying = system.hpState === "dying";
  const dc = firstAidDc(dying), skill = healingSkill(system.droid);
  const die = system.healing.die;
  const table = rollsAtTable(actor);
  const signed = (n: number) => (n < 0 ? `- ${Math.abs(n)}` : `+ ${n}`);
  const content = `
    <div class="hc-first-aid">
      <p>Heals <b>1d${die} ${signed(system.healing.flat.total)}</b> (${["Hit Die", ...system.healing.flat.applied.filter((m) => m.value).map((m) => m.label)].map((l) => foundry.utils.escapeHTML(l)).join(", ")}) plus the amount over DC ${dc}.${dying ? " Dying: healing starts from 0 hit points." : ""}</p>
      <label>Their check beat DC ${dc} by <input type="number" name="over" min="0" step="1" value="0"></label>
      ${table ? `<label>Your d${die} <input type="number" name="face" min="1" max="${die}" step="1"></label>` : ""}
    </div>`;
  const answer = await foundry.applications.api.DialogV2.wait({
    renderOptions: dialogWindow(),
    classes: ["holocron", "hc-table"],
    window: { title: `Healed: First Aid (${skill} DC ${dc})` },
    content,
    buttons: [
      { action: "cancel", label: "Cancel" },
      {
        action: "heal", label: "Heal", default: true,
        callback: (_event: Event, button: HTMLButtonElement) => {
          const form = button.form as HTMLFormElement;
          const read = (name: string) => (form.elements.namedItem(name) as HTMLInputElement | null)?.value.trim() ?? "";
          return { over: Math.max(0, Math.floor(Number(read("over")) || 0)), face: read("face") };
        },
      },
    ],
    rejectClose: false,
  } as never) as unknown as { over: number; face: string } | string | null;
  if (!answer || typeof answer !== "object") return null;
  const face = Number(answer.face);
  const entered = table && Number.isInteger(face) && face >= 1 && face <= die;
  const formula = `${entered ? enteredDice(`1d${die}`, face) : `1d${die}`}${labelledFormula("", system.healing.flat)}${answer.over ? ` + ${answer.over}[Over DC ${dc}]` : ""}`;
  const roll = await new Roll(formula).evaluate();
  const before = system.hp.value;
  const after = firstAidTo(before, roll.total ?? 0, system.hpMax.total, dying);
  await actor.update({ system: { hp: { value: after } } } as never);
  const result = `<div class="targets"><div class="target"><span>Hit points ${before} to ${after}</span><span class="result hit">Healed</span></div></div>`;
  const message = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: actor as Actor.Stored }),
    rolls: [roll],
    flavor: "First Aid",
    content: await cardHtml("First Aid", [skill, ...(entered ? [TABLE_TAG] : [])], roll, result),
    flags: { holocron: { firstAid: { before, after, over: answer.over, dc } } },
  } as never, chatMode());
  return (message as ChatMessage.Implementation | undefined) ?? null;
}
