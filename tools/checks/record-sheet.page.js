/* global game, document, Actor, Event, MouseEvent, MessageChannel, getComputedStyle, __PACK_DOCS__, __ONCE__ */
// The window of a species, class, droid system and Force technique, secret or regimen, opened from the compendium; a droid system's row on the Inventory tab, Send to chat, and its window's edit view; and the compendium browser's rows, which open to the same lines.
// pack-docs: droid-systems/translator-unit, droid-systems/vocabulator, species/bothan

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const DOCS = __PACK_DOCS__;
const results = [];
const once = __ONCE__;
// The detail is copied now: it can hold live document data that later steps change.
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });

const old = game.actors.filter((a) => a.getFlag("holocron", "recordSheetFixture")).map((a) => a.id);
if (old.length) await Actor.deleteDocuments(old);
check("previous fixtures deleted", old.every((id) => !game.actors.get(id)), { deleted: old.length });

const embed = (path) => Object.fromEntries(Object.entries(DOCS[path]).filter(([key]) => key !== "_key"));
// No species in the compendium is a droid, so the Bothan is made one: droid systems show only for a droid.
const droid = embed("species/bothan");
droid.system.droid = true;
const ten = { base: 10 };
const actor = await Actor.create({
  name: "Record Sheet Probe", type: "character", flags: { holocron: { recordSheetFixture: true } },
  system: { abilities: { str: ten, dex: ten, con: ten, int: { base: 12 }, wis: ten, cha: ten } }, items: [droid, embed("droid-systems/translator-unit"), embed("droid-systems/vocabulator")],
});

// One yield to the page's event loop; a MessageChannel, not setTimeout, which a hidden tab throttles.
const tick = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => resolve(); c.port2.postMessage(0); });
/** Waits, at most three seconds, for a condition; the check after it reports what is shown either way. */
const until = async (test) => {
  for (const end = Date.now() + 3000; Date.now() < end; await tick()) if (test()) return true;
  return false;
};
const squash = (el) => el?.textContent.trim().replace(/\s+/g, " ") ?? null;
const block = (root, name) => root?.querySelector(`[data-block="${name}"]`);
const facts = (root) => Object.fromEntries([...block(root, "facts")?.querySelectorAll("dt") ?? []].map((dt) => [squash(dt), squash(dt.nextElementSibling)]));
const adds = (root) => [...block(root, "adds")?.querySelectorAll("li") ?? []].map((li) => squash(li));
const blocks = (root) => [...root?.querySelectorAll(".feat-info > [data-block]") ?? []].map((b) => b.dataset.block).join();

const pictured = (img) => (img?.complete && img.naturalWidth === 256 ? img.getAttribute("src").split("/").slice(-2).join("/") : null);
/** Opens a compendium item's own window, reads it and closes it. */
const packed = async (packName, name) => {
  const pack = game.packs.get(`holocron.${packName}`);
  const { sheet } = await pack.getDocument(pack.index.getName(name)._id);
  await sheet.render({ force: true });
  await until(() => sheet.element?.querySelector(".feat-info"));
  await until(() => !sheet.element.querySelector(".hc-item-band img") || pictured(sheet.element.querySelector(".hc-item-band img")));
  const root = sheet.element;
  const seen = {
    picture: pictured(root.querySelector(".hc-item-band img")), blocks: blocks(root), facts: facts(root), adds: adds(root), tags: [...root.querySelectorAll(".hc-item-band .tags > *")].map(squash).join(), lock: Boolean(root.querySelector(".lock")),
    traits: [...block(root, "traits")?.querySelectorAll(".text > b") ?? []].map(squash), traitText: squash(block(root, "traits")) ?? "", give: squash(root.querySelector('[data-action="give"]')), text: (squash(block(root, "text")) ?? "").length,
    scrolls: getComputedStyle(root.querySelector(".hc-item-body")).overflowY,
  };
  await sheet.close();
  return seen;
};

const bothan = await packed("species", "Bothan");
const calamari = await packed("species", "Mon Calamari");
check("a species opens to its size, language and rarity, its bonus, its traits and its text", bothan.blocks === "facts,adds,traits,text" && bothan.facts.Size === "Medium" && bothan.facts.Rarity === "Common" && Boolean(bothan.facts.Speaks) && bothan.adds.join() === "•Skill Focus in Gather Information while trained in it,•+2 species bonus to Will Defense"
  && bothan.traits.join() === "Conditional Bonus Feat (Skill Focus (Gather Information)),Iron Will" && bothan.tags === "Species,Medium" && bothan.picture === "species/bothan.webp" && !bothan.lock && bothan.text > 200 && bothan.scrolls === "auto", bothan);
