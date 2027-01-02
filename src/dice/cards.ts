import { askDamage } from "../apps/roll-popup.ts";
import type { CharacterModel } from "../data/actor/character.ts";
import { isStatted } from "../data/actor/kinds.ts";
import { hitsSquare, SQUARE_DC } from "../rules/area.ts";
import { damageFor, knocksOut, marginText, takeDamage, type Chip, type DamageTarget as TargetInfo, type Outcome } from "../rules/damage.ts";
import { denialExtends, denialOffer, denyDexterity, extendDenial } from "./against.ts";
import { groupLabel, rollDamage, totalAgainst, type Applied, type AttackFlag, type DamageFlag } from "./attack.ts";
import { counterActor, counterAttack, counterFor, EVASION, hasTalent, outcomeAfterReaction, reactionTo, type ReactionFlag } from "./reaction.ts";
import { dyingVerdict } from "./dying.ts";
import { canReroll, forcePointReroll, REROLL_LABEL, toggleWilling } from "./reroll.ts";
import { POWER_BUFFS } from "../config/power-buffs.ts";
import { POWER_CHECKS } from "../config/power-checks.ts";
import { POWER_DAMAGE } from "../config/power-damage.ts";
import { RANGE_SECRETS } from "../rules/force-range.ts";
import { buffChoice, buffOption, extendBuff, switchBuff } from "./buffs.ts";
import { drawHead, ladderHtml, resultHtml, toggleOpen, type Tone, type Verdict } from "./card-face.ts";
import { landed } from "./dice3d.ts";
import { strikeFromPower, strikeOffer } from "./strike.ts";
import { concentrationFace, kineticVerdict, onKineticAction, promptLive, type Concentration, type KineticPrompt } from "../kinetic/power.ts";
import { weaponOf } from "./unarmed.ts";
import { inTurn } from "../sheets/in-turn.ts";
import { powerDamageDice, rollPowerDamage, secretsOffered, spendSecret, type PowerFlag } from "./force.ts";

/**
 * Chat cards. The stored content holds the title, tags and roll; the rest is drawn into `.hc-live` each time
 * core renders the message, since it depends on who is looking (the GM's margins, Apply buttons) and on live
 * documents (a target's armor, the selected token). card-face.ts draws the head, the result and its list.
 */

const escape = (s: string) => foundry.utils.escapeHTML(s);

/** What a card's result says beside its total, and what stands under it. */
interface Face { verdict?: Verdict; body: string }

/** A target with what the card's roll did to it. `gm`: the GM's margin. */
interface Judged { name: string; tone: Tone; word: string; why?: string; gm?: string }

const OUTCOME_LABELS: Record<Outcome, [Tone, string]> = {
  hit: ["hit", "Hit"], crit: ["crit", "Critical"], miss: ["miss", "Miss"], wide: ["miss", "Miss"], untargeted: ["", "Targeted"],
  nodefense: ["", "No defense set"], selected: ["", "Selected"], half: ["", "Half"], deflected: ["negated", "Negated"],
  willing: ["", "Willing"],
};

/** A damage card's row outcome, with a Block or Deflect made against its attack applied. */
const rowOutcome = (flag: DamageFlag, t: { uuid: string; outcome: Outcome }): Outcome =>
  flag.attackId ? outcomeAfterReaction(flag.attackId, t.uuid, t.outcome) : t.outcome;

/** A target row's document: a token resolves to its actor (synthetic for an unlinked token). */
function actorOf(uuid: string): Actor.Implementation | null {
  const doc = fromUuidSync(uuid) as unknown;
  if (doc instanceof foundry.documents.TokenDocument) return (doc.actor as Actor.Implementation | null) ?? null;
  return doc instanceof foundry.documents.Actor ? (doc as Actor.Implementation) : null;
}

/** What the card can know about a target: organic or not, and its Damage Reduction. */
function targetInfo(actor: Actor.Implementation | null): TargetInfo {
  if (!isStatted(actor)) return { organic: null, reductions: [] };
  const { droid, damageReductions } = actor.system as CharacterModel;
  return { organic: !droid, reductions: damageReductions, evasion: hasTalent(actor, EVASION) };
}

