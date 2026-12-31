// Beasts, as NPC actors. The numbers come from the printed stat blocks, kept in beast-blocks.json with
// the book and page of each; the fork's beasts pack gives only the id each one came from, for the 98 it has. Feats, talents
// and Force powers are copies of the ones in this system's own packs, so this runs after the errata.
//
// The report has a line for each beast with its hit points and Reflex as printed and as they are here, and
// lists the ones whose printed number is not what the core rulebook's own beast rules give.

import { readFileSync } from "node:fs";
import type { AbilityKey } from "../../../src/config/abilities.ts";
import { REFLEX_SIZE_MODIFIER, TOKEN_SQUARES, type SizeKey } from "../../../src/config/sizes.ts";
import type { SkillKey } from "../../../src/config/skills.ts";
import { abilityMod } from "../../../src/rules/abilities.ts";
import { averageRolls, damageEntry, NATURAL_WEAPONS, naturalDice, npcFirstHp, npcHitDie, npcLevelBonus } from "../../../src/rules/npc.ts";
import { attachEffect, bonus } from "../lib/changes.ts";
import { idFor, slugify } from "../lib/ids.ts";
import { heldItem, readPack, type ActorDoc, type OutputDoc, type Report } from "../lib/pack.ts";
import { BEAST_PICTURE } from "../lib/pictures.ts";

const PACK = "beasts";

/** `dice`: printed dice that are not the ones its size gives. `damage`: the whole roll as printed, for a spray that adds no ability. */
interface Weapon {
  name: string; natural: string; count?: number; dice?: string; damage?: string; type?: string; category?: "ranged"; hands?: "two";
  attackAbility?: AbilityKey; damageAbility?: AbilityKey; area?: true; note?: string;
}
export interface Beast {
  name: string; fork?: string; book: string; page: number | null; cl: string; size: SizeKey; level: number;
  /** A pack or swarm of another beast here (Threats of the Galaxy, page 130). */
  packOf?: string; group?: "Pack" | "Swarm";
  abilities: Record<AbilityKey, number>; speed: string; space: string; reach: string; trained: SkillKey[];
  feats: { name: string; choice?: string }[]; talents?: string[]; powers?: { name: string; copies: number }[];
  dr?: number; drAll?: boolean; weapons: Weapon[];
  /** Without text, one of the shared traits. */
  traits: { name: string; text?: string[] }[];
  note?: string; printed?: { reflex: number; hp: number };
}
export const BLOCKS = JSON.parse(readFileSync(new URL("../beast-blocks.json", import.meta.url), "utf8")) as { traits: Record<string, string>; beasts: Beast[] };

/** tokens.ts, npcToken: an import does not add these to a document that already has a token. */
const TOKEN = { actorLink: false, appendNumber: true, disposition: -1, displayName: 40, displayBars: 40 };

const GROUP_TEXT = "<p>Three or more creatures that move and fight as one. It has twice the hit points of one of them, and its Damage Threshold is 10 higher. "
  + "Its melee attacks are area attacks on every square within reach, except an adjacent allied pack or swarm, and its ranged attacks have a 1-square splash. "
  + "Area attacks deal 2 more dice of damage to it.</p>";

const has = (b: Beast, feat: string) => b.feats.some((f) => f.name === feat);
const paragraphs = (lines: string[]) => lines.map((l) => `<p>${l.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</p>`).join("");

/** "Do not increase intelligence for Beasts. They have a 1 or 2" (episode-vii): fourteen printed blocks give 3 to 6. */
const MAX_INT = 2;

/** Hit points by the house rules (rulings.md, NPCs); a pack or swarm has twice its base creature's. */
export function beastHp(b: Beast): number {
  if (b.packOf) return 2 * beastHp(baseOf(b));
  const rolls = averageRolls(Array<number>(b.level - 1).fill(npcHitDie("beast", b.size)));
  return npcFirstHp("beast") + rolls.reduce((sum, n) => sum + n, 0) + abilityMod(b.abilities.con) * b.level + (has(b, "Toughness") ? 5 + b.level : 0);
}
const baseOf = (b: Beast): Beast => {
  const base = BLOCKS.beasts.find((other) => other.name === b.packOf);
  if (!base) throw new Error(`${b.name}: no beast ${b.packOf}`);
  return base;
};
/** Hit points by the core rulebook, page 274: a d8 a level at its average, and Toughness at 1 a level. */
function coreHp(b: Beast): number {
  if (b.packOf) return 2 * coreHp(baseOf(b));
  return Math.max(1, Math.floor(b.level * 4.5) + abilityMod(b.abilities.con) * b.level + (has(b, "Toughness") ? b.level : 0));
}
/** Reflex with no level in it, which is a core beast's before its natural armor. */
const bareReflex = (b: Beast): number => 10 + abilityMod(b.abilities.dex) + REFLEX_SIZE_MODIFIER[b.size] + (has(b, "Improved Defenses") ? 1 : 0);
export const beastReflex = (b: Beast): number => bareReflex(b) + npcLevelBonus(b.level);

function compare(b: Beast, report: Report): void {
  if (!b.printed) return;
  const { hp, reflex } = b.printed, core = coreHp(b), armor = reflex - bareReflex(b);
  report.note("beasts: printed, and here", `${b.name}: hit points ${hp}, ${beastHp(b)}; Reflex ${reflex}, ${beastReflex(b)}; natural armor in the printed Reflex ${armor}`);
  if (Math.abs(hp - core) > 1) report.note("beasts: printed hit points that the core rules do not give", `${b.name}: printed ${hp}, core rules ${core}, here ${beastHp(b)}`);
  if (armor < 0 || armor > b.level) report.note("beasts: printed Reflex that the core rules do not give", `${b.name}: ${armor} above its Dexterity and size, where natural armor is 0 to ${b.level}`);
  for (const w of b.weapons) {
    const table = naturalDice(w.natural, b.size);
    if (table && w.dice) report.note("beasts: natural weapon dice kept as printed", `${b.name} (${b.size}): ${w.name} ${w.dice}, its size gives ${table}`);
  }
}

