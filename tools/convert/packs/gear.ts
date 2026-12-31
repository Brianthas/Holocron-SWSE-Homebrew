// Weapons and armor. The fork's 34 weapons and 4 armors are the house tables' items; each value is
// checked against the table cells read from the episode-vii snapshot (lib/rules-tables.ts), and the
// table wins where the two differ. The three gloves are unarmed gear ("+1 Die Unarmed"), not
// weapons: they convert to equipment (convertGloves).

import { WEAPON_GROUPS } from "../../../src/config/weapons.ts";
import { bonus, attachEffect, type ChangeOut } from "../lib/changes.ts";
import { cleanDescription, textNotIn } from "../lib/html.ts";
import { idFor, slugify } from "../lib/ids.ts";
import { checkKeys, itemDoc, readPack, type OutputDoc, type Report, type SourceDoc } from "../lib/pack.ts";
import { pictureFor } from "../lib/pictures.ts";
import { armorTable, houseLine, weaponTable } from "../lib/rules-tables.ts";

const GROUP_BY_HEADING = new Map(Object.entries(WEAPON_GROUPS).map(([key, label]) => [label.toUpperCase(), key]));
const SLOT_BY_SIZE: Record<string, string> = { "Light": "light", "2 Light": "twoLight", "Kit": "kit", "2 Kits": "twoKits" };
const DAMAGE_TYPES = ["Physical", "Energy", "Stun", "Ion", "Sonic", "Burn"];
const MELEE_GROUPS = new Set(["advancedMelee", "lightsabers"]);
/** Unarmed gear, held. */
const GLOVES = new Set(["Combat Gloves", "Power Gloves", "Shock Gloves"]);
/** episode-vii, Weapons: "Ranged weapons, including grenades, use DEX"; the fork rules them thrown as well (v1.4.0). */
const THROWN_BY_RULING = new Set(["Grenade"]);

/** Descriptions that replace the fork's, which point at its Attack dialog. */
const HOUSE_TEXT: Record<string, string> = {
  "Crystal Macuahuitl": "<p>Damage is 2d8 one-handed or 2d10 two-handed.</p>",
  "Staff": "<p>1d6/1d6 as a double weapon, or 1d8 wielded two-handed.</p>",
};

const changesOf = (doc: SourceDoc) => {
  const raw = doc.system["changes"];
  return (Array.isArray(raw) ? raw : Object.values((raw ?? {}) as object)) as { key: string; value: unknown }[];
};
/** The description, with the table's special properties added when the fork's text lacks them. */
const describe = (doc: SourceDoc, special: string, report: Report, pack: string) => {
  const cleaned = cleanDescription(String(doc.system["description"] ?? ""));
  report.sections(pack, doc, cleaned);
  const missing = special && special !== "-" && textNotIn(special, cleaned.html).length;
  if (missing) report.note("table text added to a description", `${doc.name}: ${special}`);
  return { html: missing ? `${cleaned.html}<p>${special}</p>` : cleaned.html, sourceBook: cleaned.sourceBook };
};

