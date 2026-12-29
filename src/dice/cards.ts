import { askDamage } from "../apps/roll-popup.ts";
import { accentOf, applyAccent } from "../appearance.ts";
import type { CharacterModel } from "../data/actor/character.ts";
import { isStatted } from "../data/actor/kinds.ts";
import type { NpcModel } from "../data/actor/npc.ts";
import { damageFor, marginText, takeDamage, type Chip, type DamageTarget as TargetInfo, type Outcome } from "../rules/damage.ts";
import { denialExtends, denialOffer, denyDexterity, extendDenial } from "./against.ts";
import { groupLabel, rollDamage, totalAgainst, type Applied, type AttackFlag, type DamageFlag } from "./attack.ts";
import { counterActor, counterAttack, counterFor, outcomeAfterReaction, reactionTo, type ReactionFlag } from "./reaction.ts";
import { canReroll, forcePointReroll, REROLL_LABEL, toggleWilling } from "./reroll.ts";
import { POWER_BUFFS } from "../config/power-buffs.ts";
import { POWER_CHECKS } from "../config/power-checks.ts";
import { POWER_DAMAGE } from "../config/power-damage.ts";
import { RANGE_SECRETS } from "../rules/force-range.ts";
import { armorProficient } from "../rules/proficiency.ts";
import { buffChoice, buffOption, extendBuff, switchBuff } from "./buffs.ts";
import { landed } from "./dice3d.ts";
import { strikeFromPower, strikeOffer } from "./strike.ts";
import { concentrationLive, kineticResult, onKineticAction, promptLive, type Concentration, type KineticPrompt } from "../kinetic/power.ts";
import { weaponOf } from "./unarmed.ts";
import { powerDamageDice, rollPowerDamage, secretsOffered, spendSecret, type PowerFlag } from "./force.ts";

/**
 * Attack and damage cards (mockup 2). The stored content holds the title, tags and roll; the part
 * that depends on who is looking (the GM's margins, Apply buttons) and on live documents (a target's
 * armor, the selected token) is drawn into `.hc-live` each time core renders the message.
 */

const escape = (s: string) => foundry.utils.escapeHTML(s);

