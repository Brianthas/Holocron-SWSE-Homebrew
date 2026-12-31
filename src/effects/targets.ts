import { ABILITIES, ABILITY_LABELS } from "../config/abilities.ts";
import { SKILLS, SKILL_KEYS } from "../config/skills.ts";
import { WEAPON_GROUP_KEYS } from "../config/weapons.ts";
import { DEFENSES, DEFENSE_ABILITY } from "../rules/defenses.ts";
import { FLAG_TEXT, targetText } from "./describe.ts";
import { CHOICE_TOKEN, extraDiceValue, GRANT_FLAGS, isSwap, SWAP_KINDS, USE_FLAGS } from "./selectors.ts";

/**
 * What a bonus editor offers (mockup 4, "Add a bonus"): the kinds of change, what each can apply to,
 * and the amounts it takes. Every option is a key the engine reads (effects/selectors.ts).
 */
export type ChangeKind = "bonus" | "dice" | "trained" | "swap" | "rule";
export const CHANGE_KINDS: Record<ChangeKind, string> = { bonus: "Bonus", dice: "Extra dice", trained: "Trained skill", swap: "Swap", rule: "Special rule" };

interface Stored { key: string; type: string; value: unknown }

/** The kind a stored change is, or null for one this editor does not write. */
export function kindOf(change: Stored): ChangeKind | null {
  if (change.type === "bonus" || change.type === "dice") return change.type;
  if (change.type === "grant") return change.key === "skill.trained" ? "trained" : change.key === "flag" ? "rule" : isSwap(change.key, change.value) ? "swap" : null;
  return null;
}

/** What a new change of each kind starts as. */
export const NEW_CHANGE: Record<ChangeKind, Stored> = {
  bonus: { key: "attack.all", type: "bonus", value: 1 },
  dice: { key: "damage.all", type: "dice", value: 1 },
  trained: { key: "skill.trained", type: "grant", value: SKILL_KEYS[0] },
  swap: { key: "swap.defense.will", type: "grant", value: "cha" },
  rule: { key: "flag", type: "grant", value: GRANT_FLAGS[0] },
};

/** Whether a change of this kind names what it applies to by its value (a skill, a rule) or by its key. */
export const targetIsValue = (kind: ChangeKind): boolean => kind === "trained" || kind === "rule";

export interface TargetGroup { label: string; options: { value: string; label: string }[] }
const byKey = (label: string, keys: readonly string[]): TargetGroup => ({ label, options: keys.map((value) => ({ value, label: targetText(value) ?? value })) });
/** What may stand in for a swap's target: any value it takes but the ability it already uses. */
export function swapOptions(key: string): { value: string; label: string }[] {
  const [, head, rest] = key.split(".");
  const own = head === "skill" ? SKILLS[rest as keyof typeof SKILLS]?.ability : DEFENSE_ABILITY[rest as keyof typeof DEFENSE_ABILITY];
  const all = [{ value: "will", label: "Will Defense" }, ...ABILITIES.map((a) => ({ value: a as string, label: ABILITY_LABELS[a] })), ...SKILL_KEYS.map((k) => ({ value: k as string, label: SKILLS[k].label }))];
  return all.filter((o) => o.value !== own && isSwap(key, o.value));
}
const weaponKeys = (head: string, chosen: boolean): string[] =>
  [`${head}.all`, `${head}.melee`, `${head}.ranged`, `${head}.unarmed`, ...(chosen ? [`${head}.group.${CHOICE_TOKEN}`] : []), ...WEAPON_GROUP_KEYS.map((g) => `${head}.group.${g}`)];

/** The options for a change of one kind. `choice`: what the item's own choice picks, if it has one. */
export function targetGroups(kind: ChangeKind, choice: "group" | "skill" | null): TargetGroup[] {
  const chosen = choice === "group";
  const damage = [byKey("Damage", weaponKeys("damage", chosen)), byKey("Attack of Opportunity damage", weaponKeys("damage.opportunity", chosen))];
  if (kind === "dice") return damage;
  if (kind === "trained") return [{ label: "Skills", options: SKILL_KEYS.map((k) => ({ value: k, label: SKILLS[k].label })) }];
  if (kind === "swap") {
    const named = (label: string, keys: readonly string[]) => ({ label, options: keys.map((value) => ({ value, label: targetText(value.replace("swap.", "")) ?? value })) });
    return [named("Defenses", [...DEFENSES.map((d) => `swap.defense.${d}`), "swap.dt"]), named("Skills", SWAP_KINDS.filter((k) => k.startsWith("swap.skill.")))];
  }
  if (kind === "rule") return [{ label: "Special rules", options: GRANT_FLAGS.filter((f) => !USE_FLAGS.includes(f)).map((f) => ({ value: f, label: FLAG_TEXT[f] })) }];
  return [
    byKey("Attack", weaponKeys("attack", chosen)), ...damage, byKey("Attack of Opportunity", weaponKeys("attack.opportunity", chosen)),
    byKey("Critical range, 1 lower for each +1", weaponKeys("critical.range", chosen)), byKey("Critical multiplier", weaponKeys("critical.multiplier", chosen)),
    byKey("Defenses", ["defense.reflex", "defense.fortitude", "defense.will", "dt", "dr"]),
    byKey("Skills", ["skill.all", ...(choice === "skill" ? [`skill.${CHOICE_TOKEN}`] : []), ...SKILL_KEYS.map((k) => `skill.${k}`)]),
    byKey("Hit points", ["hp.max", "healing.received", "secondWind"]),
    byKey("Abilities", ABILITIES.map((a) => `ability.${a}`)),
    byKey("Other", ["speed", "forcePoints", "languages.int", "slots.light", "slots.kit"]),
  ];
}

const LEVELS = Array.from({ length: 20 }, (_, i) => i + 1);

/**
 * The amount typed for a bonus or for dice, or null when it is not one: a whole number other than 0; for
 * dice, dice of their own like "1d6" (selectors.ts, extraDiceValue); for a bonus, a formula over "@level" that gives a whole number at every level. `evaluate` is
 * Foundry's Roll.safeEval.
 */
export function readAmount(kind: "bonus" | "dice", text: string, evaluate: (expression: string) => unknown): number | string | null {
  const typed = text.trim();
  if (kind === "dice") return extraDiceValue(typed);
  if (/^[+-]?\d+$/.test(typed)) return Number(typed) || null;
  if (!typed.includes("@level")) return null;
  try {
    return LEVELS.every((level) => Number.isInteger(evaluate(typed.replace(/@level\b/g, String(level))))) ? typed : null;
  } catch {
    return null;
  }
}