export function convertWeapons(report: Report): OutputDoc[] {
  const PACK = "weapon";
  const table = new Map(weaponTable().map((row) => [row.name, row]));
  const out: OutputDoc[] = [];
  const seen = new Set<string>();
  for (const doc of readPack(PACK)) {
    const row = table.get(doc.name);
    if (!row) { report.problem(PACK, doc, "not in the house weapon table"); continue; }
    seen.add(doc.name);
    if (GLOVES.has(doc.name)) continue; // equipment, from convertGloves
    const fail = (message: string) => report.problem(PACK, doc, message);
    // kitSlotCost and lightSlotCost repeat the table's size; size is the item's own size category.
    checkKeys(PACK, { ...doc, effects: [] }, {
      mapped: ["description", "changes", "subtype", "damageDie", "damageType", "kitSlotCost", "lightSlotCost", "size"],
      constant: { cost: "0", quantity: 1 },
    }, report);

    const group = GROUP_BY_HEADING.get(row.group);
    if (!group) { fail(`table group ${row.group}`); continue; }
    const slot = SLOT_BY_SIZE[row.size];
    if (!slot) { fail(`table size ${row.size}`); continue; }
    const forkSlots = Number(doc.system["kitSlotCost"] ?? 0) ? `${doc.system["kitSlotCost"]} kit` : `${doc.system["lightSlotCost"] ?? 1} light`;
    const tableSlots = { light: "1 light", twoLight: "2 light", kit: "1 kit", twoKits: "2 kit" }[slot];
    if (forkSlots !== tableSlots) report.note("slot from the table, where the fork differs", `${doc.name}: fork ${forkSlots}, table ${row.size}`);

    const forkDie = String(doc.system["damageDie"] ?? "");
    if (!`${row.damage} ${row.special}`.includes(forkDie)) fail(`damage ${forkDie} is not in the table's "${row.damage}" / "${row.special}"`);
    const named = DAMAGE_TYPES.filter((t) => row.damage.includes(t));
    const damageTypes = row.damage.includes("Varies")
      ? DAMAGE_TYPES.filter((t) => String(doc.system["damageType"] ?? "").includes(t))
      : named;
    if (!damageTypes.length) fail(`no damage type in "${row.damage}"`);
    const stunEffect = (doc.effects as { name: string }[]).some((e) => e.name === "Stun");
    if (stunEffect !== row.damage.includes("or Stun")) fail(`fork Stun setting ${stunEffect}, table "${row.damage}"`);

    const special = row.special;
    // "May be wielded one or two-handed", "2d8 (1 handed) or 2d10 (2 handed)", "1d6/1d6 or 1d8[2h]".
    const cells = `${row.damage} ${special}`;
    const twoHanded = /Requires two-hands/.test(special);
    const damageTwoHanded = /or (\d+d\d+)(?: \(2 handed\)|\[2h\])/.exec(cells)?.[1] ?? "";
    const hands = twoHanded ? "two" : damageTwoHanded || /May be wielded one or two-handed/.test(special) ? "either" : "one";
    // The fork's Staff carries its two-handed die; the first one the table lists is a single end's.
    const damage = forkDie === damageTwoHanded ? /\d+d\d+/.exec(cells)?.[0] ?? forkDie : forkDie;
    const forkGrip = String(changesOf(doc).find((c) => c.key === "grip")?.value ?? "");
    if (forkGrip === "two handed" && !twoHanded) report.note("two-handed from the table, where the fork differs", `${doc.name}: fork "two handed", table "${row.damage}" (double weapons use STR or DEX as two single-handed weapons)`);
    const thrown = /Can be thrown/.test(special) || THROWN_BY_RULING.has(doc.name);
    const reducesDual = /Reduces penalties for dual-wielding by 2, min 0/.test(special);
    for (const change of changesOf(doc)) {
      if (change.key === "grip") continue;
      if (change.key === "thrown") { if (!thrown) fail("fork thrown, table not"); continue; }
      if (change.key === "dualWieldPenaltyReduction") { if (!reducesDual) fail("fork reduces dual-wielding penalties, table not"); continue; }
      fail(`unmapped change ${change.key}`);
    }
    const halfOnMiss = /(^|\. )Half damage on a miss/.test(special);
    const area = /foot line/.test(special);
    // "3d6/3d6 Energy", "1d6/1d6 or 1d8[2h] Physical".
    const double = /\d+d\d+\/\d+d\d+/.test(row.damage);
    const burst = Number(/(\d+)[ -]square burst is at -5/.exec(special)?.[1] ?? 0);
    const halfAtFive = /May deal half damage on a miss at -5/.test(special);

    const subtype = String(doc.system["subtype"] ?? "");
    const category = MELEE_GROUPS.has(group) || subtype === "Simple Melee Weapons" ? "melee" : "ranged";
    const { html, sourceBook } = describe(doc, special, report, PACK);
    const text = HOUSE_TEXT[doc.name];
    if (text) report.note("house text", `${doc.name}: ${text}`);
    out.push(itemDoc(`${PACK}:${slugify(doc.name)}`, doc.name, "weapon", {
      description: text ?? html, category, group, damage, damageTwoHanded, damageTypes, hands, thrown, halfOnMiss, halfAtFive, burst, area, double, reducesDual, slot, carry: "carried",
    }, doc, { sourceBook }));
  }
  for (const name of table.keys()) if (!seen.has(name)) report.problems.push({ pack: PACK, name, message: "in the house weapon table but not in the fork" });
  return out;
}

/**
 * The three gloves, from the fork's weapon pack, as equipment: while worn they give unarmed
 * attacks one more die and the table's damage type ("+1 Die Unarmed Physical", Energy, Stun;
 * src/rules/unarmed.ts). Each is checked against its table row and the fork's two changes.
 */
