import { dialogWindow } from "../apps/window.ts";
import { ABILITY_LABELS } from "../config/abilities.ts";
import { actionTag } from "../config/actions.ts";
import { idleMark, ignoreNote } from "../config/automated.ts";
import { FORCE_DESCRIPTORS, type ForceDescriptorKey } from "../config/force.ts";
import { POWER_DAMAGE, type PowerDefense } from "../config/power-damage.ts";
import { SKILL_KEYS, type SkillKey } from "../config/skills.ts";
import type { CharacterModel } from "../data/actor/character.ts";
import { isStatted } from "../data/actor/kinds.ts";
import type { Outcome } from "../rules/damage.ts";
import { bandsReached, type Band } from "../rules/force.ts";
import { powerText } from "../rules/power-text.ts";
import { applySecret, applyTechniques, type SecretPoint } from "../rules/force-range.ts";
import { POWER_BUFFS } from "../config/power-buffs.ts";
import { POWER_CHECKS } from "../config/power-checks.ts";
import type { KineticUse } from "../kinetic/power.ts";
import { defenseAgainst } from "./against.ts";
import { syncBuff, userTarget } from "./buffs.ts";
import { CRITICAL_TIMES } from "../rules/criticals.ts";
import { bandDice, bandSize, fortitudeSizeBonus, powerOutcome } from "../rules/power-damage.ts";
import { total as totalOf, untyped, withBonuses, type Breakdown } from "../rules/modifiers.ts";
import { postDamage } from "./attack.ts";
import { rollCheck } from "./check.ts";
import { payPoint } from "./points.ts";
import { restoreUses } from "../uses.ts";

const escape = (s: string) => foundry.utils.escapeHTML(s);

interface PowerData { description: string; descriptors: ForceDescriptorKey[]; action: string; target: string; skill: string; bands: Band[]; copies: number; ready: number }

/** The power's target line as `caster` uses it: with the range techniques it has, which `used` names. */
export function targetLine(power: Item.Implementation, caster: Actor.Implementation | null): { line: string; used: string[] } {
  const techniques = (caster?.items.contents ?? []).filter((i) => i.type === "feature")
    .filter((i) => { const s = i.system as unknown as { category?: string; power?: string }; return s.category === "forceTechnique" && s.power === power.name; })
    .map((i) => i.name ?? "");
  return applyTechniques((power.system as unknown as PowerData).target, power.name ?? "", techniques);
}

/** A power with "you as the sole target" (Mantle of the Force, rules/crystals.ts). */
const ON_SELF = /^self\.?$/i;

/**
 * A Force power's check: the skill the power names (Use the Force for every converted power), with
 * the check dialog's choices, and what the character's Lightsaber crystals add to it. The card lists the DC bands with the highest one the result
 * reaches highlighted.
 * Ready copies are marked by hand on the sheet (mockup 1).
 */
export async function rollPower(actor: Actor.Implementation, power: Item.Implementation, { kinetic, ...options }: { advantage: boolean; other: number; using?: Breakdown | undefined; kinetic?: KineticUse }): Promise<ChatMessage.Implementation | null> {
  const data = power.system as unknown as PowerData, system = actor.system as CharacterModel;
  const skill = (SKILL_KEYS as readonly string[]).includes(data.skill) ? (data.skill as SkillKey) : "useTheForce";
  const crystals = [...(ON_SELF.test(data.target.trim()) ? system.wieldedBonuses("selfPower") : []), ...(power.name === "Vital Transfer" ? system.wieldedBonuses("vitalTransfer") : [])];
  const using = withBonuses(options.using ?? system.skillTotals[skill], crystals);
  const { line: target, used: notes } = targetLine(power, actor);
  const message = await rollCheck(actor, skill, { ...options, using }, (total) => {
    const { html, reached } = powerBands(power, total, { target, notes });
    const targets = judgeTargets(power.name ?? "", total, actor);
    const aimed = POWER_BUFFS[power.name ?? ""]?.against ? userTarget(actor) : null;
    const flag: PowerFlag = { itemId: power.id ?? "", name: power.name ?? "", reached, target, notes, ...(targets ? { targets } : {}), ...(aimed ? { against: [aimed] } : {}), ...(kinetic ? { kinetic } : {}) };
    return {
      title: power.name ?? "", mark: idleMark(power.type, power.name),
      tags: [...data.descriptors.map((d) => FORCE_DESCRIPTORS[d]), actionTag(data.action)].filter(Boolean),
      extra: html,
      flavor: `Use the Force (${escape(power.name ?? "")})`,
      flags: { power: flag, art: power.img },
    };
  });
  // A buff power (Dark Rage) puts its bonus on the caster at the band reached.
  if (message) await syncBuff(actor, message);
  return message;
}