const chipsHtml = (chips: Chip[]) => chips.map((c) => `<span class="dchip${c.immune ? " immune" : ""}">${escape(c.text)}</span>`).join("");
const chipsLine = (chips: string) => (chips ? `<div class="chips-line">${chips}</div>` : "");
const tookHtml = (a: Applied) => `<span class="dchip took">Took ${a.fromHp + a.fromTemp}${game.user.isGM ? `<span class="gm-only"> (HP ${a.hpBefore} to ${a.hpAfter})</span>` : ""}</span>${a.out ? '<span class="dchip">Knocked out</span>' : ""}`;
const rollOf = (flag: DamageFlag) => ({ total: flag.total, before: flag.before, type: flag.type, group: flag.group, groupLabel: groupLabel(flag.group), halfOnMiss: flag.halfOnMiss, evadable: flag.evadable, area: flag.area });

const targetHtml = (t: Judged, button = "") =>
  `<div class="target"><span>${escape(t.name)}${t.why ? ` <span class="why">${escape(t.why)}</span>` : ""}${t.gm && game.user.isGM ? ` <span class="gm-only">${escape(t.gm)}</span>` : ""}${button}</span><span class="result ${t.tone}">${escape(t.word)}</span></div>`;
const targetsHtml = (rows: string[]) => (rows.length ? `<div class="targets">${rows.join("")}</div>` : "");

/** One target stands beside the total. Several have a line each, and beside the total only what they all share. */
function sharedVerdict(targets: Judged[]): Verdict {
  const [first, ...more] = targets;
  if (!first) return {};
  if (!more.length) return { tone: first.tone, word: first.word, sub: first.name, why: first.why ?? "", gm: first.gm ?? "" };
  const same = more.every((t) => t.word === first.word);
  return { ...(same ? { tone: first.tone, word: first.word } : {}), sub: `${targets.length} targets` };
}

function attackFace(message: ChatMessage.Implementation, flag: AttackFlag): Face {
  const judged = flag.targets.map((t): Judged => {
    // A successful Block or Deflect shows as that word on the attack card (mockup 2).
    const reaction = reactionTo(message.id ?? "", t.uuid);
    const [tone, word]: [Tone, string] = reaction?.success ? ["negated", reaction.kind === "Block" ? "Blocked" : "Deflected"] : t.outcome === "nodefense" ? ["", "vs Reflex"] : OUTCOME_LABELS[t.outcome];
    // A bonus against this target alone is not in the roll above: the line gives the total it makes.
    return { name: t.name, tone, word, why: [t.caught ? "In the area" : t.outcome === "wide" ? `Missed the area, DC ${SQUARE_DC}` : "", t.why ? `${t.why}: ${totalAgainst(flag, t)}` : ""].filter(Boolean).join(", "), gm: t.outcome === "wide" ? "" : `${marginText(t.reflex, totalAgainst(flag, t), flag.natural)}${t.reflexWhy ? ` (${t.reflexWhy})` : ""}` };
  });
  const [tone, word]: [Tone, string] = flag.square ? OUTCOME_LABELS[hitsSquare(flag.natural, flag.total) ? "hit" : "wide"] : flag.natural === 20 ? OUTCOME_LABELS.crit : flag.natural === 1 ? OUTCOME_LABELS.miss : ["", "vs Reflex"];
  const verdict = judged.length ? sharedVerdict(judged) : { tone, word, sub: flag.square ? `DC ${SQUARE_DC}` : "No target", why: flag.crit && !tone ? "Critical if it hits" : "" };
  const button = message.speakerActor?.isOwner === true ? `<div class="btns"><button type="button" class="btn primary" data-hc="damage" data-tooltip="Shift: choose what counts">${flag.crit ? "Roll critical damage" : "Roll damage"}</button></div>` : "";
  return { verdict, body: targetsHtml(judged.length > 1 ? judged.map((t) => targetHtml(t)) : []) + button };
}

