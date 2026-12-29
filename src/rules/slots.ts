/**
 * The picks each level earns (mockup 1's Progression slots), from the level-up guide's table: a
 * feat at odd total levels, a talent every level, and a class feat at even levels of a base class
 * (the count resets for a second class; prestige classes get none). The first level of a class with
 * class abilities adds the free one (config/talents.ts). Level 1 adds a species feat for
 * a species with the Bonus Feat trait. Force power slots come from Force Training taken at the level,
 * and technique and secret slots from the class's techniqueLevels and secretLevels.
 */
export type SlotKind = "speciesFeat" | "feat" | "classFeat" | "talent" | "ability" | "power" | "technique" | "secret";
export const SLOT_KIND_LABELS: Record<SlotKind, string> = {
  speciesFeat: "Species feat", feat: "Feat", classFeat: "Class feat", talent: "Talent", ability: "Class ability", power: "Force power", technique: "Force technique", secret: "Force secret",
};
/** Slot kinds a feat fills. */
export const FEAT_SLOTS: readonly SlotKind[] = ["speciesFeat", "feat", "classFeat"];

export interface LevelInfo { level: number; classLevel: number; base: boolean; abilities?: boolean; techniqueLevels: readonly number[]; secretLevels: readonly number[] }
/** An item that filled a slot: the level and kind it records. */
export interface Pick { id: string; name: string; level: number; kind: SlotKind; tree?: string }
/** One copy of a Force power, with the level whose slot it filled when that is recorded. */
export interface PowerCopy { id: string; name: string; level?: number }
export interface SlotView { kind: SlotKind; label: string; filled: { id: string; name: string; tree: string } | null }

export function levelSlotKinds(info: LevelInfo, speciesBonusFeat: boolean): SlotKind[] {
  const kinds: SlotKind[] = [];
  if (info.level === 1 && speciesBonusFeat) kinds.push("speciesFeat");
  if (info.level % 2 === 1) kinds.push("feat");
  if (info.base && info.classLevel % 2 === 0) kinds.push("classFeat");
  kinds.push("talent");
  if (info.abilities && info.classLevel === 1) kinds.push("ability");
  if (info.techniqueLevels.includes(info.classLevel)) kinds.push("technique");
  if (info.secretLevels.includes(info.classLevel)) kinds.push("secret");
  return kinds;
}

/**
 * Every level's slots, filled from the picks recorded at that level in the order they were made. A
 * Force Training picked at a level gives that level `powersPerTraining` power slots. A copy that
 * records its level fills a slot there; the slots left over are filled in order from the other copies.
 * A pick with no slot left at its level still shows, so nothing taken disappears from the list.
 */
export function progressionSlots(levels: readonly LevelInfo[], picks: readonly Pick[], opts: { speciesBonusFeat: boolean; powersPerTraining: number; powers: readonly PowerCopy[] }): SlotView[][] {
  const trainings = (level: number) => picks.filter((p) => p.level === level && FEAT_SLOTS.includes(p.kind) && p.name === "Force Training").length;
  const recorded = new Map(levels.map((info) => [info.level, opts.powers.filter((p) => p.level === info.level).slice(0, trainings(info.level) * opts.powersPerTraining)]));
  const placed = new Set([...recorded.values()].flat());
  const queue = opts.powers.filter((p) => !placed.has(p));
  return levels.map((info) => {
    const here = picks.filter((p) => p.level === info.level);
    const used = new Set<string>();
    const take = (kind: SlotKind) => {
      const pick = here.find((p) => p.kind === kind && !used.has(p.id));
      if (pick) used.add(pick.id);
      return pick ? { id: pick.id, name: pick.name, tree: pick.tree ?? "" } : null;
    };
    const slots: SlotView[] = levelSlotKinds(info, opts.speciesBonusFeat && info.level === 1).map((kind) => ({ kind, label: SLOT_KIND_LABELS[kind], filled: take(kind) }));
    for (const extra of here.filter((p) => !used.has(p.id) && p.kind !== "power")) {
      used.add(extra.id);
      slots.push({ kind: extra.kind, label: SLOT_KIND_LABELS[extra.kind], filled: { id: extra.id, name: extra.name, tree: extra.tree ?? "" } });
    }
    for (let i = 0; i < trainings(info.level) * opts.powersPerTraining; i++) {
      const power = recorded.get(info.level)?.[i] ?? queue.shift();
      slots.push({ kind: "power", label: SLOT_KIND_LABELS.power, filled: power ? { id: power.id, name: power.name, tree: "" } : null });
    }
    return slots;
  });
}

/** The levels each item's filled slots are at, by item id: once each, in order. */
export function levelsTaken(rows: readonly (readonly { level: number; filled: { id: string } | null }[])[]): Map<string, number[]> {
  const taken = new Map<string, number[]>();
  for (const slot of rows.flat()) {
    if (!slot.filled) continue;
    const at = taken.get(slot.filled.id) ?? [];
    if (!at.includes(slot.level)) taken.set(slot.filled.id, [...at, slot.level]);
  }
  return taken;
}

/** "Level 3", "Level 1, 7" for a power with copies taken at both, "Granted" for an item that filled no slot. */
export const levelLabel = (levels: readonly number[] = []): string => levels.length ? `Level ${levels.join(", ")}` : "Granted";
