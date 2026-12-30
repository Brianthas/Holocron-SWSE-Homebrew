/**
 * Health Estimate, when it is active, labels tokens by the share of hit points left, and reads them
 * through system.json's primaryTokenAttribute. Its share stops at 0, so Staggered, Unconscious,
 * Dying and Dead would all read as its last label. It takes extra label tables, each tied to a status: this
 * adds one for each of the four (effects/hp-state.ts).
 */
interface LabelTable { name: string; ignoreColor: boolean; estimates: { value: number; label: string }[]; actorTypes: string[]; statusEffects: string[] }

const STATES = [["staggered", "Staggered"], ["unconscious", "Unconscious"], ["dying", "Dying"], ["dead", "Dead"]] as const;

/** One label whatever the share. The last matching table wins, so Dead comes last. */
export const stateTables = (): LabelTable[] => STATES.map(([id, label]) =>
  ({ name: label, ignoreColor: false, estimates: [{ value: 100, label }], actorTypes: [], statusEffects: [id] }));

/**
 * At ready, on the active GM's client. A list still holding the module's one table gets all four, and one with the
 * three from before Unconscious gets that. Any other is the GM's own.
 */
export async function addHealthLabels(): Promise<void> {
  if (!game.modules?.get("healthEstimate")?.active || !game.users.activeGM?.isSelf) return;
  const settings = game.settings as unknown as { get(module: string, key: string): unknown; set(module: string, key: string, value: unknown): Promise<unknown> };
  const tables = settings.get("healthEstimate", "core.estimations") as Partial<LabelTable>[], [staggered, unconscious, ...rest] = stateTables();
  const save = (list: unknown[]) => settings.set("healthEstimate", "core.estimations", list);
  if (tables.length === 1) await save([...tables, staggered, unconscious, ...rest]);
  else if (tables.slice(1).map((t) => [...t.statusEffects ?? []].join()).join("|") === "staggered|dying|dead") await save([...tables.slice(0, 2), unconscious, ...tables.slice(2)]);
}
