import { withoutAttackColumn } from "./config/classes.ts";
import { classAbilityTree } from "./config/talents.ts";
import { migrateHpStates } from "./effects/hp-state.ts";
import { printedTraits, type Trait } from "./rules/trait-text.ts";
import { grantSpeciesFeat, speciesFeats } from "./sheets/add-item.ts";
import { migrateTokens } from "./tokens.ts";

/**
 * World data migrations. Each entry runs once per world, in order, on the active GM's client at
 * ready. The world setting `migrationVersion` records the last one applied; a new world starts at
 * the latest version because it has no old data to fix.
 */

interface Migration {
  version: number;
  label: string;
  run: () => Promise<void>;
}

type Update = { _id: string | null; system?: object; img?: string };

/** Every actor holding items: the world's, then unlinked tokens' own, whose items are the only ones left once the actors they came from are done. */
const actorsWithCopies = () => [...game.actors ?? [], ...[...game.scenes ?? []].flatMap((scene) => scene.tokens.contents).filter((t) => !t.actorLink && t.actor).map((t) => t.actor)];

/** The world's items, then every actor's, each list read when its turn comes. */
function* itemCollections(): Generator<Item.Implementation[]> {
  yield [...game.items as unknown as Iterable<Item.Implementation>];
  for (const actor of actorsWithCopies()) yield [...actor?.items as unknown as Iterable<Item.Implementation>];
}

/** Applies `updates` to the world's items, then to every character's, unlinked tokens' own characters included. */
async function updateCopies(updates: (items: Iterable<Item.Implementation>) => Update[]): Promise<void> {
  await Item.updateDocuments(updates(game.items as unknown as Iterable<Item.Implementation>) as never);
  for (const actor of actorsWithCopies()) {
    const changes = updates(actor?.items as unknown as Iterable<Item.Implementation>);
    if (changes.length) await actor?.updateEmbeddedDocuments("Item", changes as never);
  }
}

/**
 * Migration 2: v0.0.1 had no weapon that could be held in one hand or two. Copies of the ones that can
 * be take their hands and dice from the Weapons compendium; one whose die was changed keeps it, held
 * either way.
 */
async function migrateWeaponHands(): Promise<void> {
  interface Fields { hands: string; damage: string; damageTwoHanded: string }
  const pack = game.packs?.get("holocron.weapons");
  const either = new Map((await pack?.getDocuments() ?? []).map((d) => [d.name, d.system as unknown as Fields] as const).filter(([, s]) => s.hands === "either"));
  await updateCopies((items) => [...items].flatMap((item) => {
    const old = item.system as unknown as Fields;
    const now = item.type === "weapon" && old.hands === "one" ? either.get(item.name) : undefined;
    if (!now) return [];
    // v0.0.1's Staff had its two-handed die, the other three their one-handed one.
    const stock = old.damage === now.damage || old.damage === now.damageTwoHanded;
    return [{ _id: item.id, system: { hands: now.hands, ...(stock ? { damage: now.damage, damageTwoHanded: now.damageTwoHanded } : {}) } }];
  }));
}

/** What finds an item's compendium entry: a talent's name can repeat across trees, so its tree counts. */
const key = (i: { name?: string | null; type?: string; system?: unknown }) => [i.type, (i.system as { tree?: string } | undefined)?.tree ?? "", i.name].join("|");

/**
 * Migration 3: v0.0.1 stored no action on a talent or feat. Copies take theirs from the compendium, by
 * name and tree; without it the Play tab would list none of them.
 */
async function migrateActions(): Promise<void> {
  interface Fields { action?: string }
  const actions = new Map<string, string>();
  for (const pack of ["holocron.talents", "holocron.feats"]) {
    for (const entry of await game.packs?.get(pack)?.getIndex({ fields: ["system.action", "system.tree"] } as never) ?? []) {
      const action = ((entry as { system?: Fields }).system ?? {}).action;
      if (action) actions.set(key(entry as never), action);
    }
  }
  await updateCopies((items) => [...items].flatMap((item) => {
    const action = ["talent", "feat"].includes(item.type) && !(item.system as unknown as Fields).action ? actions.get(key(item)) : undefined;
    return action ? [{ _id: item.id, system: { action } }] : [];
  }));
}