const OUTCOME_LABELS: Record<Outcome, [string, string]> = {
  hit: ["hit", "Hit"], crit: ["crit", "Critical"], miss: ["miss", "Miss"], untargeted: ["", "Targeted"],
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

/** What the card can know about a target: organic or not, and its worn armor's DR, which needs Armor Proficiency. An NPC has a DR of its own. */
function targetInfo(actor: Actor.Implementation | null): TargetInfo {
  if (!isStatted(actor)) return { organic: null, armor: null };
  const { droid, damageReduction } = actor.system as CharacterModel & Partial<Pick<NpcModel, "damageReduction">>;
  if (damageReduction) return { organic: !droid, armor: damageReduction };
  const armor = !armorProficient(actor.items) ? undefined : actor.items.find((i) => {
    const s = i.system as { worn?: boolean; damageReduction?: number };
    return i.type === "armor" && s.worn === true && (s.damageReduction ?? 0) > 0;
  });
  const a = armor?.system as { damageReduction: number; drBypass: string } | undefined;
  return { organic: !droid, armor: armor && a ? { name: armor.name, dr: a.damageReduction, bypass: a.drBypass } : null };
}

const chipsHtml = (chips: Chip[]) => chips.map((c) => `<span class="dchip${c.immune ? " immune" : ""}">${escape(c.text)}</span>`).join("");
const tookHtml = (a: Applied) => `<span class="dchip took">Took ${a.n}${game.user.isGM ? `<span class="gm-only"> (HP ${a.hpBefore} to ${a.hpAfter})</span>` : ""}</span>`;
const rollOf = (flag: DamageFlag) => ({ total: flag.total, type: flag.type, group: flag.group, groupLabel: groupLabel(flag.group), halfOnMiss: flag.halfOnMiss });

function attackLive(message: ChatMessage.Implementation, flag: AttackFlag): string {
  const gm = game.user.isGM;
  const rows = flag.targets.length
    ? flag.targets.map((t) => {
      // A successful Block or Deflect shows as that word on the attack card (mockup 2).
      const reaction = reactionTo(message.id ?? "", t.uuid);
      const [cls, label] = reaction?.success ? ["negated", reaction.kind === "Block" ? "Blocked" : "Deflected"] : OUTCOME_LABELS[t.outcome];
      // A bonus against this target alone is not in the roll above: the row gives the total it makes.
      const own = t.why ? ` <span class="why">${escape(t.why)}: ${totalAgainst(flag, t)}</span>` : "";
      const margin = `${marginText(t.reflex, totalAgainst(flag, t), flag.natural)}${t.reflexWhy ? ` (${t.reflexWhy})` : ""}`;
      return `<div class="target"><span>${escape(t.name)}${own}${gm ? ` <span class="gm-only">${escape(margin)}</span>` : ""}</span><span class="result ${cls}">${label}</span></div>`;
    }).join("")
    : `<div class="hint">No target.${flag.natural === 20 ? " Natural 20: a critical hit." : flag.natural === 1 ? " Natural 1: a miss." : ""} Damage can go to a selected token.</div>`;
  const owner = message.speakerActor?.isOwner === true;
  const button = owner ? `<div class="btns"><button type="button" class="btn primary" data-hc="damage" data-tooltip="Shift: choose what counts">${flag.crit ? "Roll critical damage" : "Roll damage"}</button></div>` : "";
  return `<div class="targets">${rows}</div>${button}`;
}

/** The selected-token row: full or half to the token the user controls, through that token's own DR and immunity. */
function selectedRow(flag: DamageFlag, canEdit: boolean): string {
  if (!canEdit) return "";
  if (flag.selected) {
    const s = flag.selected;
    return `<div class="dmg-row done sel-row"><div><div>${escape(s.name)} <span class="result">Selected</span></div><div class="chips-line">${s.how === "half" ? '<span class="dchip">Half</span>' : ""}${tookHtml(s)}</div></div><span class="dmg-final">${s.n}</span><button type="button" class="btn" data-hc="undo-selected">Undo</button></div>`;
  }
  const token = canvas?.ready ? canvas.tokens?.controlled[0] : undefined;
  const actor = (token?.actor as Actor.Implementation | null | undefined) ?? null;
  if (!token || !isStatted(actor) || !actor.isOwner) {
    return '<div class="dmg-row sel-row"><div><div>Selected token</div><div class="chips-line"><span class="dchip">Select a token on the canvas to apply this damage to it</span></div></div><span></span><span></span></div>';
  }
  const info = targetInfo(actor), roll = rollOf(flag);
  const full = damageFor(info, "selected", roll), half = damageFor(info, "half", roll);
  const btns = [
    full.n > 0 ? `<button type="button" class="btn primary" data-hc="apply-selected" data-how="selected">Apply ${full.n}</button>` : "",
    half.n > 0 ? `<button type="button" class="btn" data-hc="apply-selected" data-how="half">Half ${half.n}</button>` : "",
  ].join("");
  return `<div class="dmg-row sel-row"><div><div>${escape(token.name ?? actor.name)} <span class="result">Selected</span></div><div class="chips-line">${chipsHtml(full.chips)}</div></div><span class="dmg-final">${full.n}</span><span class="btns">${btns}</span></div>`;
}

function damageLive(message: ChatMessage.Implementation, flag: DamageFlag): string {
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
    return `<div class="dmg-row${applied ? " done" : ""}"><div><div>${escape(t.name)} <span class="result ${cls}">${label}</span></div><div class="chips-line">${chipsHtml(r.chips)}${applied ? tookHtml(applied) : ""}</div></div><span class="dmg-final">${r.n}</span>${btn}</div>`;
  }).join("");
  const all = open > 1 ? '<div class="btns"><button type="button" class="btn" data-hc="apply-all">Apply all</button></div>' : "";
  return `<div class="targets">${rows}${all}${selectedRow(flag, canEdit)}</div>`;
}

/** Damage off temporary hit points first, then hit points (rules/damage.ts takeDamage). */
async function take(actor: Actor.Implementation, n: number, uuid: string, name: string, how: Outcome): Promise<Applied> {
  const hp = (actor.system as CharacterModel).hp;
  const t = takeDamage(hp.value, hp.temp, n);
  await actor.update({ system: { hp: { value: t.hp, temp: t.temp } } } as never);
  return { uuid, name, n, fromHp: t.fromHp, fromTemp: t.fromTemp, hpBefore: hp.value, hpAfter: t.hp, how };
}