check("a species trait states its number", calamari.traitText.includes("Swim Speed (4)") && calamari.traitText.includes("a swim speed of 4.") && !calamari.traitText.includes("#"), calamari.traitText);
const jedi = await packed("classes", "Jedi");
const knight = await packed("classes", "Jedi Knight");
check("a class opens to its Hit Die, level-1 numbers, proficiencies, starting feat and talent trees; a prestige class to its Force levels",
  jedi.facts["Hit Die"] === "1d10" && jedi.facts["Hit points at level 1"] === "30, plus CON" && jedi.facts["Starting feat"] === "Force Sensitivity" && jedi.facts["Talent trees"].includes("Lightsaber Combat") && jedi.tags === "Base class"
  && knight.facts["Force techniques"] === "At levels 2, 4, 6, 8 and 10" && !knight.facts["Starting feat"] && knight.tags === "Prestige class" && jedi.blocks === "facts,text", { jedi, knight });
const unit = await packed("droid-systems", "Translator Unit");
check("a droid system opens to its type, cost, bonus and text", unit.facts.Type === "Translator Units" && unit.facts.Cost === "5,000 credits" && unit.adds.join() === "•+4 INT for languages" && unit.tags === "Droid system", unit);
check("a class's and a droid system's window has its own picture, loaded", jedi.picture === "classes/jedi.webp" && knight.picture === "classes/jedi-knight.webp" && unit.picture === "droid-systems/translator-unit.webp", [jedi.picture, knight.picture, unit.picture]);
const features = [await packed("force-techniques", "Advanced Vital Transfer"), await packed("force-secrets", "Corrupted Power"), await packed("force-regimens", "Awaken Force Sensitivity")];
check("a Force technique opens to its power and text; a secret and a regimen to their text", features.map((f) => f.tags).join() === "Force technique,Force secret,Force regimen" && features[0].facts.For === "Vital Transfer" && features.map((f) => f.blocks).join("|") === "facts,text|text|text"
  && features.every((f) => f.text > 100) && features.map((f) => f.picture).join() === "force-techniques/advanced-vital-transfer.webp,force-secrets/corrupted-power.webp,force-regimens/awaken-force-sensitivity.webp", features);

// With a character of the user's own, the window offers to add the item to it, but not a class.
const was = game.user.character?.id ?? null;
await game.user.update({ character: actor.id });
const offers = [(await packed("species", "Bothan")).give, (await packed("force-secrets", "Corrupted Power")).give, (await packed("classes", "Jedi")).give];
await game.user.update({ character: was });
check("it offers to add a species or a secret to the user's character, and not a class, which Level up adds", offers[0] === "Add to Record Sheet Probe" && offers[1] === offers[0] && offers[2] === null && (game.user.character?.id ?? null) === was, { offers });

// A droid system's row on the Inventory tab.
await actor.sheet.render({ force: true });
// With no class it opens in Edit mode; these rows are read in Play.
actor.sheet.element.querySelector('[data-action="toggleMode"]').click();
await actor.sheet.render();
actor.sheet.changeTab("inventory", "primary");
const own = (selector) => actor.sheet.element.querySelector(selector);
const translator = actor.items.getName("Translator Unit");
const row = () => own(`[data-list="droidSystems"] [data-item-id="${translator.id}"].list-row`);
const detail = () => row().querySelector(".detail");
await until(() => pictured(row().querySelector(".item-img")));
check("its row has its own picture", pictured(row().querySelector(".item-img")) === "droid-systems/translator-unit.webp", { picture: row().querySelector(".item-img")?.getAttribute("src") });
row().querySelector('button.nm[data-action="expand"]').click();
await until(() => detail());
const told = [adds(detail())[0]];
row().querySelector('[data-action="toggleInstalled"]').click();
await until(() => translator.system.installed && adds(detail())[0] !== told[0]);
told.push(adds(detail())[0]);
check("its name opens its row, whose bonus counts once it is installed", facts(detail()).Cost === "5,000 credits" && told.join("|") === "•+4 INT for languages Counts while installed|✓+4 INT for languages", { told, facts: facts(detail()) });

