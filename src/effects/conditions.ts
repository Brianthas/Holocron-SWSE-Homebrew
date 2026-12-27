import { CONDITIONS, STANCE, STANCE_BONUS } from "../config/conditions.ts";
import { DEFENSES } from "../rules/defenses.ts";

/** Core's statuses that stay: the ones Foundry itself reads (CONFIG.specialStatusEffects). */
const CORE_KEPT = ["dead", "blind", "invisible", "fly", "hover", "burrow"];

const CONDITION_IDS: ReadonlySet<string> = new Set(CONDITIONS.map((c) => c.id));

/** Whether an effect is one of the conditions with a switch of its own on the Effects tab. */
export const isCondition = (effect: Pick<ActiveEffect.Implementation, "statuses">): boolean => [...effect.statuses].some((id) => CONDITION_IDS.has(id));

/**
 * Replaces Foundry's status menu with this system's conditions and the six core statuses Foundry reads,
 * listed after them. Defensive Stance's entry carries its bonus to Reflex, Fortitude and Will, so the
 * token and the sheet make the same effect; DT+5 is Fortitude + 5 and rises with it. Runs before
 * anything else adds a status.
 */
export function registerConditions(): void {
  const kept = CONFIG.statusEffects.filter((s) => CORE_KEPT.includes(s.id)).map((s) => ({ ...s, order: 1 }));
  const changes = DEFENSES.map((d) => ({ key: `defense.${d}`, type: "bonus", value: STANCE_BONUS, phase: "derived" }));
  CONFIG.statusEffects.length = 0;
  CONFIG.statusEffects.push(...[...CONDITIONS.map(({ id, name, img }) => ({ id, name, img, ...(id === STANCE ? { system: { changes } } : {}) })), ...kept] as never[]);
}