export function convertGloves(report: Report): OutputDoc[] {
  const PACK = "weapon";
  const table = new Map(weaponTable().map((row) => [row.name, row]));
  const out: OutputDoc[] = [];
  for (const doc of readPack(PACK)) {
    if (!GLOVES.has(doc.name)) continue;
    const fail = (message: string) => report.problem(PACK, doc, message);
    const row = table.get(doc.name);
    const type = /^\+1 Die Unarmed (Physical|Energy|Stun)$/.exec(row?.damage ?? "")?.[1];
    if (!row || !type) { fail(`table damage "${row?.damage ?? "(no row)"}"`); continue; }
    if (row.size !== "Light") { fail(`table size ${row.size}`); continue; }
    checkKeys(PACK, { ...doc, effects: [] }, { mapped: ["description", "changes", "subtype", "lightSlotCost", "size"], constant: { cost: "0", quantity: 1 } }, report);
    const changes = changesOf(doc);
    const fork = { dice: changes.find((c) => c.key === "unarmedGearDamageDieCount")?.value, type: changes.find((c) => c.key === "unarmedDamageType")?.value };
    if (Number(fork.dice) !== 1 || fork.type !== type || changes.length !== 2) { fail(`fork changes ${JSON.stringify(changes)}, table "${row.damage}"`); continue; }
    const { html, sourceBook } = describe(doc, row.special, report, PACK);
    out.push(itemDoc(`${PACK}:${slugify(doc.name)}`, doc.name, "equipment", {
      description: html, quantity: 1, cost: 0, slot: "light", carry: "carried", integrated: false, unarmed: type, worn: false, switchedOff: false,
    }, doc, { sourceBook, category: "Unarmed Gear" }));
  }
  return out;
}

/**
 * General equipment. The fork gives a slot only to the items the house text lists as Light or Kit
 * (episode-vii, Equipment); the rest use no slot until the player picks one on the sheet, as the
 * fork's own sheet does ("cycles an item's Light/Kit slot category (none -> Light -> Kit -> none)").
 * The "Equipment" subtype holds the wiki's rule and article pages (hazards, books, categories,
 * Heirloom Item rules): all are dropped but Holocrons and Sith Artifacts (rulings.md, Content); the
 * droid accessories go to
 * droid systems.
 */
const EQUIPMENT_KEYS_DROPPED: Record<string, string> = {
  equipmentFortitudeDefenseBonus: "the suit's Fortitude bonus is in GEAR_BONUSES",
  int: "a datapad's processing value, not used",
  bacta: "bacta volume, text",
  credit: "a credit chip's balance, kept by the player",
  creditType: "a credit chip's balance, kept by the player",
  creditEntityType: "a credit chip's balance, kept by the player",
  cargoCapacity: "a lifting aid's multiplier, text",
  ammo: "power packs are not tracked (rulings.md, Equipment)",
};
const SUIT = "The suit also grants a +";
/**
 * The gear with a bonus that always counts while it is on the character (rulings.md, Equipment), each with
 * the words its description must hold. A bonus for one situation stays text. Core rulebook p. 137 (the
 * suits); Knights of the Old Republic p. 73 (the visors) and p. 74 (Neural Band).
 */
const GEAR_BONUSES: Record<string, { text: string; changes: ChangeOut[] }> = {
  "Flight Suit": { text: `${SUIT}1 Equipment bonus to your Fortitude Defense`, changes: [bonus("defense.fortitude", 1, "equipment")] },
  "Space Suit": { text: `${SUIT}2 Equipment bonus to your Fortitude Defense`, changes: [bonus("defense.fortitude", 2, "equipment")] },
  "Neural Band": { text: "+2 Equipment bonus to their Will Defense, but lowers the wearer's Damage Threshold by 2 points", changes: [bonus("defense.will", 2, "equipment"), bonus("dt", -2)] },
  "Computer Interface Visor": { text: "+2 Equipment bonus on Use Computer checks", changes: [bonus("skill.useComputer", 2, "equipment")] },
  "Mechanical Interface Visor": { text: "+2 Equipment bonus on all Mechanics checks", changes: [bonus("skill.mechanics", 2, "equipment")] },
  "Medical Interface Visor": { text: "+2 Equipment bonus on all Treat Injury checks", changes: [bonus("skill.treatInjury", 2, "equipment")] },
  "Camouflage Poncho": { text: "grants a +5 Equipment bonus to Stealth checks", changes: [bonus("skill.stealth", 5, "equipment")] },
  "Celegian Life-Support Chamber": { text: "+5 Equipment bonus to their Fortitude Defense", changes: [bonus("defense.fortitude", 5, "equipment")] },
};
/** Of the "Equipment"-subtype wiki pages, the two kept as equipment (rulings.md, Content). */
const KEPT_PAGES = new Set(["Holocrons", "Sith Artifacts"]);
/** Prices the fork writes as text because they depend on the variant. */
const VARIABLE_COSTS = new Set(["See Below", "100000 + bacta * 100"]);
/** Books the fork names wrongly. Electrobinoculars: core rulebook p. 136. */
const SOURCE_BOOKS: Record<string, string> = { Electrobinoculars: "Star Wars Saga Edition Core Rulebook" };
/** "Light objects include: ... Medical Stims" (episode-vii, Equipment), and First Aid takes "a Medical Kit or Healing Stim". */
const HEALING_STIM = "Healing Stimulant";