const made = once("createChatMessage");
row().querySelector('[data-action="useItem"]').click();
const message = await made;
const post = document.createElement("div");
post.innerHTML = message.content;
const sent = [...post.querySelectorAll("p")].map(squash);
check("Send to chat posts its type, cost, size, bonus and text", message.flavor === "Translator Unit" && sent.slice(0, 4).join("|") === "Type: Translator Units|Cost: 5,000 credits|Size: Light installed|Adds: +4 INT for languages" && sent[4].startsWith("Translator Units cost"), { sent });
await message.delete();

const pencil = '[data-list="droidSystems"] [data-action="openItem"]';
const inPlay = Boolean(own(pencil));
own('[data-action="toggleMode"]').click();
await until(() => own(pencil));
row().querySelector('[data-action="openItem"]').click();
const { sheet } = translator;
await until(() => sheet.rendered && sheet.element?.querySelector(".hc-item-body"));
const at = (selector) => sheet.element.querySelector(selector);
const same = blocks(sheet.element) === blocks(detail()) && !inPlay;
at('[data-action="toggleMode"]').click();
await until(() => at(".change"));
at('[data-part="amount"]').value = "6";
at('[data-part="amount"]').dispatchEvent(new Event("change", { bubbles: true }));
await until(() => adds(detail())[0] === "✓+6 INT for languages");
at('input[name="name"]').value = "Better Translator";
at('input[name="name"]').dispatchEvent(new Event("change", { bubbles: true }));
await until(() => translator.name === "Better Translator" && squash(row().querySelector("button.nm")) === "Better Translator");
check("the pencil, in Edit mode only, opens its window with the same sections; there its bonus and name change, and the row follows", same && adds(detail())[0] === "✓+6 INT for languages" && translator.name === "Better Translator" && Boolean(at("prose-mirror")),
  { same, adds: adds(detail()), name: translator.name });
await sheet.close();

// The compendium browser, from the sheet's own Browse button: a row opens to what its window shows.
own('[data-action="browse"][data-target="droid"]').click();
const browser = () => document.querySelector("#holocron-browser");
await until(() => browser()?.querySelector(".result-row"));
const types = browser().querySelector(".cb-filters .minseg");
const cut = [...types.children].filter((b) => b.getBoundingClientRect().right > types.closest(".fgroup").getBoundingClientRect().right + 1).map(squash);
check("a droid's four equipment types all fit the filter column", types.children.length === 4 && !cut.length, { types: types.children.length, cut });
const press = async (selector, ready) => { browser().querySelector(selector).click(); await until(ready); };
const search = async (name) => {
  const input = browser().querySelector('input[name="q"]');
  input.value = name;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  const found = () => [...browser().querySelectorAll(".result-row")].find((r) => squash(r.querySelector(".rname")) === name);
  await until(() => found() && browser().querySelectorAll(".result-row").length < 30);
  return found;
};
/** What a row shows once its name is clicked. */
const opened = async (name) => {
  const found = await search(name);
  found()?.querySelector('[data-action="open"]').click();
  await until(() => found()?.querySelector(".desc .feat-info"));
  const desc = found()?.querySelector(".desc");
  return { blocks: blocks(desc), facts: facts(desc), live: [...desc?.querySelectorAll("button, select, input") ?? []].length };
};
const tab = (name) => press(`[data-action="showTab"][data-tab="${name}"]`, () => browser().querySelector(".cb-tab.active")?.dataset.tab === name);
const seg = (key, value) => press(`[data-action="seg"][data-key="${key}"][data-value="${value}"]`, () => browser().querySelector(`[data-key="${key}"][data-value="${value}"]`)?.getAttribute("aria-pressed") === "true");
const seen = { droid: await opened("Translator Unit") };
await seg("equipSub", "armor");
seen.armor = await opened("Power Armor");
await seg("equipSub", "equipment");
seen.equipment = await opened("Power Gloves");
await tab("force");
await seg("forceSub", "powers");
seen.power = await opened("Move Object");
const found = squash(browser().querySelector(".cb-count"));
await seg("forceSub", "secrets");
seen.secret = await opened("Corrupted Power");
await tab("feats");
seen.feat = await opened("Toughness");
await tab("species");
seen.species = await opened("Wookiee");
check("in the compendium browser a row opens to the same lines, with nothing on it to change",
  seen.droid.facts.Type === "Translator Units" && seen.armor.facts["Reflex Defense"] === "+4 in place of Dexterity" && seen.equipment.facts["Unarmed attacks"] === "+1 die, Energy damage" && seen.power.blocks === "using,bands,text" && seen.secret.blocks === "text"
  && seen.feat.blocks === "adds,prerequisites,text" && seen.species.blocks.startsWith("facts,") && seen.species.blocks.endsWith("traits,text") && Object.values(seen).every((s) => s.live === 0) && found === "1 Force power", { ...seen, found });