async function giveBack(a: Applied): Promise<void> {
  const actor = actorOf(a.uuid);
  if (!isStatted(actor)) return;
  const hp = (actor.system as CharacterModel).hp;
  await actor.update({ system: { hp: { value: hp.value + a.fromHp, temp: hp.temp + a.fromTemp } } } as never);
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
    if (n > 0) applied.push(await take(actor, n, uuid, t.name, outcome));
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
    const selected = await take(actor, n, token.document.uuid ?? "", token.name ?? actor.name, how);
    await message.update({ "flags.holocron.damage.selected": selected } as never);
    return;
  } else if (action === "undo-selected") {
    if (flag.selected) await giveBack(flag.selected);
    await message.update({ "flags.holocron.damage.selected": null } as never);
    return;
  } else return;
  await message.update({ "flags.holocron.damage.applied": applied } as never);
}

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

/** The speaker's token image in the card head (mockup 2), from the speaking token, else the actor's prototype. */
function addTokenImage(message: ChatMessage.Implementation, html: HTMLElement): void {
  const actor = message.speakerActor;
  if (!actor) return;
  const token = message.speaker.scene && message.speaker.token ? game.scenes?.get(message.speaker.scene)?.tokens.get(message.speaker.token) : null;
  const src = token?.texture.src ?? actor.prototypeToken?.texture.src ?? actor.img;
  if (!src) return;
  html.querySelector(".hc-token")?.remove();
  const img = document.createElement("img");
  img.className = "hc-token";
  img.src = src;
  img.alt = "";
  html.querySelector(".message-header")?.prepend(img);
}

const DEFENSE_NAMES = { reflex: "Reflex", fortitude: "Fortitude", will: "Will" } as const;

/**
 * A power card's live part: the Lightsaber attack a power makes, and the range secrets the caster
 * can still spend, for any power. For a
 * power compared to a Defense, also each target judged against the one its text names (the GM sees the
 * margin, and Fortitude's size bonus); for a damaging one, Roll damage for the owner while a band with
 * dice is reached.
 */