/** "Vocal Modulators cost 5000 ..." (episode-vii, Equipment). The page gives it no size. */
function vocalModulator(report: Report): OutputDoc {
  const line = houseLine("Vocal Modulators cost");
  const seed = "equipment:vocal-modulator", id = idFor(seed);
  report.note("house equipment", "Vocal Modulator: episode-vii, Equipment");
  return {
    _id: id, _key: `!items!${id}`, name: "Vocal Modulator", type: "equipment", img: pictureFor("equipment", "Vid-Vox Scrambler"), effects: [], folder: null, sort: 0,
    system: { description: `<p>${line}</p>`, quantity: 1, cost: Number(/cost (\d+)/.exec(line)?.[1]), slot: "none", carry: "carried", integrated: false, unarmed: "", worn: false, switchedOff: false },
    flags: { holocron: { sourceBook: "", category: "" } },
  };
}

export function convertEquipment(report: Report): OutputDoc[] {
  const PACK = "equipment";
  const out: OutputDoc[] = [];
  for (const doc of readPack(PACK)) {
    const subtype = String(doc.system["subtype"] ?? "");
    if (subtype === "Equipment" && !KEPT_PAGES.has(doc.name)) { report.exclude(PACK, doc, "a wiki page, not gear (rulings.md, Content: wiki pages in the equipment pack)"); continue; }
    if (subtype.startsWith("Droid Accessories")) { report.note("moved to droid systems", doc.name); continue; }
    const fail = (message: string) => report.problem(PACK, doc, message);
    // weight, availability, seeAlso and specialQualities are text the description repeats or the
    // wiki's navigation; size is the item's size category.
    checkKeys(PACK, doc, {
      mapped: ["description", "changes", "cost", "subtype", "source", "weight", "seeAlso", "lightSlotCost", "kitSlotCost", "size", "availability", "prerequisite", "specialQualities"],
      constant: { quantity: 1 },
    }, report);
    for (const change of changesOf(doc)) {
      const reason = EQUIPMENT_KEYS_DROPPED[change.key];
      if (reason) report.note(`dropped: ${reason}`, doc.name);
      else fail(`unmapped change ${change.key}`);
    }
    const rawCost = String(doc.system["cost"] ?? "");
    let cost: number | null = Number(rawCost.replace(/,/g, ""));
    if (VARIABLE_COSTS.has(rawCost)) { cost = null; report.note("price varies; the description gives it", `${doc.name}: "${rawCost}"`); }
    else if (!Number.isInteger(cost) || cost < 0) { fail(`cost ${JSON.stringify(rawCost)}`); continue; }
    const light = Number(doc.system["lightSlotCost"] ?? 0);
    const kit = Number(doc.system["kitSlotCost"] ?? 0);
    if ((light && kit) || light > 1 || kit > 1) { fail(`slots: light ${light}, kit ${kit}`); continue; }
    const slot = kit ? "kit" : light || doc.name === HEALING_STIM ? "light" : "none";
    const cleaned = cleanDescription(String(doc.system["description"] ?? ""));
    report.sections(PACK, doc, cleaned);
    const seed = `${PACK}:${slugify(doc.name)}`, gives = GEAR_BONUSES[doc.name];
    if (gives && !cleaned.html.replaceAll("&nbsp;", " ").includes(gives.text)) fail(`its description lacks "${gives.text}"`);
    out.push(itemDoc(seed, doc.name, "equipment", {
      description: cleaned.html, quantity: 1, cost, slot, carry: "carried", integrated: false, unarmed: "", worn: false, switchedOff: false,
    }, doc, { sourceBook: SOURCE_BOOKS[doc.name] ?? (String(doc.system["source"] ?? "") || cleaned.sourceBook), category: subtype }));
    if (gives) attachEffect(out[out.length - 1] as OutputDoc, seed, gives.changes);
  }
  for (const name of Object.keys(GEAR_BONUSES)) if (!out.some((d) => d.name === name)) report.problems.push({ pack: PACK, name, message: "in GEAR_BONUSES and not in the pack" });
  if (!out.some((d) => d.name === HEALING_STIM)) report.problems.push({ pack: PACK, name: HEALING_STIM, message: "not in the pack: the house rules make it a Light item" });
  out.push(vocalModulator(report));
  return out;
}

