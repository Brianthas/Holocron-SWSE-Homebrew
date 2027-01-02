/* global game, foundry, Actor, MessageChannel, __PACK_DOCS__ */
// Converted species on characters, read off the rendered sheet. The species are the converter's own
// files in packs/_source.
// pack-docs: species/human, species/jawa, species/hutt, species/killik, species/bothan, species/balosar, species/amani, species/taung, species/2nd-degree-droid
//
//   Every probe: Jedi 1, all abilities 10, no +2 choice, no Defense points. Size sets STR and DEX
//   (episode-vii, Species) and Reflex (Reflex = 10 + level 1 + DEX mod + size modifier):
//   Human (Medium): STR 10, DEX 10, Reflex 11.
//   Jawa (Small): STR 8, DEX 12, Reflex 10 + 1 + 1 + 1 = 13.
//   Hutt (Large): its own scores and speed (rulings.md, Content): STR 12, CON 12, INT 12, DEX 4,
//   Reflex 10 + 1 - 3 - 1 = 7, 10 ft. Force Resistance (+5 Will against any
//   use of Use the Force) is conditional: Will stays 11 and the tooltip lists it.
//   Killik with no size chosen: the sheet reports the missing choice.
//   Killik, Large chosen: STR 12, DEX 8, and Natural Armor (+1): Reflex 10. Killik, Small chosen: as Jawa,
//   plus Natural Armor: Reflex 14 (rulings.md, Content: Killik size).
//   Traits (each species' own trait text): Bothan, Iron Will +2 Species: Will 13. Balosar, Toxic
//   Resistance and Mental Fortitude are conditional: Fortitude and Will stay 11. Taung, Superior
//   Defenses +1: Fortitude 12, Will 12. Amani, Resilient +1: Fortitude 12.
//   Languages at INT 16 (episode-vii, Languages): Bothan understands Commons and Rares; Amani is
//   Primitive, INT 4 lower for languages, so 12: Commons, including Binary.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const DOCS = __PACK_DOCS__;
const results = [];
// The detail is copied now: it can hold live document data that later steps change.
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
// The fixtures open the debug sheet, whose DOM these checks read (src/sheets/debug-sheet.ts).
const FLAG = { holocron: { speciesFixture: true }, core: { sheetClass: "holocron.DebugSheet" } };

const old = game.actors.filter((a) => a.getFlag("holocron", "speciesFixture")).map((a) => ({ id: a.id, name: a.name }));
if (old.length) await Actor.deleteDocuments(old.map((a) => a.id));
check("previous fixtures deleted", old.every((a) => !game.actors.get(a.id)), { deleted: old });

const withoutKey = (doc) => Object.fromEntries(Object.entries(doc).filter(([key]) => key !== "_key"));
const character = (name, species, speciesSize = "", int = 10) => {
  const jedi = foundry.utils.randomID();
  return Actor.create({
    name, type: "character", flags: FLAG,
    system: { progression: [{ class: jedi }], speciesSize, abilities: { int: { base: int } } },
    items: [withoutKey(DOCS[`species/${species}`]), { _id: jedi, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30, weaponProficiencies: ["advancedMelee", "lightsabers", "pistols", "simple"] } }],
  });
};
const read = async (actor) => {
  const sheet = actor.sheet;
  await sheet.render({ force: true });
  const el = sheet.element;
  const row = (label) => [...el.querySelectorAll(".debug-table tr")].find((tr) => tr.children[0]?.textContent.trim() === label)?.children[1]?.textContent.trim();
  const shown = {
    head: el.querySelector(".debug-head p")?.textContent.trim(),
    str: row("STR"), dex: row("DEX"),
    reflex: el.querySelector('[data-defense="reflex"] .total')?.textContent.trim(),
    fortitude: el.querySelector('[data-defense="fortitude"] .total')?.textContent.trim(),
    will: el.querySelector('[data-defense="will"] .total')?.textContent.trim(),
    fortitudeTip: el.querySelector('[data-defense="fortitude"] .total')?.dataset.tooltipHtml ?? "",
    willTip: el.querySelector('[data-defense="will"] .total')?.dataset.tooltipHtml ?? "",
    understands: el.querySelector('[data-resource="understands"] .total')?.textContent.trim(),
    understandsTip: el.querySelector('[data-resource="understands"] .total')?.dataset.tooltipHtml ?? "",
    problems: [...el.querySelectorAll(".debug-problems li")].map((li) => li.textContent.trim()),
  };
  await sheet.close();
  return shown;
};
const expect = (shown, size, str, dex, reflex) => shown.head?.endsWith(size) && shown.str === str && shown.dex === dex && shown.reflex === reflex && !shown.problems.length;