/**
 * One target of a judged power: the defense the check met or not, Fortitude's size bonus included, and
 * the bonuses against this caster in it (`why`).
 * `defenseName` is set where it differs by target (Move Object: Will for the thrown, Reflex for the rest).
 */
export interface PowerTarget { name: string; uuid: string; defense: number | null; sizeBonus: number; outcome: Outcome; defenseName?: PowerDefense; why?: string }

/**
 * Move Object thrown at others (rulings.md, The Force): the first target is the one moved, judged
 * against Will ("If the target is a creature that resists your attempt, your Use the Force check must
 * also exceed the target's Will Defense"); the rest are what it is hurled at, against Reflex ("if your
 * Use the Force check exceeds the second target's Reflex Defense"). If the first is not moved, nothing
 * is hurled, so the rest miss too. The thrown creature takes the damage whether or not it hits (Bryan,
 * 2026-12-09), which its own row gives.
 */
function judgeMoved(targets: PowerTarget[], total: number, willing = false): PowerTarget[] {
  // A willing creature does not resist (no Will check). Only moved, it takes no damage; hurled at a
  // target, it takes the damage like any thrown creature: "Both would take damage" (Bryan, 2026-12-09).
  const thrownAt = targets.length > 1;
  const firstOutcome: Outcome | undefined = targets[0]
    ? (willing ? (thrownAt ? "hit" : "willing") : powerOutcome(total, targets[0].defense)) : undefined;
  const moved = firstOutcome !== "miss";
  return targets.map((t, i) => ({ ...t, outcome: i === 0 ? firstOutcome! : moved ? powerOutcome(total, t.defense) : "miss" }));
}
/**
 * `willing`: Move Object's moved creature was marked willing on the card. `target`: the target line
 * the card shows, after the caster's range techniques and the secrets spent; `notes` names each
 * (rules/force-range.ts). Cards from before these were stored print the power's own line.
 */
export interface PowerFlag {
  itemId: string; name: string; reached: number[]; targets?: PowerTarget[]; willing?: boolean;
  target?: string; notes?: string[]; secrets?: { name: string; point: SecretPoint }[];
  /** A buff power's Force Point extension was spent (dice/buffs.ts). */
  extended?: boolean;
  /** A next-attack buff's Force Point dice were spent (dice/buffs.ts). */
  boosted?: boolean;
  /** With Combat Trance and Improved Battle Strike both, this use gets the latter (dice/buffs.ts). */
  improved?: boolean;
  /** The creatures (actor uuids) an `against` buff was used on (Prescience; dice/buffs.ts). */
  against?: { uuid: string; name: string }[];
  /** The target denied its Dexterity bonus against the caster's next attack (dice/against.ts). */
  denied?: string | null;
  /** Kinetic Combat: the Lightsabers it is for (kinetic/power.ts). */
  kinetic?: KineticUse;
  /** Lightsaber attacks rolled from this card (dice/strike.ts). */
  strikes?: number;
}

/**
 * What a power's check is compared to, for a power that deals damage (config/power-damage.ts) or only
 * affects its target (config/power-checks.ts). Undefined for the rest.
 */
const judgedBy = (name: string): { defense: PowerDefense | null; sizeBonus?: boolean; bySize?: boolean } | undefined => POWER_DAMAGE[name] ?? POWER_CHECKS[name];