/** Migration 4: species copies take their language from the compendium, by name. */
async function migrateSpeciesLanguages(): Promise<void> {
  const index = await game.packs?.get("holocron.species")?.getIndex({ fields: ["system.language"] } as never) ?? [];
  const languages = new Map([...index].map((e) => [e.name, (e as { system?: { language?: string } }).system?.language ?? ""] as const));
  await updateCopies((items) => [...items].flatMap((item) => {
    const language = item.type === "species" && !(item.system as unknown as { language: string }).language ? languages.get(item.name) : undefined;
    return language ? [{ _id: item.id, system: { language } }] : [];
  }));
}

/** Migrations 6 to 10: copies still showing Foundry's placeholder take the compendium's picture. */
const migratePictures = (...packs: string[]) => async (): Promise<void> => {
  const placeholder = foundry.documents.BaseItem.DEFAULT_ICON;
  const pictures = new Map<string, string>();
  for (const pack of packs) {
    for (const e of (await game.packs?.get(pack)?.getIndex({ fields: ["system.tree"] } as never) ?? []) as Iterable<{ name: string; type?: string; img?: string }>) {
      if (e.img && e.img !== placeholder) pictures.set(key(e), e.img);
    }
  }
  await updateCopies((items) => [...items].flatMap((item) => {
    const img = item._source.img === placeholder ? pictures.get(key(item)) : undefined;
    return img ? [{ _id: item.id, img }] : [];
  }));
};

/**
 * Migration 10: the pictures of the last types; copies of Improved Levitate, stored as a Force Thrust technique, take their own power;
 * and species copies take the compendium's text for a trait stored without its number (Swim Speed, Fly Speed).
 */
async function migrateForceAndSpecies(): Promise<void> {
  await migratePictures("holocron.species", "holocron.force-techniques", "holocron.force-secrets", "holocron.force-regimens")();
  await updateCopies((items) => [...items].flatMap((item) =>
    item.type === "feature" && item.name === "Improved Levitate" && (item.system as unknown as { power: string }).power === "Force Thrust" ? [{ _id: item.id, system: { power: "Levitate" } }] : []));
  type Trait = { name: string; description: string };
  const index = await game.packs?.get("holocron.species")?.getIndex({ fields: ["system.traits"] } as never) ?? [];
  const texts = new Map([...index].flatMap((e) => ((e as { system?: { traits?: Trait[] } }).system?.traits ?? []).map((t) => [t.name, t.description] as const)));
  await updateCopies((items) => [...items].flatMap((item) => {
    const traits = item.type === "species" ? (item._source.system as unknown as { traits: Trait[] }).traits : [];
    if (!traits.some((t) => t.description.includes("#payload#"))) return [];
    return [{ _id: item.id, system: { traits: traits.map((t) => (t.description.includes("#payload#") ? { ...t, description: texts.get(t.name) ?? t.description } : t)) } }];
  }));
}

/** Migration 11: copies of the weapons that lower the two-weapon penalty take that from the compendium, by name. */
async function migrateReducesDual(): Promise<void> {
  const index = await game.packs?.get("holocron.weapons")?.getIndex({ fields: ["system.reducesDual"] } as never) ?? [];
  const names = new Set([...index].filter((e) => (e as { system?: { reducesDual?: boolean } }).system?.reducesDual === true).map((e) => e.name));
  await updateCopies((items) => [...items].flatMap((item) =>
    item.type === "weapon" && names.has(item.name) && !(item.system as unknown as { reducesDual: boolean }).reducesDual ? [{ _id: item.id, system: { reducesDual: true } }] : []));
}

/**
 * Migration 12: copies of the feats, talents, species and droid systems that let one ability or skill stand
 * in for another take that effect from the compendium. They had none, so each did nothing.
 */
async function migrateSwaps(): Promise<void> {
  type Effects = Iterable<{ toObject(): object; system: unknown }>;
  const isSwapEffect = (e: { system: unknown }) => ((e.system as { changes?: { key: string }[] }).changes ?? []).some((c) => c.key.startsWith("swap."));
  const swaps = new Map<string, object[]>();
  for (const pack of ["holocron.feats", "holocron.talents", "holocron.species", "holocron.droid-systems"]) {
    for (const doc of await game.packs?.get(pack)?.getDocuments() ?? []) {
      const effects = [...(doc as unknown as { effects: Effects }).effects].filter(isSwapEffect);
      if (effects.length) swaps.set(key(doc as never), effects.map((e) => e.toObject()));
    }
  }
  for (const items of itemCollections()) {
    for (const item of items) {
      const effects = swaps.get(key(item));
      if (effects && ![...(item.effects as unknown as Effects)].some(isSwapEffect)) await item.createEmbeddedDocuments("ActiveEffect", effects as never);
    }
  }
}