const human = await read(await character("Species Human", "human"));
check("Human: Medium, STR 10, DEX 10, Reflex 11", expect(human, "medium", "10", "10", "11"), human);
const jawa = await read(await character("Species Jawa", "jawa"));
check("Jawa: Small, STR 8, DEX 12, Reflex 13", expect(jawa, "small", "8", "12", "13"), jawa);
const hutt = await read(await character("Species Hutt", "hutt"));
const huttSystem = game.actors.getName("Species Hutt").system, huttHas = [huttSystem.scores.con.value, huttSystem.scores.int.value, huttSystem.scores.wis.value, huttSystem.scores.cha.value, huttSystem.speeds[0].breakdown.total];
check("Hutt: Large, STR 12, DEX 4, CON and INT 12, Reflex 7, speed 10", expect(hutt, "large", "12", "4", "7") && huttHas.join() === "12,12,10,10,10", { hutt, huttHas });
check("Hutt: Force Resistance is listed with its condition and not added: Will 11",
  hutt.will === "11" && hutt.willTip.includes("Force Resistance: against any Use the Force check<"), { will: hutt.will, willTip: hutt.willTip });
const unchosen = await read(await character("Species Killik Unchosen", "killik"));
check("Killik with no size chosen: the sheet says so", unchosen.problems.some((p) => p.includes("Killik") && p.includes("no size has been chosen")), unchosen);
const large = await read(await character("Species Killik Large", "killik", "large"));
check("Killik, Large chosen: STR 12, DEX 8, Reflex 10 with Natural Armor (+1)", expect(large, "large", "12", "8", "10"), large);
const small = await read(await character("Species Killik Small", "killik", "small"));
check("Killik, Small chosen: STR 8, DEX 12, Reflex 14 with Natural Armor (+1)", expect(small, "small", "8", "12", "14"), small);

const bothan = await read(await character("Species Bothan", "bothan", "", 16));
check("Bothan: Iron Will +2 Species, Will 13, named in the tooltip; INT 16 understands Commons and Rares",
  bothan.will === "13" && bothan.willTip.includes("Iron Will (species)") && bothan.understands === "Commons and Rares",
  { will: bothan.will, willTip: bothan.willTip, understands: bothan.understands });
const balosar = await read(await character("Species Balosar", "balosar"));
check("Balosar: Toxic Resistance and Mental Fortitude listed with their conditions, Fortitude and Will 11",
  balosar.fortitude === "11" && balosar.will === "11"
  && balosar.fortitudeTip.includes("Toxic Resistance: against Poisons<") && balosar.willTip.includes("Mental Fortitude: against Deception and Persuasion checks"),
  { fortitude: balosar.fortitude, will: balosar.will, fortitudeTip: balosar.fortitudeTip, willTip: balosar.willTip });
const taung = await read(await character("Species Taung", "taung"));
check("Taung: Superior Defenses +1, Fortitude 12, Will 12", taung.fortitude === "12" && taung.will === "12", { fortitude: taung.fortitude, will: taung.will });
const amani = await read(await character("Species Amani", "amani", "", 16));
check("Amani: Resilient Fortitude 12; Primitive at INT 16 understands Commons, including Binary, and the tooltip names Primitive",
  amani.fortitude === "12" && amani.understands === "Commons, including Binary" && amani.understandsTip.includes("Primitive"),
  { fortitude: amani.fortitude, understands: amani.understands, understandsTip: amani.understandsTip });
// A droid: one of the five Degrees, Small, Medium or Large by choice, with the size table's abilities and no others.
const pack = game.packs.get("holocron.species"), droids = pack.index.filter((e) => / Droid$/.test(e.name)).map((e) => e.name).sort();
const droidOf = async (name, size) => {
  const actor = await character(name, "2nd-degree-droid", size);
  return { actor, shown: await read(actor) };
};
const none = await droidOf("Species Droid Unchosen", ""), tall = await droidOf("Species Droid Medium", "medium"), short = await droidOf("Species Droid Small", "small"), big = await droidOf("Species Droid Large", "large");
check("the compendium has the five Degrees; a 2nd-Degree Droid asks for its size, Medium changes no ability, Small is STR 8 and DEX 12, Large is STR 12, DEX 8 and Reflex 9",
  JSON.stringify(droids) === JSON.stringify(["1st", "2nd", "3rd", "4th", "5th"].map((n) => `${n}-Degree Droid`)) && none.shown.problems.some((p) => p.includes("small, medium, large by choice; no size has been chosen"))
  && expect(tall.shown, "medium", "10", "10", "11") && expect(short.shown, "small", "8", "12", "13") && expect(big.shown, "large", "12", "8", "9"), { droids, none: none.shown.problems, tall: tall.shown, short: short.shown, big: big.shown });
