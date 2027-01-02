import { DAMAGE_TYPES, WEAPON_GROUPS, type WeaponGroupKey } from "../config/weapons.ts";
import type { CharacterModel, WeaponData } from "../data/actor/character.ts";
import { CRITICAL_TIMES, criticalFrom, type CriticalFlag } from "../rules/criticals.ts";
import { attackOutcome, isCritical, type Outcome } from "../rules/damage.ts";
import { reactionFor, type ReactionKind } from "../rules/dueling.ts";
import type { Dying } from "../rules/dying.ts";
import { damageOf, damageRows, labelledDice, largerRows, rollLabel, type DamageRows } from "../rules/roll-rows.ts";
import { inFullAttack } from "../effects/full-attack.ts";
import { diceOf, nextAttackBuffs, spendNextAttack, unarmedBuffs, type BuffDice, type BuffFlag } from "./buffs.ts";
import { attackAgainst, defenseAgainst, denialsUsed, dexterityLost, spendDenials } from "./against.ts";
import { kineticOf } from "../kinetic/sabers.ts";
import { KINETIC_COMBAT, kineticPoint } from "../rules/kinetic-combat.ts";
import { flankingTerms, saberFlanking } from "./flanking.ts";
import { spendOpportunity } from "./opportunity.ts";
import { forceLeft, spendForce } from "./points.ts";
import { areaChoice, areaRows, reachesArea, type AreaChoice, type AreaWeapon } from "../rules/area.ts";
import { untyped, type Breakdown } from "../rules/modifiers.ts";
import { withDice } from "../rules/attacks.ts";
import { blockPenalty, crystalDice, crystalType, type CrystalWeapon } from "../rules/crystals.ts";
import { askCheckEntry, askTable, enteredD20, enteredDice, rollsAtTable, TABLE_TAG, tableDice } from "./table.ts";

/**
 * One target of an attack, as the attack card judged it. `uuid` is the target's token; `reflex` is its
 * Reflex Defense against this attacker, with `reflexWhy` naming what changed it. `bonus` is what the
 * attack adds against this target alone, from `why` (dice/against.ts). `dying`: a hit on it is a critical.
 * `caught`: in the area of an attack aimed at the first target, so no hit on it is a critical.
 */
export interface AttackTarget { name: string; uuid: string; reflex: number | null; outcome: Outcome; hit: boolean; bonus?: number; why?: string; reflexWhy?: string; dying?: true; caught?: true }

/** The attack total against one of its targets. */
export const totalAgainst = (flag: AttackFlag, target: AttackTarget): number => flag.total + (target.bonus ?? 0);

/** What an attack card records, so the damage card and tests read results instead of re-deriving them. */
export interface AttackFlag {
  weapon: string;
  weaponId: string;
  bonus: number;
  natural: number;
  total: number;
  crit: boolean;
  /** What its critical is judged and multiplied by; cards from before it was stored are a natural 20 at double. */
  critical?: CriticalFlag;
  targets: AttackTarget[];
  /** The roll's formula, so a Force Point reroll rolls or enters it again. */
  formula: string;
  /** What Dueling Stance answers this attack with, or null for none (rules/dueling.ts). */
  reaction: ReactionKind | null;
  /** The weapon's category and damage type, which Redirection Stance reads. */
  category: string;
  type: string;
  /** Redirect Shot: the actor whose deflected bolt this is; its weapon is `weaponId`. */
  redirectFrom?: string;
  /** A Force power's Lightsaber attack: what its band added, which the damage card reads (dice/strike.ts). */
  strike?: StrikeFlag;
  /** An Attack of Opportunity: its bonuses are in the roll, and the damage card adds its damage ones. */
  opportunity?: boolean;
  /** A saber floating with Kinetic Combat made it, so its damage is that saber's (data/actor/character.ts floatingDamageFor). */
  floating?: boolean;
  /** Rolled on 2d20, keeping the higher, for a Force Point. */
  twice?: boolean;
  /** What this attack used (Battle Strike, a denied Dexterity bonus), by power, and the dice they add to its damage. */
  buffs?: string[];
  buffDice?: BuffDice[];
  /** Made at a square, not at a creature: a burst too (rules/area.ts). */
  square?: true;
  /** What the weapon's crystal takes off its target's Block (rules/crystals.ts). */
  block?: { label: string; value: number };
  /** The weapon deals half damage on a miss, or that was chosen for this attack (the Assault Cannon). */
  halfOnMiss?: true;
  /** The damage half of the attack's popup as it was left, which the damage card rolls (apps/roll-popup.ts). */
  damage?: DamageRows;
}