/**
 * Migration 13: species copies take from the compendium what their bonus feats give: the skill or Skill Focus
 * effect, the feat to add, and the text of a trait stored with none or with the text of a free pick. A
 * character of the species gets the feat unless it has one by that name; a species with a pick (Tof) is left
 * to the player, who drops it again.
 */
async function migrateSpeciesFeats(): Promise<void> {
  type Trait = { name: string; description: string };
  type Effect = { name: string; toObject(): object; system: unknown };
  const isSkill = (e: Effect) => ((e.system as { changes?: { key: string }[] }).changes ?? []).some((c) => c.key === "skill.focus" || c.key === "skill.trained");
  const species = new Map((await game.packs?.get("holocron.species")?.getDocuments() ?? []).map((d) => [d.name, d as unknown as Item.Implementation] as const));
  await updateCopies((items) => [...items].flatMap((item) => {
    const now = item.type === "species" ? species.get(item.name) : undefined;
    if (!now) return [];
    const old = (item._source.system as unknown as { traits: Trait[] }).traits;
    const printed = (now.system as unknown as { traits: Trait[] }).traits;
    // The compendium keeps the order, and Ebruchi's trait has a new name, so traits pair by place.
    const traits = old.length === printed.length ? old.map((t, i) => (!t.description || t.name.startsWith("Bonus Feat (") ? { ...(printed[i] ?? t) } : t)) : old;
    return [{ _id: item.id, system: { traits, bonusFeat: speciesFeats(now).map((f) => ({ ...f })) } }];
  }));
  for (const items of itemCollections()) {
    for (const item of items) {
      if (item.type !== "species") continue;
      const has = new Set([...(item.effects as unknown as Iterable<Effect>)].map((e) => e.name));
      const effects = [...(species.get(item.name)?.effects ?? []) as unknown as Iterable<Effect>].filter((e) => isSkill(e) && !has.has(e.name));
      if (effects.length) await item.createEmbeddedDocuments("ActiveEffect", effects.map((e) => e.toObject()) as never);
      const actor = item.actor as Actor.Implementation | null;
      const [feat, ...more] = speciesFeats(item);
      if (actor && feat && !more.length && !actor.items.some((i) => i.type === "feat" && i.name === feat.name)) await grantSpeciesFeat(actor, feat);
    }
  }
}

/** Migration 14: copies of the weapons with a burst, or with half damage on a miss for a -5, take that from the compendium, by name. */
async function migrateBursts(): Promise<void> {
  interface Fields { burst: number; halfAtFive: boolean }
  const index = await game.packs?.get("holocron.weapons")?.getIndex({ fields: ["system.burst", "system.halfAtFive"] } as never) ?? [];
  const now = new Map([...index].map((e) => [e.name, (e as unknown as { system: Fields }).system] as const).filter(([, s]) => s.burst > 0 || s.halfAtFive));
  await updateCopies((items) => [...items].flatMap((item) => {
    const s = item.type === "weapon" ? now.get(item.name) : undefined;
    return s ? [{ _id: item.id, system: { burst: s.burst, halfAtFive: s.halfAtFive } }] : [];
  }));
}

/**
 * Migration 15: copies of the classes with abilities (config/talents.ts) gain those as a talent tree, and copies of
 * the droid systems and the Healing Stimulant take their size from the compendium, by name.
 */
async function migrateAbilitiesAndSlots(): Promise<void> {
  const fields = async (pack: string, field: string) => new Map([...(await game.packs?.get(pack)?.getIndex({ fields: [`system.${field}`] } as never) ?? [])]
    .map((e) => [e.name, (e as unknown as { system: Record<string, unknown> }).system[field]] as const));
  const sizes = await fields("holocron.droid-systems", "slot"), gear = await fields("holocron.equipment", "slot");
  await updateCopies((items) => [...items].flatMap((item): Update[] => {
    const name = item.name, tree = item.type === "class" ? classAbilityTree(name) : null;
    const trees = tree ? (item.system as unknown as { talentTrees: string[] }).talentTrees : [];
    if (tree && !trees.includes(tree)) return [{ _id: item.id, system: { talentTrees: [...trees, tree].sort() } }];
    if (item.type === "droidSystem" && sizes.has(name)) return [{ _id: item.id, system: { slot: sizes.get(name) } }];
    return item.type === "equipment" && name === "Healing Stimulant" && gear.has(name) ? [{ _id: item.id, system: { slot: gear.get(name) } }] : [];
  }));
}

