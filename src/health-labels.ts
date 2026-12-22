/**
 * Health Estimate, when it is active, labels tokens by the share of hit points left, and reads them
 * through system.json's primaryTokenAttribute. Its share stops at 0, so Staggered, Dying and Dead
 * would all read as its last label. It takes extra label tables, each tied to a status: this adds one
 * for each of the three (effects/hp-state.ts).
 */
interface LabelTable { name: string; ignoreColor: boolean; estimates: { value: number; label: string }[]; actorTypes: string[]; statusEffects: string[] }

const STATES = [["staggered", "Staggered"], ["dying", "Dying"], ["dead", "Dead"]] as const;

/** One label whatever the share. The last matching table wins, so Dead comes last. */
export const stateTables = (): LabelTable[] => STATES.map(([id, label]) =>
  ({ name: label, ignoreColor: false, estimates: [{ value: 100, label }], actorTypes: [], statusEffects: [id] }));

/** At ready, on the active GM's client. Only a list still holding the module's one table is added to: any other is the GM's own. */
export async function addHealthLabels(): Promise<void> {
  if (!game.modules?.get("healthEstimate")?.active || !game.users.activeGM?.isSelf) return;
  const settings = game.settings as unknown as { get(module: string, key: string): unknown; set(module: string, key: string, value: unknown): Promise<unknown> };
  const tables = settings.get("healthEstimate", "core.estimations") as unknown[];
  if (tables.length === 1) await settings.set("healthEstimate", "core.estimations", [...tables, ...stateTables()]);
}
