/* global game, foundry, Actor, Event, Hooks, MessageChannel, __PACK_DOCS__ */
// Converted droid systems on a character: they embed and validate, keep group, cost and requires,
// start removed, and the installed toggle round-trips through _source. The house Translator Unit's
// +4 INT for languages applies only while installed: the probe has INT 12, so the sheet's
// Understands reads "Commons, including Binary" (12) removed and "Commons and Rares" (16, the
// tier's edge) installed. Then what a droid speaks, on the character sheet, and who heals it.
// pack-docs: droid-systems/vocabulator, droid-systems/hardened-systems-x3, droid-systems/heuristic-processor, droid-systems/walking, droid-systems/magnetic-feet, droid-systems/earphone-binary-to-basic-translator, droid-systems/translator-unit

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const DOCS = __PACK_DOCS__;
const results = [];
// The detail is copied now: it can hold live document data that later steps change.
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
// The fixtures open the debug sheet, whose DOM these checks read (src/sheets/debug-sheet.ts).
const FLAG = { holocron: { droidFixture: true }, core: { sheetClass: "holocron.DebugSheet" } };

const old = game.actors.filter((a) => a.getFlag("holocron", "droidFixture")).map((a) => ({ id: a.id, name: a.name }));
if (old.length) await Actor.deleteDocuments(old.map((a) => a.id));
check("previous fixtures deleted", old.every((a) => !game.actors.get(a.id)), { deleted: old });

const withoutKey = (doc) => Object.fromEntries(Object.entries(doc).filter(([key]) => key !== "_key"));
const items = Object.values(DOCS).map((doc) => ({ ...withoutKey(doc), effects: doc.effects.map(withoutKey) }));
const jedi = foundry.utils.randomID();
const actor = await Actor.create({
  name: "Droid Systems Probe", type: "character", flags: FLAG,
  system: { abilities: { str: { base: 10 }, dex: { base: 10 }, con: { base: 10 }, int: { base: 12 } }, progression: [{ class: jedi }] },
  items: [{ _id: jedi, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30, weaponProficiencies: ["advancedMelee", "lightsabers", "pistols", "simple"] } }, ...items],
});
const systems = () => actor._source.items.filter((i) => i.type === "droidSystem");
check("converted droid systems embed and validate", actor.items.filter((i) => i.type === "droidSystem").length === items.length && systems().length === items.length,
  { expected: items.length, collection: actor.items.filter((i) => i.type === "droidSystem").length, source: systems().length });

const sys = (name) => actor.items.getName(name)?.system;
check("groups: Vocabulator communications, Heuristic Processor processor, Walking locomotion, Earphone translator, Hardened hardened",
  sys("Vocabulator")?.group === "communications" && sys("Heuristic Processor")?.group === "processor" && sys("Walking")?.group === "locomotion"
  && sys("Earphone Binary-to-Basic Translator")?.group === "translator" && sys("Hardened Systems (x3)")?.group === "hardened",
  Object.fromEntries(actor.items.filter((i) => i.type === "droidSystem").map((i) => [i.name, i.system.group])));
check("Hardened Systems (x3): cost text kept, requires lists the four sizes, description from the fork's prerequisite text",
  sys("Hardened Systems (x3)")?.cost === "2500 x Cost Factor" && sys("Hardened Systems (x3)")?.requires === "Large or Huge or Colossal or Gargantuan"
  && sys("Hardened Systems (x3)")?.description.startsWith("<p>Droids of Large or greater size"),
  { cost: sys("Hardened Systems (x3)")?.cost, requires: sys("Hardened Systems (x3)")?.requires });
check("every converted system starts removed", systems().every((i) => i.system.installed === false), systems().map((i) => [i.name, i.system.installed]));

const voc = actor.items.getName("Vocabulator");
await voc.update({ "system.installed": true });
const on = systems().find((i) => i.name === "Vocabulator")?.system.installed;
await voc.update({ "system.installed": false });
const off = systems().find((i) => i.name === "Vocabulator")?.system.installed;
check("installed round-trips through _source (true, then false)", on === true && off === false, { on, off });

const understands = async () => {
  const sheet = actor.sheet;
  await sheet.render({ force: true });
  const cell = sheet.element.querySelector('[data-resource="understands"] .total');
  const shown = { text: cell?.textContent.trim(), tooltip: cell?.dataset.tooltipHtml ?? "" };
  await sheet.close();
  return shown;
};
const translator = actor.items.getName("Translator Unit");
const removed = await understands();
check("Translator Unit removed: INT 12 understands Commons, including Binary; no Translator Unit in the breakdown",
  removed.text === "Commons, including Binary" && !removed.tooltip.includes("Translator Unit"), removed);
