import { dialogWindow } from "../apps/window.ts";
import { DAMAGE_TYPES, WEAPON_GROUPS, type WeaponGroupKey } from "../config/weapons.ts";
import type { CharacterModel, WeaponData } from "../data/actor/character.ts";
import { attackOutcome, type Outcome } from "../rules/damage.ts";
import { reactionFor, type ReactionKind } from "../rules/dueling.ts";
import { withDice } from "../rules/attacks.ts";
import { nextAttackBuffs, spendNextAttack, unarmedBuffs, type BuffFlag } from "./buffs.ts";
import { attackAgainst, defenseAgainst, denialsUsed, dexterityLost, spendDenials } from "./against.ts";
import { kineticOf } from "../kinetic/sabers.ts";
import { KINETIC_COMBAT, kineticPoint } from "../rules/kinetic-combat.ts";
import { flankingTerms, saberFlanking } from "./flanking.ts";
import { spendOpportunity } from "./opportunity.ts";
import { untyped, type Breakdown } from "../rules/modifiers.ts";
import { askCheckEntry, askTable, enteredD20, enteredDice, rollsAtTable, TABLE_TAG, tableDice } from "./table.ts";

/**
 * One target of an attack, as the attack card judged it. `uuid` is the target's token; `reflex` is its
 * Reflex Defense against this attacker, with `reflexWhy` naming what changed it. `bonus` is what the
 * attack adds against this target alone, from `why` (dice/against.ts).
 */
export interface AttackTarget { name: string; uuid: string; reflex: number | null; outcome: Outcome; hit: boolean; bonus?: number; why?: string; reflexWhy?: string }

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
  buffDice?: string[];
}

/**
 * A Force power's attack (config/power-strikes.ts), at the band reached: the attack term, 2d20 keep
 * the higher, and what the damage roll adds (flat damage, dice of the weapon's size, the other
 * Lightsaber's dice, half damage on a miss).
 */
export interface StrikeFlag {
  power: string; keepHigher: boolean; attack: number; attackType: string | null;
  damage: number; dice: number; otherDice: string | null; halfOnMiss: boolean;
}

/** One row of a damage card: a target and how the card treats it. */
export interface DamageTarget { name: string; uuid: string; outcome: Outcome }

/** Damage taken through a card, so Undo can give back exactly that. */
export interface Applied { uuid: string; name: string; n: number; fromHp: number; fromTemp: number; hpBefore: number; hpAfter: number; how: Outcome }

/** What a damage card records. `applied` holds the target rows applied; `selected` the one applied to a selected token. */
export interface DamageFlag {
  weapon: string;
  type: string;
  group: string;
  halfOnMiss: boolean;
  total: number;
  crit: boolean;
  attackId: string | null;
  targets: DamageTarget[];
  applied: Applied[];
  selected: Applied | null;
}

const escape = (s: string) => foundry.utils.escapeHTML(s);

/** "1d20 + 1[Base attack bonus] + 2[DEX]": each term keeps its label in the roll. */
export const labelledFormula = (die: string, parts: Breakdown) =>
  [die, ...parts.applied.filter((m) => m.value !== 0).map((m) => `${m.value < 0 ? "-" : "+"} ${Math.abs(m.value)}[${m.label}]`)].join(" ");

/** The weapon's damage type: the one picked, which can be one the weapon does not list, else its first. */
export const damageTypeOf = (data: { damageTypes?: string[]; damageType?: string }): string =>
  data.damageType || data.damageTypes?.[0] || "";

export const groupLabel = (group: string): string => WEAPON_GROUPS[group as WeaponGroupKey] ?? "";

/** A tag naming a damage type is coloured for it. */
export const tagHtml = (t: string) => `<span class="tag${DAMAGE_TYPES.includes(t) ? ` type-${t.toLowerCase()}` : ""}">${escape(t)}</span>`;

/**
 * The card's stored part: title, tags, the roll, and `extra` drawn from the total (a power's bands).
 * The live part (targets, buttons) is drawn per viewer (cards.ts); a Force Point reroll replaces the
 * roll and the extra in place.
 */