/**
 * Migration 17: copies of the classes take the compendium's text while theirs is the printed one, with the passages the
 * house rules replace; and copies of the classes and of Hunter's Target gain the bonuses they lacked.
 */
async function migrateClassFeatures(): Promise<void> {
  const targets = await game.packs?.get("holocron.talents")?.getDocuments({ name__in: ["Hunter's Target"] } as never) ?? [];
  const now = new Map([...await game.packs?.get("holocron.classes")?.getDocuments() ?? [], ...targets].map((d) => [key(d as never), d as unknown as Item.Implementation] as const));
  const description = (item: Item.Implementation) => (item.system as unknown as { description: string }).description;
  await updateCopies((items) => [...items].flatMap((item) => {
    const from = item.type === "class" ? now.get(key(item)) : undefined;
    return from && description(item).includes("<b>Defense Bonuses</b>") ? [{ _id: item.id, system: { description: description(from) } }] : [];
  }));
  await addEffects(now);
}

/** Copies of these items gain the effects they lack, by name. */
async function addEffects(now: ReadonlyMap<string, Item.Implementation>): Promise<void> {
  type Effect = { name: string; toObject(): object };
  const effectsOf = (item: unknown) => [...(item as { effects: Iterable<Effect> }).effects];
  for (const items of itemCollections()) {
    for (const item of items) {
      const from = now.get(key(item)), has = new Set(effectsOf(item).map((e) => e.name));
      const missing = from ? effectsOf(from).filter((e) => !has.has(e.name)) : [];
      if (missing.length) await item.createEmbeddedDocuments("ActiveEffect", missing.map((e) => e.toObject()) as never);
    }
  }
}

/**
 * Migration 18: copies of Force Grip read 12 squares again, copies of three talents gain their Class Level bonus,
 * copies of the classes lose their Class Skills section and attack column (the rest of a class's text stays, notes included),
 * copies of the Burrower Drive lose their attack's Condition Track cost, copies of Attune Armor their maximum Dexterity bonus, and copies of the species take the book's traits
 * (migrateTraits).
 */
async function migrateErrata(): Promise<void> {
  const [was, now] = ["One target within 6 squares and within Line of Sight.", "One target within 12 squares and within Line of Sight."];
  await updateCopies((items) => [...items].flatMap((item) => {
    if (item.type !== "forcePower" || item.name !== "Force Grip") return [];
    const { target, description } = item.system as unknown as { target: string; description: string };
    return [{ _id: item.id, system: { target: target.replace(was, now), description: description.replace(was, now) } }];
  }));
  await updateCopies((items) => [...items].flatMap((item) => {
    const { description = "" } = item.system as unknown as { description?: string };
    const cut = item.type === "droidSystem" && item.name === "Burrower Drive" ? description.replace(/ However, each successful attack moves the Droid -1 step on the Condition Track[^<]*/, "")
      : item.type === "talent" && item.name === "Attune Armor" ? description.replace("In addition, the maximum Dexterity bonus of the attuned armor permanently improves by +1.", "In addition, treat the Strength or Dexterity it uses for your Reflex Defense as 2 higher.")
      : description;
    return cut === description ? [] : [{ _id: item.id, system: { description: cut } }];
  }));
  await updateCopies((items) => [...items].flatMap((item) => {
    if (item.type !== "class") return [];
    const { description } = item.system as unknown as { description: string };
    const cut = withoutAttackColumn(description.replace(/<h4><b>Class Skills ?<[/]b><[/]h4>[\s\S]*?(?=<h[34]>)/, ""));
    return cut === description ? [] : [{ _id: item.id, system: { description: cut } }];
  }));
  await migrateTraits();
  const talents = await game.packs?.get("holocron.talents")?.getDocuments({ name__in: ["Sniping Assassin", "Psychic Citadel", "Strong-Willed"] } as never) ?? [];
  await addEffects(new Map(talents.map((d) => [key(d as never), d as unknown as Item.Implementation] as const)));
}

/**
 * Copies of the species take the traits migration 18 changed, by name, and the effects of those traits. Vultan's Skill
 * Focus is the player's pick, so a copy gains its text and no effect: the species is dropped on the sheet again to pick.
 */
