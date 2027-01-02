/* global game, ui, document, foundry, Actor, MessageChannel, MouseEvent, getComputedStyle, __PACK_DOCS__ */
// "(does nothing)" in red beside the name of what has no effect (src/config/automated.ts), everywhere a name is listed: each place
// shows one that does nothing and, where there is one, one that works. The compendium browser's is checked by the browser suite.
// pack-docs: feats/master-tracker, feats/toughness, talents/superior-skills--skill-boon, talents/squadron-leader--regroup, talents/jedi-guardian--battle-meditation, force-powers/force-stun, force-powers/force-lightning, force-secrets/debilitating-power, force-secrets/distant-power, droid-systems/audio-radial-stunner, droid-systems/vocabulator, species/3rd-degree-droid, species/falleen, species/republic-clone, feats/biotech-specialist, feats/biotech-surgery, equipment/spy-bug, equipment/biotech-tool-kit, force-powers/cloak, force-techniques/improved-cloak, talents/jensaarai-defender--force-cloak

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const DOCS = __PACK_DOCS__;
const results = [];
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
const FLAG = { holocron: { idleFixture: true } };
const old = game.actors.filter((a) => a.getFlag("holocron", "idleFixture")).map((a) => a.id);
if (old.length) await Actor.deleteDocuments(old);
check("previous fixtures deleted", old.every((id) => !game.actors.get(id)), { deleted: old.length });

const tick = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => resolve(); c.port2.postMessage(0); });
const until = async (test) => {
  for (const end = Date.now() + 4000; Date.now() < end; await tick()) if (test()) return true;
  return false;
};
const squash = (el) => el?.textContent.trim().replace(/\s+/g, " ") ?? null;
const SAYS = "(does nothing)";
/** "red" for the mark drawn red, its colour when it is not, "" for no mark. */
const markIn = (el) => {
  const mark = el?.querySelector(".does-nothing");
  if (!mark) return el ? "" : "no row";
  const shown = getComputedStyle(mark), [r, g, b] = shown.color.match(/[\d.]+/g).map(Number);
  return squash(mark) === SAYS && mark.getBoundingClientRect().width > 0 && r - g > 80 && r - b > 80 ? "red" : `${squash(mark)} ${shown.color}`;
};
const withoutKey = (doc) => Object.fromEntries(Object.entries(doc).filter(([key]) => key !== "_key"));
const embed = (path, slot, system = {}) => ({ ...withoutKey(DOCS[path]), system: { ...DOCS[path].system, ...system }, effects: (DOCS[path].effects ?? []).map(withoutKey), ...(slot && { flags: { holocron: { slot } } }) });

const jedi = foundry.utils.randomID();
const ITEMS = [
  embed("feats/master-tracker", { level: 1, kind: "feat" }), embed("feats/toughness"), embed("feats/biotech-specialist"), embed("feats/biotech-surgery"), embed("talents/superior-skills--skill-boon", { level: 1, kind: "talent" }, { choice: "stealth" }), embed("talents/squadron-leader--regroup"),
  embed("talents/jedi-guardian--battle-meditation", { level: 2, kind: "talent" }), embed("force-powers/force-stun"), embed("force-powers/force-lightning"), embed("force-secrets/debilitating-power"), embed("force-secrets/distant-power"),
  embed("droid-systems/audio-radial-stunner"), embed("droid-systems/vocabulator"), embed("equipment/spy-bug"), embed("equipment/biotech-tool-kit"),
  embed("force-powers/cloak"), embed("force-techniques/improved-cloak"), embed("talents/jensaarai-defender--force-cloak"),
];
const actor = await Actor.create({
  name: "Idle Probe", type: "character", flags: FLAG, system: { progression: [{ class: jedi }, { class: jedi }] },
  items: [{ _id: jedi, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30 } }, embed("species/3rd-degree-droid"), ...ITEMS],
});
const item = (name) => actor.items.getName(name);
await actor.update({ "system.pins": [item("Force Stun").id, item("Force Lightning").id] });
await actor.sheet.render({ force: true });
const sheet = () => actor.sheet.element;
const show = async (tab) => { actor.sheet.changeTab(tab, "primary"); await tick(); };
const row = (tab, name) => sheet().querySelector(`[data-tab="${tab}"].tab .list-row[data-item-id="${item(name).id}"]`);