function weaponSystem(b: Beast, w: Weapon): Record<string, unknown> {
  const table = naturalDice(w.natural, b.size), own = table !== null && w.dice !== undefined;
  return {
    description: w.note ? paragraphs([w.note]) : "", category: w.category ?? "melee", group: "simple", damage: w.dice ?? table ?? "1",
    damageTypes: [w.type ?? NATURAL_WEAPONS[w.natural as keyof typeof NATURAL_WEAPONS].type],
    hands: w.hands ?? "one", grip: w.hands ?? "one", attackAbility: w.attackAbility ?? "", damageAbility: w.damageAbility ?? "", area: w.area ?? false,
    natural: own ? "other" : w.natural, count: w.count ?? 1, carry: "hands",
  };
}

/** The converted beasts. `packs` are the finished packs their feats, talents and powers are copied from. */
export function convertBeasts(packs: ReadonlyMap<string, OutputDoc[]>, report: Report): ActorDoc[] {
  const fork = new Map(readPack(PACK).map((doc) => [doc._id, doc]));
  const out: ActorDoc[] = [];
  for (const b of BLOCKS.beasts) {
    const fail = (message: string) => report.problems.push({ pack: PACK, name: b.name, message });
    if (b.fork && !fork.delete(b.fork)) { fail(`no fork beast ${b.fork}`); continue; }
    const id = idFor(`${PACK}:${slugify(b.name)}`);
    const items: OutputDoc[] = [], typedDamage: Record<string, string> = {}, seen = new Map<string, number>();
    const add = (item: Parameters<typeof heldItem>[1], system: Record<string, unknown> = {}): OutputDoc => {
      const key = `${item.type}:${item.name}`, nth = (seen.get(key) ?? 0) + 1;
      seen.set(key, nth);
      const copy = heldItem(id, item, system, nth);
      items.push(copy);
      return copy;
    };
    const copyOf = (pack: string, name: string, system: Record<string, unknown> = {}) => {
      const original = packs.get(pack)?.find((d) => d.name === name);
      if (original) add(original, system);
      else fail(`${name} is not in ${pack}`);
    };
    const own = (name: string, type: string, system: Record<string, unknown>) => add({ name, type, img: BEAST_PICTURE, system, effects: [], flags: { holocron: {} } });
    const quality = (name: string, description: string) => own(name, "feature", { description, category: "beastQuality", power: "", repeatable: false });

    for (const w of b.weapons) {
      const weapon = own(w.name, "weapon", weaponSystem(b, w));
      if (!w.damage) continue;
      const damage = damageEntry(w.damage);
      if (damage) typedDamage[weapon._id] = damage;
      else fail(`${w.name}: "${w.damage}" is not damage`);
    }
    for (const t of b.traits) {
      const shared = BLOCKS.traits[t.name];
      if (!t.text && !shared) fail(`${t.name} has no text`);
      quality(t.name, paragraphs(t.text ?? [shared ?? ""]));
    }
    if (b.group) {
      const group = quality(`${b.group} Traits`, GROUP_TEXT), [change] = [bonus("dt", 10)];
      attachEffect(group, `${id}:${group.name}`, [change]);
      group.effects = (group.effects as { _id: string }[]).map((e) => ({ ...e, _key: `!actors.items.effects!${id}.${group._id}.${e._id}` }));
    }
    for (const f of b.feats) copyOf("feats", f.name, f.choice ? { choice: f.choice } : {});
    for (const name of b.talents ?? []) copyOf("talents", name);
    for (const { name, copies } of b.powers ?? []) copyOf("force-powers", name, { copies, ready: copies });

    const squares = TOKEN_SQUARES[b.size], hp = beastHp(b);
    out.push({
      _id: id, _key: `!actors!${id}`, name: b.name, type: "npc", img: BEAST_PICTURE,
      system: {
        abilities: Object.fromEntries(Object.entries({ ...b.abilities, int: Math.min(b.abilities.int, MAX_INT) }).map(([key, base]) => [key, { base }])),
        skills: Object.fromEntries(b.trained.map((key) => [key, { trained: true }])),
        hp: { value: hp, temp: 0 },
        details: { biography: paragraphs([`${b.book}${b.page ? `, page ${b.page}` : ""}. Fighting space ${b.space}, reach ${b.reach}.`, ...(b.note ? [b.note] : [])]) },
        npc: {
          kind: "beast", level: b.level, size: b.size, cl: b.cl, speed: b.speed, drAll: b.drAll ?? false,
          typed: { ...(b.dr ? { dr: b.dr } : {}), ...(b.packOf ? { hp } : {}) }, typedDamage,
        },
      },
      items, effects: [], prototypeToken: { name: b.name, ...TOKEN, width: squares, height: squares, depth: squares, texture: { src: BEAST_PICTURE } },
      folder: null, sort: 0, flags: { holocron: { ...(b.fork ? { sourceId: b.fork } : {}), sourceBook: b.book } },
    });
    compare(b, report);
  }
  for (const doc of fork.values()) report.exclude(PACK, doc, "Homebrew Content on the wiki, in no book (rulings.md, Content)");
  return out;
}
