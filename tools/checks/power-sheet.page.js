/* global game, ui, document, Actor, ChatMessage, Event, MessageChannel, getComputedStyle, __PACK_DOCS__, __ONCE__ */
// Force powers, techniques and secrets: the row a name opens on the Force tab, Send to chat, and the window (mockup 4) a power's pencil opens in Edit mode, driven through their own controls.
// pack-docs: force-powers/move-object, force-powers/force-slam, force-powers/assured-strike, force-techniques/extended-move-object, force-secrets/distant-power
//
//   Move Object: "within 12 squares"; Extended Move Object makes it 18 for a character that has it.
//   Its DCs are 15, 20, 25, 30 and 35. Force Slam has none.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const DOCS = __PACK_DOCS__;
const results = [];
const once = __ONCE__;
// The detail is copied now: it can hold live document data that later steps change.
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });

const old = game.actors.filter((a) => a.getFlag("holocron", "powerSheetFixture")).map((a) => a.id);
if (old.length) await Actor.deleteDocuments(old);
check("previous fixtures deleted", old.every((id) => !game.actors.get(id)), { deleted: old.length });

const actor = await Actor.create({
  name: "Power Sheet Probe", type: "character", flags: { holocron: { powerSheetFixture: true } },
  items: Object.values(DOCS).map((doc) => Object.fromEntries(Object.entries(doc).filter(([key]) => key !== "_key"))),
});
const item = (name) => actor.items.getName(name);
const move = item("Move Object");

// One yield to the page's event loop; a MessageChannel, not setTimeout, which a hidden tab throttles.
const tick = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => resolve(); c.port2.postMessage(0); });
/** Waits, at most three seconds, for a condition; the check after it reports what is shown either way. */
const until = async (test) => {
  for (const end = Date.now() + 3000; Date.now() < end; await tick()) if (test()) return true;
  return false;
};
const squash = (el) => el?.textContent.trim().replace(/\s+/g, " ") ?? null;

await actor.sheet.render({ force: true });
// With no class it opens in Edit mode; these rows are read in Play.
actor.sheet.element.querySelector('[data-action="toggleMode"]').click();
await actor.sheet.render();
actor.sheet.changeTab("force", "primary");
const own = (selector) => actor.sheet.element.querySelector(selector);
const rowOf = (name) => own(`[data-tab="force"].tab [data-item-id="${item(name).id}"].list-row`);
const detail = (name) => rowOf(name).querySelector(".detail");
/** Opens a row by its name, or closes it. */
const expand = async (name, control = "button.nm") => {
  const was = Boolean(detail(name));
  rowOf(name).querySelector(`${control}[data-action="expand"]`).click();
  await until(() => Boolean(detail(name)) !== was);
  return detail(name);
};
const block = (root, name) => root?.querySelector(`[data-block="${name}"]`);
const facts = (root, name) => [...block(root, name)?.querySelectorAll("dt") ?? []].map((dt) => [squash(dt), squash(dt.nextElementSibling)]);
const blocks = (root) => [...root.querySelectorAll(".feat-info > [data-block]")];

const shown = (img) => (img?.complete && img.naturalWidth === 256 ? img.getAttribute("src").split("/").at(-1) : null);
const powerNames = ["Assured Strike", "Force Slam", "Move Object"];
const rowPictures = () => [...powerNames, "Extended Move Object", "Distant Power"].map((name) => shown(rowOf(name).querySelector(".item-img"))).join();
const wantedPictures = "assured-strike.webp,force-slam.webp,move-object.webp,extended-move-object.webp,distant-power.webp";
await until(() => rowPictures() === wantedPictures);
check("each power's, technique's and secret's row has its own picture, loaded", rowPictures() === wantedPictures, { rowPictures: rowPictures() });
check("every row starts closed", !own('[data-tab="force"] .detail'));
const opened = await expand("Move Object");
const using = Object.fromEntries(facts(opened, "using"));
check("a power's name opens its row: its action, its target with the range the character's technique gives and that technique named, each DC with its result, and its text",
  using.Action === "Standard Action" && using.Target === "One character or object within 18 squares, and within line of sight. (Extended Move Object)"
  && facts(opened, "bands").map(([dc]) => dc).join() === "DC 15,DC 20,DC 25,DC 30,DC 35" && facts(opened, "bands")[2][1].startsWith("Can move object up to Huge size")
  && squash(block(opened, "bands")).endsWith("The highest row the check reaches applies."), { using, bands: facts(opened, "bands") });
