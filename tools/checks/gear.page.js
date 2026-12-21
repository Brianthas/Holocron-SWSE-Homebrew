/* global game, foundry, Actor, Hooks, __PACK_DOCS__ */
// Converted weapons and armor on a character, read off the rendered sheet.
// pack-docs: weapons/lightsaber, weapons/blaster-pistol, weapons/vibroaxe, armor/power-armor, armor/battle-armor, armor/mesh-armor, equipment/comlink, equipment/tool-kit, equipment/computer-spike, feats/armor-proficiency, feats/weapon-proficiency, weapons/blaster-rifle, species/rakata
//
//   Gear Probe: Jedi 1, STR 10, DEX 14, CON 10.
//   Lightsaber (melee, the better of STR and DEX): Attack +3 (BAB 1 + DEX 2), Damage 3d8 + 2.
//   Blaster Pistol (ranged, DEX): Attack +3 (BAB 1 + DEX 2), Damage 3d6 + 2.
//   Vibroaxe (two-handed): Damage 3d10.
//   No armor worn: STR 10, Reflex 10 + 1 + DEX 2 = 13.
//   Power Armor worn: STR 12 (its +2 applies only while worn), Reflex 10 + 1 + 4 = 15, and the
//   two-handed Vibroaxe adds STR x 2: Damage 3d10 + 2; the one-handed Lightsaber keeps DEX, once.
//   Battle Armor worn instead: STR 10, Reflex 15. Mesh Armor worn instead: Reflex 16.
//
//   Proficiency Probe, on the character sheet: a Jedi (no Rifles, no Armor Proficiency), STR 10, DEX 14.
//   Blaster Rifle: BAB 1 + DEX 2 - 5 = -2; +3 with Weapon Proficiency (Rifles); +1 for a Rakata (-2).
//   Power Armor without the feat: STR 10 and Reflex 13 as if unworn, and -2 on five skills all the same.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const DOCS = __PACK_DOCS__;
const results = [];
// The detail is copied now: it can hold live document data that later steps change.
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
// The fixtures open the debug sheet, whose DOM these checks read (src/sheets/debug-sheet.ts).
const FLAG = { holocron: { gearFixture: true }, core: { sheetClass: "holocron.DebugSheet" } };

const old = game.actors.filter((a) => a.getFlag("holocron", "gearFixture")).map((a) => ({ id: a.id, name: a.name }));
if (old.length) await Actor.deleteDocuments(old.map((a) => a.id));
check("previous fixtures deleted", old.every((a) => !game.actors.get(a.id)), { deleted: old });

const withoutKey = (doc) => Object.fromEntries(Object.entries(doc).filter(([key]) => key !== "_key"));
const embed = (doc) => ({ ...withoutKey(doc), effects: doc.effects.map(withoutKey) });
const items = Object.entries(DOCS).filter(([path]) => /^(weapons|armor|equipment)\//.test(path) || path === "feats/armor-proficiency").map(([, doc]) => embed(doc));
const jedi = foundry.utils.randomID();
const actor = await Actor.create({
  name: "Gear Probe", type: "character", flags: FLAG,
  system: { abilities: { str: { base: 10 }, dex: { base: 14 }, con: { base: 10 } }, progression: [{ class: jedi }] },
  items: [{ name: "Human", type: "species", system: { size: "medium" } }, { _id: jedi, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30, weaponProficiencies: ["advancedMelee", "lightsabers", "pistols", "simple"] } }, ...items],
});
check("converted weapons, armor and equipment embed and validate", actor.items.filter((i) => ["weapon", "armor", "equipment", "feat"].includes(i.type)).length === items.length
  && actor._source.items.filter((i) => ["weapon", "armor", "equipment", "feat"].includes(i.type)).length === items.length, { embedded: actor.items.size });
