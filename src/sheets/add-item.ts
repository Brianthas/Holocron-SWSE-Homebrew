import type { SlotKind } from "../rules/slots.ts";
import { askChoice, askOne, choiceListOf } from "./choice.ts";
import { inTurn } from "./in-turn.ts";

type SpeciesFeat = { name: string; choice: string };
/** A species' effects that each give Skill Focus in one skill. More than one: the player picks one (Arkanian Offshoot). */
type FocusEffect = { name: string; system: { changes?: { key: string }[] } };
const focusOf = (e: FocusEffect) => (e.system.changes ?? []).some((c) => c.key === "skill.focus");
export const speciesFeats = (species: Item.Implementation) => (species.system as unknown as { bonusFeat?: SpeciesFeat[] }).bonusFeat ?? [];

/**
 * Adds the bonus feat a species gives, from the Feats compendium, marked as the species'. A feat the
 * character has that is taken once is not added again: the pick it filled is free for another feat
 * (rulings.md, Classes).
 */
export async function grantSpeciesFeat(actor: Actor.Implementation, { name, choice }: SpeciesFeat): Promise<void> {
  const pack = game.packs?.get("holocron.feats");
  const entry = pack?.index.getName(name);
  const feat = entry ? await fromUuid(entry.uuid) as Item.Implementation | null : null;
  if (!feat) return void ui.notifications?.warn(`Holocron: the species feat ${name} is not in the Feats compendium.`);
  const repeatable = (feat.system as { repeatable?: boolean }).repeatable === true && !choice;
  const owned = repeatable ? undefined : actor.items.find((i) => i.type === "feat" && i.name === name && ((i.system as { choice?: string }).choice ?? "") === choice);
  if (owned) {
    if (owned.getFlag("holocron", "slot")) await owned.unsetFlag("holocron", "slot");
    return;
  }
  await actor.createEmbeddedDocuments("Item", [foundry.utils.mergeObject(feat.toObject(), { system: { choice }, flags: { holocron: { fromSpecies: true } } }, { inplace: false })]);
}

/**
 * "A base class grants its starting feat ... at its level 1" (rulings.md, Classes): added from the Feats
 * compendium unless the character has it. `mark` records the class on the feat, so it goes when the class does.
 */
export async function grantStartingFeat(actor: Actor.Implementation, classId: string): Promise<void> {
  const sys = actor.items.get(classId)?.system as { category?: string; startingFeat?: string } | undefined;
  const name = sys?.category === "base" ? sys.startingFeat ?? "" : "";
  if (!name || actor.items.some((i) => i.type === "feat" && i.name === name)) return;
  const entry = game.packs?.get("holocron.feats")?.index.getName(name);
  const feat = entry ? await fromUuid(entry.uuid) as Item.Implementation | null : null;
  if (!feat) return void ui.notifications?.warn(`Holocron: the starting feat ${name} is not in the Feats compendium.`);
  await actor.createEmbeddedDocuments("Item", [foundry.utils.mergeObject(feat.toObject(), { flags: { holocron: { fromClass: classId } } }, { inplace: false }) as never]);
}

/** Takes off classes with no levels left, each with the feat it started with. */
export async function removeClasses(actor: Actor.Implementation, gone: string[]): Promise<void> {
  const feats = actor.items.filter((i) => gone.includes(i.getFlag("holocron", "fromClass") ?? "")).map((i) => i.id ?? "");
  if (gone.length) await actor.deleteEmbeddedDocuments("Item", [...gone, ...feats]);
}

/**
 * The level each copy of a Force power was taken at, for the copies that filled a level slot. Never
 * more than the copies left, so removing a copy drops the level taken last.
 */
export function powerLevels(power: Item.Implementation): number[] {
  const slot = power.getFlag("holocron", "slot");
  return slot ? [slot.level, ...(slot.more ?? [])].slice(0, (power.system as unknown as { copies: number }).copies) : [];
}

/**
 * What was taken at `level` or a later one: items that go whole, and Force powers that lose copies but are
 * known from before, with the levels they keep.
 */
export function picksFrom(actor: Actor.Implementation, level: number): { whole: Item.Implementation[]; copies: { power: Item.Implementation; left: number; levels: number[] }[] } {
  const whole: Item.Implementation[] = [], copies: { power: Item.Implementation; left: number; levels: number[] }[] = [];
  for (const item of actor.items.contents as Item.Implementation[]) {
    const slot = item.getFlag("holocron", "slot");
    if (!slot) continue;
    if (item.type !== "forcePower") {
      if (slot.level >= level) whole.push(item);
      continue;
    }
    const all = powerLevels(item), levels = all.filter((l) => l < level);
    const left = (item.system as unknown as { copies: number }).copies - (all.length - levels.length);
    if (left < 1) whole.push(item);
    else if (levels.length < all.length) copies.push({ power: item, left, levels });
  }
  return { whole, copies };
}

/** Takes off what was taken at `level` or later. */
export async function removePicks(actor: Actor.Implementation, level: number): Promise<void> {
  const { whole, copies } = picksFrom(actor, level);
  if (whole.length) await actor.deleteEmbeddedDocuments("Item", whole.map((i) => i.id ?? ""));
  for (const { power, left, levels: [first, ...more] } of copies) {
    const ready = Math.min((power.system as unknown as { ready: number }).ready, left);
    await power.update({ "system.copies": left, "system.ready": ready, ...(first !== undefined && { "flags.holocron.slot": { level: first, kind: "power", more } }) } as never);
    if (first === undefined) await power.unsetFlag("holocron", "slot");
  }
}