/** The selected-token row: full or half to the token the user controls, through that token's own DR and immunity. */
function selectedRow(flag: DamageFlag, canEdit: boolean): string {
  if (!canEdit) return "";
  if (flag.selected) {
    const s = flag.selected;
    return `<div class="dmg-row done sel-row"><div><div>${escape(s.name)} <span class="result">Selected</span></div>${chipsLine(`${s.how === "half" ? '<span class="dchip">Half</span>' : ""}${tookHtml(s)}`)}</div><span class="dmg-final">${s.n}</span><button type="button" class="btn" data-hc="undo-selected">Undo</button></div>`;
  }
  const token = canvas?.ready ? canvas.tokens?.controlled[0] : undefined;
  const actor = (token?.actor as Actor.Implementation | null | undefined) ?? null;
  if (!token || !isStatted(actor) || !actor.isOwner) {
    return flag.targets.length ? "" : '<div class="hint">Select a token to apply this damage to it</div>';
  }
  const info = targetInfo(actor), roll = rollOf(flag);
  const full = damageFor(info, "selected", roll), half = damageFor(info, "half", roll);
  const btns = [
    full.n > 0 ? `<button type="button" class="btn primary" data-hc="apply-selected" data-how="selected">Apply ${full.n}</button>` : "",
    half.n > 0 && half.n !== full.n ? `<button type="button" class="btn" data-hc="apply-selected" data-how="half">Half ${half.n}</button>` : "",
  ].join("");
  return `<div class="dmg-row sel-row"><div><div>${escape(token.name ?? actor.name)} <span class="result">Selected</span></div>${chipsLine(chipsHtml(full.chips))}</div><span class="dmg-final">${full.n}</span><span class="btns">${btns}</span></div>`;
}

function damageFace(message: ChatMessage.Implementation, flag: DamageFlag): Face {
  const canEdit = message.canUserModify(game.user, "update");
  const roll = rollOf(flag);
  let open = 0;
  const rows = flag.targets.map((t) => {
    const actor = actorOf(t.uuid);
    const outcome = rowOutcome(flag, t);
    const r = damageFor(targetInfo(actor), outcome, roll);
    const [cls, label] = OUTCOME_LABELS[outcome];
    const applied = flag.applied.find((a) => a.uuid === t.uuid);
    const may = canEdit && isStatted(actor) && actor.isOwner;
    let btn = "<span></span>";
    if (applied && may) btn = `<button type="button" class="btn" data-hc="undo" data-uuid="${escape(t.uuid)}">Undo</button>`;
    else if (!applied && may && r.n > 0) {
      btn = `<button type="button" class="btn primary" data-hc="apply" data-uuid="${escape(t.uuid)}">Apply</button>`;
      open += 1;
    }
    return `<div class="dmg-row${applied ? " done" : r.n ? "" : " zero"}"><div><div>${escape(t.name)} <span class="result ${cls}">${label}</span></div>${chipsLine(chipsHtml(r.chips) + (applied ? tookHtml(applied) : ""))}</div><span class="dmg-final">${r.n}</span>${btn}</div>`;
  }).join("");
  const all = open > 1 ? '<div class="btns"><button type="button" class="btn" data-hc="apply-all">Apply all</button></div>' : "";
  const body = rows + all + selectedRow(flag, canEdit);
  return { body: body ? `<div class="targets">${body}</div>` : "" };
}

/** Damage off temporary hit points first, then hit points (rules/damage.ts takeDamage). */
async function take(actor: Actor.Implementation, n: number, type: string, uuid: string, name: string, how: Outcome): Promise<Applied> {
  let took!: Applied;
  await inTurn(actor, async () => {
    const { hp, dying, knockedOut } = actor.system as CharacterModel, before = { ...dying }, hpBefore = hp.value;
    const t = takeDamage(hp.value, hp.temp, n, knocksOut(type));
    await actor.update({ system: { hp: { value: t.hp, temp: t.temp }, ...(t.out ? { knockedOut: true } : {}) } } as never);
    took = { uuid, name, n, fromHp: t.fromHp, fromTemp: t.fromTemp, hpBefore, hpAfter: t.hp, how, dying: before, wasOut: knockedOut, out: t.out };
  });
  return took;
}