export const cardHtml = async (title: string, tags: string[], roll: Roll, extra = "") => `
  <div class="holocron holocron-card">
    <div class="card-title"><h4>${escape(title)}</h4><div class="tags">${tags.map(tagHtml).join("")}</div></div>
    ${await roll.render()}
    <div class="hc-extra">${extra}</div>
    <div class="hc-live"></div>
  </div>`;

/** The current user's targets, as token documents. */
const userTargets = (): TokenDocument.Implementation[] => [...game.user.targets].map((t) => t.document as TokenDocument.Implementation);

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
 * bonuses, no Force power waiting for the character's next attack, and `twice` spends a Force Point for
 * 2d20. Any other melee attack takes the Flanking switch (dice/flanking.ts).
 */
export async function rollAttack(
  actor: Actor.Implementation, weapon: Item.Implementation,
  { targets: chosen, redirectFrom, strike, opportunity = false, floating }: {
    targets?: TokenDocument.Implementation[]; redirectFrom?: Actor.Implementation; strike?: StrikeFlag; opportunity?: boolean;
    floating?: { flanks: boolean; twice: boolean };
  } = {},
): Promise<ChatMessage.Implementation | null> {
  const system = actor.system as CharacterModel;
  const data = weapon.system as WeaponData & { damageTypes?: string[]; damageType?: string };
  const flanking = floating ? saberFlanking(floating.flanks) : redirectFrom ? [] : flankingTerms(actor, data.category);
  const extra = [...(strike?.attack ? [{ label: strike.power, value: strike.attack, type: strike.attackType }] : []), ...flanking];
  const parts = floating ? system.floatingAttackFor(data, [...flanking, ...kineticPoint(kineticOf(actor)?.point === true)]) : redirectFrom ? system.attackFor({ category: "ranged", group: "", damage: data.damage, slot: "light" }) : system.attackFor(data, extra, opportunity);
  const title = redirectFrom ? `Redirected ${weapon.name} bolt` : strike ? `${strike.power}: ${weapon.name}` : weapon.name;
  const twice = floating?.twice === true && system.forcePoints.value > 0;
  const keepHigher = strike?.keepHigher === true || twice;
  const formula = labelledFormula(keepHigher ? "2d20kh" : "1d20", parts);
  const entry = rollsAtTable(actor) ? await askCheckEntry(`${title}: attack`, keepHigher, parts.total) : "foundry";
  if (!entry) return null;
  const roll = entry === "foundry" ? await new Roll(formula).evaluate() : await enteredD20(formula, entry);
  const natural = roll.dice[0]?.total ?? 0;
  const total = roll.total ?? 0;

  const attacked = (chosen ?? userTargets()).filter((token) => token.actor);
  const denials = floating ? [] : denialsUsed(actor, attacked.map((token) => token.actor?.uuid ?? ""));
  const targets: AttackTarget[] = attacked.flatMap((token) => {
    const target = token.actor as Actor.Implementation | null;
    if (!target) return [];
    const { bonus, why } = attackAgainst(parts, redirectFrom ? "ranged" : data.category, target);
    const defense = defenseAgainst(target, "reflex", actor);
    const denied = denials.find((d) => d.flag.uuid === target.uuid);
    const reflex = defense.value === null ? null : defense.value - (denied ? dexterityLost(target) : 0);
    const reflexWhy = [defense.why, denied ? "Dexterity bonus denied" : ""].filter(Boolean).join(", ");
    const outcome = attackOutcome(natural, total + bonus, reflex);
    return [{
      name: token.name ?? target.name, uuid: token.uuid ?? "", reflex, outcome, hit: outcome === "hit" || outcome === "crit",
      ...(why ? { bonus, why } : {}), ...(reflexWhy ? { reflexWhy } : {}),
    }];
  });

  // Next-attack buffs (Battle Strike): their bonus is in the roll already; their dice go on the card.
  // Unarmed buffs (Convection) add their dice to an unarmed attack and stay.
  const used = floating ? [] : nextAttackBuffs(actor, redirectFrom ? "ranged" : data.category);
  const lasting = unarmedBuffs(actor, redirectFrom ? {} : data);
  const buffs = [...used.map((e) => (e.getFlag("holocron", "powerBuff") as BuffFlag).name), ...lasting.names, ...denials.map((d) => d.flag.name)];
  const buffDice = [...used.flatMap((e) => (e.getFlag("holocron", "powerBuff") as BuffFlag).dice ?? []), ...lasting.dice];
  const type = damageTypeOf(data);
  const w = data as WeaponData & { area?: boolean; thrown?: boolean; halfOnMiss?: boolean };
  const reaction = reactionFor({ category: data.category, type, area: w.area === true, thrown: w.thrown === true, halfOnMiss: w.halfOnMiss === true });
  const flag: AttackFlag = {
    weapon: title, weaponId: weapon.id ?? "", bonus: parts.total, natural, total, crit: natural === 20, targets, formula, reaction,
    category: data.category, type, ...(redirectFrom ? { redirectFrom: redirectFrom.uuid ?? "" } : {}), ...(strike ? { strike } : {}), ...(opportunity ? { opportunity } : {}),
    ...(floating ? { floating: true } : {}), ...(twice ? { twice } : {}), ...(buffs.length ? { buffs, buffDice } : {}),
  };
  const message = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: actor as Actor.Stored }),
    rolls: [roll],
    flavor: `${escape(title)} attack`,
    // Core shows a roll only when the content has no elements of its own (chat-message.mjs
    // #renderRollContent), so the card carries the roll's HTML itself.
    content: await cardHtml(title, [
      data.category === "melee" ? "Melee" : "Ranged", ...(type ? [type] : []), ...(redirectFrom ? ["Redirection Stance"] : []), ...(opportunity ? ["Attack of Opportunity"] : []),
      ...(floating ? [KINETIC_COMBAT] : []), ...(flanking.length ? ["Flanking"] : []), ...(twice ? ["Force Point"] : []), ...(keepHigher ? ["2d20, keep the higher"] : []), ...buffs, ...(entry === "foundry" ? [] : [TABLE_TAG]),
    ], roll),
    flags: { holocron: { attack: flag } },
  } as never);
  if (message) {
    await spendNextAttack(actor, used);
    await spendDenials(denials);
    if (opportunity) await spendOpportunity(actor);
    if (twice) await actor.update({ system: { forcePoints: { value: system.forcePoints.value - 1 } } } as never);
  }
  return (message as ChatMessage.Implementation | undefined) ?? null;
}