await show("talents");
const talents = Object.fromEntries(["Master Tracker", "Skill Boon", "Regroup", "Toughness", "Battle Meditation", "Biotech Specialist", "Biotech Surgery", "Force Cloak"].map((n) => [n, markIn(row("talents", n))]));
check("Talents & Feats marks two feats and two talents with no effect, one of them named with its choice, and not four that work, the talent Force Cloak among them",
  talents["Master Tracker"] === "red" && talents["Skill Boon"] === "red" && talents.Regroup === "red" && talents.Toughness === "" && talents["Battle Meditation"] === "" && talents["Biotech Specialist"] === "red" && talents["Biotech Surgery"] === "" && talents["Force Cloak"] === "" && squash(row("talents", "Skill Boon").querySelector("button.nm")) === "Skill Boon (Stealth)", talents);
await show("force");
const force = Object.fromEntries(["Force Stun", "Debilitating Power", "Force Lightning", "Distant Power"].map((n) => [n, markIn(row("force", n))]));
check("Force marks a power and a secret with no effect, and not two that work", force["Force Stun"] === "red" && force["Debilitating Power"] === "red" && force["Force Lightning"] === "" && force["Distant Power"] === "", force);
await show("inventory");
const gear = { stunner: markIn(row("inventory", "Audio-Radial Stunner")), vocabulator: markIn(row("inventory", "Vocabulator")), bug: markIn(row("inventory", "Spy Bug")), kit: markIn(row("inventory", "Biotech Tool Kit")) };
check("Inventory marks a droid system and a piece of equipment with no effect, and not ones that work", gear.stunner === "red" && gear.vocabulator === "" && gear.bug === "red" && gear.kit === "", gear);
await show("play");
const pin = (name) => sheet().querySelector(`.pin-chip[data-pin-id="${item(name).id}"]`);
const play = { regroup: markIn(row("play", "Regroup")), meditation: markIn(row("play", "Battle Meditation")), stun: markIn(pin("Force Stun")), lightning: markIn(pin("Force Lightning")) };
check("Play marks a talent and a pinned power with no effect, and not ones that work", play.regroup === "red" && play.meditation === "" && play.stun === "red" && play.lightning === "", play);
await show("build");
const slot = (name) => [...sheet().querySelectorAll('[data-card="progression"] .slot')].find((s) => squash(s).includes(name));
const build = { tracker: markIn(slot("Master Tracker")), boon: markIn(slot("Skill Boon")), meditation: markIn(slot("Battle Meditation")) };
check("Build's Progression marks a feat and a talent with no effect, and not one that works", build.tracker === "red" && build.boon === "red" && build.meditation === "", build);

// Sent to chat from its row, or rolled there. A suite before this one can leave another sidebar tab open, where a card has no width.
ui.sidebar.changeTab("chat", "primary");
const sent = async (name, tab = "talents", action = tab === "talents" ? "sendItem" : "useItem") => {
  const before = new Set(game.messages.map((m) => m.id));
  await show(tab);
  row(tab, name).querySelector(`[data-action="${action}"]`).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: action === "rollPower" }));
  await until(() => game.messages.some((m) => !before.has(m.id)));
  const message = game.messages.find((m) => !before.has(m.id)), selector = `#chat .chat-message[data-message-id="${message?.id}"]`;
  await until(() => document.querySelector(selector));
  const drawn = document.querySelector(selector) ?? (await message.renderHTML());
  const outside = !drawn.isConnected;
  if (outside) document.body.append(drawn);
  const seen = { mark: markIn(drawn.querySelector(".card-title")), title: squash(drawn.querySelector(".card-title h4")), note: squash(drawn.querySelector(".holocron-item > p.hint, .hc-extra > p.hint")) };
  if (outside) drawn.remove();
  await message.delete();
  return seen;
};
const cards = { boon: await sent("Skill Boon"), works: await sent("Toughness") };
check("its chat card has the mark in its title and the reason under its text; one that works has neither",
  cards.boon.mark === "red" && cards.boon.title === `Skill Boon (Stealth) ${SAYS}` && cards.boon.note === "Does nothing: a Force Point does not roll a die to add." && cards.works.mark === "" && !cards.works.note, cards);