const text = squash(block(opened, "text"));
check("the text leaves out what is shown above it, and keeps the rest", !/Time:|Targets:|\[Telekinetic\]|up to Huge size \(/.test(text) && text.includes("You telekinetically move a target") && text.includes("optional rule"), { text: text.slice(0, 160) });
check("the pencil is there in Edit mode only", !own('[data-tab="force"] [data-action="openItem"]'));
await expand("Move Object");
const closed = !detail("Move Object");
await expand("Move Object", "button.expander");
check("the name closes the row again, and the arrow opens it too", closed && Boolean(detail("Move Object")), { closed });

await expand("Force Slam");
await expand("Assured Strike");
check("a power with no DCs has no Check results; one with them says the highest row reached applies, Assured Strike too",
  !block(detail("Force Slam"), "bands") && facts(detail("Force Slam"), "using").length === 2 && facts(detail("Assured Strike"), "bands").length === 4 && squash(block(detail("Assured Strike"), "bands")).endsWith("The highest row the check reaches applies."),
  { slam: blocks(detail("Force Slam")).map((b) => b.dataset.block) });
await expand("Extended Move Object");
await expand("Distant Power");
const features = ["Extended Move Object", "Distant Power"].map((name) => ({ name, blocks: blocks(detail(name)).map((b) => b.dataset.block), text: squash(block(detail(name), "text")) }));
check("a technique's and a secret's name open their text", features.every((f) => f.blocks.join() === "text" && f.text.length > 40), features);

// Send to chat, on a power and on a technique.
const sent = [];
for (const name of ["Move Object", "Extended Move Object"]) {
  const made = once("createChatMessage");
  rowOf(name).querySelector('[data-action="useItem"]').click();
  const message = await made;
  const post = document.createElement("div");
  post.innerHTML = message.content;
  sent.push({ id: message.id, target: squash(post.querySelector(".hc-target")), dcs: [...post.querySelectorAll(".bands td:first-child")].map(squash).join(), marked: post.querySelectorAll(".bands tr.reached, .bands tr.dim").length, tables: post.querySelectorAll("table").length, descriptor: post.textContent.includes("[Telekinetic]"), flavor: message.flavor, speaker: message.speaker.alias, rolls: message.rolls.length, text: message.content.includes(name === "Move Object" ? "telekinetically move" : "18 squares") });
}
check("Send to chat posts the power, with its action, and the technique, spoken by the character and rolling nothing",
  sent[0].flavor === "Move Object (Standard Action)" && sent[1].flavor === "Extended Move Object" && sent.every((m) => m.speaker === actor.name && m.rolls === 0 && m.text) && move.system.ready === 1, sent);
check("the power's post has the character's own range and every DC once, none marked, and keeps its descriptor",
  sent[0].target === "One character or object within 18 squares, and within line of sight. (Extended Move Object)" && sent[0].dcs === "DC 15,DC 20,DC 25,DC 30,DC 35" && sent[0].marked === 0 && sent[0].tables === 2 && sent[0].descriptor, sent[0]);
await ChatMessage.deleteDocuments(sent.map((m) => m.id));

// The window, by the pencil.
own('[data-action="toggleMode"]').click();
await until(() => own('[data-tab="force"] [data-action="openItem"]'));
check("in Edit mode a power has a pencil, and a technique, which has no window, has none", Boolean(rowOf("Move Object").querySelector('[data-action="openItem"]')) && !rowOf("Extended Move Object").querySelector('[data-action="openItem"]'));
rowOf("Move Object").querySelector('[data-action="openItem"]').click();
const sheet = move.sheet;
await until(() => sheet.rendered && sheet.element?.querySelector(".hc-item-body"));
const at = (selector) => sheet.element.querySelector(selector);
check("its window shows the same sections as its row, and its descriptor under its name", blocks(sheet.element).map(squash).join("|") === blocks(detail("Move Object")).map(squash).join("|") && blocks(sheet.element).length === 3
  && squash(at(".hc-item-band .tags")) === "Telekinetic", { blocks: blocks(sheet.element).map((b) => b.dataset.block), tags: squash(at(".hc-item-band .tags")) });

await until(() => shown(at(".hc-item-band img")));
check("its window has its picture", shown(at(".hc-item-band img")) === "move-object.webp", { picture: at(".hc-item-band img")?.getAttribute("src") });

const enter = (selector, value) => {
  const input = at(selector);
  if (input.type === "checkbox") input.checked = value; else input.value = value;
  input.dispatchEvent(new Event("change", { bubbles: true }));
};
const press = (selector) => at(selector).click();
const dcs = () => move.system.bands.map((b) => b.dc).join();
const shownDcs = () => [...sheet.element.querySelectorAll('[data-part="dc"]')].map((i) => i.value).join();
press('[data-action="toggleMode"]');
await until(() => at('[data-field="system.action"]'));
check("its edit view holds every field", at('[data-field="system.action"]').value === "Standard Action" && at('[data-field="system.target"]').value.includes("within 12 squares") && shownDcs() === "15,20,25,30,35"
  && [...sheet.element.querySelectorAll("[data-descriptor]")].filter((c) => c.checked).map((c) => c.dataset.descriptor).join() === "telekinetic", { dcs: shownDcs() });

enter('[data-field="system.action"]', "Swift Action");
await until(() => move.system.action === "Swift Action");
enter('[data-field="system.target"]', "One object within 6 squares.");
await until(() => move.system.target === "One object within 6 squares.");
enter('[data-descriptor="darkSide"]', true);
await until(() => move.system.descriptors.length === 2);
await until(() => facts(detail("Move Object"), "using")[0]?.[1] === "Swift Action" && facts(detail("Move Object"), "using")[1]?.[1] === "One object within 6 squares.");
const row = { tags: [...rowOf("Move Object").querySelectorAll(".tag, .cost-tag")].map(squash), using: facts(detail("Move Object"), "using"), text: squash(block(detail("Move Object"), "text")) };
check("the action, the target and a descriptor save, and the row on the sheet follows; its text now shows the printed lines that differ",
  row.tags.join() === "Dark Side,Telekinetic,Swift" && row.using[0]?.[1] === "Swift Action" && row.using[1]?.[1] === "One object within 6 squares." && row.text.includes("Time: Standard Action") && row.text.includes("Targets: One character"), row);
enter('[data-descriptor="darkSide"]', false);
await until(() => move.system.descriptors.length === 1);
check("a descriptor comes off again", move.system.descriptors.join() === "telekinetic", move.system.descriptors);

enter('[data-band="0"] [data-part="dc"]', "40");
await until(() => dcs() === "20,25,30,35,40" && shownDcs() === dcs());
const sorted = { dcs: dcs(), shown: shownDcs(), last: move.system.bands.at(-1).text };
check("a DC changed from 15 to 40 moves below the others with its result", sorted.dcs === "20,25,30,35,40" && sorted.shown === sorted.dcs && sorted.last.includes("up to Medium size"), sorted);
const texts = [];
const real = ui.notifications.warn;
ui.notifications.warn = (message) => { texts.push(message); };
try {
  for (const bad of ["", "ten", "-5"]) {
    enter('[data-band="0"] [data-part="dc"]', bad);
    await until(() => shownDcs() === "20,25,30,35,40");
  }
} finally { ui.notifications.warn = real; }
check("a DC that is not a whole number is refused in words, and the old one comes back", texts.length === 3 && texts[1] === 'A DC is a whole number, like 15; "ten" is not.' && dcs() === "20,25,30,35,40" && shownDcs() === dcs(), { texts, shown: shownDcs() });
press('[data-action="addBand"]');
await until(() => move.system.bands.length === 6 && sheet.element.querySelectorAll(".band-row").length === 6);
enter('[data-band="5"] [data-part="text"]', "Can move a moon.");
await until(() => move.system.bands.at(-1).text === "Can move a moon.");
const added = move.system.bands.at(-1);
press('[data-band="1"] [data-action="removeBand"]');
await until(() => move.system.bands.length === 5 && sheet.element.querySelectorAll(".band-row").length === 5);
check("Add a DC adds one 5 above the highest, its result saves, and the x removes the one beside it", added.dc === 45 && added.text === "Can move a moon." && dcs() === "20,30,35,40,45", { added, dcs: dcs() });

// The same before the last change is saved: a result typed and a DC added at once, then a double click on an x.
enter('[data-band="0"] [data-part="text"]', "Can move a feather.");
press('[data-action="addBand"]');
await until(() => move.system.bands.length === 6);
const quick = { first: move.system.bands[0].text, dcs: dcs() };
const x = at('[data-band="0"] [data-action="removeBand"]');
x.click();
x.click();
await until(() => move.system.bands.length < 6);
// A third change, saved after both clicks have been dealt with.
enter('[data-band="0"] [data-part="text"]', "Can move a chair.");
await until(() => move.system.bands[0].text === "Can move a chair.");
check("a result typed just before Add a DC is kept, and a double click on an x removes one", quick.first === "Can move a feather." && quick.dcs === "20,30,35,40,45,50" && dcs() === "30,35,40,45,50", { quick, dcs: dcs() });

sheet.setPosition({ height: 260 });
const body = at(".hc-item-body");
body.scrollTop = 40;
check("a short window scrolls its body", getComputedStyle(body).overflowY === "auto" && body.scrollHeight > body.clientHeight + 40 && body.scrollTop === 40, { scroll: body.scrollHeight, client: body.clientHeight });
await sheet.close();

// In the compendium: the power's own range, and nothing to edit.
const pack = game.packs.get("holocron.force-powers");
const packed = await pack.getDocument(pack.index.getName("Move Object")._id);
await packed.sheet.render({ force: true });
await until(() => packed.sheet.element?.querySelector(".feat-info"));
const inPack = { target: facts(packed.sheet.element, "using")[1]?.[1], lock: Boolean(packed.sheet.element.querySelector(".lock")) };
check("in the compendium it shows the power's own range, and has no padlock", inPack.target === "One character or object within 12 squares, and within line of sight." && !inPack.lock, inPack);
await packed.sheet.close();
const kinetic = await pack.getDocument(pack.index.getName("Kinetic Combat")._id);
check("the built compendium has Kinetic Combat's action and target", kinetic.system.action === "Standard Action" && kinetic.system.target === "One one-handed Melee Weapon you currently have drawn.", { action: kinetic.system.action, target: kinetic.system.target });

// Someone who may only look: this client is the GM's, so the sheet is told so.
Object.defineProperty(actor.sheet, "isEditable", { get: () => false, configurable: true });
await actor.sheet.render();
await expand("Force Slam");
await expand("Force Slam");
const seen = { sections: blocks(detail("Force Slam") ?? document.createElement("div")).length, live: [...rowOf("Force Slam").querySelectorAll("button, select, input")].filter((c) => !c.disabled).map((c) => c.dataset.action) };
delete actor.sheet.isEditable;
check("someone who may only look can open the row and change nothing", seen.sections === 2 && seen.live.join() === "expand,expand", seen);
await actor.sheet.close();
document.activeElement?.blur();

return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
