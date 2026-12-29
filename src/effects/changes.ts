import type { Modifier } from "../rules/modifiers.ts";
import { extraDiceValue, fillChoice, isGrantKind, isSelector, isSwap, type GrantKind } from "./selectors.ts";

/**
 * Holocron's Active Effect change types. None writes data: each adds to a collection on the actor's
 * model that the statistics read when they total, so everything an effect does shows in a breakdown.
 *
 *   bonus  key: a selector ("defense.reflex"), value: a number or a formula ("@level"); bonusType
 *          and condition optional, and `against`, the creatures the condition names.
 *   grant  key: a grant kind ("skill.trained"), value: what is granted ("stealth"). A swap
 *          ("swap.defense.will", "cha") may have a condition, the uses of a skill it covers.
 *   dice   key: a damage selector ("damage.unarmed"), value: extra dice of the weapon's size, or dice of
 *          their own ("1d6"); condition optional.
 *
 * All three run in the "derived" phase, which CharacterModel.prepareDerivedData applies once
 * ability scores and levels exist. A change naming a key outside the grammar is reported and skipped.
 */
export interface Grant { value: string; label: string; condition?: string; temporary?: true }
/** `value`: how many dice of the weapon's size, or dice of their own ("1d6"). */
export interface ExtraDice { value: number | string; label: string; condition?: string; temporary?: true }

/** The collections the handlers fill, reset by the character model on every prepare. */
export interface EffectTargets {
  modifiers: Record<string, Modifier[]>;
  grants: Partial<Record<GrantKind, Grant[]>>;
  dice: Record<string, ExtraDice[]>;
}

interface Change {
  key: string;
  value: unknown;
  bonusType?: string;
  condition?: string;
  against?: string[];
  /** Core sets this to the change's ActiveEffect (active-effect.mjs); a transferred effect's parent is its item. */
  effect?: { id?: string | null; name?: string; parent?: { system?: unknown; documentName?: string } | null };
}
type Target = { system?: unknown; name?: string };

export function registerChanges(): void {
  CONFIG.ActiveEffect.phases["derived"] = {
    label: "Derived",
    hint: "After ability scores and levels, before Defenses, skills and attacks are totalled.",
  };
  const register = (type: "bonus" | "grant" | "dice", label: string, handler: (target: Target, change: Change, options?: { replacementData?: object }) => void) => {
    CONFIG.ActiveEffect.changeTypes[type] = { label, defaultPriority: 20, handler: handler as never, render: null };
  };
  register("bonus", "Bonus", applyBonus);
  register("grant", "Grant", applyGrant);
  register("dice", "Extra dice", applyDice);
}

const targets = (target: Target) => {
  const system = target.system as Partial<EffectTargets> | undefined;
  return system?.modifiers && system.grants && system.dice ? (system as EffectTargets) : null;
};
const report = (target: Target, change: Change, problem: string) =>
  console.error(`holocron | ${change.effect?.name ?? "an effect"} on ${target.name ?? "a document"}: ${problem} (key "${change.key}", value ${JSON.stringify(change.value)})`);
const label = (change: Change) => change.effect?.name ?? "Effect";
/** An effect on the actor itself (a Force power's, a stance's) and not on an item it has. */
const lasting = (change: Change): { temporary?: true } => (change.effect?.parent?.documentName === "Actor" ? { temporary: true } : {});

/**
 * A change's number: a number, or a formula over the character's data ("@level", "floor(@levelIn.agent / 2)"),
 * resolved against the roll data Foundry passes the handler (Actor#getRollData, the character's
 * model with its levels and scores already derived). An unresolved reference is not read as 0.
 */
function numeric(value: unknown, data: object | undefined): number {
  if (typeof value === "number") return value;
  const text = String(value ?? "").trim();
  if (!text.includes("@")) return text === "" ? NaN : Number(text);
  try {
    return Number(Roll.safeEval(Roll.replaceFormulaData(text, (data ?? {}) as Record<string, unknown>)));
  } catch {
    return NaN;
  }
}

/**
 * The change's selector, with a choice feat's "{choice}" filled from the item the effect is on
 * (selectors.ts). Null while that item has no choice: an unchosen Weapon Focus applies nothing.
 */
const selectorOf = (change: Change): string | null =>
  fillChoice(change.key, (change.effect?.parent?.system as { choice?: string } | undefined)?.choice ?? "");

function applyBonus(target: Target, change: Change, options?: { replacementData?: object }): void {
  const t = targets(target);
  if (!t) return; // an Item target, or an actor type with no statistics
  const key = selectorOf(change);
  if (key === null) return;
  if (!isSelector(key)) return report(target, change, "not a bonus selector");
  const value = numeric(change.value, options?.replacementData);
  if (!Number.isFinite(value)) return report(target, change, "value is not a number or a formula that resolves to one");
  (t.modifiers[key] ??= []).push({
    label: label(change),
    value,
    type: change.bonusType || null,
    condition: change.condition || null,
    ...(change.against?.length ? { against: change.against } : {}),
    ...lasting(change),
    ...(lasting(change).temporary && change.effect?.id ? { effect: change.effect.id } : {}),
  });
}

function applyGrant(target: Target, change: Change): void {
  const t = targets(target);
  if (!t) return;
  if (!isGrantKind(change.key)) return report(target, change, "not a grant kind");
  const value = String(change.value ?? "").trim();
  if (!value) return report(target, change, "grants nothing");
  if (change.key.startsWith("swap.") && !isSwap(change.key, value)) return report(target, change, "cannot stand in for that");
  (t.grants[change.key] ??= []).push({ value, label: label(change), ...(change.condition ? { condition: change.condition } : {}), ...lasting(change) });
}

function applyDice(target: Target, change: Change, options?: { replacementData?: object }): void {
  const t = targets(target);
  if (!t) return;
  const key = selectorOf(change);
  if (key === null) return;
  if (!key.startsWith("damage.") || !isSelector(key)) return report(target, change, "not a damage selector");
  const counted = String(change.value).includes("@") ? numeric(change.value, options?.replacementData) : null;
  // A number of dice that is still 0 at this level adds none.
  if (counted === 0) return;
  const value = extraDiceValue(counted ?? change.value);
  if (value === null || (change.condition && Number(value) < 0)) return report(target, change, "value is not a number of dice, or dice like 1d6");
  (t.dice[key] ??= []).push({ value, label: label(change), ...(change.condition ? { condition: change.condition } : {}), ...lasting(change) });
}