/** What an attack's popup was left at. `parts` is the attack bonus with Flanking in it, `criticalFrom` the lowest natural roll that is a critical, `area` what the weapon's area was used for, `twice` a Force Point spent for 2d20. */
export interface AttackChoices { parts: Breakdown; area: AreaChoice; criticalFrom: number; damage: DamageRows; opportunity: boolean; flanking: boolean; twice: boolean }

/**
 * A Force power's attack (config/power-strikes.ts), at the band reached: the attack term, 2d20 keep
 * the higher, and what the damage roll adds (flat damage, dice of the weapon's size, the other
 * Lightsaber's dice, half damage on a miss), and `critical`, the margin over Reflex Defense that makes it a critical.
 */
export interface StrikeFlag {
  power: string; keepHigher: boolean; attack: number; attackType: string | null;
  damage: number; dice: number; otherDice: string | null; halfOnMiss: boolean; critical?: number;
}

/** One row of a damage card: a target and how the card treats it. */
export interface DamageTarget { name: string; uuid: string; outcome: Outcome }

/** Damage taken through a card, so Undo can give back exactly that. `dying` and `wasOut`: what Dying (rules/dying.ts) and being knocked out were before it. `out`: it knocked them out. */
export interface Applied { uuid: string; name: string; n: number; fromHp: number; fromTemp: number; hpBefore: number; hpAfter: number; how: Outcome; dying?: Dying; wasOut?: boolean; out?: boolean }

/** What a damage card records. `applied` holds the target rows applied; `selected` the one applied to a selected token. */
export interface DamageFlag {
  weapon: string;
  type: string;
  group: string;
  halfOnMiss: boolean;
  /** That half is a weapon's, so Evasion takes it away. */
  evadable?: true;
  /** An area attack, which Evasion halves on a hit. */
  area?: true;
  total: number;
  crit: boolean;
  /** A critical's damage before its multiplier. */
  before?: number;
  attackId: string | null;
  targets: DamageTarget[];
  applied: Applied[];
  selected: Applied | null;
}

const escape = (s: string) => foundry.utils.escapeHTML(s);

/** "1d20 + 1[Base attack bonus] + 2[DEX]": each term keeps its label in the roll. */
export const labelledFormula = (die: string, parts: Breakdown) =>
  [die, ...parts.applied.filter((m) => m.value !== 0).map((m) => `${m.value < 0 ? "-" : "+"} ${Math.abs(m.value)}[${rollLabel(m.label)}]`)].join(" ");

/** The weapon's damage type: its crystal's, else the one picked, which can be one the weapon does not list, else its first. */
export const damageTypeOf = (data: CrystalWeapon & { damageTypes?: string[]; damageType?: string }): string =>
  crystalType(data) ?? (data.damageType || data.damageTypes?.[0] || "");

export const groupLabel = (group: string): string => WEAPON_GROUPS[group as WeaponGroupKey] ?? "";

/** A tag naming a damage type is coloured for it. */
export const tagHtml = (t: string) => `<span class="tag${DAMAGE_TYPES.includes(t) ? ` type-${t.toLowerCase()}` : ""}">${escape(t)}</span>`;

/**
 * The privacy mode picked under the chat log, for a card's creation: core applies one to a message only when it is
 * given (chat-message.mjs #_preCreate). In Character counts as public: it would put the card in a speech bubble.
 */
export const chatMode = (): never => {
  const mode = game.settings.get("core", "messageMode" as never) as string;
  return { messageMode: mode === "ic" ? "public" : mode } as never;
};

/**
 * The card's stored part: title, tags, the roll, and `extra` drawn from the total (a power's bands). `mark` goes beside the
 * title (config/automated.ts idleMark).
 * The live part (targets, buttons) is drawn per viewer (cards.ts); a Force Point reroll replaces the
 * roll and the extra in place.
 */
export const cardHtml = async (title: string, tags: string[], roll: Roll, extra = "", mark = "") => `
  <div class="holocron holocron-card">
    <div class="card-title"><h4>${escape(title)}${mark && ` ${mark}`}</h4><div class="tags">${tags.map(tagHtml).join("")}</div></div>
    ${await roll.render()}
    <div class="hc-extra">${extra}</div>
    <div class="hc-live"></div>
  </div>`;