/**
 * The user's targets, judged for a power (judgedBy): against the defense it names, meeting it counts,
 * Fortitude with "a size modifier" where the text adds one, and with the target's bonuses against this
 * caster (dice/against.ts). A power that names no defense lists its targets unjudged.
 */
export function judgeTargets(name: string, total: number, caster: Actor.Implementation): PowerTarget[] | undefined {
  const spec = judgedBy(name);
  if (!spec) return undefined;
  const targets = [...game.user.targets].flatMap((token, i) => {
    const actor = token.actor as Actor.Implementation | null;
    if (!actor) return [];
    const s = actor.system as Partial<CharacterModel>;
    const defenseName: PowerDefense | null = spec.bySize ? (i === 0 ? "will" : "reflex") : spec.defense;
    const { value: base, why } = defenseName ? defenseAgainst(actor, defenseName, caster) : { value: null, why: "" };
    const sizeBonus = base !== null && spec.sizeBonus ? fortitudeSizeBonus(String(s.size ?? "")) : 0;
    const defense = base === null ? null : base + sizeBonus;
    const outcome: Outcome = defenseName ? powerOutcome(total, defense) : "untargeted";
    return [{ name: token.name ?? actor.name, uuid: token.document.uuid ?? "", defense, sizeBonus, outcome, ...(spec.bySize && defenseName ? { defenseName } : {}), ...(why ? { why } : {}) }];
  });
  return spec.bySize ? judgeMoved(targets, total) : targets;
}

/** Re-judges a power's targets for a new total (a reroll). */
export function rejudge(targets: PowerTarget[], name: string, total: number, willing = false): PowerTarget[] {
  const spec = judgedBy(name);
  if (spec?.bySize) return judgeMoved(targets, total, willing);
  return spec?.defense ? targets.map((t) => ({ ...t, outcome: powerOutcome(total, t.defense) })) : targets;
}

/**
 * The dice a power card rolls: a power with no DC bands has its text's fixed dice at any result;
 * otherwise the highest band reached, and none below the first band.
 */
export function powerDamageDice(power: Item.Implementation, flag: PowerFlag): string | null {
  const spec = POWER_DAMAGE[flag.name];
  if (!spec) return null;
  if (spec.dice) return spec.dice;
  if (!flag.reached.length) return null;
  const band = (power.system as unknown as PowerData).bands[Math.max(...flag.reached)];
  return band ? bandDice(band.text) : null;
}

/**
 * Move Object: asks the size of what is moved, from the sizes the check can lift (each band names
 * one), defaulting to the first targeted creature's size, and returns that band's dice. Null when
 * closed.
 */
async function askSizeMoved(power: Item.Implementation, flag: PowerFlag): Promise<string | null> {
  const bands = (power.system as unknown as PowerData).bands.slice(0, Math.max(...flag.reached) + 1);
  const choices = bands.flatMap((b, i) => {
    const size = bandSize(b.text);
    const dice = bandDice(b.text);
    return size && dice ? [{ i, size, dice }] : [];
  });
  const firstTarget = flag.targets?.[0];
  const first = firstTarget ? (fromUuidSync(firstTarget.uuid) as { actor?: { system?: { size?: string } } } | null)?.actor?.system?.size : undefined;
  const preset = choices.find((c) => c.size.toLowerCase() === first)?.i ?? choices[0]?.i;
  // A target bigger than every size the check lifts cannot be moved: say so rather than quietly
  // offering a smaller size (the bands run Medium upward; smaller things take the Medium band).
  const sizes = ["medium", "large", "huge", "gargantuan", "colossal"];
  const tooBig = first && firstTarget && sizes.indexOf(first) > sizes.indexOf(choices.at(-1)?.size.toLowerCase() ?? "")
    ? `<p class="warn">${foundry.utils.escapeHTML(firstTarget.name)} is ${first}: this check cannot lift it.</p>` : "";
  const options = choices.map((c) => `<option value="${c.i}" ${c.i === preset ? "selected" : ""}>${c.size} (${c.dice})</option>`).join("");
  const picked = await foundry.applications.api.DialogV2.wait({
    renderOptions: dialogWindow(),
    classes: ["holocron", "hc-table"],
    window: { title: `${flag.name}: what is moved?` },
    content: `<div class="hc-first-aid"><p>Damage is set by the size of what is moved, not by the check. The check lifts up to ${choices.at(-1)?.size ?? "nothing"}.</p>${tooBig}<label>Size moved <select name="size">${options}</select></label></div>`,
    buttons: [
      { action: "cancel", label: "Cancel" },
      { action: "roll", label: "Roll damage", default: true, callback: (_e: Event, b: HTMLButtonElement) => (b.form?.elements.namedItem("size") as HTMLSelectElement | null)?.value ?? "" },
    ],
    rejectClose: false,
  } as never) as unknown;
  const chosen = choices.find((c) => String(c.i) === picked);
  return chosen?.dice ?? null;
}