const gear = (name) => actor.items.getName(name)?.system;
check("equipment: Comlink Light, Tool Kit Kit with a price, Computer Spike's variable price stays empty",
  gear("Comlink")?.slot === "light" && gear("Tool Kit")?.slot === "kit" && Number.isInteger(gear("Tool Kit")?.cost) && gear("Tool Kit").cost > 0
  && gear("Computer Spike")?.cost === null && actor._source.items.find((i) => i.name === "Computer Spike")?.system.cost === null,
  { comlink: gear("Comlink")?.slot, toolKit: [gear("Tool Kit")?.slot, gear("Tool Kit")?.cost], spike: gear("Computer Spike")?.cost });

const read = async () => {
  const sheet = actor.sheet;
  await sheet.render({ force: true });
  const el = sheet.element;
  const weapon = (name) => {
    const row = [...el.querySelectorAll(".debug-weapon")].find((w) => w.querySelector("span")?.textContent.trim() === name);
    return { attack: row?.querySelector('[data-action="attack"]')?.textContent.trim(), damage: row?.querySelector('[data-action="damage"]')?.textContent.trim() };
  };
  const shown = {
    str: [...el.querySelectorAll(".debug-table tr")].find((tr) => tr.children[0]?.textContent.trim() === "STR")?.children[1]?.textContent.trim(),
    reflex: el.querySelector('[data-defense="reflex"] .total')?.textContent.trim(),
    lightsaber: weapon("Lightsaber"), pistol: weapon("Blaster Pistol"), vibroaxe: weapon("Vibroaxe"),
  };
  await sheet.close();
  return shown;
};
const wear = async (name) => {
  const updates = actor.items.filter((i) => i.type === "armor").map((i) => ({ _id: i.id, "system.worn": i.name === name }));
  await actor.updateEmbeddedDocuments("Item", updates);
};

const none = await read();
check("weapons: Lightsaber +3 / 3d8 + 2 (DEX over STR), Blaster Pistol +3 / 3d6 + 2, Vibroaxe 3d10", none.lightsaber.attack === "Attack +3" && none.lightsaber.damage === "Damage 3d8 + 2"
  && none.pistol.attack === "Attack +3" && none.pistol.damage === "Damage 3d6 + 2" && none.vibroaxe.damage === "Damage 3d10", none);
check("no armor worn: STR 10, Reflex 13 (Power Armor's +2 STR suppressed)", none.str === "10" && none.reflex === "13", none);
await wear("Power Armor");
const power = await read();
check("Power Armor worn: STR 12, Reflex 15", power.str === "12" && power.reflex === "15", power);
check("two-handed Vibroaxe adds STR x 2 (3d10 + 2), one-handed Lightsaber DEX once (3d8 + 2)", power.vibroaxe.damage === "Damage 3d10 + 2" && power.lightsaber.damage === "Damage 3d8 + 2", power);
await wear("Battle Armor");
const battle = await read();
check("Battle Armor worn instead: STR back to 10, Reflex 15", battle.str === "10" && battle.reflex === "15", battle);
await wear("Mesh Armor");
const mesh = await read();
check("Mesh Armor worn instead: Reflex 16", mesh.reflex === "16", mesh);