/** The current user's targets, as token documents. */
export const userTargets = (): TokenDocument.Implementation[] => [...game.user.targets].map((t) => t.document as TokenDocument.Implementation);

/**
 * Rolls a weapon attack against each target's Reflex Defense (rules/damage.ts attackOutcome): the
 * user's targets, or `targets` (Riposte's attacker), with what counts only between the two
 * (dice/against.ts). A target with no Holocron statblock gets no verdict. `redirectFrom` makes it Redirect Shot: the weapon is the deflected bolt's, owned by that
 * actor; the roll is this character's own ranged attack (no weapon-group bonus applies, it wields no
 * such weapon, and the lightsaber sending it back is a Light one), and the damage card takes the bolt's damage from its owner (rulings.md,
 * Redirection Stance). `strike` makes it a Force power's attack (dice/strike.ts): titled for the
 * power, with the band's attack term, 2d20 keep the higher where the power says so, and what the
 * damage card adds recorded on the card. `opportunity` makes it an Attack of Opportunity: its own
 * bonuses apply, the card is tagged, and in combat it counts against the round (dice/opportunity.ts).
 * `floating` makes it the attack of a saber up with Kinetic Combat (kinetic/direct-sabers.ts): its own few
 * bonuses, no Force power waiting for the character's next attack, `met` counts its crystal's bonus against some
 * targets, and `twice` spends a Force Point for 2d20. Any other melee attack takes the Flanking switch (dice/flanking.ts). A weapon with a burst uses it on more than one target. `choices` are what the
 * attack's popup was left at, in place of the switches and the bonus worked out here.
 */