/**
 * A damaging power's damage: the dice of the highest band its check reached, plus the casting
 * modifier, the modifier of the ability Use the Force uses; no half level (rulings.md, The Force).
 * Rows follow the card's judged targets; a target the check did not meet takes half where the text
 * says so and nothing otherwise. Rend's natural 20 doubles the whole result.
 */
export async function rollPowerDamage(actor: Actor.Implementation, power: Item.Implementation, message: ChatMessage.Implementation): Promise<ChatMessage.Implementation | null> {
  const flag = message.getFlag("holocron", "power") as PowerFlag | undefined;
  const spec = flag ? POWER_DAMAGE[flag.name] : undefined;
  let dice = flag ? powerDamageDice(power, flag) : null;
  if (!flag || !spec || !dice) return null;
  if (spec.bySize) {
    dice = await askSizeMoved(power, flag);
    if (!dice) return null;
  }
  const { skillAbilities, scores } = actor.system as CharacterModel;
  const ability = skillAbilities.useTheForce;
  const mod = scores[ability].mod;
  const crit = spec.critOnNatural20 === true && message.rolls[0]?.dice[0]?.total === 20;
  return postDamage(actor, {
    name: flag.name, dice: [{ label: flag.name, dice }], flat: totalOf([untyped(ABILITY_LABELS[ability], mod)]), critical: crit ? { times: CRITICAL_TIMES } : null, art: power.img ?? "", type: spec.type, group: "", halfOnMiss: spec.halfOnMiss, area: spec.area === true, attackId: message.id ?? null,
    ...(flag.targets ? { targets: flag.targets.map((t) => ({ name: t.name, uuid: t.uuid, outcome: crit && t.outcome === "hit" ? "crit" as const : t.outcome })) } : {}),
  });
}

/** The target line as the card prints it: the line, then what changed it. */
export function targetLineHtml(target: string, notes: readonly string[]): string {
  if (!target) return "";
  return `<p class="hint hc-target">${escape(target)}${notes.length ? ` <span class="hc-why">(${escape(notes.join("; "))})</span>` : ""}</p>`;
}

/**
 * The power's target line and its DC bands for a total, the reached ones highlighted. `line` is the
 * line the card shows (techniques and secrets applied); the power's own line without it.
 */
export function powerBands(power: Item.Implementation, total: number, line?: { target: string; notes: readonly string[] }): { html: string; reached: number[] } {
  const data = power.system as unknown as PowerData;
  const reached = bandsReached(data.bands, total);
  const html = bandsHtml(data.bands, line?.target ?? data.target, line?.notes ?? [], (b, i) => (reached.includes(i) ? "reached" : total >= b.dc ? "cleared" : "dim"));
  const note = ignoreNote(power.type, power.name, data.bands.map((b) => b.text).join(" "));
  return { html: note ? `${html}<p class="hint">${note}</p>` : html, reached };
}

function bandsHtml(bands: readonly Band[], target: string, notes: readonly string[], mark: (band: Band, index: number) => string): string {
  const rows = bands.map((b, i) => `<tr class="${mark(b, i)}"><td>DC ${b.dc}</td><td>${escape(b.text)}</td></tr>`).join("");
  return `<div class="holocron-power">${targetLineHtml(target, notes)}${rows ? `<table class="bands"><tbody>${rows}</tbody></table>` : ""}</div>`;
}