export function convertArmor(report: Report): OutputDoc[] {
  const PACK = "armor";
  const table = new Map(armorTable().map((row) => [row.name, row]));
  const out: OutputDoc[] = [];
  for (const doc of readPack(PACK)) {
    const row = table.get(doc.name);
    if (!row) { report.problem(PACK, doc, "not in the house armor table"); continue; }
    const fail = (message: string) => report.problem(PACK, doc, message);
    checkKeys(PACK, doc, {
      mapped: ["description", "changes", "armorDexterityOverride", "armorFlatCheckPenalty", "armorFlatSpeedPenalty", "damageReduction", "strengthBonus"],
      constant: { cost: "0", quantity: 1, subtype: "Armor" },
    }, report);
    for (const change of changesOf(doc)) if (!(change.key === "armorType" && change.value === "Armor")) fail(`unmapped change ${change.key}`);

    const reflex = row.dexterity === "STR instead of DEX" ? { ability: "str", flat: 0 } : { ability: "", flat: Number(row.dexterity) };
    const forkDex = doc.system["armorDexterityOverride"];
    if (String(forkDex) !== (reflex.ability || String(reflex.flat))) fail(`Reflex term: fork ${JSON.stringify(forkDex)}, table "${row.dexterity}"`);
    const dr = /Damage Reduction (\d+)\/(\S+)/.exec(row.special);
    const damageReduction = dr ? Number(dr[1]) : 0;
    const drBypass = dr && dr[2] !== "-" ? (dr[2] ?? "").toLowerCase() : "";
    if (Number(doc.system["damageReduction"] ?? 0) !== damageReduction) fail(`DR: fork ${String(doc.system["damageReduction"])}, table "${row.special}"`);
    // "All armors reduce your speed by 5 feet and have an Armor Check Penalty of 2", except Mesh's
    // "No Speed or Armor Check Penalties" (episode-vii, Armor).
    const noPenalties = /No Speed or Armor Check Penalties/.test(row.special);
    const speedPenalty = noPenalties ? 0 : 5;
    const armorCheckPenalty = noPenalties ? 0 : 2;
    if (Number(doc.system["armorFlatSpeedPenalty"] ?? 0) !== speedPenalty || Number(doc.system["armorFlatCheckPenalty"] ?? 0) !== armorCheckPenalty) {
      fail(`penalties: fork ${String(doc.system["armorFlatSpeedPenalty"])}/${String(doc.system["armorFlatCheckPenalty"])}, table ${speedPenalty}/${armorCheckPenalty}`);
    }
    const changes: ChangeOut[] = [];
    const strength = /\+(\d+) Strength Score/.exec(row.special);
    if (strength) changes.push(bonus("ability.str", Number(strength[1])));
    if (Number(doc.system["strengthBonus"] ?? 0) !== Number(strength?.[1] ?? 0)) fail(`strength: fork ${String(doc.system["strengthBonus"])}, table "${row.special}"`);
    report.note("Beskar upgrade not modelled (Mandalorians only, episode-vii, Armor)", `${doc.name}: ${row.beskar}`);

    const { html, sourceBook } = describe(doc, "", report, PACK);
    const seed = `${PACK}:${slugify(doc.name)}`;
    const item = itemDoc(seed, doc.name, "armor", { description: html, reflex, damageReduction, drBypass, speedPenalty, armorCheckPenalty, worn: false }, doc, { sourceBook });
    attachEffect(item, seed, changes);
    out.push(item);
  }
  return out;
}