/**
 * Asks whether a damage roll with no attack card behind it is a critical (mockup 2; v1.4.8 of the
 * fork). Null when closed.
 */
export async function askCritical(name: string): Promise<boolean | null> {
  const result = await foundry.applications.api.DialogV2.wait({
    renderOptions: dialogWindow(),
    window: { title: `${name}: damage only` },
    content: "<p>No attack roll here, so which was it?</p>",
    buttons: [
      { action: "normal", label: "Normal", default: true, callback: () => "normal" },
      { action: "crit", label: "Critical", callback: () => "crit" },
    ],
    rejectClose: false,
  } as never) as unknown;
  return result === "normal" ? false : result === "crit" ? true : null;
}

/**
 * Rolls a weapon's damage: weapon dice + the damage ability + half heroic level + bonuses, the whole
 * result doubled on a critical (rulings.md, Combat). From an attack card the rows follow that card's
 * results; otherwise they are the current targets, at full damage. `damageFrom` computes the damage
 * from another character: a redirected bolt deals its shooter's damage, dice and modifiers.
 * `opportunity` is read off the attack card when there is one.
 */
export async function rollDamage(
  actor: Actor.Implementation, weapon: Item.Implementation,
  { crit = false, attack = null, damageFrom, opportunity = false }: {
    crit?: boolean; attack?: ChatMessage.Implementation | null; damageFrom?: Actor.Implementation; opportunity?: boolean;
  } = {},
): Promise<ChatMessage.Implementation | null> {
  const system = (damageFrom ?? actor).system as CharacterModel;
  const data = weapon.system as WeaponData & { damageTypes?: string[]; damageType?: string; halfOnMiss?: boolean };
  const attackFlag = attack?.getFlag("holocron", "attack") as AttackFlag | undefined;
  const strike = attackFlag?.strike;
  const damage = attackFlag?.floating ? system.floatingDamageFor(data) : system.damageFor(data, {
    opportunity: attackFlag ? attackFlag.opportunity === true : opportunity,
    ...(strike ? { bonuses: strike.damage ? [untyped(strike.power, strike.damage)] : [], dice: strike.dice } : {}),
  });
  // From an attack card, the buff dice it recorded; with no card, the unarmed buffs active now.
  const buffDice = attackFlag ? attackFlag.buffDice ?? [] : unarmedBuffs(actor, data).dice;
  return postDamage(actor, {
    name: strike ? attackFlag.weapon : weapon.name,
    formula: [...(strike?.otherDice ? [strike.otherDice] : []), ...buffDice].reduce(withDice, damage.formula),
    modifier: damage.flat.total, crit, type: damageTypeOf(data), group: data.group,
    halfOnMiss: data.halfOnMiss === true || strike?.halfOnMiss === true, attackId: attack?.id ?? null,
    targets: attackFlag?.targets.map((t) => ({ name: t.name, uuid: t.uuid, outcome: t.outcome })),
  });
}