export async function rollAttack(
  actor: Actor.Implementation, weapon: Item.Implementation,
  { targets: chosen, redirectFrom, strike, opportunity: switched = false, floating, choices }: {
    targets?: TokenDocument.Implementation[]; redirectFrom?: Actor.Implementation; strike?: StrikeFlag; opportunity?: boolean;
    floating?: { flanks: boolean; twice: boolean; met?: boolean }; choices?: AttackChoices;
  } = {},
): Promise<ChatMessage.Implementation | null> {
  const system = actor.system as CharacterModel, opportunity = choices?.opportunity ?? switched;
  const data = weapon.system as WeaponData & { damageTypes?: string[]; damageType?: string };
  const flanking = floating ? saberFlanking(floating.flanks) : redirectFrom ? [] : flankingTerms(actor, data.category);
  const attacked = (chosen ?? userTargets()).filter((token) => token.actor);
  const w = data as WeaponData & AreaWeapon, plain = floating || redirectFrom || strike;
  const spread = plain ? [] : areaRows(w, attacked.length).filter((r) => r.on), area = choices?.area ?? areaChoice(spread);
  const extra = [...spread.map((r) => untyped(r.label, r.value)), ...(strike?.attack ? [{ label: strike.power, value: strike.attack, type: strike.attackType }] : []), ...flanking];
  const flanked = choices ? choices.flanking : flanking.length > 0;
  const parts = choices ? choices.parts : floating ? system.floatingAttackFor(data, [...flanking, ...kineticPoint(kineticOf(actor)?.point === true)], floating.met) : redirectFrom ? system.attackFor({ category: "ranged", group: "", damage: data.damage, slot: "light" }) : system.attackFor(data, extra, opportunity);
  const title = redirectFrom ? `Redirected ${weapon.name} bolt` : strike ? `${strike.power}: ${weapon.name}` : weapon.name;
  const twice = (floating ?? choices)?.twice === true && forceLeft(actor) > 0;
  const keepHigher = strike?.keepHigher === true || twice;
  const formula = labelledFormula(keepHigher ? "2d20kh" : "1d20", parts);
  const entry = rollsAtTable(actor) ? await askCheckEntry(`${title}: attack`, keepHigher, parts.total) : "foundry";
  if (!entry) return null;
  const roll = entry === "foundry" ? await new Roll(formula).evaluate() : await enteredD20(formula, entry);
  const natural = roll.dice[0]?.total ?? 0;
  const total = roll.total ?? 0;

  const critical = system.criticalFor(redirectFrom ? { category: "ranged", group: "", damage: data.damage } : data);
  const reaches = !redirectFrom && reachesArea(w, area);
  const from = reaches ? 20 : choices?.criticalFrom ?? criticalFrom(critical.range.filter((m) => !m.condition).map((m) => m.value));
  const denials = floating ? [] : denialsUsed(actor, attacked.map((token) => token.actor?.uuid ?? ""));
  const targets: AttackTarget[] = attacked.flatMap((token, i) => {
    const target = token.actor as Actor.Implementation | null;
    if (!target) return [];
    const { bonus, why } = attackAgainst(parts, redirectFrom ? "ranged" : data.category, target);
    const defense = defenseAgainst(target, "reflex", actor);
    const denied = denials.find((d) => d.flag.uuid === target.uuid);
    const reflex = defense.value === null ? null : defense.value - (denied ? dexterityLost(target) : 0);
    const reflexWhy = [defense.why, denied ? "Dexterity bonus denied" : ""].filter(Boolean).join(", ");
    const dying = (target.system as Partial<CharacterModel>).hpState === "dying";
    const caught = reaches && !area.square && i > 0;
    const outcome = attackOutcome(natural, total + bonus, reflex, { from, margin: strike?.critical, dying, caught, ...(area.square ? { square: total } : {}) });
    return [{
      name: token.name ?? target.name, uuid: token.uuid ?? "", reflex, outcome, hit: outcome === "hit" || outcome === "crit",
      ...(why ? { bonus, why } : {}), ...(reflexWhy ? { reflexWhy } : {}), ...(dying ? { dying } : {}), ...(caught ? { caught } : {}),
    }];
  });

  // Next-attack buffs (Battle Strike): their bonus is in the roll already; their dice go on the card.
  // Unarmed buffs (Convection) add their dice to an unarmed attack and stay; one switched off in the popup is not on the card.
  const used = floating ? [] : nextAttackBuffs(actor, redirectFrom ? "ranged" : data.category);
  const lasting = unarmedBuffs(actor, redirectFrom ? {} : data).filter((b) => !choices || choices.damage.dice.some((d) => d.on && !d.added && d.label === b.label));
  const buffs = [...used.map((e) => (e.getFlag("holocron", "powerBuff") as BuffFlag).name), ...lasting.map((b) => b.label), ...denials.map((d) => d.flag.name)];
  const buffDice = [...diceOf(used), ...lasting];
  const type = damageTypeOf(data);
  const reaction = reactionFor({ category: data.category, type, area: w.area === true, thrown: w.thrown === true, halfOnMiss: w.halfOnMiss === true });
  const block = reaction === "Block" ? blockPenalty(data) : null;
  const flag: AttackFlag = {
    weapon: title, weaponId: weapon.id ?? "", bonus: parts.total, natural, total, crit: isCritical(natural, from, targets.map((t) => t.outcome), area.square), targets, formula, reaction,
    critical: { from, times: critical.times, ...(strike?.critical ? { margin: strike.critical } : {}), ...(critical.by ? { by: critical.by } : {}) },
    category: data.category, type, ...(redirectFrom ? { redirectFrom: redirectFrom.uuid ?? "" } : {}), ...(strike ? { strike } : {}), ...(opportunity ? { opportunity } : {}),
    ...(block ? { block } : {}), ...(area.square ? { square: true } : {}), ...(area.half || w.halfOnMiss === true ? { halfOnMiss: true } : {}), ...(floating ? { floating: true } : {}), ...(twice ? { twice } : {}), ...(buffs.length ? { buffs, buffDice } : {}), ...(choices ? { damage: choices.damage } : {}),
  };
  const message = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: actor as Actor.Stored }),
    rolls: [roll],
    flavor: `${escape(title)} attack`,
    // Core shows a roll only when the content has no elements of its own (chat-message.mjs
    // #renderRollContent), so the card carries the roll's HTML itself.
    content: await cardHtml(title, [
      data.category === "melee" ? "Melee attack" : "Ranged attack", ...(type ? [type] : []), ...(redirectFrom ? ["Redirection Stance"] : []), ...(opportunity ? ["Attack of Opportunity"] : []),
      ...(area.square ? [w.burst ? "Burst" : "At a square"] : []), ...(floating ? [KINETIC_COMBAT] : []), ...(flanked ? ["Flanking"] : []), ...(twice ? ["Force Point"] : []), ...(keepHigher ? ["2d20, keep the higher"] : []), ...buffs, ...(entry === "foundry" ? [] : [TABLE_TAG]),
    ], roll),
    flags: { holocron: { attack: flag, art: weapon.img } },
  } as never, chatMode());
  if (message) {
    // A power's own attack, an Attack of Opportunity and a bolt sent back are no swing of a full attack.
    await spendNextAttack(actor, used, !opportunity && !strike && !redirectFrom && inFullAttack(actor));
    await spendDenials(denials);
    if (opportunity) await spendOpportunity(actor);
    if (twice) await spendForce(actor);
  }
  return (message as ChatMessage.Implementation | undefined) ?? null;
}