/** Not healing: Dying and being knocked out go back to what they were, with the hit points. */
async function giveBack(a: Applied): Promise<void> {
  const actor = actorOf(a.uuid);
  if (!isStatted(actor)) return;
  await inTurn(actor, () => {
    const { hp, dying } = actor.system as CharacterModel;
    return actor.update({ system: { hp: { value: hp.value + a.fromHp, temp: hp.temp + a.fromTemp }, dying: { ...a.dying ?? dying }, knockedOut: a.wasOut ?? false } } as never);
  });
}

async function onDamageAction(message: ChatMessage.Implementation, flag: DamageFlag, action: string, button: HTMLElement): Promise<void> {
  const roll = rollOf(flag);
  const applied = [...flag.applied];
  const applyRow = async (uuid: string) => {
    const t = flag.targets.find((x) => x.uuid === uuid);
    const actor = actorOf(uuid);
    if (!t || !isStatted(actor) || applied.some((a) => a.uuid === uuid)) return;
    const outcome = rowOutcome(flag, t);
    const n = damageFor(targetInfo(actor), outcome, roll).n;
    if (n > 0) applied.push(await take(actor, n, roll.type, uuid, t.name, outcome));
  };
  if (action === "apply") await applyRow(button.dataset["uuid"] ?? "");
  else if (action === "apply-all") for (const t of flag.targets) await applyRow(t.uuid);
  else if (action === "undo") {
    const i = applied.findIndex((a) => a.uuid === button.dataset["uuid"]);
    if (i >= 0) {
      await giveBack(applied[i]!);
      applied.splice(i, 1);
    }
  } else if (action === "apply-selected") {
    const token = canvas?.tokens?.controlled[0];
    const actor = (token?.actor as Actor.Implementation | null | undefined) ?? null;
    if (!token || !isStatted(actor) || flag.selected) return;
    const how = button.dataset["how"] === "half" ? "half" : "selected";
    const n = damageFor(targetInfo(actor), how, roll).n;
    const selected = await take(actor, n, roll.type, token.document.uuid ?? "", token.name ?? actor.name, how);
    await message.update({ "flags.holocron.damage.selected": selected } as never);
    return;
  } else if (action === "undo-selected") {
    if (flag.selected) await giveBack(flag.selected);
    await message.update({ "flags.holocron.damage.selected": null } as never);
    return;
  } else return;
  await message.update({ "flags.holocron.damage.applied": applied } as never);
}

/**
 * The buttons that change what their card holds. They run one after another, each from what the card holds by
 * then: Apply on two rows pressed together would otherwise each save a list with only its own row. The others ask or roll.
 */
const CHANGES_CARD = new Set(["apply", "apply-all", "undo", "apply-selected", "undo-selected", "willing", "extend", "switch-buff", "deny", "extend-denial", "secret"]);

async function onAction(message: ChatMessage.Implementation, button: HTMLButtonElement, shift: boolean): Promise<void> {
  const action = button.dataset["hc"] ?? "";
  const attack = message.getFlag("holocron", "attack") as AttackFlag | undefined;
  const damage = message.getFlag("holocron", "damage") as DamageFlag | undefined;
  const reaction = message.getFlag("holocron", "reaction") as ReactionFlag | undefined;
  if (attack && action === "damage") {
    const actor = message.speakerActor as Actor.Implementation | null;
    // A redirected bolt's weapon, and its damage, belong to the character who fired it.
    const owner = attack.redirectFrom ? (fromUuidSync(attack.redirectFrom) as Actor.Implementation | null) : actor;
    const weapon = weaponOf(owner, attack.weaponId);
    if (!actor || !owner || !weapon) {
      ui.notifications?.warn(`${attack.weapon} is no longer on ${owner?.name ?? "the character"}.`);
      return;
    }
    // Shift asks again what the damage counts; the card has the attack's own answer.
    const choices = shift ? await askDamage(actor, weapon as Item.Implementation, attack, owner) : { crit: attack.crit };
    if (choices) await rollDamage(actor, weapon as Item.Implementation, { ...choices, attack: message, ...(attack.redirectFrom ? { damageFrom: owner } : {}) });
  } else if (reaction) await onCounterAction(message, reaction, action);
  else if (damage) await onDamageAction(message, damage, action, button);
  else if (["maintain", "let-end", "concentrate", "drop"].includes(action)) await onKineticAction(message, action);
  else if (action === "willing") await toggleWilling(message);
  else if (action === "extend") await extendBuff(message);
  else if (action === "switch-buff") await switchBuff(message);
  else if (action === "deny") await denyDexterity(message, button.dataset["uuid"] ?? "");
  else if (action === "extend-denial") await extendDenial(message);
  else if (action === "strike") await strikeFromPower(message, button.dataset["weapon"] ?? "");
  else if (action === "secret") await spendSecret(message, button.dataset["secret"] ?? "", button.dataset["point"] === "destiny" ? "destiny" : "force");
  else if (action === "power-damage") {
    const power = message.getFlag("holocron", "power") as PowerFlag | undefined;
    const actor = message.speakerActor as Actor.Implementation | null;
    const item = power ? actor?.items.get(power.itemId) : undefined;
    if (actor && item) await rollPowerDamage(actor, item as Item.Implementation, message);
  }
}