/**
 * Rolls a damage formula and posts its card. At the table one total is entered for all its dice (a
 * Lightsaber's 3d8 and Battle Strike's 2d6 together) and the modifiers added; closing the entry rolls
 * nothing. Rows are `targets`, or the current targets at full damage. A critical doubles the whole
 * result.
 */
export async function postDamage(actor: Actor.Implementation, spec: {
  name: string; formula: string; modifier: number; crit: boolean; type: string; group: string; halfOnMiss: boolean;
  attackId: string | null; targets?: DamageTarget[] | undefined;
}): Promise<ChatMessage.Implementation | null> {
  let formula = spec.formula;
  const dice = tableDice(formula);
  let entered = false;
  if (dice.length && rollsAtTable(actor)) {
    const all = dice.join(" + ");
    const most = dice.reduce((n, d) => { const [count, faces] = d.split("d").map(Number); return n + (count ?? 0) * (faces ?? 0); }, 0);
    const entry = await askTable({
      title: `${spec.name}: damage`, what: `${all}${spec.crit ? " (critical: the whole result doubles)" : ""}`,
      faceLabel: `Total of your ${all}`, faces: most, modifier: spec.modifier, allowTotal: false,
    });
    if (!entry) return null;
    if (entry !== "foundry") {
      formula = enteredDice(formula, entry.face ?? 0);
      entered = true;
    }
  }
  const roll = await new Roll(spec.crit ? `(${formula}) * 2` : formula).evaluate();
  const targets: DamageTarget[] = spec.targets
    ?? userTargets().flatMap((token) => (token.actor ? [{ name: token.name ?? token.actor.name, uuid: token.uuid ?? "", outcome: "untargeted" as const }] : []));
  const flag: DamageFlag = {
    weapon: spec.name, type: spec.type, group: spec.group, halfOnMiss: spec.halfOnMiss, total: roll.total ?? 0, crit: spec.crit,
    attackId: spec.attackId, targets, applied: [], selected: null,
  };
  const tags = [...(spec.type ? [spec.type] : []), ...(spec.crit ? ["Critical"] : []), ...(spec.halfOnMiss ? ["Half damage on a miss"] : []), ...(entered ? [TABLE_TAG] : [])];
  const message = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: actor as Actor.Stored }),
    rolls: [roll],
    flavor: `${escape(spec.name)} damage`,
    content: await cardHtml(`${spec.name} damage`, tags, roll),
    flags: { holocron: { damage: flag } },
  } as never);
  return (message as ChatMessage.Implementation | undefined) ?? null;
}