const cloaked = { rolled: await sent("Cloak", "force", "rollPower"), technique: markIn(row("force", "Improved Cloak")) };
check("Cloak rolls with the mark and the reason on its card, and its technique is marked on the Force tab",
  cloaked.rolled.mark === "red" && cloaked.rolled.note === "Does nothing: the Cloak power is banned." && cloaked.technique === "red", cloaked);

const rolled = { stun: await sent("Force Stun", "force", "rollPower"), lightning: await sent("Force Lightning", "force", "rollPower"), posted: await sent("Force Stun", "force") };
check("a power with no effect has the mark and the reason on the card of its roll, as on the one sent to chat; one that works has neither",
  [rolled.stun, rolled.posted].every((c) => c.mark === "red" && c.title === `Force Stun ${SAYS}` && c.note === "Does nothing: there is no Condition Track.") && rolled.lightning.mark === "" && !rolled.lightning.note, rolled);

// Its own window, locked and unlocked.
const band = async (name) => {
  const it = item(name), head = () => it.sheet.element?.querySelector(".hc-item-band");
  await it.sheet.render({ force: true });
  const seen = [markIn(head())];
  head().querySelector('[data-action="toggleMode"]').click();
  await until(() => head()?.querySelector("input.item-name"));
  seen.push(markIn(head()), head().querySelector("input.item-name")?.value);
  await it.sheet.close();
  return seen;
};
const windows = { tracker: await band("Master Tracker"), stun: await band("Force Stun"), stunner: await band("Audio-Radial Stunner"), bug: await band("Spy Bug"), works: await band("Toughness") };
check("its window marks the name in Play and in Edit mode, where the name typed stays its own",
  ["tracker", "stun", "stunner", "bug"].every((k) => windows[k][0] === "red" && windows[k][1] === "red") && windows.tracker[2] === "Master Tracker" && windows.works[0] === "" && windows.works[1] === "", windows);

// A species' traits, one marked by its name and one by its own text.
const traits = async (name) => {
  const entry = game.packs.get("holocron.species").index.getName(name), species = await game.packs.get("holocron.species").getDocument(entry._id);
  await species.sheet.render({ force: true });
  const seen = Object.fromEntries([...species.sheet.element.querySelectorAll('[data-block="traits"] .text')].map((t) => [squash(t.querySelector("b")), markIn(t)]));
  await species.sheet.close();
  return seen;
};
const species = { falleen: await traits("Falleen"), clone: await traits("Republic Clone"), vong: await traits("Yuuzhan Vong"), defel: await traits("Defel") };
const others = [...Object.entries(species.falleen), ...Object.entries(species.clone)].filter(([n]) => !["Pheromones", "Disable Attribute Modification"].includes(n));
check("a species' window marks a trait with no effect, by its name or its text, and not every trait",
  species.falleen.Pheromones === "red" && species.clone["Disable Attribute Modification"] === "red" && species.vong["Biotech Proficiency"] === "red" && species.defel["Partial Invisibility"] === "red" && others.some(([, mark]) => mark === ""), species);

// An NPC's rows.
const npc = await Actor.create({ name: "Idle NPC", type: "npc", flags: FLAG, items: ITEMS });
await npc.sheet.render({ force: true });
const npcMark = (name) => markIn([...npc.sheet.element.querySelectorAll(".npc-row")].find((r) => squash(r.querySelector(".open b"))?.startsWith(name)));
const npcSeen = {};
for (const [tab, names] of [["play", ["Regroup", "Force Stun", "Audio-Radial Stunner", "Force Lightning", "Vocabulator"]], ["talents", ["Skill Boon", "Master Tracker", "Toughness"]]]) {
  npc.sheet.changeTab(tab, "primary");
  await tick();
  for (const name of names) npcSeen[name] = npcMark(name);
}
check("an NPC's sheet marks a talent, feat, power and droid system with no effect, and not ones that work",
  ["Regroup", "Force Stun", "Audio-Radial Stunner", "Skill Boon", "Master Tracker"].every((n) => npcSeen[n] === "red") && ["Force Lightning", "Vocabulator", "Toughness"].every((n) => npcSeen[n] === ""), npcSeen);
await npc.sheet.close();
await actor.sheet.close();

return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