const DEFENSE_NAMES = { reflex: "Reflex", fortitude: "Fortitude", will: "Will" } as const;

/** The DC a power's check reached, or the lowest when it reached none. `table` is the stored card's DCs. */
function reachedDc(table: Element): Verdict {
  const dc = table.querySelector("tr.reached td")?.textContent;
  return dc ? { tone: "accent", word: dc } : { tone: "miss", word: `Below ${table.querySelector("td")?.textContent ?? "its DC"}` };
}

/**
 * A power card's live part: the DC reached, the Lightsaber attack a power makes, and the range secrets the caster
 * can still spend, for any power. For a
 * power compared to a Defense, also each target judged against the one its text names (the GM sees the
 * margin, and Fortitude's size bonus); for a damaging one, Roll damage for the owner while a band with
 * dice is reached.
 */
function powerFace(message: ChatMessage.Implementation, flag: PowerFlag, table: Element | null): Face {
  const spec = POWER_DAMAGE[flag.name];
  const compared = spec?.defense ?? POWER_CHECKS[flag.name]?.defense ?? null;
  const secrets = strikeButtons(message, flag) + secretButtons(message, flag) + extendButton(message, flag) + denialButtons(message, flag);
  const total = message.rolls[0]?.total ?? 0;
  if (flag.kinetic) return { verdict: kineticVerdict(total), body: secrets };
  const canEdit = message.canUserModify(game.user, "update");
  const judged = (flag.targets ?? []).map((t, i): Judged & { button: string } => {
    let [tone, word] = OUTCOME_LABELS[t.outcome];
    // Move Object's first target is the one moved: willing, moved, or resisting.
    const moved = spec?.bySize === true && i === 0;
    // A power that deals no damage affects its target or not.
    if (!spec && t.outcome !== "nodefense") word = t.outcome === "hit" ? "Affected" : "Resisted";
    if (moved) [tone, word] = flag.willing ? ["", "Willing"] : t.outcome === "miss" ? ["miss", "Resisted"] : ["hit", "Moved"];
    const defenseKey = t.defenseName ?? compared;
    const name = defenseKey ? DEFENSE_NAMES[defenseKey] : "";
    const margin = t.defense === null ? `no ${name} Defense set`
      : `vs ${name} ${t.defense}${t.sizeBonus ? ` (size +${t.sizeBonus})` : ""}${t.why ? ` (${t.why})` : ""}, ${total >= t.defense ? `by ${total - t.defense}` : `missed by ${t.defense - total}`}`;
    if (t.outcome === "nodefense") word = `vs ${name}`;
    return {
      name: t.name, tone, word, gm: defenseKey && !(moved && flag.willing) ? margin : "",
      button: moved && canEdit ? ` <button type="button" class="btn" data-hc="willing">${flag.willing ? "Mark resisting" : "Mark willing"}</button>` : "",
    };
  });
  // Move Object's moved creature has a button of its own, so its targets are always lines.
  const alone = judged.length === 1 && !spec?.bySize && compared !== null;
  const dc = table ? reachedDc(table) : compared ? { word: `vs ${DEFENSE_NAMES[compared]}` } : {};
  const verdict: Verdict = alone ? sharedVerdict(judged)
    : { ...dc, sub: judged.length > 1 ? `${judged.length} targets` : judged[0]?.name ?? (compared || spec?.bySize ? "No target" : "") };
  const rows = targetsHtml(alone || !(compared || spec?.bySize) ? [] : judged.map((t) => targetHtml(t, t.button)));
  if (!spec) return { verdict, body: rows + secrets };
  const actor = message.speakerActor as Actor.Implementation | null;
  const item = actor?.items.get(flag.itemId);
  const dice = item ? powerDamageDice(item as Item.Implementation, flag) : null;
  const label = spec.bySize ? "Roll damage (by size moved)" : `Roll damage (${dice} + casting modifier)`;
  const button = actor?.isOwner && dice ? `<div class="btns"><button type="button" class="btn primary" data-hc="power-damage">${label}</button></div>` : "";
  // Move Object: which token is which, and the one call the card cannot make (a willing creature).
  const hint = spec.bySize ? '<div class="hint">The first target is the one moved, against its Will Defense; marked willing, it does not resist, and takes no damage unless it is hurled at something. The others are what it is hurled at, against Reflex. A hurled creature takes the damage even when it misses.</div>' : "";
  return { verdict, body: rows + secrets + button + hint };
}

