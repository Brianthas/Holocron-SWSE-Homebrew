/* global game, ui, document, Actor, Combat, MessageChannel, Event, __PACK_DOCS__, __ONCE__ */
// Limited uses (rulings.md, General): the marks on Play and Talents & Feats, what Use takes, what brings uses back, the window's editor, and an NPC's, driven through their own controls.
// pack-docs: species/wookiee, classes/soldier, classes/officer, feats/channel-rage, feats/extra-rage, feats/quick-skill, feats/k-thri-training, feats/toughness, talents/fortune--knack, talents/leadership--commanding-presence, talents/gladiatorial-combat--unflinching, talents/unpredictable--swerve, beasts/nadir-spider
//
//   Uses Probe: Soldier 3, Officer 2, so level 5: Unflinching 2 (half of 5), Share Talent 1 (half of 2 Officer levels). Wookiee with Extra Rage: Rage 2.
//   Swerve 1 with no Combat Reflexes. K'thri Training 1: its Expertise talent is not had. Commanding Presence: one for each of three actions.
//   A Nadir Spider: Acid Spray once per day.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const DOCS = __PACK_DOCS__;
const results = [];
const once = __ONCE__;
// The detail is copied now: it can hold live document data that later steps change.
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });

const FLAG = { holocron: { usesFixture: true } };
const old = game.actors.filter((a) => a.getFlag("holocron", "usesFixture")).map((a) => a.id);
if (old.length) await Actor.deleteDocuments(old);
check("previous fixtures deleted", old.every((id) => !game.actors.get(id)), { deleted: old.length });

const withoutKey = (doc) => Object.fromEntries(Object.entries(doc).filter(([key]) => key !== "_key"));
const embed = (path) => ({ ...withoutKey(DOCS[path]), effects: DOCS[path].effects.map(withoutKey) });
const soldier = DOCS["classes/soldier"]._id, officer = DOCS["classes/officer"]._id;
const actor = await Actor.create({
  name: "Uses Probe", type: "character", flags: FLAG, system: { progression: [soldier, soldier, soldier, officer, officer].map((c) => ({ class: c, hitPoints: 5 })) },
  items: Object.keys(DOCS).filter((path) => !path.startsWith("beasts/")).map(embed),
}, { keepId: true, keepEmbeddedIds: true });
const spider = await Actor.create({ ...withoutKey(DOCS["beasts/nadir-spider"]), _id: null, flags: FLAG, items: DOCS["beasts/nadir-spider"].items.map((i) => ({ ...withoutKey(i), effects: i.effects.map(withoutKey) })) });

// One yield to the page's event loop; a MessageChannel, not setTimeout, which a hidden tab throttles.
const tick = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => resolve(); c.port2.postMessage(0); });
/** Waits, at most three seconds, for a condition; the check after it reports what is shown either way. */
const until = async (test) => {
  for (const end = Date.now() + 3000; Date.now() < end; await tick()) if (test()) return true;
  return false;
};
const squash = (el) => el?.textContent.trim().replace(/\s+/g, " ") ?? null;
const item = (name) => actor.items.getName(name);
const ids = { rage: `${item("Wookiee").id}:Rage`, share: `${officer}:Share Talent` };

await actor.sheet.render({ force: true });
const sheet = () => actor.sheet.element;
const row = (name, tab = "play") => sheet().querySelector(`[data-tab="${tab}"].tab .list-row[data-item-id="${ids[name] ?? item(name).id}"]`);
/** What a row's marks show: "o" ready and "." used for each, the shape, and the words beside them. */
const readMarks = (where) => [...where?.querySelectorAll(".uses") ?? []].map((u) =>
  `${[...u.querySelectorAll(".use-mark")].map((m) => (m.classList.contains("on") ? "o" : ".")).join("")} ${u.querySelector("circle") ? "dots" : ""}${u.querySelector("path") ? "triangles" : ""} ${squash(u.querySelector(".meta"))}`).join("; ");