/**
 * A weapon's damage as rows, for its popup and its roll. From an attack card (`attack`): the rows its popup was
 * left at, or without one what the card records, a Force power's band and dice included. With no card, the
 * character's switches and the unarmed buffs active now, and with `next` the ones the next attack uses (Battle
 * Strike). `system` is the weapon's owner's.
 */
export function damageRowsFor(
  actor: Actor.Implementation, system: CharacterModel, data: WeaponData, name: string, { attack, opportunity = false, next = false }: { attack?: AttackFlag | undefined; opportunity?: boolean; next?: boolean } = {},
): DamageRows {
  if (attack?.damage) return attack.damage;
  if (attack?.floating) return damageRows(system.floatingDamageFor(data), name, crystalDice(data));
  const strike = attack?.strike, seizes = attack ? attack.opportunity === true : opportunity;
  const damage = system.damageFor(data, {
    opportunity: seizes, ...(strike ? { bonuses: strike.damage ? [untyped(strike.power, strike.damage)] : [], dice: strike.dice } : {}),
  });
  const more = attack ? attack.buffDice ?? [] : [...(next ? diceOf(nextAttackBuffs(actor, data.category)) : []), ...unarmedBuffs(actor, data)];
  return damageRows(damage, name, [...system.weaponExtraDice(data, seizes), ...crystalDice(data), ...(strike?.dice ? [{ label: strike.power, value: strike.dice }] : [])],
    [...(strike?.otherDice ? [{ label: strike.power, dice: strike.otherDice }] : []), ...more]);
}

/**
 * Rolls a weapon's damage: weapon dice + the damage ability + half heroic level + bonuses, the whole
 * result multiplied on a critical (rulings.md, Combat), by what the attack card recorded or the character's own multiplier
 * with the weapon. From an attack card the rows follow that card's
 * results; otherwise they are the current targets, at full damage. `damageFrom` computes the damage
 * from another character: a redirected bolt deals its shooter's damage, dice and modifiers.
 * `opportunity` is read off the attack card when there is one. `rows` are what the damage's popup was left at.
 */
export async function rollDamage(
  actor: Actor.Implementation, weapon: Item.Implementation,
  { crit = false, attack = null, damageFrom, opportunity = false, rows }: {
    crit?: boolean; attack?: ChatMessage.Implementation | null; damageFrom?: Actor.Implementation; opportunity?: boolean; rows?: DamageRows;
  } = {},
): Promise<ChatMessage.Implementation | null> {
  const system = (damageFrom ?? actor).system as CharacterModel;
  const data = weapon.system as WeaponData & { damageTypes?: string[]; damageType?: string; halfOnMiss?: boolean };
  const attackFlag = attack?.getFlag("holocron", "attack") as AttackFlag | undefined;
  const strike = attackFlag?.strike;
  const all = rows ?? damageRowsFor(actor, system, data, weapon.name, { attack: attackFlag, opportunity });
  const { dice, flat } = crit && data.unarmed && system.hasFlag("taeJitsu") ? largerRows(all) : all;
  const critical = attackFlag ? attackFlag.critical ?? { times: CRITICAL_TIMES } : system.criticalFor(data);
  const weaponHalf = data.halfOnMiss === true || attackFlag?.halfOnMiss === true;
  const area = !damageFrom && reachesArea(data as AreaWeapon, { square: attackFlag?.square === true, half: false });
  return postDamage(actor, {
    name: strike ? attackFlag.weapon : weapon.name,
    dice: dice.filter((d) => d.on && !d.critical), after: crit ? dice.filter((d) => d.on && d.critical) : [], flat: damageOf({ dice, flat }).flat, critical: crit ? critical : null, type: damageTypeOf(data), group: data.group, art: weapon.img ?? "",
    halfOnMiss: weaponHalf || strike?.halfOnMiss === true, evadable: weaponHalf, area, attackId: attack?.id ?? null,
    targets: attackFlag?.targets.map((t) => ({ name: t.name, uuid: t.uuid, outcome: t.outcome })),
  });
}