/**
 * The range secrets the caster can still spend on this use, a button per point, for the caster's
 * owners (rulings.md, The Force). Each spends the point and rewrites the card's target line.
 */
function secretButtons(message: ChatMessage.Implementation, flag: PowerFlag): string {
  if (!message.speakerActor?.isOwner || !message.canUserModify(game.user, "update")) return "";
  const buttons = secretsOffered(message, flag).flatMap((name) => (["force", "destiny"] as const).map((point) =>
    `<button type="button" class="btn" data-hc="secret" data-secret="${escape(name)}" data-point="${point}">${escape(name)}: ${RANGE_SECRETS[name]![point]}, ${point === "force" ? "Force Point" : "Destiny Point"}</button>`)).join("");
  return buttons ? `<div class="btns hc-secrets">${buttons}</div>` : "";
}

/**
 * A power's Lightsaber attack (dice/strike.ts), for the caster's owners: a button per Lightsaber in
 * hands, or the line naming what is missing.
 */
function strikeButtons(message: ChatMessage.Implementation, flag: PowerFlag): string {
  const actor = message.speakerActor as Actor.Implementation | null;
  if (!actor?.isOwner || !message.canUserModify(game.user, "update")) return "";
  const offer = strikeOffer(actor, flag);
  if (!offer) return "";
  if ("missing" in offer) return `<div class="hint">${escape(offer.missing)}</div>`;
  const buttons = offer.sabers.map((s) => `<button type="button" class="btn primary" data-hc="strike" data-weapon="${escape(s.id ?? "")}">${escape(`${offer.label} with ${s.name}`)}</button>`).join("");
  return `<div class="btns hc-strikes">${buttons}</div>`;
}

/**
 * A buff power's option (Dark Rage's extension, Battle Strike's dice, Prescience's creatures), for the
 * caster's owners (dice/buffs.ts), after a line naming the creatures a buff is used on. With Combat Trance and
 * Improved Battle Strike, also which of the two this use gets.
 */
function extendButton(message: ChatMessage.Implementation, flag: PowerFlag): string {
  const against = POWER_BUFFS[flag.name]?.against && flag.reached.length ? flag.against ?? [] : null;
  const line = against ? `<div class="hint">${against.length ? `Against ${escape(against.map((t) => t.name).join(" and "))}.` : "No target yet. Target the creature, then press."}</div>` : "";
  const label = buffOption(flag);
  if (!message.speakerActor?.isOwner || !message.canUserModify(game.user, "update")) return line;
  const choice = buffChoice(message, flag);
  const buttons = [
    ...(label ? [`<button type="button" class="btn" data-hc="extend">${escape(label)}</button>`] : []),
    ...(choice ? [`<button type="button" class="btn" data-hc="switch-buff">Use ${escape(choice.other)} instead</button>`] : []),
  ].join("");
  return `${line}${choice ? `<div class="hint">This use gets ${escape(choice.now)}.</div>` : ""}${buttons ? `<div class="btns">${buttons}</div>` : ""}`;
}