const marks = (name, tab) => readMarks(row(name, tab));
const click = (el) => el.click();
const mark = (name, index, tab = "play") => row(name, tab).querySelectorAll(".use-mark")[index];
const button = (name) => row(name).querySelector('[data-action="useItem"]');
const posted = async (act) => {
  const message = once("createChatMessage");
  await act();
  const made = await message, card = document.createElement("div");
  card.innerHTML = made.content;
  const seen = { title: squash(card.querySelector("h4")), tag: squash(card.querySelector(".tags")), text: squash(card.querySelector(".holocron-item")).slice(0, 90) };
  await made.delete();
  return seen;
};
const quiet = async (act) => {
  const before = game.messages.size, texts = [], real = ui.notifications.warn;
  ui.notifications.warn = (text) => { texts.push(text); };
  try { await act(); await until(() => texts.length); } finally { ui.notifications.warn = real; }
  return { texts, made: game.messages.size - before };
};
const dialog = async () => { await until(() => document.querySelector("dialog.dialog, .application.dialog")); return document.querySelector("dialog.dialog, .application.dialog"); };

const names = ["rage", "share", "Channel Rage", "Quick Skill", "K'thri Training", "Knack", "Commanding Presence", "Unflinching", "Swerve"];
const all = Object.fromEntries(names.map((n) => [n, marks(n)]));
const WANT = { rage: "oo triangles per day", share: "o triangles per day", "Channel Rage": "o triangles per day", "Quick Skill": "o dots per encounter", "K'thri Training": "o dots per encounter",
  Knack: "o triangles per day", "Commanding Presence": "ooo dots per encounter", Unflinching: "oo dots per encounter", Swerve: "o dots per encounter" };
check("Play has a dot for each use per encounter and a triangle for each per day, a species trait's and a class ability's included", names.every((n) => all[n] === WANT[n]), all);
check("what has limited uses has a Use button, and what has neither these nor an action is not on Play",
  names.every((n) => squash(button(n)) === "Use") && !row("Toughness") && !row("Extra Rage") && squash(row("rage").querySelector(".nm")) === "Rage (Wookiee)", { toughness: Boolean(row("Toughness")), rage: squash(row("rage")) });
const other = { knack: marks("Knack", "talents"), skill: marks("Quick Skill", "talents"), none: marks("Toughness", "talents") };
check("Talents & Feats has the same marks", other.knack === WANT.Knack && other.skill === WANT["Quick Skill"] && other.none === "", other);

const knack = await posted(() => click(button("Knack")));
await until(() => marks("Knack").startsWith("."));
const spent = marks("Knack");
const refused = await quiet(() => click(button("Knack")));
check("Use takes one and posts the card; with none left it says so and posts nothing", knack.title === "Knack" && knack.text.length > 20 && spent === ". triangles per day" && refused.made === 0 && refused.texts.length === 1 && refused.texts[0].startsWith("Knack has no uses left."), { knack, spent, refused });
click(mark("Knack", 0));
await until(() => marks("Knack").startsWith("o"));
const given = marks("Knack");
const sent = await posted(() => click(row("Knack", "talents").querySelector('[data-action="sendItem"]')));
await tick();
check("a click on a dark mark gives the use back, and Send to chat on Talents & Feats takes none", given === WANT.Knack && sent.title === "Knack" && marks("Knack") === WANT.Knack, { given, sent, after: marks("Knack") });

click(mark("Unflinching", 0));
click(mark("Unflinching", 1));
await until(() => marks("Unflinching").startsWith(".."));
check("two quick clicks on two marks count twice", marks("Unflinching") === ".. dots per encounter", marks("Unflinching"));

