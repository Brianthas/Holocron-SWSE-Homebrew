import { POWER_CHECKS } from "../config/power-checks.ts";
import type { CharacterModel } from "../data/actor/character.ts";
import type { DefenseKey } from "../rules/defenses.ts";
import { versus, type Breakdown } from "../rules/modifiers.ts";
import { attackOn, conditionsOf } from "../rules/conditions.ts";
import { castStart } from "./buffs.ts";
import type { PowerFlag } from "./force.ts";

/**
 * What counts between two particular creatures: bonuses whose condition names one (Prescience,
 * rules/modifiers.ts versus), and a target denied its Dexterity bonus against one attacker's next
 * attack (Technometry, Mind Trick's feint). A target's conditions count here too: what an attack on it
 * gains or loses (Prone, Helpless), and the one that lowers its Defense.
 */

/** The bonuses of a breakdown that count only because they name the creature, as "Prescience +2". */
const named = (b: Breakdown, creature: string): string =>
  b.applied.filter((m) => m.against?.includes(creature)).map((m) => m.label).join(", ");

/** What an attack of this category adds against one target beyond its total, and what it comes from. */
export function attackAgainst(parts: Breakdown, category: string, target: Actor.Implementation): { bonus: number; why: string } {
  const b = versus(parts, target.uuid ?? "");
  const condition = attackOn(conditionsOf(target.statuses), category);
  return { bonus: b.total - parts.total + (condition?.value ?? 0), why: [named(b, target.uuid ?? ""), condition?.label].filter(Boolean).join(", ") };
}

/** A target's Defense against one attacker, and the bonuses that name the attacker. Null with no Holocron statblock. */
export function defenseAgainst(target: Actor.Implementation, key: DefenseKey, attacker: Actor.Implementation): { value: number | null; why: string } {
  const { defenses, defenseConditions } = target.system as Partial<CharacterModel>;
  const defense = defenses?.[key];
  if (!defense) return { value: null, why: "" };
  const b = versus(defense, attacker.uuid ?? "");
  return { value: b.total, why: [named(b, attacker.uuid ?? ""), defenseConditions?.[key]].filter(Boolean).join(", ") };
}

/**
 * The flag on the attacker's effect while a creature is denied its Dexterity bonus against it: the
 * power card and power that made it, the creature (actor uuid), and whether an attack on anyone uses
 * it up or only one on that creature.
 */
export interface DenialFlag { message: string; name: string; uuid: string; anyAttack: boolean; used?: boolean }

const denialOf = (effect: object) => (effect as { getFlag(scope: string, key: string): unknown }).getFlag("holocron", "denial") as DenialFlag | undefined;

/** The attacker's denials an attack on these targets uses up, active and unused. Read before its card is made. */
export const denialsUsed = (attacker: Actor.Implementation, targets: readonly string[]): { effect: ActiveEffect.Implementation; flag: DenialFlag }[] =>
  attacker.effects.contents.flatMap((e) => {
    const flag = denialOf(e);
    return flag && e.active && !flag.used && (flag.anyAttack || targets.includes(flag.uuid)) ? [{ effect: e as ActiveEffect.Implementation, flag }] : [];
  });

/**
 * What Reflex loses to a denied Dexterity bonus: "you lose your Dexterity bonus (but not a penalty)
 * to your Reflex Defense" (core rulebook p145). Worn armor's number stands in the Dexterity term, so
 * it is what is lost (rulings.md, Combat), down to another ability that may stand in (rules/swaps.ts).
 */
export const dexterityLost = (target: Actor.Implementation): number =>
  (target.system as Partial<CharacterModel>).reflexDexterity ?? 0;

/** After the attack card: a used denial switches off, and stays on the attacker as a record until its duration ends. */
export async function spendDenials(used: readonly { effect: ActiveEffect.Implementation }[]): Promise<void> {
  for (const { effect } of used) await effect.update({ disabled: true, "flags.holocron.denial.used": true } as never);
}

