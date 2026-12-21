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

/**
 * Migration 2: v0.0.1 had no weapon that could be held in one hand or two. Copies of the ones that can
 * be take their hands and dice from the Weapons compendium; one whose die was changed keeps it, held
 * either way.
 */
async function migrateWeaponHands(): Promise<void> {
  interface Fields { hands: string; damage: string; damageTwoHanded: string }
  const pack = game.packs?.get("holocron.weapons");
  const either = new Map((await pack?.getDocuments() ?? []).map((d) => [d.name, d.system as unknown as Fields] as const).filter(([, s]) => s.hands === "either"));
  const updates = (items: Iterable<Item.Implementation>) => [...items].flatMap((item) => {
    const old = item.system as unknown as Fields;
    const now = item.type === "weapon" && old.hands === "one" ? either.get(item.name) : undefined;
    if (!now) return [];
    // v0.0.1's Staff had its two-handed die, the other three their one-handed one.
    const stock = old.damage === now.damage || old.damage === now.damageTwoHanded;
    return [{ _id: item.id, system: { hands: now.hands, ...(stock ? { damage: now.damage, damageTwoHanded: now.damageTwoHanded } : {}) } }];
  });
  await Item.updateDocuments(updates(game.items as unknown as Iterable<Item.Implementation>) as never);
  // Actors before the unlinked tokens made from them, whose own items are then the only ones left.
  const unlinked = [...game.scenes ?? []].flatMap((scene) => scene.tokens.contents).filter((t) => !t.actorLink && t.actor).map((t) => t.actor);
  for (const actor of [...game.actors ?? [], ...unlinked]) {
    const changes = updates(actor?.items as unknown as Iterable<Item.Implementation>);
    if (changes.length) await actor?.updateEmbeddedDocuments("Item", changes as never);
  }
}

/** Append only. Never renumber or remove an entry that has shipped. */
const MIGRATIONS: Migration[] = [
  { version: 1, label: "token bars and sizes", run: migrateTokens },
  { version: 2, label: "weapons held in one hand or two", run: migrateWeaponHands },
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