/** A power sent to chat with no roll: its card's target line and DC bands, none marked, then the rest of its text. */
export function powerPost(power: Item.Implementation, caster: Actor.Implementation): string {
  const data = power.system as unknown as PowerData;
  const { line, used } = targetLine(power, caster);
  // No descriptors: the post shows them nowhere else, so their line stays in the text.
  return bandsHtml(data.bands, line, used, () => "") + powerText(data.description, { ...data, descriptors: [] });
}

const POINT_NAMES = { force: "Force Point", destiny: "Destiny Point" } as const;

/**
 * The range secrets the speaker owns that the card's current line can take, each not yet spent on
 * this use. Empty for a card from before the line was stored.
 */
export function secretsOffered(message: ChatMessage.Implementation, flag: PowerFlag): string[] {
  const actor = message.speakerActor;
  if (!actor || flag.target === undefined) return [];
  const spent = new Set((flag.secrets ?? []).map((s) => s.name));
  return actor.items
    .filter((i) => i.type === "feature" && (i.system as unknown as { category?: string }).category === "forceSecret")
    .map((i) => i.name ?? "")
    .filter((name) => !spent.has(name) && applySecret(flag.target!, name, "force") !== null)
    .sort();
}

/**
 * Spends a Force secret on a power card (rulings.md, The Force: "a cost that you can spend when you
 * use the ability"): the point is spent, and the card's target line changes and names the secret.
 * No limit per round (Bryan, 2026-12-09). Warns and changes nothing when the pool is empty.
 */
export async function spendSecret(message: ChatMessage.Implementation, secret: string, point: SecretPoint): Promise<boolean> {
  const flag = message.getFlag("holocron", "power") as PowerFlag | undefined;
  const actor = message.speakerActor as Actor.Implementation | null;
  if (!flag || !actor || flag.target === undefined || !secretsOffered(message, flag).includes(secret)) return false;
  if (!(await payPoint(actor, point))) return false;
  const target = applySecret(flag.target, secret, point)!;
  const notes = [...(flag.notes ?? []), `${secret}, ${POINT_NAMES[point]}`];
  const card = document.createElement("div");
  card.innerHTML = message.content ?? "";
  card.querySelector(".hc-target")?.replaceWith(foundry.utils.parseHTML(targetLineHtml(target, notes)) as HTMLElement);
  await message.update({
    content: card.innerHTML,
    "flags.holocron.power.target": target, "flags.holocron.power.notes": notes,
    "flags.holocron.power.secrets": [...(flag.secrets ?? []), { name: secret, point }],
  } as never);
  return true;
}

/**
 * Ending a combat deletes it; the active GM's client then does for every character in it what the
 * sheet's End of combat button does. One writer, so two clients never update the same item.
 */
export async function onCombatEnd(combat: Combat.Implementation): Promise<void> {
  if (!game.users.activeGM?.isSelf) return;
  const actors = new Set<Actor.Implementation>();
  for (const combatant of combat.combatants) if (isStatted(combatant.actor as Actor.Implementation | null)) actors.add(combatant.actor as Actor.Implementation);
  for (const actor of actors) await endOfCombat(actor);
}

/** End of combat: every Force power's copies are ready again, and every use limited by the encounter. */
export async function endOfCombat(actor: Actor.Implementation): Promise<void> {
  await readyAllPowers(actor);
  await restoreUses(actor, ["encounter"]);
}

async function readyAllPowers(actor: Actor.Implementation): Promise<void> {
  const updates = actor.items.filter((i) => i.type === "forcePower")
    .filter((i) => (i.system as unknown as PowerData).ready !== (i.system as unknown as PowerData).copies)
    .map((i) => ({ _id: i.id, "system.ready": (i.system as unknown as PowerData).copies }));
  if (updates.length) await actor.updateEmbeddedDocuments("Item", updates as never);
}
