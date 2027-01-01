// The species traits migrations 13 and 18 put as their books print them (migrations.ts).

import { STOCK_TRAIT_TEXT } from "./stock-traits.ts";

/** Species with a trait an earlier release did not have. */
const GAINED_TRAIT = ["Arkanian Offshoot", "Rakata", "Vultan"];

/**
 * Traits no book gives the species, or that repeat another of its traits (rulings.md, Character creation). The converter
 * leaves them out, and migration 18 takes them off copies still saying the stock text.
 */
export const DROPPED_TRAITS: Record<string, string> = {
  "Advozse": "Advozsec",
  "Amani": "Amanin",
  "Codru-Ji": "Extra Arms 2",
  "Jawa": "Bonus Class Skill (Mechanics)",
  "Krevaaki": "Natural Armor (+1)",
  "Mrlssi": "Bonus Trained Skill",
  "Shard": "Bonus Trained Skill",
  "Sorcerer of Rhand": "Sorcerers of Rhand",
  "Squib": "Bonus Class Skill (Persuasion)",
  "Umbaran (Alternate Species Traits)": "Umbarans",
};

export type Trait = { name: string; description: string };
/** An effect as its document's toObject() gives it. */
export type EffectData = { _id: string | null; name: string; system: { changes: { key: string }[] } };

const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
/** Whether a trait has the text a release gave it, and not one written by hand. */
const isStock = (t: Trait) => plain(t.description) === plain(STOCK_TRAIT_TEXT[t.name] ?? "");

const gives = (e: EffectData, key: string) => e.system.changes.some((c) => c.key === key);
/** The effects a copy can take without a choice: with more than one Skill Focus the player picks one when the species is added (sheets/add-item.ts). */
const unpicked = (effects: readonly EffectData[]) => (effects.filter((e) => gives(e, "skill.focus")).length > 1 ? effects.filter((e) => !gives(e, "skill.focus")) : effects);

/**
 * A species copy's traits as the compendium's `printed` have them. `changed` names those that had a release's text or none,
 * `current` those a release had another text for that had the new one already, `dropped` those that go. A text written by hand stays.
 */
export function printedTraits(name: string, old: readonly Trait[], printed: readonly Trait[]): { traits: Trait[]; changed: string[]; current: string[]; dropped: string[] } {
  const changed: string[] = [], current: string[] = [];
  const goes = (t: Trait) => t.name === DROPPED_TRAITS[name] && isStock(t);
  const traits = old.filter((t) => !goes(t)).map((t) => {
    const now = printed.find((p) => p.name === t.name);
    if (!now?.description || isStock(now)) return t;
    if (STOCK_TRAIT_TEXT[t.name] && plain(t.description) === plain(now.description)) current.push(t.name);
    if (t.description && !isStock(t)) return t;
    changed.push(t.name);
    return { ...t, description: now.description };
  });
  const gained = GAINED_TRAIT.includes(name) ? printed.filter((p) => !old.some((t) => t.name === p.name)) : [];
  return { traits: [...traits, ...gained], changed: [...changed, ...gained.map((t) => t.name)], current, dropped: old.filter(goes).map((t) => t.name) };
}

/** What migration 18 writes to a species copy, or null: the effects to take off, to change and to add, and the traits. */
export function traitPlan(name: string, copy: { traits: readonly Trait[]; effects: readonly EffectData[] }, now: { traits: readonly Trait[]; effects: readonly EffectData[] }) {
  const { traits, changed, current, dropped } = printedTraits(name, copy.traits, now.traits);
  // An effect is named for its trait, or for the feat its trait gives: "Conditional Bonus Feat (Skill Focus (Mechanics))".
  const of = (names: string[]) => unpicked(now.effects).filter((e) => names.some((n) => n === e.name || n.endsWith(` Feat (${e.name})`)));
  const has = (e: EffectData) => copy.effects.find((own) => own.name === e.name);
  const plan = {
    traits,
    remove: copy.effects.filter((e) => dropped.includes(e.name)).map((e) => e._id),
    update: of(changed).flatMap((e) => { const own = has(e); return own ? [{ _id: own._id, system: { changes: e.system.changes } }] : []; }),
    create: of([...changed, ...current]).filter((e) => !has(e)),
  };
  return changed.length || dropped.length || plan.create.length ? plan : null;
}

/**
 * Migration 13's traits: one with no text, or with the text of a free pick, takes the compendium's of its name. Ebruchi's has
 * a new name, so one the compendium does not name takes the trait in its place, when that is new and both have as many.
 */
export function bonusFeatTraits(old: readonly Trait[], printed: readonly Trait[]): Trait[] {
  return old.map((t, i) => {
    if (t.description && !t.name.startsWith("Bonus Feat (")) return t;
    const there = old.length === printed.length ? printed[i] : undefined;
    return { ...(printed.find((p) => p.name === t.name) ?? (there && !old.some((o) => o.name === there.name) ? there : t)) };
  });
}

/** The Skill Focus and trained skill effects migration 13 adds to a copy that lacks them. */
export const missingSkillEffects = (own: readonly EffectData[], now: readonly EffectData[]): EffectData[] =>
  unpicked(now).filter((e) => (gives(e, "skill.focus") || gives(e, "skill.trained")) && !own.some((o) => o.name === e.name));