const startingFeats = (actor: Actor.Implementation) => new Set(actor.items.filter((i) => i.type === "class").map((i) => (i.system as { startingFeat?: string }).startingFeat));

/** A feat, talent or feature dropped on the sheet: it holds no level slot, and neither class nor species gave it. */
export function unplaced(actor: Actor.Implementation, { type, name, tree = "" }: { type: string; name: string; tree?: string }): Item.Implementation | undefined {
  if (!["feat", "talent", "feature"].includes(type)) return undefined;
  const same = actor.items.filter((i) => i.type === type && i.name === name && ((i.system as { tree?: string }).tree ?? "") === tree) as Item.Implementation[];
  const marked = same.some((i) => i.getFlag("holocron", "fromSpecies"));
  // A feat it had before the species gave the same one carries no mark.
  const given = type === "feat" && (startingFeats(actor).has(name) || (!marked && actor.items.some((i) => i.type === "species" && speciesFeats(i as Item.Implementation).some((f) => f.name === name))));
  return given ? undefined : same.find((i) => !i.getFlag("holocron", "slot") && !i.getFlag("holocron", "fromSpecies") && !i.getFlag("holocron", "fromClass"));
}

/**
 * Adds a compendium item to a character the way a drop does. A Force power the character knows gains
 * a ready copy (mockup 3: "adds a copy of a power already known"). A species replaces the
 * character's species: the new one is created first and the old one removed after, so a failure
 * leaves the character as it was. The new species' bonus feat comes with it and the old one's goes,
 * unless a class gives the same feat. Anything else is created as a new item. An item that fills a level
 * slot records it in its `slot` flag; a further copy of a power adds its level to the flag's `more`. A
 * copy already on the sheet with no slot takes the slot, and nothing is added.
 * A choice feat or talent asks its choice first (sheets/choice.ts); cancelled, or with nothing to
 * choose, nothing is added and this returns null. `system` sets fields of a new item.
 */
export async function addItem(actor: Actor.Implementation, source: Item.Implementation, slot?: { level: number; kind: SlotKind }, system: object = {}): Promise<Item.Implementation | null> {
  if (source.type === "forcePower") {
    const known = actor.items.find((i) => i.type === "forcePower" && i.name === source.name);
    if (known) {
      await inTurn(known, () => {
        const d = known.system as unknown as { copies: number; ready: number };
        const [first, ...more] = [...powerLevels(known), ...(slot ? [slot.level] : [])];
        return known.update({ "system.copies": d.copies + 1, "system.ready": d.ready + 1, ...(slot && { "flags.holocron.slot": { level: first, kind: "power", more } }) } as never);
      });
      return known as Item.Implementation;
    }
  }
  const dropped = slot && unplaced(actor, { type: source.type, name: source.name ?? "", tree: (source.system as { tree?: string }).tree ?? "" });
  if (dropped) {
    await dropped.setFlag("holocron", "slot", slot);
    return dropped;
  }
  let set: { system: object } = { system };
  if (choiceListOf(source)) {
    const picked = await askChoice(actor, source);
    if (!picked) return null;
    set = { system: { ...system, choice: picked.value } };
  }
  let feats = source.type === "species" ? speciesFeats(source) : [];
  if (feats.length > 1 && !(source.system as unknown as { bonusFeatAll: boolean }).bonusFeatAll) {
    const picked = await askOne(source.name ?? "", "Bonus feat", feats.map((f) => ({ value: f.name, label: f.name })));
    if (!picked) return null;
    feats = feats.filter((f) => f.name === picked.value);
  }
  const starting = startingFeats(actor);
  const old = source.type === "species" ? actor.items.filter((i) => i.type === "species" || (i.getFlag("holocron", "fromSpecies") === true && !starting.has(i.name))) : [];
  // An item dragged from another character carries that character's slot and species mark, which say nothing here.
  const bare = source.toObject();
  if (bare.flags.holocron) {
    delete bare.flags.holocron.slot;
    delete bare.flags.holocron.fromSpecies;
  }
  const focuses = source.type === "species" ? (bare.effects as unknown as FocusEffect[]).filter(focusOf) : [];
  if (focuses.length > 1) {
    const picked = await askOne(source.name ?? "", "Bonus feat", focuses.map((e) => ({ value: e.name, label: e.name })));
    if (!picked) return null;
    bare.effects = (bare.effects as unknown as FocusEffect[]).filter((e) => !focusOf(e) || e.name === picked.value) as never;
  }
  const data = foundry.utils.mergeObject(foundry.utils.mergeObject(bare, slot ? { flags: { holocron: { slot } } } : {}, { inplace: false }), set, { inplace: false });
  const [created] = await actor.createEmbeddedDocuments("Item", [data]);
  if (created && old.length) await actor.deleteEmbeddedDocuments("Item", old.map((i) => i.id ?? ""));
  if (created) for (const feat of feats) await grantSpeciesFeat(actor, feat);
  return (created as Item.Implementation | undefined) ?? null;
}