const actorAt = (uuid: string): Actor.Implementation | null => (fromUuidSync(uuid) as { actor?: Actor.Implementation | null } | null)?.actor ?? null;
const isDroid = (actor: Actor.Implementation | null) =>
  actor?.items.some((i) => i.type === "species" && (i.system as { droid?: boolean }).droid === true) === true;

/** The affected targets a power card can deny their Dexterity bonus, while none has been chosen: droids only for Technometry. */
export function denialOffer(flag: PowerFlag): { uuid: string; name: string }[] {
  const denies = POWER_CHECKS[flag.name]?.denies;
  if (!denies || flag.denied) return [];
  return (flag.targets ?? []).filter((t) => t.outcome === "hit" && (!denies.droidsOnly || isDroid(actorAt(t.uuid))));
}

const durationOf = (rounds: number) => ({ value: rounds, units: "rounds", expiry: "turnEnd" });

/**
 * Denies the target its Dexterity bonus against the caster's next attack, until the end of the
 * caster's next turn, as an effect on the caster (a player may not write to the enemy's sheet).
 */
export async function denyDexterity(message: ChatMessage.Implementation, uuid: string): Promise<void> {
  const flag = message.getFlag("holocron", "power") as PowerFlag | undefined;
  const caster = message.speakerActor as Actor.Implementation | null;
  const target = flag ? denialOffer(flag).find((t) => t.uuid === uuid) : undefined;
  const actor = actorAt(uuid);
  if (!flag || !caster || !target || !actor) return;
  const denial: DenialFlag = { message: message.id ?? "", name: flag.name, uuid: actor.uuid ?? "", anyAttack: POWER_CHECKS[flag.name]?.denies?.anyAttack === true };
  await caster.createEmbeddedDocuments("ActiveEffect", [{
    name: `${flag.name}: ${target.name} loses its Dexterity bonus to your next attack`,
    img: caster.items.get(flag.itemId)?.img,
    duration: durationOf(1),
    start: castStart(caster),
    flags: { holocron: { denial } },
  }] as never);
  await message.update({ "flags.holocron.power.denied": uuid } as never);
}

/** The effect a power card made, while no attack has used it. */
const denialFrom = (caster: Actor.Implementation, message: ChatMessage.Implementation) =>
  caster.effects.find((e) => { const f = denialOf(e); return f?.message === message.id && !f?.used; });

/** Whether the card offers Technometry's "extend one of the Droid-specific effects ... by one additional round". */
export const denialExtends = (message: ChatMessage.Implementation, flag: PowerFlag): boolean => {
  const caster = message.speakerActor as Actor.Implementation | null;
  return Boolean(POWER_CHECKS[flag.name]?.denies?.extend && flag.denied && !flag.extended && caster && denialFrom(caster, message));
};

/** Spends a Force Point for that round. Warns and changes nothing with no point left. */
export async function extendDenial(message: ChatMessage.Implementation): Promise<void> {
  const flag = message.getFlag("holocron", "power") as PowerFlag | undefined;
  const caster = message.speakerActor as Actor.Implementation | null;
  if (!flag || !caster || !denialExtends(message, flag)) return;
  const left = (caster.system as CharacterModel).forcePoints.value;
  if (left < 1) {
    ui.notifications?.warn(`${caster.name} has no Force Points left.`);
    return;
  }
  await denialFrom(caster, message)?.update({ duration: durationOf(2) } as never);
  await message.update({ "flags.holocron.power.extended": true } as never);
  await caster.update({ system: { forcePoints: { value: left - 1 } } } as never);
}

/** After a reroll: a check that no longer meets the target's Defense takes its unused denial with it. */
export async function syncDenial(caster: Actor.Implementation, message: ChatMessage.Implementation): Promise<void> {
  const flag = message.getFlag("holocron", "power") as PowerFlag | undefined;
  if (!flag?.denied || flag.targets?.some((t) => t.uuid === flag.denied && t.outcome === "hit")) return;
  await denialFrom(caster, message)?.delete();
  await message.update({ "flags.holocron.power.denied": null } as never);
}