click(button("Commanding Presence"));
let asked = await dialog();
const offered = [...asked.querySelectorAll("button[data-action^='use-']")].map(squash);
const order = await posted(() => click(asked.querySelectorAll("button[data-action^='use-']")[1]));
await until(() => marks("Commanding Presence").includes("."));
const oneGone = marks("Commanding Presence");
await until(() => !document.querySelector("dialog.dialog, .application.dialog"));
click(button("Commanding Presence"));
asked = await dialog();
const left = [...asked.querySelectorAll("button[data-action^='use-']")].map(squash);
const messages = game.messages.size;
click(asked.querySelector('[data-action="close"]'));
await until(() => !document.querySelector("dialog.dialog, .application.dialog"));
check("a talent with one use for each of its actions asks which, names it on the card and takes that one",
  offered.join() === "Hold the Line!,Lead the Assault,Turn the Tide" && order.title === "Commanding Presence: Lead the Assault" && oneGone === "o.o dots per encounter", { offered, order, oneGone });
check("asked again it offers the two left, and closing it takes none and posts nothing", left.join() === "Hold the Line!,Turn the Tide" && marks("Commanding Presence") === oneGone && game.messages.size === messages, { left });

const rage = await posted(() => click(button("rage")));
await until(() => marks("rage").startsWith("o."));
const raged = marks("rage");
check("a species trait's Use posts its own text and takes its own use", rage.title === "Rage" && rage.tag === "Swift Action" && /Rage as a Swift Action/.test(rage.text) && raged === "o. triangles per day", { rage, raged });
await posted(() => click(button("Channel Rage")));
await until(() => marks("rage").startsWith(".."));
check("Channel Rage takes its own use and one of Rage's", marks("Channel Rage") === ". triangles per day" && marks("rage") === ".. triangles per day", { channel: marks("Channel Rage"), rage: marks("rage") });
click(row("share").querySelector('button.nm[data-action="expand"]'));
await until(() => row("share").querySelector(".detail"));
check("a class ability's row opens on its own text", /^At every even-number level, choose a Talent/.test(squash(row("share").querySelector(".detail"))) && !/Coordinated|Leveling Statistics/.test(squash(row("share").querySelector(".detail"))), squash(row("share").querySelector(".detail")).slice(0, 90));
const share = await posted(() => click(button("share")));
await until(() => marks("share").startsWith("."));
check("and its Use works the same", share.title === "Share Talent" && share.tag === "Standard Action" && marks("share") === ". triangles per day", share);

click(mark("rage", 0));
await until(() => marks("rage").startsWith("o"));
click(row("rage").querySelector('[data-action="togglePin"]'));
const chip = () => sheet().querySelector(`.pin-chip[data-pin-id="${ids.rage}"]`);
await until(chip);
const pinned = { name: squash(chip()), hint: chip()?.dataset.tooltip };
const byPin = await posted(() => click(chip()));
await until(() => marks("rage").startsWith("."));
check("it pins like the others, and the pin takes a use", pinned.name === "Rage" && pinned.hint === "Use (1 of 2 left)" && byPin.title === "Rage" && marks("rage") === ".. triangles per day", { pinned, byPin, rage: marks("rage") });

// What brings them back.
const state = () => Object.fromEntries(names.map((n) => [n, marks(n)]));
click(row("Swerve").querySelector(".use-mark"));
await until(() => marks("Swerve").startsWith("."));
click(sheet().querySelector('[data-tab="play"] [data-action="readyPowers"]'));
await until(() => marks("Swerve").startsWith("o") && marks("Commanding Presence").startsWith("ooo") && marks("Unflinching").startsWith("oo"));
const ended = state();
check("End of combat on Play brings back the ones per encounter and none per day", ended.Swerve === WANT.Swerve && ended["Commanding Presence"] === WANT["Commanding Presence"] && ended.Unflinching === WANT.Unflinching
  && ended.rage === ".. triangles per day" && ended.share === ". triangles per day" && ended["Channel Rage"] === ". triangles per day", ended);