// Proficiency, on the character sheet, with the armor put on by its Worn button.
const jediB = foundry.utils.randomID();
const probe = await Actor.create({
  name: "Proficiency Probe", type: "character", flags: { holocron: { gearFixture: true } },
  system: { abilities: { str: { base: 10 }, dex: { base: 14 }, con: { base: 10 } }, progression: [{ class: jediB }] },
  items: [{ name: "Human", type: "species", system: { size: "medium" } },
    { _id: jediB, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30, weaponProficiencies: ["advancedMelee", "lightsabers", "pistols", "simple"] } },
    ...["weapons/blaster-rifle", "weapons/blaster-pistol", "armor/power-armor", "armor/mesh-armor"].map((path) => embed(DOCS[path]))],
});
await probe.sheet.render({ force: true });
const row = (name) => {
  const el = [...probe.sheet.element.querySelectorAll('[data-tab="play"] .list-row')].find((r) => r.querySelector(".nm")?.textContent === name);
  const attack = el?.querySelector(".meta b");
  return { attack: attack?.textContent, tag: el?.querySelector(".unproficient")?.dataset.tooltip ?? null, terms: attack?.dataset.tooltipHtml.includes("Not proficient") };
};
const probeState = async () => {
  await probe.sheet.render();
  const root = probe.sheet.element;
  const skill = (key) => root.querySelector(`.skill[data-skill="${key}"] .total`)?.textContent;
  const suit = (name) => root.querySelector(`[data-list="armor"] [data-item-id="${probe.items.getName(name).id}"]`);
  return {
    rifle: row("Blaster Rifle"), pistol: row("Blaster Pistol"), unarmed: row("Unarmed"),
    str: probe.system.scores.str.value, reflex: root.querySelector('[data-defense="reflex"] .total')?.textContent,
    skills: Object.fromEntries(["acrobatics", "athletics", "endurance", "initiative", "stealth", "pilot", "perception"].map((k) => [k, Number(skill(k))])),
    armorTag: Boolean(suit("Power Armor")?.querySelector(".unproficient")),
  };
};
const pressWorn = async (name) => {
  const updated = new Promise((resolve) => Hooks.once("updateItem", resolve));
  probe.sheet.element.querySelector(`[data-action="toggleWorn"][data-item-id="${probe.items.getName(name).id}"]`).click();
  await updated;
};
const PENALIZED = ["acrobatics", "athletics", "endurance", "initiative", "stealth"];
const lowered = (from, to, by) => Object.keys(from).every((k) => to[k] === from[k] - (PENALIZED.includes(k) ? by : 0));
const p0 = await probeState();
check("a Jedi's Blaster Rifle: -2, its breakdown and tag say Not proficient (-5); the pistol and unarmed (+3) carry neither",
  p0.rifle.attack === "-2" && p0.rifle.terms && p0.rifle.tag?.includes("-5 to the attack") && p0.pistol.attack === "+3" && !p0.pistol.terms && p0.pistol.tag === null
  && p0.unarmed.attack === "+3" && !p0.unarmed.terms && p0.unarmed.tag === null, p0);
await pressWorn("Power Armor");
const p1 = await probeState();
check("Power Armor worn without Armor Proficiency: tagged, STR 10 and Reflex 13 unchanged, -2 on the five skills and no other",
  p1.armorTag && p1.str === 10 && p1.reflex === "13" && lowered(p0.skills, p1.skills, 2), { before: p0.skills, after: p1 });
await probe.createEmbeddedDocuments("Item", [embed(DOCS["feats/armor-proficiency"]), foundry.utils.mergeObject(embed(DOCS["feats/weapon-proficiency"]), { "system.choice": "rifles" })]);
const p2 = await probeState();
check("with Armor Proficiency: no tag, STR 12, Reflex 15, and the -2 stays (Athletics back up 1 from STR); Weapon Proficiency (Rifles): the rifle at +3, untagged",
  !p2.armorTag && p2.str === 12 && p2.reflex === "15" && p2.skills.athletics === p1.skills.athletics + 1 && ["acrobatics", "endurance", "initiative", "stealth", "pilot", "perception"].every((k) => p2.skills[k] === p1.skills[k])
  && p2.rifle.attack === "+3" && p2.rifle.tag === null, p2);
await pressWorn("Mesh Armor");
const p3 = await probeState();
check("Mesh Armor instead: Reflex 16 and no check penalty", p3.reflex === "16" && lowered(p0.skills, p3.skills, 0), p3);
await probe.deleteEmbeddedDocuments("Item", [probe.items.getName("Weapon Proficiency").id, probe.items.getName("Human").id]);
await probe.createEmbeddedDocuments("Item", [embed(DOCS["species/rakata"])]);
const p4 = await probeState();
check("a Rakata's Ancient Knowledge: the rifle at +1, its tag says -2", p4.rifle.attack === "+1" && p4.rifle.tag?.includes("-2 to the attack"), p4);
await probe.sheet.close();

return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