/**
 * Technometry on a droid and Mind Trick's feint (dice/against.ts), for the caster's owners: a button per
 * affected target to deny it its Dexterity bonus, one of the effects the power offers, and Technometry's
 * extra round once it is chosen.
 */
function denialButtons(message: ChatMessage.Implementation, flag: PowerFlag): string {
  if (!message.speakerActor?.isOwner || !message.canUserModify(game.user, "update")) return "";
  const deny = denialOffer(flag).map((t) => `<button type="button" class="btn" data-hc="deny" data-uuid="${escape(t.uuid)}">${escape(`${t.name}: no Dexterity bonus against your next attack`)}</button>`);
  const more = denialExtends(message, flag) ? [`<button type="button" class="btn" data-hc="extend-denial">${escape(flag.name)}: one more round, Force Point</button>`] : [];
  const buttons = [...deny, ...more].join("");
  return buttons ? `<div class="btns hc-denials">${buttons}</div>` : "";
}

/** A Block or Deflect card's result against the attack total (mockup 2). */
function reactionFace(flag: ReactionFlag): Face {
  const done = flag.kind === "Block" ? "Blocked" : "Deflected";
  const verdict: Verdict = flag.success ? { tone: "negated", word: done, sub: `DC ${flag.dc}: attack negated` } : { tone: "miss", word: "Failed", sub: `DC ${flag.dc}: not ${done.toLowerCase()}` };
  // Redirection Stance's counter-attack, for the defender's owners while this turn's is unused.
  const counter = counterActor(flag) ? counterFor(flag) : null;
  const body = counter === "redirect" ? `<div class="btns"><button type="button" class="btn primary" data-hc="counter">Redirection Stance: send the bolt back</button></div><div class="hint">Once per turn. Target another creature first: your ranged attack roll; a hit deals the bolt's weapon damage.</div>`
    : counter === "riposte" ? `<div class="btns"><button type="button" class="btn primary" data-hc="counter">Redirection Stance: Riposte</button></div><div class="hint">Once per turn: a Lightsaber attack against the attacker.</div>`
      : "";
  return { verdict, body };
}

async function onCounterAction(message: ChatMessage.Implementation, reaction: ReactionFlag, action: string): Promise<void> {
  if (action === "counter") await counterAttack(message, reaction);
}

/**
 * A Block or Deflect card changes what its attack and that attack's damage cards show, so they are
 * drawn again when it is made or rerolled, once its 3D dice have landed. Hooked to createChatMessage
 * and updateChatMessage.
 */
export async function onReactionChange(message: ChatMessage.Implementation): Promise<void> {
  const reaction = message.getFlag("holocron", "reaction") as ReactionFlag | undefined;
  if (!reaction) return;
  await landed(message);
  for (const m of game.messages?.contents ?? []) {
    const damage = m.getFlag("holocron", "damage") as DamageFlag | undefined;
    if (m.id === reaction.attackId || damage?.attackId === reaction.attackId) void ui.chat?.updateMessage(m);
  }
}

/** Hit points a healing roll restored (Second Wind; First Aid's card stores its own line). */
const healedHtml = ({ before, after }: { before: number; after: number }) => targetsHtml([targetHtml({ name: `Hit points ${before} to ${after}`, tone: "hit", word: "Healed" })]);