click(mark("Swerve", 0));
await until(() => marks("Swerve").startsWith("."));
const combat = await Combat.create({ flags: FLAG });
await combat.createEmbeddedDocuments("Combatant", [{ actorId: actor.id, name: actor.name }]);
await combat.delete();
await until(() => marks("Swerve").startsWith("o"));
check("so does ending the combat in the tracker", marks("Swerve") === WANT.Swerve && marks("rage") === ".. triangles per day", { swerve: marks("Swerve"), rage: marks("rage") });
click(mark("Swerve", 0));
await until(() => marks("Swerve").startsWith("."));
click(sheet().querySelector('[data-action="rest"]'));
const asks = await dialog(), says = squash(asks.querySelector(".dialog-content, .window-content"));
const restCard = once("createChatMessage");
click(asks.querySelector('button[data-action="yes"]'));
const rested = await restCard, list = rested.getFlag("holocron", "rest");
await until(() => names.every((n) => marks(n) === WANT[n]));
await rested.delete();
const uses = list.find((l) => l.startsWith("Uses back: "));
check("a rest brings back every one, and says which", names.every((n) => marks(n) === WANT[n]) && says.includes("limited uses") && uses?.slice(11).split(", ").sort().join() === "Channel Rage,Rage,Share Talent,Swerve", { says, uses, state: state() });

// The window's editor, in Edit mode.
await item("Toughness").sheet.render({ force: true });
const win = () => item("Toughness").sheet.element;
click(win().querySelector('[data-action="toggleMode"]'));
await until(() => win().querySelector('[data-block="uses"]'));
click(win().querySelector('[data-action="addUse"]'));
await until(() => win().querySelector("[data-use-part]"));
const type = async (part, value) => { const el = win().querySelector(`[data-use-part="${part}"]`); el.value = value; el.dispatchEvent(new Event("change", { bubbles: true })); };
await type("max", "floor(@level / 2)");
await type("per", "day");
await until(() => item("Toughness").system.uses[0]?.per === "day" && item("Toughness").system.uses[0].max !== "1");
await until(() => marks("Toughness").startsWith("oo"));
const added = marks("Toughness");
const wrong = await quiet(() => type("max", "some"));
await until(() => win().querySelector('[data-use-part="max"]').value !== "some");
check("a feat given a limited use in its window has the marks on Play, and a count that is no number is refused", added === "oo triangles per day" && wrong.texts.length === 1 && item("Toughness").system.uses[0].max === "floor(@level / 2)" && win().querySelector('[data-use-part="max"]').value === "floor(@level / 2)", { added, wrong, stored: item("Toughness").system.uses });
click(win().querySelector('[data-action="removeUse"]'));
await until(() => !row("Toughness"));
check("taken away, it leaves Play again", item("Toughness").system.uses.length === 0 && !row("Toughness"), item("Toughness").system.uses);
await item("Toughness").sheet.close();
await actor.sheet.close();

// An NPC's.
await spider.sheet.render({ force: true });
// Its attack has the same name.
const acid = spider.items.find((i) => i.name === "Acid Spray" && i.type === "feature");
const npcRow = () => spider.sheet.element.querySelector(`[data-list="play"] .npc-row[data-item-id="${acid.id}"]`);
const fresh = readMarks(npcRow());
const spray = await posted(() => click(npcRow().querySelector('[data-action="useItem"]')));
await until(() => readMarks(npcRow()).startsWith("."));
const sprayed = readMarks(npcRow());
click(npcRow().querySelector(".use-mark"));
await until(() => readMarks(npcRow()).startsWith("o"));
check("a beast's trait has its marks and a Use, and a click gives one back", fresh === "o triangles per day" && spray.title === "Acid Spray" && sprayed === ". triangles per day" && readMarks(npcRow()) === fresh, { fresh, spray, sprayed });
await spider.sheet.close();
document.activeElement?.blur();

return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