browser().querySelector('[data-action="close"]')?.click();

// A text that names the Condition Track says to ignore that part, in its window and on its card (rulings.md, Combat).
{
  const TRACK = "There is no Condition Track: ignore that part.", NOTHING = "Does nothing: there is no Condition Track.";
  const documentOf = async (packName, name) => { const pack = game.packs.get(`holocron.${packName}`); return pack.getDocument(pack.index.getName(name)._id); };
  const notes = async (packName, name) => {
    const { sheet } = await documentOf(packName, name);
    await sheet.render({ force: true });
    await until(() => sheet.element?.querySelector(".feat-info"));
    const root = sheet.element;
    const read = { says: squash(block(root, "automated")?.querySelector(".text")) ?? "", traits: Object.fromEntries([...block(root, "traits")?.querySelectorAll(".text") ?? []].filter((t) => t.querySelector(".hint")).map((t) => [squash(t.querySelector("b")), squash(t.querySelector(".hint"))])) };
    await sheet.close();
    return read;
  };
  const items = {};
  for (const [packName, name] of [["talents", "Bolster Ally"], ["force-powers", "Combustion"], ["force-powers", "Morichro"], ["droid-systems", "Audio-Radial Stunner"], ["equipment", "Medisensor"], ["force-techniques", "Improved Cryokinesis"], ["feats", "Slammer"], ["feats", "Toughness"]]) items[name] = (await notes(packName, name)).says;
  check("windows: a part to ignore, nothing left, a Persistent Condition, and no note on Toughness", items["Bolster Ally"] === TRACK && items.Combustion === TRACK && items.Medisensor === TRACK && items["Improved Cryokinesis"] === TRACK
    && items.Morichro === NOTHING && items["Audio-Radial Stunner"] === NOTHING && items.Slammer === "There are no Persistent Conditions: ignore that part." && items.Toughness === "", items);
  const kinds = { wookiee: await notes("species", "Wookiee"), falleen: await notes("species", "Falleen"), ithorian: await notes("species", "Ithorian") };
  check("species: the Wookiee's Rage has a part to ignore, the Falleen's Pheromones nothing left, the Ithorian's Bellow no note",
    JSON.stringify(kinds.wookiee.traits) === JSON.stringify({ Rage: TRACK }) && JSON.stringify(kinds.falleen.traits) === JSON.stringify({ Pheromones: NOTHING }) && !Object.keys(kinds.ithorian.traits).length, kinds);

  const copies = [];
  for (const [packName, name] of [["talents", "Bolster Ally"], ["feats", "Toughness"], ["force-powers", "Force Lightning"]]) copies.push((await documentOf(packName, name)).toObject());
  const user = await Actor.create({ name: "Record Sheet Probe Notes", type: "character", flags: { holocron: { recordSheetFixture: true } }, items: copies });
  await user.sheet.render({ force: true });
  const posted = async (name, action) => {
    const made = once("createChatMessage");
    user.sheet.element.querySelector(`[data-item-id="${user.items.getName(name).id}"] [data-action="${action}"], [data-action="${action}"][data-item-id="${user.items.getName(name).id}"]`)
      .dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true }));
    const message = await made;
    const card = document.createElement("div");
    card.innerHTML = message.content;
    const read = [...card.querySelectorAll(".hint")].map(squash).filter((t) => /Condition/.test(t));
    await message.delete();
    return read.join("|");
  };
  const cards = { talent: await posted("Bolster Ally", "sendItem"), feat: await posted("Toughness", "sendItem"), sent: await posted("Force Lightning", "useItem"), rolled: await posted("Force Lightning", "rollPower") };
  await user.sheet.close();
  const rolledNames = /Condition Track/i.test(user.items.getName("Force Lightning").system.bands.map((b) => b.text).join(" "));
  check("cards: Bolster Ally and Force Lightning sent to chat have the note once, Toughness none; a rolled power has it when its DC table names the track",
    cards.talent === TRACK && cards.feat === "" && cards.sent === TRACK && cards.rolled === (rolledNames ? TRACK : ""), { ...cards, rolledNames });
}

await actor.sheet.close();
document.activeElement?.blur();

return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