async function migrateTraits(): Promise<void> {
  type Effect = { id: string | null; name: string; toObject(): { system: { changes: object[] } } };
  const effectsOf = (item: unknown) => [...(item as { effects: Iterable<Effect> }).effects];
  const traitsOf = (item: unknown) => (item as { _source: { system: { traits: Trait[] } } })._source.system.traits;
  const species = new Map((await game.packs?.get("holocron.species")?.getDocuments() ?? []).map((d) => [d.name, d as unknown as Item.Implementation] as const));
  for (const items of itemCollections()) {
    for (const item of items) {
      const from = item.type === "species" ? species.get(item.name) : undefined;
      if (!from) continue;
      const { traits, changed, dropped } = printedTraits(item.name, traitsOf(item), traitsOf(from));
      if (!changed.length && !dropped.length) continue;
      await item.update({ system: { traits } } as never);
      const gone = effectsOf(item).filter((e) => dropped.includes(e.name)).map((e) => e.id);
      if (gone.length) await item.deleteEmbeddedDocuments("ActiveEffect", gone as never);
      if (item.name === "Vultan") continue;
      // An effect is named for its trait, or for the feat its trait gives: "Conditional Bonus Feat (Skill Focus (Mechanics))".
      const now = effectsOf(from).filter((e) => changed.some((name) => name === e.name || name.endsWith(` Feat (${e.name})`)));
      const has = new Map(effectsOf(item).map((e) => [e.name, e.id] as const));
      const kept = now.filter((e) => has.has(e.name)), missing = now.filter((e) => !has.has(e.name));
      if (kept.length) await item.updateEmbeddedDocuments("ActiveEffect", kept.map((e) => ({ _id: has.get(e.name), system: { changes: e.toObject().system.changes } })) as never);
      if (missing.length) await item.createEmbeddedDocuments("ActiveEffect", missing.map((e) => e.toObject()) as never);
    }
  }
}

/** Append only. Never renumber or remove an entry that has shipped. */
const MIGRATIONS: Migration[] = [
  { version: 1, label: "token bars and sizes", run: migrateTokens },
  { version: 2, label: "weapons held in one hand or two", run: migrateWeaponHands },
  { version: 3, label: "actions of talents and feats", run: migrateActions },
  { version: 4, label: "languages of species", run: migrateSpeciesLanguages },
  { version: 5, label: "statuses at 0 hit points and below", run: migrateHpStates },
  { version: 6, label: "pictures of weapons and armor", run: migratePictures("holocron.weapons", "holocron.armor") },
  { version: 7, label: "pictures of Force powers", run: migratePictures("holocron.force-powers") },
  { version: 8, label: "pictures of feats and talents", run: migratePictures("holocron.feats", "holocron.talents") },
  { version: 9, label: "pictures of classes, equipment and droid systems", run: migratePictures("holocron.classes", "holocron.equipment", "holocron.droid-systems") },
  { version: 10, label: "pictures of species, Force techniques, secrets and regimens", run: migrateForceAndSpecies },
  { version: 11, label: "weapons that lower the two-weapon penalty", run: migrateReducesDual },
  { version: 12, label: "abilities and skills that stand in for others", run: migrateSwaps },
  { version: 13, label: "bonus feats of species", run: migrateSpeciesFeats },
  { version: 14, label: "bursts of weapons", run: migrateBursts },
  { version: 15, label: "class abilities and droid system sizes", run: migrateAbilitiesAndSlots },
  { version: 16, label: "NPCs without a heroic class dead below 0 hit points", run: migrateHpStates },
  { version: 17, label: "bonuses of class features", run: migrateClassFeatures },
  { version: 18, label: "Force Grip's range, three talents' Class Level, printed class text and species traits", run: migrateErrata },
];

export const LATEST_MIGRATION = MIGRATIONS.at(-1)?.version ?? 0;

const SETTING = "migrationVersion";

export function registerMigrations(): void {
  game.settings.register("holocron", SETTING, {
    scope: "world",
    config: false,
    type: Number,
    default: -1,
  });
  Hooks.once("ready", runMigrations);
}

async function runMigrations(): Promise<void> {
  if (!game.users.activeGM?.isSelf) return;
  const current = game.settings.get("holocron", SETTING) as number;
  // -1 is the unset default: a world created on this system has nothing to migrate.
  if (current === -1) {
    await game.settings.set("holocron", SETTING, LATEST_MIGRATION);
    return;
  }
  for (const migration of MIGRATIONS) {
    if (migration.version <= current) continue;
    console.log(`holocron | migration ${migration.version}: ${migration.label}`);
    await migration.run();
    await game.settings.set("holocron", SETTING, migration.version);
  }
}