await short.actor.update({ "system.speciesChoice": "dex" });
const small14 = await read(short.actor);
await game.actors.getName("Species Jawa").update({ "system.speciesChoice": "dex" });
const jawaDex = await read(game.actors.getName("Species Jawa"));
await game.actors.getName("Species Jawa").update({ "system.speciesChoice": "" });
check("a Small droid's +2 any may go to Dexterity (14), a Jawa's may not", small14.dex === "14" && !small14.problems.length && jawaDex.problems.length === 1 && jawaDex.problems[0].includes("A Small species may not put its +2 on"), { droid: small14, jawa: jawaDex });
check("it counts as a droid, for damage and for the talent trees; a Jawa does not", [short.actor, game.actors.getName("Species Jawa")].map((a) => [a.system.droid, a.system.accessInput.droid].join()).join(" ") === "true,true false,false", { droid: short.actor.system.accessInput });

// The same through the sheet a player uses: Change on Build, the Droid filter, Add, then Size and the +2.
{
  const until = async (test, ms = 5000) => { for (const end = Date.now() + ms; !test() && Date.now() < end;) await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); }); return test(); };
  const jedi = foundry.utils.randomID();
  const actor = await Actor.create({ name: "Species Droid Sheet", type: "character", flags: { holocron: FLAG.holocron }, system: { progression: [{ class: jedi }] },
    items: [withoutKey(DOCS["species/human"]), { _id: jedi, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30 } }] });
  const sheet = actor.sheet, q = (s) => sheet.element?.querySelector(s);
  await sheet.render({ force: true });
  sheet.changeTab("build", "primary");
  const noSize = !q('[data-action="pickSize"]');
  q('[data-action="toggleMode"]').click();
  await until(() => q('[data-action="browse"][data-target="species"]'));
  const humanSize = !q('[data-action="pickSize"]');
  q('[data-action="browse"][data-target="species"]').click();
  const app = () => [...foundry.applications.instances.values()].find((a) => a.constructor.name === "CompendiumBrowser" || a.element?.querySelector?.(".cb-count"));
  await until(() => app()?.element?.querySelector(".result-row"));
  const press = [...app().element.querySelectorAll("button, a")].find((b) => /^Droid/.test(b.textContent.trim()));
  press?.click();
  await until(() => app().element.querySelectorAll(".result-row").length === 5);
  const listed = app().element.querySelectorAll(".result-row").length;
  app().element.querySelector(`[data-action="add"][data-uuid="${pack.index.getName("3rd-Degree Droid").uuid}"]`).click();
  await until(() => q('[data-action="pickSize"]'));
  const buttons = [...sheet.element.querySelectorAll('[data-action="pickSize"]')], offered = buttons.map((b) => b.textContent.trim()), unpicked = buttons.every((b) => b.getAttribute("aria-pressed") === "false");
  const card = q('[data-card="identity"]').textContent;
  check("the species card names a droid's job, its Degree and what it suits", card.includes("Protocol and service droid") && card.includes("3rd-Degree Droid") && card.includes("Suits CHA"), { card: card.replace(/ +/g, " ").slice(0, 300) });
  q('[data-action="pickSize"][data-size="small"]').click();
  await until(() => actor.system.size === "small" && q('[data-action="pickSize"][data-size="small"]')?.getAttribute("aria-pressed") === "true" && !q('[data-action="speciesPick"][data-ability="dex"]')?.disabled);
  q('[data-action="speciesPick"][data-ability="dex"]').click();
  await until(() => actor.system.scores.dex.value === 14);
  const made = { species: actor.items.find((i) => i.type === "species").name, size: actor.system.size, dex: actor.system.scores.dex.value, str: actor.system.scores.str.value, problems: [...actor.system.problems] };
  q('[data-action="toggleMode"]').click();
  await until(() => !q('[data-action="pickSize"]'));
  const line = [...sheet.element.querySelectorAll('[data-card="identity"] .row')].map((r) => r.textContent.trim().replace(/ +/g, " ")).find((r) => r.startsWith("Size"))?.split(" ").filter(Boolean).join(" ");
  check("on the sheet: the Droid filter lists five, Add takes the 3rd-Degree Droid, Size offers Small, Medium and Large and asks until one is picked, +2 goes on DEX, and Play shows the size; a Human has no Size row",
    noSize && humanSize && listed === 5 && unpicked && offered.join() === "Small,Medium,Large" && made.species === "3rd-Degree Droid" && made.size === "small" && made.dex === 14 && made.str === 8 && !made.problems.some((p) => /size/.test(p)) && /Size\s*Small/.test(line ?? ""), { noSize, humanSize, listed, offered, unpicked, made, line });
  await sheet.close();
}

const humanItem = game.actors.getName("Species Human").items.find((i) => i.type === "species");
check("Human keeps Bonus Trained Skill and Bonus Feat as traits, rarity common", JSON.stringify(humanItem.system.traits.map((t) => t.name)) === JSON.stringify(["Bonus Trained Skill", "Bonus Feat"])
  && humanItem.system.rarity === "common", { traits: humanItem.system.traits.map((t) => t.name), rarity: humanItem.system.rarity });

return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