function powerLive(message: ChatMessage.Implementation, flag: PowerFlag): string {
  const spec = POWER_DAMAGE[flag.name];
  const compared = spec?.defense ?? POWER_CHECKS[flag.name]?.defense ?? null;
  const secrets = strikeButtons(message, flag) + secretButtons(message, flag) + extendButton(message, flag) + denialButtons(message, flag);
  const total = message.rolls[0]?.total ?? 0;
  if (flag.kinetic) return kineticResult(total) + secrets;
  if (!spec && !compared) return secrets;
  const gm = game.user.isGM;
  const canEdit = message.canUserModify(game.user, "update");
  const rows = (flag.targets ?? []).map((t, i) => {
    let [cls, label] = OUTCOME_LABELS[t.outcome];
    // Move Object's first target is the one moved: willing, moved, or resisting.
    const moved = spec?.bySize === true && i === 0;
    // A power that deals no damage affects its target or not.
    if (!spec && t.outcome !== "nodefense") label = t.outcome === "hit" ? "Affected" : "Resisted";
    if (moved) [cls, label] = flag.willing ? ["", "Willing"] : t.outcome === "miss" ? ["miss", "Resisted"] : ["hit", "Moved"];
    const defenseKey = t.defenseName ?? compared;
    const name = defenseKey ? DEFENSE_NAMES[defenseKey] : "";
    const margin = t.defense === null ? `no ${name} Defense set`
      : `vs ${name} ${t.defense}${t.sizeBonus ? ` (size +${t.sizeBonus})` : ""}${t.why ? ` (${t.why})` : ""}, ${total >= t.defense ? `by ${total - t.defense}` : `missed by ${t.defense - total}`}`;
    const showMargin = gm && defenseKey && !(moved && flag.willing);
    const toggle = moved && canEdit ? ` <button type="button" class="btn" data-hc="willing">${flag.willing ? "Mark resisting" : "Mark willing"}</button>` : "";
    return `<div class="target"><span>${escape(t.name)}${showMargin ? ` <span class="gm-only">${escape(margin)}</span>` : ""}${toggle}</span><span class="result ${cls}">${label}</span></div>`;
  }).join("");
  if (!spec) return `${rows ? `<div class="targets">${rows}</div>` : ""}${secrets}`;
  const actor = message.speakerActor as Actor.Implementation | null;
  const item = actor?.items.get(flag.itemId);
  const dice = item ? powerDamageDice(item as Item.Implementation, flag) : null;
  const label = spec.bySize ? "Roll damage (by size moved)" : `Roll damage (${dice} + casting modifier)`;
  const button = actor?.isOwner && dice ? `<div class="btns"><button type="button" class="btn primary" data-hc="power-damage">${label}</button></div>` : "";
  // Move Object: which token is which, and the one call the card cannot make (a willing creature).
  const hint = spec.bySize ? '<div class="hint">The first target is the one moved, against its Will Defense; marked willing, it does not resist, and takes no damage unless it is hurled at something. The others are what it is hurled at, against Reflex. A hurled creature takes the damage even when it misses.</div>' : "";
  return `${rows ? `<div class="targets">${rows}</div>` : ""}${secrets}${button}${hint}`;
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
function reactionLive(flag: ReactionFlag): string {
  const done = flag.kind === "Block" ? "Blocked" : "Deflected";
  const text = flag.success ? `${done}: attack negated` : `Not ${done.toLowerCase()}`;
  const row = `<div class="targets"><div class="target"><span>DC ${flag.dc}: ${text}</span><span class="result ${flag.success ? "negated" : "miss"}">${flag.success ? "Success" : "Failed"}</span></div></div>`;
  // Redirection Stance's counter-attack, for the defender's owners while this turn's is unused.
  const counter = counterActor(flag) ? counterFor(flag) : null;
  if (counter === "redirect") return `${row}<div class="btns"><button type="button" class="btn primary" data-hc="counter">Redirection Stance: send the bolt back</button></div><div class="hint">Once per turn. Target another creature first: your ranged attack roll; a hit deals the bolt's weapon damage.</div>`;
  if (counter === "riposte") return `${row}<div class="btns"><button type="button" class="btn primary" data-hc="counter">Redirection Stance: Riposte</button></div><div class="hint">Once per turn: a Lightsaber attack against the attacker.</div>`;
  return row;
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

/** Fills a Holocron card's live part and wires its buttons. Hooked to renderChatMessageHTML. */
export function renderCard(message: ChatMessage.Implementation, html: HTMLElement): void {
  const live = html.querySelector<HTMLElement>(".holocron-card .hc-live");
  if (!live) return;
  html.classList.add("holocron-message");
  // The speaker's accent, read now, so a changed accent recolours old cards too (mockup 1).
  const accent = accentOf(message.speakerActor as Actor.Implementation | null);
  html.style.setProperty("--speaker", accent);
  const card = html.querySelector<HTMLElement>(".holocron-card");
  if (card) applyAccent(card, accent);
  addTokenImage(message, html);
  const attack = message.getFlag("holocron", "attack") as AttackFlag | undefined;
  const damage = message.getFlag("holocron", "damage") as DamageFlag | undefined;
  const reaction = message.getFlag("holocron", "reaction") as ReactionFlag | undefined;
  const power = message.getFlag("holocron", "power") as PowerFlag | undefined;
  const prompt = message.getFlag("holocron", "kinetic") as KineticPrompt | undefined;
  const concentration = message.getFlag("holocron", "concentration") as Concentration | undefined;
  if (attack) live.innerHTML = attackLive(message, attack);
  else if (damage) live.innerHTML = damageLive(message, damage);
  else if (reaction) live.innerHTML = reactionLive(reaction);
  else if (power) live.innerHTML = powerLive(message, power);
  else if (prompt) live.innerHTML = promptLive(message, prompt);
  else if (concentration) live.innerHTML = concentrationLive(message, concentration);
  if (canReroll(message)) live.insertAdjacentHTML("beforeend", `<div class="hint">Right-click this card: ${REROLL_LABEL}.</div>`);
  live.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-hc]");
    if (!button || button.disabled) return;
    button.disabled = true;
    void onAction(message, button, event.shiftKey).finally(() => { button.disabled = false; });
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