/** What a card's flags make of its roll. */
function faceOf(message: ChatMessage.Implementation, card: HTMLElement): Face {
  const attack = message.getFlag("holocron", "attack") as AttackFlag | undefined;
  const damage = message.getFlag("holocron", "damage") as DamageFlag | undefined;
  const reaction = message.getFlag("holocron", "reaction") as ReactionFlag | undefined;
  const power = message.getFlag("holocron", "power") as PowerFlag | undefined;
  const prompt = message.getFlag("holocron", "kinetic") as KineticPrompt | undefined;
  const concentration = message.getFlag("holocron", "concentration") as Concentration | undefined;
  const healed = message.getFlag("holocron", "secondWind"), dying = message.getFlag("holocron", "dying");
  if (attack) return attackFace(message, attack);
  if (damage) return damageFace(message, damage);
  if (reaction) return reactionFace(reaction);
  if (power) return powerFace(message, power, card.querySelector(".hc-extra .bands"));
  if (dying) return { verdict: dyingVerdict(dying), body: "" };
  if (prompt) return { body: promptLive(message, prompt) };
  if (concentration) return concentrationFace(message, concentration);
  return { body: healed ? healedHtml(healed) : "" };
}

/**
 * Draws a Holocron message: its head, the result of its roll with the list behind it, a power's DCs, then its
 * targets, buttons and text. Hooked to renderChatMessageHTML. A message kept from this user stays core's.
 */
export function renderCard(message: ChatMessage.Implementation, html: HTMLElement): void {
  const content = html.querySelector<HTMLElement>(".message-content"), ours = message.flags.holocron as object | undefined;
  let card = html.querySelector<HTMLElement>(".holocron-card");
  if (!content || !message.isContentVisible || (!card && !Object.keys(ours ?? {}).length)) return;
  if (!card) {
    card = document.createElement("div");
    card.append(...content.childNodes);
    content.append(card);
  }
  // The message is the .holocron element, so the head and the card share its colours.
  card.className = "holocron-card";
  html.classList.add("holocron", "holocron-message");
  drawHead(message, html);
  const { verdict = {}, body } = faceOf(message, card);
  const live = card.querySelector<HTMLElement>(".hc-live") ?? document.createElement("div"), extra = card.querySelector(".hc-extra");
  const under = document.createElement("div");
  under.className = "hc-body";
  // A message's own text: a rest, an item sent to chat, why Kinetic Combat ended.
  under.append(...[...card.children].filter((el) => !el.matches(".dice-roll, .hc-extra, .hc-live")));
  under.insertAdjacentHTML("beforeend", body);
  const table = extra?.querySelector(".bands");
  if (table) table.outerHTML = ladderHtml(table, message.id ?? "");
  live.className = "hc-live";
  live.innerHTML = resultHtml(message, verdict);
  live.append(...(extra?.childElementCount ? [extra] : []), ...(under.childElementCount ? [under] : []));
  card.replaceChildren(...card.querySelectorAll(":scope > .dice-roll"), live);
  live.addEventListener("click", (event) => {
    if (toggleOpen(live, event.target as HTMLElement)) return;
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-hc]");
    if (!button || button.disabled) return;
    button.disabled = true;
    const act = () => onAction(message, button, event.shiftKey);
    void (CHANGES_CARD.has(button.dataset["hc"] ?? "") ? inTurn(message, act) : act()).finally(() => { button.disabled = false; });
  });
}

/** The chat log's right-click entry on check and attack cards (mockup 2). */
export function onChatContextOptions(_app: unknown, options: { label: string; icon: string; visible: (li: HTMLElement) => boolean; onClick: (event: Event, li: HTMLElement) => unknown }[]): void {
  options.push({
    label: REROLL_LABEL,
    icon: "fa-solid fa-dice-d20",
    visible: (li) => canReroll(game.messages?.get(li.dataset["messageId"] ?? "")),
    onClick: (_event, li) => {
      const message = game.messages?.get(li.dataset["messageId"] ?? "");
      if (message) return forcePointReroll(message);
    },
  });
}

/**
 * Damage cards offer the selected token, so they redraw when the selection changes. Only the last
 * 30 messages: older cards are scrolled away, and redraw on their own when next rendered.
 */
let redraw: ReturnType<typeof setTimeout> | null = null;
export function onControlToken(): void {
  if (redraw) clearTimeout(redraw);
  redraw = setTimeout(() => {
    redraw = null;
    for (const m of game.messages?.contents.slice(-30) ?? []) {
      const flag = m.getFlag("holocron", "damage") as DamageFlag | undefined;
      if (flag && !flag.selected && m.canUserModify(game.user, "update")) void ui.chat?.updateMessage(m);
    }
  }, 50);
}