await translator.update({ "system.installed": true });
const installed = await understands();
check("Translator Unit installed: INT 16 for languages understands Commons and Rares, breakdown names it",
  installed.text === "Commons and Rares" && installed.tooltip.includes("Translator Unit"), installed);
await translator.update({ "system.installed": false });
const again = await understands();
check("Translator Unit removed again: back to Commons, including Binary", again.text === "Commons, including Binary", again);

// What a droid speaks, on the character sheet and typed into its own boxes (rulings.md, Languages).
const droid = await Actor.create({
  name: "Droid Speech Probe", type: "character", flags: { holocron: { droidFixture: true } },
  system: { abilities: { int: { base: 10 } }, languages: { alsoSpeaks: "Ryl" }, progression: [{ class: jedi }] },
  items: [{ _id: jedi, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30 } }, { name: "Astromech", type: "species", system: { droid: true } }, items.find((i) => i.name === "Vocabulator"), items.find((i) => i.name === "Translator Unit")],
});
const yield_ = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => resolve(); c.port2.postMessage(0); });
const until = async (test, ms = 5000) => { for (const end = Date.now() + ms; !test() && Date.now() < end;) await yield_(); return test(); };
const sheet = droid.sheet;
await sheet.render({ force: true });
const card = () => sheet.element.querySelector('[data-card="languages"]');
const read = () => ({
  speaks: card().querySelector('[data-resource="speaks"]').textContent.replace(/\s+/g, " ").trim(),
  understands: card().querySelector('[data-resource="understands"] .total').textContent.trim(),
  hint: card().querySelector(".hint").textContent.trim().split(".")[0], trade: Boolean(card().querySelector("select")), box: Boolean(card().querySelector('[name="system.languages.vocabulator"]')),
});
const binary = read();
check("a droid without a Vocabulator speaks only Binary, is asked for nothing, and the hint says why", droid.system.droid && !droid.system.hasSystem("Vocabulator")
  && binary.speaks === "SpeaksBinary" && !binary.trade && !binary.box && binary.hint === "Without a Vocabulator a droid speaks only Binary" && binary.understands === "Galactic Basic, Huttese, or Ryl", binary);
await droid.items.getName("Vocabulator").update({ "system.installed": true });
await until(() => card().querySelector('[data-action="pickLanguage"]'));
const owed = read();
check("with one installed Binary is gone from what it speaks and still understood, and its language is asked for before a trade language", owed.speaks === "SpeaksNone Choice not set"
  && owed.understands === "Galactic Basic, Huttese, or Ryl, and Binary" && !owed.trade, owed);
card().querySelector('[data-action="pickLanguage"]')?.click();
await until(() => card().querySelector('[name="system.languages.vocabulator"]'));
const type = async (text) => {
  const box = card().querySelector('[name="system.languages.vocabulator"]');
  if (!box) return;
  box.value = text;
  box.dispatchEvent(new Event("change", { bubbles: true }));
  await until(() => droid._source.system.languages.vocabulator === text && card().querySelector('[data-resource="speaks"]').textContent.includes(text));
};
await type("Bocce");
const bocce = read();
check("typing Bocce saves it, lists it with the trade language already chosen, and closes the box", bocce.speaks === "SpeaksBocce, Ryl" && !bocce.box, bocce);
await droid.update({ "system.languages.vocabulator": "Galactic Basic" });
await until(() => read().speaks.includes("Basic"));
const basic = read();
check("a Vocabulator that speaks Galactic Basic adds no trade language", basic.speaks === "SpeaksGalactic Basic" && !basic.trade, basic);
await droid.items.getName("Translator Unit").update({ "system.installed": true });
await until(() => card().querySelector('[data-action="pickLanguage"]'));
card().querySelector('[data-action="pickLanguage"]')?.click();
const unit = await until(() => card().querySelector('[name="system.languages.translator"]'));
if (unit) { unit.value = "Huttese"; unit.dispatchEvent(new Event("change", { bubbles: true })); }
await until(() => read().speaks.includes("Huttese"));
const three = read();
check("a Translator Unit asks for one more language and adds it", three.speaks === "SpeaksGalactic Basic, Huttese", three);
const titles = [];
for (const who of [droid, actor]) {
  if (who === actor) await actor.update({ "flags.core.sheetClass": "" });
  await who.sheet.render({ force: true });
  let dialog = null;
  Hooks.once("renderDialogV2", (d) => { dialog = d; });
  (await until(() => who.sheet.element?.querySelector('[data-action="firstAid"]')))?.click();
  await until(() => dialog);
  titles.push(dialog?.title ?? null);
  await dialog?.close({ animate: false });
  await who.sheet.close({ animate: false });
}
check("First Aid is a Mechanics check on a droid and Treat Injury on anyone else", titles.join("|") === "Healed: First Aid (Mechanics DC 20)|Healed: First Aid (Treat Injury DC 20)", titles);

return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