/**
 * Rolls damage and posts its card. At the table one total is entered for all its dice (a
 * Lightsaber's 3d8 and Battle Strike's 2d6 together) and the modifiers added; closing the entry rolls
 * nothing. Rows are `targets`, or the current targets at full damage. A critical multiplies the whole
 * result; `after` are the dice a crystal adds to it then, entered by themselves at the table.
 */
export async function postDamage(actor: Actor.Implementation, spec: {
  name: string; dice: { label: string; dice: string }[]; after?: { label: string; dice: string }[]; flat: Breakdown; critical: { times: number; by?: string } | null; type: string; group: string; halfOnMiss: boolean; evadable?: boolean; area?: boolean;
  attackId: string | null; targets?: DamageTarget[] | undefined; art: string;
}): Promise<ChatMessage.Implementation | null> {
  let formula = labelledDice(spec.dice);
  const together = spec.dice.map((d) => d.dice).reduce(withDice), dice = tableDice(together);
  let entered = false;
  if (dice.length && rollsAtTable(actor)) {
    const all = dice.join(" + ");
    const most = dice.reduce((n, d) => { const [count, faces] = d.split("d").map(Number); return n + (count ?? 0) * (faces ?? 0); }, 0);
    const entry = await askTable({
      title: `${spec.name}: damage`, what: `${all}${spec.critical ? ` (critical: the whole result x${spec.critical.times})` : ""}`,
      faceLabel: `Total of your ${all}`, faces: most, modifier: spec.flat.total, allowTotal: false,
    });
    if (!entry) return null;
    if (entry !== "foundry") {
      formula = enteredDice(together, entry.face ?? 0);
      entered = true;
    }
  }
  formula = labelledFormula(formula, spec.flat);
  const after = spec.after ?? [], lateDice = after.map((d) => d.dice).join(" + ");
  let late = labelledDice(after);
  if (late && entered) {
    const [count = 0, faces = 0] = lateDice.split("d").map(Number);
    const entry = await askTable({ title: `${spec.name}: damage`, what: `${lateDice} more from ${after.map((d) => d.label).join(", ")}, added after the multiplier`, faceLabel: `Your ${lateDice}`, faces: count * faces, modifier: 0, allowTotal: false });
    if (!entry) return null;
    if (entry !== "foundry") late = enteredDice(lateDice, entry.face ?? 0);
  }
  const critical = spec.critical;
  const roll = await new Roll(critical ? `(${formula}) * ${critical.times}[${rollLabel(["Critical", ...(critical.by ? [critical.by] : [])].join(", "))}]${late ? ` + ${late}` : ""}` : formula).evaluate();
  const total = roll.total ?? 0;
  const targets: DamageTarget[] = spec.targets
    ?? userTargets().flatMap((token) => (token.actor ? [{ name: token.name ?? token.actor.name, uuid: token.uuid ?? "", outcome: "untargeted" as const }] : []));
  const flag: DamageFlag = {
    weapon: spec.name, type: spec.type, group: spec.group, halfOnMiss: spec.halfOnMiss, ...(spec.evadable ? { evadable: true } : {}), ...(spec.area ? { area: true } : {}), total, crit: critical !== null, ...(critical ? { before: Number(roll.terms[0]?.total) } : {}),
    attackId: spec.attackId, targets, applied: [], selected: null,
  };
  const tags = [critical ? "Critical damage" : "Damage", ...(spec.type ? [spec.type] : []), ...(spec.halfOnMiss ? ["Half damage on a miss"] : []), ...(entered ? [TABLE_TAG] : [])];
  const message = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: actor as Actor.Stored }),
    rolls: [roll],
    flavor: `${escape(spec.name)} damage`,
    content: await cardHtml(spec.name, tags, roll),
    flags: { holocron: { damage: flag, art: spec.art } },
  } as never, chatMode());
  return (message as ChatMessage.Implementation | undefined) ?? null;
}
