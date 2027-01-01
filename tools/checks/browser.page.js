/* global game, Actor, Hooks, ui, foundry, document, Event, DataTransfer, DragEvent, getComputedStyle, fromUuid, HTMLInputElement, MessageChannel, setTimeout, __ONCE__ */
// The compendium browser (mockup 3), driven through its own controls: the Compendium sidebar's
// button, the sheet's Browse buttons, search, filters, Add, and a drag onto the sheet.
//
//   Fixture: a Bothan Jedi 1 holding Force Training (repeatable) and Quick Draw (not). Expected
//   counts are read from the pack indexes, not written here.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const results = [];
const once = __ONCE__;
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
const FLAG = { holocron: { browserFixture: true } };
const old = game.actors.filter((a) => a.getFlag("holocron", "browserFixture")).map((a) => a.id);
if (old.length) await Actor.deleteDocuments(old);
foundry.applications.instances.get("holocron-browser")?.close();

const uuidOf = (pack, name) => game.packs.get(`holocron.${pack}`).index.getName(name)?.uuid;
const source = async (pack, name) => (await fromUuid(uuidOf(pack, name))).toObject();
const jedi = await source("classes", "Jedi");
const actor = await Actor.create({
  name: "Browser Probe", type: "character", flags: FLAG,
  items: [await source("species", "Bothan"), jedi, await source("feats", "Force Sensitivity"), await source("feats", "Force Training"), await source("feats", "Quick Draw")],
});
const jediItem = actor.items.find((i) => i.type === "class");
await actor.update({ "system.progression": [{ class: jediItem.id }] });

const rendered = () => once("renderCompendiumBrowser");
const app = () => foundry.applications.instances.get("holocron-browser");
const el = () => app()?.element;
const text = (sel) => el().querySelector(sel)?.textContent.trim().replace(/\s+/g, " ");
const names = () => [...el().querySelectorAll(".result-row .rname")].map((b) => b.textContent.trim());
const click = async (selector) => {
  const done = rendered();
  el().querySelector(selector).click();
  await done;
};
const type = async (name, value) => {
  const done = rendered();
  const input = el().querySelector(`input[name="${name}"]`);
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await done;
};
const tick = async (name, value, on = true) => {
  const done = rendered();
  const input = el().querySelector(value === null ? `input[name="${name}"]` : `input[name="${name}"][value="${value}"]`);
  input.checked = on;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await done;
};
/** Swaps a control for a copy that belongs to another window's document, as in a detached window. */
const foreign = (input) => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const copy = frame.contentDocument.importNode(input, true);
  input.replaceWith(copy);
  frame.remove();
  return copy;
};
const index = (pack) => [...game.packs.get(`holocron.${pack}`).index];

// The Compendium sidebar's button, which re-renders in place: one button after three renders.
ui.sidebar.changeTab("compendium", "primary");
for (let i = 0; i < 3; i++) await ui.compendium.render({ force: true });
const buttons = document.querySelectorAll(".holocron-browser-button").length;
let shown = rendered();
document.querySelector(".holocron-browser-button").click();
await shown;
const talentTotal = index("talents").length;
check("one Compendium sidebar button after three renders opens the browser on Talents with every talent", buttons === 1 && text(".cb-count") === `${talentTotal} talents`
  && text(".cb-tab.active") === "Talents", { buttons, count: text(".cb-count"), talentTotal });

// The window keeps its order between opens; this run starts from By tree.
await click('[data-action="seg"][data-key="order"][data-value="tree"]');

// Search covers talent and tree names.
await type("q", "dueling");
// In tree order a row's tree is the group head above it.
const treeOf = (row) => { let n = row.previousElementSibling; while (n && !n.classList.contains("group-head")) n = n.previousElementSibling; return n?.dataset.group ?? ""; };
const dueling = { names: names(), count: text(".cb-count"), rows: [...el().querySelectorAll(".result-row")].map((r) => `${r.querySelector(".rname").textContent.trim()} / ${treeOf(r)}`) };
check("searching 'dueling' finds Dueling Stance, and every result's name or tree says dueling", dueling.names.includes("Dueling Stance")
  && dueling.rows.every((r) => /dueling/i.test(r)) && dueling.rows.length < talentTotal, dueling);
await type("q", "");

// A filter in a detached browser: its checkbox can belong to another window.
{
  const box = foreign(el().querySelector('input[name="tree"][value="Alter"]'));
  const stranger = !(box instanceof HTMLInputElement);
  box.checked = true;
  box.dispatchEvent(new Event("change", { bubbles: true }));
  const groupNames = () => [...el().querySelectorAll(".group-head .gname")].map((g) => g.textContent).join();
  for (const end = Date.now() + 3000; groupNames() !== "Alter" && Date.now() < end;) {
    await new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = resolve; c.port2.postMessage(0); });
  }
  check("a tree ticked in a detached window filters the list", stranger && groupNames() === "Alter", { stranger, groups: groupNames().slice(0, 200) });
  if (groupNames() === "Alter") await tick("tree", "Alter", false);
  // Not ticked: draw the filters again, so the steps below do not reuse the swapped checkbox.
  else await app().render({ parts: ["filters"] });
}

// A class tag narrows the trees to the class's own and drops ticks outside them.
const soldierTrees = (await fromUuid(uuidOf("classes", "Soldier"))).system.talentTrees;
await tick("tree", "Alter");
const alterOnly = { count: text(".cb-count"), groups: [...el().querySelectorAll(".group-head .gname")].map((g) => g.textContent) };
await click('[data-action="classTag"][data-value="Soldier"]');
const treeList = [...el().querySelectorAll('input[name="tree"]')].map((i) => i.value);
const groups = [...el().querySelectorAll(".group-head .gname")].map((g) => g.textContent);
check("ticking Alter shows only Alter; the Soldier tag lists only Soldier's trees, drops the Alter tick, and groups only those trees",
  JSON.stringify(alterOnly.groups) === '["Alter"]' && treeList.length === soldierTrees.length && treeList.every((t) => soldierTrees.includes(t))
  && !el().querySelector('input[name="tree"][value="Alter"]') && groups.length > 0 && groups.every((g) => soldierTrees.includes(g)), { alterOnly, treeList, groups, soldierTrees });

// Collapse a group, open a row, then the flat A to Z order.
const firstGroup = groups[0];
await click(`[data-action="group"][data-group="${firstGroup}"]`);
const collapsed = { expanded: el().querySelector(`[data-group="${firstGroup}"]`).getAttribute("aria-expanded"), count: text(`[data-group="${firstGroup}"] .gcount`) };
await click(`[data-action="group"][data-group="${firstGroup}"]`);
const firstRow = el().querySelector(".result-row");
await click(`.result-row[data-uuid="${firstRow.dataset.uuid}"] [data-action="open"]`);
const description = el().querySelector(`.result-row[data-uuid="${firstRow.dataset.uuid}"] .desc`)?.textContent.trim() ?? "";
await click('[data-action="seg"][data-key="order"][data-value="name"]');
const flat = { heads: el().querySelectorAll(".group-head").length, names: names(), tagged: [...el().querySelectorAll(".result-row")].every((r) => r.querySelector(".tag")) };
check("a group collapses keeping its count; a row opens to its text; A to Z is one sorted list with each talent's tree", collapsed.expanded === "false" && Number(collapsed.count) > 0
  && description.length > 20 && flat.heads === 0 && flat.tagged && flat.names.join("|") === [...flat.names].sort((a, b) => a.localeCompare(b)).join("|"), { collapsed, description: description.slice(0, 60), heads: flat.heads });
await app().close();

// From the sheet's Browse powers: Add puts powers on the character, a second Add a copy.
const sheet = actor.sheet;
let wait = once("renderCharacterSheet");
await sheet.render({ force: true });
await wait;
sheet.changeTab("force", "primary");
shown = rendered();
sheet.element.querySelector('[data-action="browse"][data-target="powers"]').click();
await shown;
const banner = text(".cb-banner span");
const moveUuid = uuidOf("force-powers", "Move Object");
const added = async (selector, hook) => {
  const done = Promise.all([once(hook), rendered()]);
  el().querySelector(selector).click();
  await done;
  await new Promise((resolve) => setTimeout(resolve)); // Add answers again once its redraw is over
};
await added(`[data-action="add"][data-uuid="${moveUuid}"]`, "createItem");
await added(`[data-action="add"][data-uuid="${moveUuid}"]`, "updateItem");
const moveObject = actor.items.getName("Move Object");
const badge = text(`.result-row[data-uuid="${moveUuid}"] .badge`);
check("Browse powers opens Force with a banner; Add twice gives Move Object 2 copies and the 'Known, 2 copies' badge", text(".cb-tab.active") === "Force"
  && banner.startsWith("Adding to Browser Probe's Force powers") && moveObject?.system.copies === 2 && badge === "Known, 2 copies", { banner, copies: moveObject?.system.copies, badge });

// What has nothing left without a Condition Track is marked before it is taken, and says so when opened.
{
  const look = async (q) => {
    await type("q", q);
    const row = [...el().querySelectorAll(".result-row")].find((r) => r.querySelector(".rname").textContent.trim() === q);
    return row?.querySelector(".does-nothing")?.textContent.trim() ?? "";
  };
  const opened = async (q) => {
    await look(q);
    await click('.result-row .rname');
    return text('.result-row [data-block="automated"]') ?? "";
  };
  const power = { stun: await look("Force Stun"), lightning: await look("Force Lightning"), says: await opened("Force Stun") };
  await click('[data-action="seg"][data-key="forceSub"][data-value="secrets"]');
  const secret = { badge: await look("Debilitating Power"), other: await look("Distant Power"), says: await opened("Debilitating Power") };
  await click('[data-action="showTab"][data-tab="talents"]');
  const talent = { badge: await look("Stunning Strike"), other: await look("Melee Smash"), says: await opened("Stunning Strike") };
  await click('[data-action="showTab"][data-tab="feats"]');
  const feat = { badge: await look("Shake It Off"), other: await look("Toughness"), says: await opened("Shake It Off") };
  await type("q", "");
  await click('[data-action="showTab"][data-tab="force"]');
  await click('[data-action="seg"][data-key="forceSub"][data-value="powers"]');
  await type("q", "");
  const said = "What the system does Does nothing: there is no Condition Track.";
  check("a power, secret, talent and feat with nothing left are marked '(does nothing)' and say why when opened; ones that work are not",
    power.stun === "(does nothing)" && !power.lightning && [power, secret, talent, feat].every((x) => x.says === said) && [secret, talent, feat].every((x) => x.badge === "(does nothing)" && !x.other), { power, secret, talent, feat });
}

await tick("source", "Telekinetic");
const teleRows = [...el().querySelectorAll(".result-row")].map((r) => [...r.querySelectorAll(".tag")].map((t) => t.textContent));
check("the Telekinetic descriptor leaves only Telekinetic powers", teleRows.length > 0 && teleRows.every((tags) => tags.includes("Telekinetic")), { rows: teleRows.length });
await click('[data-action="seg"][data-key="forceSub"][data-value="techniques"]');
const known = [...el().querySelectorAll(".group-head .gname")].map((g) => g.textContent);
const knownGroup = el().querySelector('.group-head[data-group="For powers you know"]');
const knownRows = [];
for (let n = knownGroup?.nextElementSibling; n && n.classList.contains("result-row"); n = n.nextElementSibling) knownRows.push(n.querySelector(".tag")?.textContent);
check("techniques: 'For powers you know' comes first and holds only Move Object's; Add is here too, its target now techniques", known[0] === "For powers you know"
  && knownRows.length > 0 && knownRows.every((t) => t === "Move Object") && el().querySelector('[data-action="add"]') && text(".cb-banner span").startsWith("Adding to Browser Probe's Force techniques"), { known, knownRows, banner: text(".cb-banner span") });

// Talents: the same, and one with a limit is hidden once it is reached.
{
  await click('[data-action="showTab"][data-tab="talents"]');
  const rows = async (q) => { await type("q", q); return [...el().querySelectorAll(".result-row")].map((r) => [r.querySelector(".rname").textContent.trim(), r.querySelector(".badge.taken")?.textContent.trim() ?? ""]).filter(([n]) => n === q); };
  const defense = await source("talents", "Lightsaber Defense");
  const seen = { before: [await rows("Lightsaber Defense"), await rows("Shoto Focus")] };
  const made = await actor.createEmbeddedDocuments("Item", [defense, await source("talents", "Shoto Focus")]);
  seen.once = [await rows("Lightsaber Defense"), await rows("Shoto Focus")];
  for (let n = 0; n < 2; n++) made.push(...await actor.createEmbeddedDocuments("Item", [defense]));
  seen.three = await rows("Lightsaber Defense");
  await actor.deleteEmbeddedDocuments("Item", made.map((i) => i.id));
  check("talents: Lightsaber Defense taken once shows 'Taken, can repeat' and taken three times, its limit, is hidden; Shoto Focus taken is hidden", JSON.stringify(seen) === JSON.stringify({
    before: [[["Lightsaber Defense", ""]], [["Shoto Focus", ""]]], once: [[["Lightsaber Defense", "Taken, can repeat"]], []], three: [],
  }), seen);
}

// Feats: a taken feat is hidden unless it can be taken again.
await click('[data-action="showTab"][data-tab="feats"]');
await type("q", "");
const featNames = names();
// Two taken feats are not repeatable: Quick Draw and Force Sensitivity.
check("feats: Quick Draw and Force Sensitivity (taken) are hidden, Force Training (taken, repeatable) shows 'Taken, can repeat'", !featNames.includes("Quick Draw")
  && !featNames.includes("Force Sensitivity") && text(`.result-row[data-uuid="${uuidOf("feats", "Force Training")}"] .badge`) === "Taken, can repeat"
  && featNames.length === index("feats").length - 2, { count: featNames.length, total: index("feats").length });

// Feats: the switch, the skill filter, and what clears them. The probe is a Bothan with no trained skill.
{
  const KEY = "browserOnlyQualifiedFeats", before = game.settings.get("holocron", KEY);
  await game.settings.set("holocron", KEY, false);
  await type("q", "");
  const all = names();
  await tick("onlyQualified", null);
  const on = { names: names(), count: text(".cb-count"), stored: game.settings.get("holocron", KEY), talents: game.settings.get("holocron", "browserOnlyQualified") };
  const got = Object.fromEntries(["Bothan Will", "Far Shot", "Distracting Droid", "Ample Foraging"].map((n) => [n, [all.includes(n), on.names.includes(n)]]));
  check("Only feats I qualify for: a Bothan keeps Bothan Will and Far Shot and hides a droid's and an Ewok's feat; talents' own switch is left alone", on.names.length < all.length && on.count.endsWith("you qualify for") && on.stored === true && on.talents === false
    && got["Bothan Will"].join() === "true,true" && got["Far Shot"].join() === "true,true" && got["Distracting Droid"].join() === "true,false" && got["Ample Foraging"].join() === "true,false", { got, all: all.length, on: on.names.length, count: on.count });
  await click('[data-action="clear"]');
  const cleared = { names: names().length, stored: game.settings.get("holocron", KEY) };
  await tick("source", "Pilot");
  const pilot = { names: names(), lines: [...el().querySelectorAll(".result-row .prq")].map((p) => p.textContent), said: [...el().querySelectorAll('.cb-filters .check')].find((l) => l.textContent.includes("Pilot"))?.querySelector(".count").textContent };
  await tick("source", "Ride");
  const both = names().length;
  await click('[data-action="clear"]');
  check("the skill filter: Pilot lists the feats that need it trained, as many as its count says; Ride adds its own; Clear all filters empties both and turns the switch off", cleared.names === all.length && cleared.stored === false
    && pilot.names.length === Number(pilot.said) && pilot.names.length > 0 && pilot.lines.length === pilot.names.length && pilot.lines.every((l) => l.includes("Pilot")) && both > pilot.names.length && names().length === all.length, { cleared, pilot, both, all: all.length });
  await game.settings.set("holocron", KEY, before);
  // Clear all filters is there only where there is more than the search to clear.
  const has = {};
  const see = (k) => { has[k] = Boolean(el().querySelector('[data-action="clear"]')); };
  see("feats");
  await click('[data-action="showTab"][data-tab="equipment"]');
  for (const sub of ["weapons", "armor", "equipment"]) { await click(`[data-action="seg"][data-key="equipSub"][data-value="${sub}"]`); see(sub); }
  const marks = Object.fromEntries([...el().querySelectorAll(".rn")].map((r) => [r.querySelector(".rname").textContent.trim(), r.querySelector(".does-nothing")?.textContent.trim() ?? ""]));
  check("equipment with no effect is marked '(does nothing)', and the rest is not", marks["Spy Bug"] === "(does nothing)" && marks["Ooglith Masquer"] === "(does nothing)" && marks["Biotech Tool Kit"] === "" && Object.values(marks).filter(Boolean).length === 2, { rows: Object.keys(marks).length, marked: Object.keys(marks).filter((n) => marks[n]) });
  await click('[data-action="showTab"][data-tab="force"]');
  for (const sub of ["techniques", "secrets", "powers"]) { await click(`[data-action="seg"][data-key="forceSub"][data-value="${sub}"]`); see(sub); }
  check("Clear all filters shows on Feats, Weapons and Force powers, and not where there is only a search", JSON.stringify(has) === JSON.stringify({ feats: true, weapons: true, armor: false, equipment: false, techniques: false, secrets: false, powers: true }), has);
  await click('[data-action="showTab"][data-tab="feats"]');
}

// A row dragged onto the sheet adds the item.
{
  const data = new DataTransfer();
  el().querySelector(`.result-row[data-uuid="${uuidOf("feats", "Toughness")}"]`).dispatchEvent(new DragEvent("dragstart", { dataTransfer: data, bubbles: true }));
  const created = once("createItem");
  sheet.element.querySelector("section.tab.active").dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true }));
  const item = await created;
  check("dragging Toughness from the browser onto the sheet adds it", item.name === "Toughness" && item.parent === actor, { dragged: data.getData("text/plain") });
}
await app().close();

// Inventory's Browse weapons: the Pistols group, and Add.
sheet.changeTab("inventory", "primary");
shown = rendered();
sheet.element.querySelector('[data-action="browse"][data-target="weapons"]').click();
await shown;
await tick("source", "Pistols");
const pistolTags = [...el().querySelectorAll(".result-row")].map((r) => [...r.querySelectorAll(".tag")].map((t) => t.textContent));
const pistolUuid = uuidOf("weapons", "Sonic Pistol");
await added(`[data-action="add"][data-uuid="${pistolUuid}"]`, "createItem");
check("Browse weapons: the Pistols group leaves only pistols; Add puts the Sonic Pistol in the inventory", pistolTags.length > 0 && pistolTags.every((t) => t.includes("Pistols"))
  && Boolean(actor.items.getName("Sonic Pistol")), { rows: pistolTags.length });
await app().close();

// Species from Build's Change (Edit mode): Denied shows only with the GM's switch; a trait search;
// Add replaces the species and closes the browser.
sheet.changeTab("build", "primary");
wait = once("renderCharacterSheet");
sheet.element.querySelector('[data-action="toggleMode"]').click();
await wait;
shown = rendered();
sheet.element.querySelector('[data-action="browse"][data-target="species"]').click();
await shown;
const species = [...await game.packs.get("holocron.species").getIndex({ fields: ["system.rarity"] })];
const countOf = () => Number(text(".cb-count").split(" ")[0]);
const visible = countOf();
await tick("showDenied", null);
const withDenied = countOf();
await tick("showDenied", null, false);
await type("traitQ", "dark");
const suggestion = el().querySelector('[data-action="traitAdd"]')?.dataset.value;
await click(`[data-action="traitAdd"][data-value="${suggestion}"]`);
const traitRows = [...el().querySelectorAll(".result-row .prq")].map((p) => p.textContent);
const deniedCount = species.filter((s) => s.system?.rarity === "denied").length;
check("species: Denied show only with the switch (by the pack's Denied count); 'dark' suggests a trait whose results all carry it",
  withDenied - visible === deniedCount && visible + deniedCount === species.length && suggestion && traitRows.length > 0 && traitRows.every((t) => t.split(" · ").includes(suggestion)),
  { visible, withDenied, deniedCount, total: species.length, suggestion, rows: traitRows.length });
await click('[data-action="clear"]');
// A species of several sizes shows them all and is under each one's filter: the five droids and the Killik, whose own size field says Medium.
const rowText = (name) => [...el().querySelectorAll(".result-row")].find((r) => r.textContent.includes(name))?.textContent.replace(/\s+/g, " ") ?? "";
await tick("showDenied", null);
await click('[data-action="tag"][data-key="size"][data-value="Large"]');
const bySize = { droid: rowText("2nd-Degree Droid"), killik: rowText("Killik"), human: rowText("Human") };
await click('[data-action="tag"][data-key="size"][data-value="Large"]');
// Grouped by size, the Killik is under every size it can be, and under Large alone with the Large filter.
const underSizes = () => {
  let head = "";
  const found = [];
  for (const row of el().querySelectorAll(".group-head, .result-row")) {
    if (row.matches(".group-head")) head = row.dataset.group;
    else if (row.textContent.includes("Killik")) found.push(head);
  }
  return found.join();
};
await click('[data-action="seg"][data-key="speciesGroup"][data-value="size"]');
const underAll = underSizes();
await click('[data-action="tag"][data-key="size"][data-value="Large"]');
const underLarge = underSizes(), heads = [...el().querySelectorAll(".group-head")].map((h) => h.dataset.group).join();
await click('[data-action="tag"][data-key="size"][data-value="Large"]');
await click('[data-action="seg"][data-key="speciesGroup"][data-value="rarity"]');
check("grouped by size the Killik is under Small, Medium and Large; with the Large filter, under Large, and no other size is a group", underAll === "Small,Medium,Large" && underLarge === "Large" && heads === "Large,Droids", { underAll, underLarge, heads });
await tick("showDenied", null, false);
check("the Large filter lists a droid and the Killik, each tagged Small, Medium and Large, and no Human",
  [bySize.droid, bySize.killik].every((t) => /Small.*Medium.*Large/.test(t)) && bySize.human === "", bySize);
await tick("showDenied", null);
await click('[data-action="clear"]');
check("Clear all filters turns Show Denied off", el().querySelector('[name="showDenied"]').checked === false && countOf() === visible, { shown: countOf(), visible });
const jawaUuid = uuidOf("species", "Jawa");
const replaced = once("deleteItem");
const closed = once("closeCompendiumBrowser");
el().querySelector(`[data-action="add"][data-uuid="${jawaUuid}"]`).click();
await replaced;
await closed;
check("Add on Jawa replaces Bothan and closes the browser", JSON.stringify(actor.items.filter((i) => i.type === "species").map((i) => i.name)) === '["Jawa"]' && !app()?.rendered, {});

// The Build tab's Talent tree access card (the sheet is still in Edit mode on Build). Force
// Sensitivity gives the six Force trees; Jedi Order the three Jedi trees; every Jedi Lightsaber Combat.
const sheetText = (sel) => sheet.element.querySelector(sel)?.textContent.trim().replace(/\s+/g, " ");
const card = () => ({
  total: sheetText('[data-card="trees"] .section-head .hint'),
  groups: Object.fromEntries([...sheet.element.querySelectorAll('[data-card="trees"] .tree-group[data-group]')]
    .map((g) => [g.dataset.group, [...g.querySelectorAll(".chip")].map((c) => `${c.dataset.tree}${c.classList.contains("removed") ? " (removed)" : ""}`)])),
});
const sheetAct = async (selector, setup) => {
  const done = Promise.all([once("updateActor"), once("renderCharacterSheet")]);
  const node = sheet.element.querySelector(selector);
  if (setup) setup(node); else node.click();
  await done;
  await sheet.render();
};
const choose = (value) => (node) => { node.value = value; node.dispatchEvent(new Event("change", { bubbles: true })); };
const jediOrder = card();
await sheetAct('select[name="system.talentAccess.tradition"]', choose("sithOrder"));
const sithUnpicked = { ...card(), hint: sheetText('.tree-group[data-group="Jedi: Sith Order"] .hint') };
await sheetAct('select[name="system.talentAccess.traditionTree"]', choose("Krath"));
const sith = card();
check("tree card: Jedi Order gives 10 trees (6 Force, 3 Jedi, Lightsaber Combat); Sith Order asks for its tree, and Krath replaces the three Jedi trees (8)",
  jediOrder.total === "10 trees" && JSON.stringify(jediOrder.groups["Jedi: Jedi Order"]) === '["Jedi Consular","Jedi Guardian","Jedi Sentinel"]'
  && JSON.stringify(jediOrder.groups["Jedi: every tradition"]) === '["Lightsaber Combat"]' && jediOrder.groups["Force Sensitivity"]?.length === 6
  && sithUnpicked.hint === "Pick the tradition tree above" && sithUnpicked.total === "7 trees" && sith.total === "8 trees"
  && JSON.stringify(sith.groups["Jedi: Sith Order"]) === '["Krath"]', { jediOrder, sithUnpicked, sith });
await sheetAct('[data-action="toggleTree"][data-tree="Alter"]');
const removedAlter = card();
await sheetAct("select.add-tree", (node) => { node.value = "Duelist"; sheet.element.querySelector('[data-action="addTree"]').click(); });
const withDuelist = card();
check("tree card: removing Alter strikes it out (7 trees); adding Duelist puts it under Added by hand (8)", removedAlter.total === "7 trees"
  && removedAlter.groups["Force Sensitivity"].includes("Alter (removed)") && withDuelist.total === "8 trees" && JSON.stringify(withDuelist.groups["Added by hand"]) === '["Duelist"]',
  { removedAlter, withDuelist });

// The browser marks those trees Yours, lists them first, and its switch keeps only them.
const switchBefore = game.settings.get("holocron", "browserOnlyMine");
await game.settings.set("holocron", "browserOnlyMine", false);
sheet.changeTab("force", "primary");
shown = rendered();
sheet.element.querySelector('[data-action="browse"][data-target="powers"]').click();
await shown;
await click('[data-action="showTab"][data-tab="talents"]');
await click('[data-action="seg"][data-key="order"][data-value="tree"]');
const yours = () => [...el().querySelectorAll(".group-head")].filter((g) => g.querySelector(".badge.mine")).map((g) => g.dataset.group);
const allHeads = [...el().querySelectorAll(".group-head")].map((g) => g.dataset.group);
const mineFirst = { yours: yours(), firstHeads: allHeads.slice(0, yours().length) };
await tick("onlyMine", null);
const onlyMine = { heads: [...el().querySelectorAll(".group-head")].map((g) => g.dataset.group), count: text(".cb-count"), stored: game.settings.get("holocron", "browserOnlyMine") };
const expected = ["Control", "Dark Side", "Duelist", "Guardian Spirit", "Krath", "Light Side", "Lightsaber Combat", "Sense"];
check("browser: the card's 8 trees are Yours and come first; the switch keeps only them and is stored for this player",
  JSON.stringify([...mineFirst.yours].sort()) === JSON.stringify(expected) && JSON.stringify(mineFirst.firstHeads) === JSON.stringify(mineFirst.yours)
  && JSON.stringify([...onlyMine.heads].sort()) === JSON.stringify(expected) && onlyMine.count.endsWith("in your trees") && onlyMine.stored === true, { mineFirst, onlyMine });
await tick("onlyMine", null, false);

// Prerequisite markers, read off the probe's real items: it knows Move Object, not Mind Trick, has no
// Telekinetic Power talent, and its Sith Order tradition with Krath unlocks the Krath tree.
const qualifiedBefore = game.settings.get("holocron", "browserOnlyQualified");
await game.settings.set("holocron", "browserOnlyQualified", false);
await type("q", "");
const marker = (name) => {
  const row = el().querySelector(`.result-row[data-uuid="${uuidOf("talents", name)}"]`);
  return { badge: row?.querySelector(".badge.unmet")?.textContent ?? "", miss: [...(row?.querySelectorAll(".prq .miss") ?? [])].map((m) => m.textContent), line: row?.querySelector(".prq")?.textContent.trim() };
};
const suppress = marker("Suppress Force");
const massive = marker("Move Massive Object");
const krathSurge = marker("Krath Surge");
check("markers: Suppress Force lacks Influence Savant and Mind Trick; Move Massive Object lacks only Telekinetic Power (Move Object is known); Krath Surge is met through the tradition",
  suppress.badge === "Prereq not met" && JSON.stringify(suppress.miss) === '["Influence Savant talent","Mind Trick force power"]'
  && massive.badge === "Prereq not met" && JSON.stringify(massive.miss) === '["Telekinetic Power talent"]'
  && krathSurge.badge === "" && krathSurge.miss.length === 0 && krathSurge.line === "Needs: a member of The Krath", { suppress, massive, krathSurge });
await tick("onlyQualified", null);
const qualified = { count: text(".cb-count"), names: names(), stored: game.settings.get("holocron", "browserOnlyQualified") };
check("Only talents I qualify for hides Suppress Force and Move Massive Object, keeps Krath Surge, and no row left is marked", qualified.count.endsWith("you qualify for")
  && !qualified.names.includes("Suppress Force") && !qualified.names.includes("Move Massive Object") && qualified.names.includes("Krath Surge")
  && !el().querySelector(".badge.unmet") && qualified.stored === true, { count: qualified.count, stored: qualified.stored });
await tick("onlyMine", null);
const bothOn = ["browserOnlyMine", "browserOnlyQualified"].map((k) => game.settings.get("holocron", k));
await click('[data-action="clear"]');
const bothOff = ["browserOnlyMine", "browserOnlyQualified"].map((k) => game.settings.get("holocron", k));
check("Clear all filters turns both talent switches off", bothOn.join() === "true,true" && bothOff.join() === "false,false" && !el().querySelector('[name="onlyMine"]:checked, [name="onlyQualified"]:checked'), { bothOn, bothOff });
await app().close();
await game.settings.set("holocron", "browserOnlyMine", switchBefore);
await game.settings.set("holocron", "browserOnlyQualified", qualifiedBefore);

// Level slots (mockup 1's Progression), on a fresh Human with INT 14, built through the sheet.
{
  const probe = await Actor.create({ name: "Slot Probe", type: "character", flags: FLAG, system: { abilities: { int: { base: 14 } } }, items: [await source("species", "Human")] });
  const s2 = probe.sheet;
  const sheetRendered = () => once("renderCharacterSheet");
  let w = sheetRendered();
  await s2.render({ force: true });
  await w;
  const q = (sel) => s2.element.querySelector(sel);
  // Waits are registered before the action fires. "render" is a step that only re-renders the sheet
  // (starting a level-up, choosing a class after level 1); `until` waits for a hook call that passes a test.
  const until = (hook, test) => new Promise((resolve) => {
    const id = Hooks.on(hook, (...args) => { if (test(...args)) { Hooks.off(hook, id); resolve(args[0]); } });
  });
  const settle = async (hook, fire) => {
    const done = hook === "render" ? sheetRendered() : once(hook);
    fire();
    await done;
    await s2.render();
  };
  const opened = { tab: s2.tabGroups.primary, lock: q('[data-action="toggleMode"]').textContent.trim(), line: q(".char-line").textContent.includes("Level 1"), state: q(".hc-sidebar .state, .state")?.textContent.trim() ?? "none", classes: [...s2.element.querySelectorAll(".first-classes b")].map((b) => b.textContent) };
  check("a character with no class opens on Build in Edit mode at level 1, without a hit point badge, and offers the four base classes", opened.tab === "build" && opened.lock === "Edit" && opened.line && opened.state === "none"
    && opened.classes.join() === "Jedi,Noble,Smuggler,Soldier", opened);
  // Level 1: Jedi from its button, clicked twice; its starting feat Force Sensitivity is created after the level.
  {
    const granted = until("createItem", (item) => item.name === "Force Sensitivity" && item.parent === probe);
    q(`.first-classes [data-uuid="${uuidOf("classes", "Jedi")}"]`).click();
    q(`.first-classes [data-uuid="${uuidOf("classes", "Jedi")}"]`).click();
    await granted;
    await s2.render();
  }
  const slotsAt = (level) => [...q(`.level-row[data-level="${level}"]`).querySelectorAll(".slot")].filter((x) => !x.matches(".hp-edit") && !x.querySelector(".hp-result"))
    .map((x) => `${x.querySelector(".kind").textContent}: ${x.textContent.replace(x.querySelector(".kind").textContent, "").trim()}${x.classList.contains("granted") ? " (granted)" : ""}`);
  const level1 = slotsAt(1);
  check("level 1 Jedi on a Human, its button clicked twice: one Jedi, one level, the starting feat Force Sensitivity granted, with empty species feat, feat and talent slots",
    JSON.stringify(level1) === '["Starting feat: Force Sensitivity (granted)","Species feat: Choose","Feat: Choose","Talent: Choose"]' && probe.items.filter((i) => i.name === "Force Sensitivity").length === 1
    && probe.items.filter((i) => i.type === "class").length === 1 && probe._source.system.progression.length === 1, { level1, items: probe.items.map((i) => i.name) });
  const levelPicture = q('.level-row[data-level="1"] .lvl .item-img')?.getAttribute("src");
  check("the level's row shows its class's picture", levelPicture === "systems/holocron/icons/classes/jedi.webp", { levelPicture });

  // Fill a slot through the browser: the slot's button, then Add on its tab, which closes the window.
  const fill = async (kind, uuid, hook) => {
    shown = rendered();
    q(`.level-row [data-action="fillSlot"][data-kind="${kind}"]`).click();
    await shown;
    const opened = { tab: text(".cb-tab.active"), banner: text(".cb-banner span"), button: text(".cb-banner button") };
    const closed = once("closeCompendiumBrowser");
    await settle(hook, () => el().querySelector(`[data-action="add"][data-uuid="${uuid}"]`).click());
    await closed;
    return opened;
  };
  const featOpen = await fill("feat", uuidOf("feats", "Force Training"), "createItem");
  const afterTraining = slotsAt(1);
  const training = probe.items.getName("Force Training");
  check("the Feat slot opens Feats to fill level 1's feat; Force Training fills it, records the slot, and gives 3 Force power slots (1 + INT 2)",
    featOpen.tab === "Feats" && featOpen.banner === "Filling Slot Probe's level 1 feat. Pick one and press Add." && featOpen.button === "Cancel"
    && JSON.stringify(training?.getFlag("holocron", "slot")) === '{"level":1,"kind":"feat"}' && afterTraining.includes("Feat: Force Training")
    && afterTraining.filter((x) => x === "Force power: Choose").length === 3, { featOpen, afterTraining });
  await fill("power", uuidOf("force-powers", "Move Object"), "createItem");
  const afterPower = slotsAt(1);
  await fill("talent", uuidOf("talents", "Dueling Stance"), "createItem").then(() => null);
  const afterTalent = slotsAt(1);
  check("a power slot takes Move Object (two left), and the talent slot Dueling Stance with its tree", afterPower.filter((x) => x === "Force power: Choose").length === 2
    && afterPower.includes("Force power: Move Object") && afterTalent.includes("Talent: Dueling Stance Lightsaber Combat"), { afterPower, afterTalent });

  // The other tabs read the level from Build's slots.
  const listed = (key) => [...q(`[data-list="${key}"]`).querySelectorAll(".list-row")].map((r) => `${r.querySelector(".at-level").textContent.trim()}: ${r.querySelector(".nm").textContent.trim()}`);
  const firstLevels = { feats: listed("feats"), talents: listed("talents"), powers: listed("powers") };
  check("Talents & Feats and Force show Level 1 beside the starting feat and what the slots took",
    JSON.stringify(firstLevels) === '{"feats":["Level 1: Force Sensitivity","Level 1: Force Training"],"talents":["Level 1: Dueling Stance"],"powers":["Level 1: Move Object"]}', { firstLevels });

  // From a Jedi talent slot a Soldier tree is marked, never blocked.
  await settle("render", () => q('[data-action="levelUpStart"]').click());
  await settle("render", () => q(`[data-action="levelClass"][data-class-id="${probe.items.find((i) => i.type === "class").id}"]`).click());
  await settle("updateActor", () => q('[data-action="levelHp"][data-mode="average"]').click());
  const level2 = slotsAt(2);
  shown = rendered();
  q('.level-row[data-level="2"] [data-action="fillSlot"][data-kind="talent"]').click();
  await shown;
  await click('[data-action="seg"][data-key="order"][data-value="tree"]');
  const commando = el().querySelector('.group-head[data-group="Commando"] .badge.warn')?.textContent;
  const consular = el().querySelector('.group-head[data-group="Jedi Consular"] .badge.mine')?.textContent;
  await app().close();
  check("level 2 (Jedi 2) earns a class feat and a talent; from its talent slot Commando reads 'Not a Jedi tree' and Jedi Consular 'Yours'",
    JSON.stringify(level2) === '["Class feat: Choose","Talent: Choose"]' && commando === "Not a Jedi tree" && consular === "Yours", { level2, commando, consular });

  // A granted feat frees the pick (rulings.md, Classes): Quick Draw as the species feat, then Smuggler 1 grants it.
  await fill("speciesFeat", uuidOf("feats", "Quick Draw"), "createItem");
  const picked = slotsAt(1).find((x) => x.startsWith("Species feat"));
  await settle("render", () => q('[data-action="levelUpStart"]').click());
  await settle("render", () => { const sel = q("select.level-class"); sel.value = uuidOf("classes", "Smuggler"); sel.dispatchEvent(new Event("change", { bubbles: true })); });
  await settle("updateActor", () => q('[data-action="levelHp"][data-mode="average"]').click());
  const level3 = slotsAt(3);
  const freed = slotsAt(1).find((x) => x.startsWith("Species feat"));
  check("Quick Draw picked as the species feat, then Smuggler 1 at level 3 grants it: level 3 shows it granted, and the species feat slot is empty again",
    picked === "Species feat: Quick Draw" && level3[0] === "Starting feat: Quick Draw (granted)" && freed === "Species feat: Choose"
    && probe.items.filter((i) => i.name === "Quick Draw").length === 1, { picked, level3, freed });

  // Force Training again at level 3: Battle Strike sorts before Move Object, and each stays at the
  // level it was taken. A second copy of Move Object at 3 shows both levels.
  const fillAt = async (level, kind, uuid, hook) => {
    shown = rendered();
    q(`.level-row[data-level="${level}"] [data-action="fillSlot"][data-kind="${kind}"]`).click();
    await shown;
    const closed = once("closeCompendiumBrowser");
    await settle(hook, () => el().querySelector(`[data-action="add"][data-uuid="${uuid}"]`).click());
    await closed;
  };
  await fillAt(3, "feat", uuidOf("feats", "Force Training"), "createItem");
  await fillAt(3, "power", uuidOf("force-powers", "Battle Strike"), "createItem");
  const apart = listed("powers");
  await fillAt(3, "power", uuidOf("force-powers", "Move Object"), "updateItem");
  const powerSlots = (level) => slotsAt(level).filter((x) => x.startsWith("Force power")).map((x) => x.slice(13));
  const twice = { powers: listed("powers"), at1: powerSlots(1), at3: powerSlots(3), flag: probe.items.getName("Move Object").getFlag("holocron", "slot") };
  check("Battle Strike taken at 3 leaves Move Object at 1, on Build and on the Force tab; Move Object again at 3 reads Level 1, 3",
    apart.join() === "Level 3: Battle Strike,Level 1: Move Object" && twice.powers.join() === "Level 3: Battle Strike,Level 1, 3: Move Object"
    && twice.at1.join() === "Move Object,Choose,Choose" && twice.at3.join() === "Battle Strike,Move Object,Choose", { apart, twice });
  await settle("updateItem", () => q(`[data-action="removeCopy"][data-item-id="${probe.items.getName("Move Object").id}"]`).click());
  const removed = { powers: listed("powers"), at3: powerSlots(3) };
  await fillAt(1, "power", uuidOf("force-powers", "Move Object"), "updateItem");
  check("removing a copy drops the level taken last; taking it again at 1 leaves nothing at 3", removed.powers.join() === "Level 3: Battle Strike,Level 1: Move Object"
    && removed.at3.join() === "Battle Strike,Choose,Choose" && listed("powers").join() === "Level 3: Battle Strike,Level 1: Move Object" && powerSlots(1).join() === "Move Object,Move Object,Choose",
    { removed, after: listed("powers"), at1: powerSlots(1) });

  // A feat dragged from another character leaves that character's slot behind. By name it would come first.
  {
    const other = await Actor.create({ name: "Slot Probe Two", type: "character", flags: FLAG });
    const [lent] = await other.createEmbeddedDocuments("Item", [foundry.utils.mergeObject(await source("feats", "Combat Reflexes"), { flags: { holocron: { slot: { level: 1, kind: "feat" } } } })]);
    const data = new DataTransfer();
    data.setData("text/plain", JSON.stringify(lent.toDragData()));
    await settle("createItem", () => q("section.tab.active").dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true })));
    const feats = listed("feats");
    check("feats are in the order they were taken; one dragged from another character, taken there at level 1, reads Granted and comes last",
      feats.join() === "Level 1: Force Sensitivity,Level 1: Force Training,Level 3: Force Training,Level 3: Quick Draw,Granted: Combat Reflexes" && !probe.items.getName("Combat Reflexes").getFlag("holocron", "slot"), { feats });
    await other.delete();

    // It can take an empty slot: the browser offers it from there, and Add moves it in. Force Sensitivity and
    // Quick Draw have no level either, but the classes gave them.
    const offered = (name) => el().querySelector(`[data-action="add"][data-uuid="${uuidOf("feats", name)}"]`)?.closest(".result-row");
    shown = rendered();
    q('.level-row[data-level="1"] [data-action="fillSlot"][data-kind="speciesFeat"]').click();
    await shown;
    const rows = { dropped: offered("Combat Reflexes")?.textContent.includes("On your sheet, no level"), starting: Boolean(offered("Force Sensitivity") || offered("Quick Draw")) };
    const closed = once("closeCompendiumBrowser");
    await settle("updateItem", () => offered("Combat Reflexes").querySelector('[data-action="add"]').click());
    await closed;
    const placed = { feats: listed("feats"), slot: slotsAt(1).find((x) => x.startsWith("Species feat")), copies: probe.items.filter((i) => i.name === "Combat Reflexes").length };
    check("an empty slot offers the dropped feat, marked, and not what a class gave; Add moves it in and adds no second one",
      rows.dropped && !rows.starting && placed.slot === "Species feat: Combat Reflexes" && placed.copies === 1 && placed.feats.includes("Level 1: Combat Reflexes"), { rows, placed });
  }

  // Languages: one line, the species language, the trade language and the GM's, once each.
  const spoken = () => q('[data-card="languages"] [data-resource="speaks"]')?.textContent.replace(/\s+/g, " ").trim();
  const human = spoken();
  const controls = () => q('[data-card="languages"]').querySelectorAll("select, input").length;
  const edits = [controls()];
  await probe.update({ "system.languages": { alsoSpeaks: "Huttese", other: "Sith, huttese" } });
  await s2.render();
  const three = spoken();
  await probe.items.find((i) => i.type === "species").update({ name: "Talz", "system.language": "" });
  await s2.render();
  const named = spoken();
  edits.push(controls());
  check("Languages lists what the character speaks on one line: a Human's Galactic Basic and the GM's, with no trade language to pick; a Talz's own, the trade language and the GM's",
    human === "SpeaksGalactic Basic" && three === "SpeaksGalactic Basic, Sith, huttese" && named === "SpeaksTalz, Huttese, Sith" && edits.join() === "1,2", { human, three, named, edits });

  // In Play mode an empty slot is text, not a button.
  w = sheetRendered();
  q('[data-action="toggleMode"]').click();
  await w;
  const playSlot = q('.level-row[data-level="2"] .slot.empty');
  check("in Play mode an empty slot reads 'Choose in Edit mode' and opens nothing", playSlot?.tagName === "SPAN" && playSlot.textContent.includes("Choose in Edit mode")
    && !q('[data-action="fillSlot"]'), { tag: playSlot?.tagName });
  check("in Play mode the Languages card has the line and no controls", spoken() === "SpeaksTalz, Huttese, Sith" && !q('[data-card="languages"]').querySelector("select, input"), { spoken: spoken() });

  // The trade language, asked for in Play mode from INT 10.
  const speciesItem = probe.items.find((i) => i.type === "species");
  await speciesItem.update({ name: "Bothan", "system.language": "Bothese" });
  const intBase = probe._source.system.abilities.int.base;
  const intAt = async (score) => {
    await probe.update({ "system.abilities.int.base": probe._source.system.abilities.int.base + score - probe.system.languageTier.effectiveInt.total });
    await s2.render();
    return probe.system.languageTier.effectiveInt.total;
  };
  const ask = () => q('[data-card="languages"] [data-action="pickLanguage"]');
  const picker = () => q('[data-card="languages"] select[name="system.languages.alsoSpeaks"]');
  const nine = { int: await intAt(9), line: spoken(), asks: Boolean(ask()) };
  check("at INT 9 no trade language is asked for, and one picked earlier is not listed", nine.int === 9 && nine.line === "SpeaksBothese, Sith, huttese" && !nine.asks, nine);
  await probe.update({ "system.languages": { alsoSpeaks: "", other: "" } });
  const ten = { int: await intAt(10), line: spoken(), text: ask()?.textContent, closed: !picker() };
  w = sheetRendered();
  ask()?.click();
  await w;
  const offered = [...picker()?.options ?? []].map((o) => o.textContent);
  check("at INT 10 'Choice not set' opens a picker with Galactic Basic, Huttese and Ryl", ten.int === 10 && ten.text === "Choice not set" && ten.closed && offered.join() === "Choose one,Galactic Basic,Huttese,Ryl" && !ask(), { ten, offered });
  if (picker()) {
    picker().value = "Ryl";
    await settle("updateActor", () => picker().dispatchEvent(new Event("change", { bubbles: true })));
    await s2.render();
  }
  check("picking one saves it, lists it and closes the picker", probe._source.system.languages.alsoSpeaks === "Ryl" && spoken() === "SpeaksBothese, Ryl" && !picker() && !ask(), { stored: probe._source.system.languages.alsoSpeaks, line: spoken() });
  // Linguist, at INT 8: +4 for understanding only, so no trade language, and one language of any kind.
  const [feat] = await probe.createEmbeddedDocuments("Item", [await source("feats", "Linguist")]);
  await probe.update({ "system.abilities.int.base": probe._source.system.abilities.int.base - 2 });
  await s2.render();
  const eight = { speaking: probe.system.languageTier.speakingInt, understands: probe.system.languageTier.effectiveInt.total, line: spoken() };
  w = sheetRendered();
  ask()?.click();
  await w;
  const typed = q('[data-card="languages"] select[name="system.languages.linguist"]');
  const trade8 = Boolean(picker());
  if (typed) {
    typed.value = "Shyriiwook";
    await settle("updateActor", () => typed.dispatchEvent(new Event("change", { bubbles: true })));
    await s2.render();
  }
  check("Linguist at INT 8 asks for one language of any kind and no trade language; choosing it from the list saves it and lists it", eight.speaking === 8 && eight.understands === 12
    && eight.line === "SpeaksBothese Choice not set" && typed && !trade8 && spoken() === "SpeaksBothese, Shyriiwook" && !ask(), { eight, trade8, line: spoken() });
  await probe.update({ "system.abilities.int.base": probe._source.system.abilities.int.base + 2 });
  await s2.render();
  check("with INT 10 and Linguist a Bothan speaks three: Bothese, the trade language and Linguist's", spoken() === "SpeaksBothese, Ryl, Shyriiwook", { line: spoken() });
  // Human, Hutt and Twi'lek speak only their own language, whatever was picked before; Linguist still adds one.
  const own = [];
  for (const [name, language] of [["Human", "Galactic Basic"], ["Hutt", "Huttese"], ["Twi'lek", "Ryl"]]) {
    await probe.update({ "system.languages.alsoSpeaks": language === "Ryl" ? "Huttese" : "Ryl" });
    await speciesItem.update({ name, "system.language": language });
    await s2.render();
    own.push({ line: spoken(), want: `Speaks${language}, Shyriiwook`, asks: Boolean(ask()), hint: q('[data-card="languages"] .hint').textContent });
  }
  check("a Human, a Hutt and a Twi'lek speak their own language and Linguist's, with no trade language listed or asked for", own.length === 3
    && own.every((o) => o.line === o.want && !o.asks && o.hint.startsWith("Its own language is a trade language already, so it adds no other. Linguist adds one more")), own);
  await probe.update({ "system.languages.alsoSpeaks": "Ryl" });
  await speciesItem.update({ name: "Bothan", "system.language": "Bothese" });
  await feat.delete();
  await s2.render();
  check("without the feat its language is not listed", spoken() === "SpeaksBothese, Ryl", { line: spoken() });
  await probe.update({ "system.abilities.int.base": intBase });
  await s2.close();
}

// Choice feats (the fork's dialog, replicated): dropped on a Jedi, which is proficient with Advanced
// Melee, Lightsabers, Pistols and Simple Weapons (the house class table).
{
  const probe = await Actor.create({ name: "Choice Probe", type: "character", flags: FLAG, items: [await source("species", "Human"), await source("classes", "Jedi")] });
  await probe.update({ "system.progression": [{ class: probe.items.find((i) => i.type === "class").id }] });
  const s3 = probe.sheet;
  let w = once("renderCharacterSheet");
  await s3.render({ force: true });
  await w;
  s3.changeTab("build", "primary");
  // Drops a compendium feat and answers its dialog: a value to choose, or null to cancel.
  const dropChoosing = async (pack, name, answer) => {
    const dialogShown = once("renderDialogV2");
    const data = new DataTransfer();
    data.setData("text/plain", JSON.stringify({ type: "Item", uuid: uuidOf(pack, name) }));
    s3.element.querySelector("section.tab.active").dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true }));
    const dialog = await dialogShown;
    const offered = [...dialog.element.querySelectorAll('select[name="choice"] option')].map((o) => o.textContent);
    const created = answer ? once("createItem") : null;
    const closed = once("closeDialogV2");
    if (answer) dialog.element.querySelector('select[name="choice"]').value = answer;
    dialog.element.querySelector(`[data-action="${answer ? "ok" : "cancel"}"]`).click();
    await closed;
    const item = created ? await created : null;
    await s3.render();
    return { offered, item };
  };
  const featNames = () => [...s3.element.querySelectorAll('[data-list="feats"] .nm')].map((n) => n.textContent.trim());
  const first = await dropChoosing("feats", "Weapon Focus", "lightsabers");
  const second = await dropChoosing("feats", "Weapon Focus", null);
  check("Weapon Focus offers the Jedi's proficient groups; Lightsabers is stored and shown; a second offers the rest, and Cancel adds nothing",
    JSON.stringify(first.offered) === '["Simple Weapons","Advanced Melee Weapons","Lightsabers","Pistols"]' && first.item?.system.choice === "lightsabers"
    && featNames().includes("Weapon Focus (Lightsabers)") && JSON.stringify(second.offered) === '["Simple Weapons","Advanced Melee Weapons","Pistols"]'
    && probe.items.filter((i) => i.name === "Weapon Focus").length === 1, { first: first.offered, second: second.offered, feats: featNames() });
  const spec = await dropChoosing("feats", "Weapon Specialization", "lightsabers");
  check("Weapon Specialization offers only the groups with Weapon Focus", JSON.stringify(spec.offered) === '["Lightsabers"]' && spec.item?.system.choice === "lightsabers", { offered: spec.offered });

  // The choices drive the bonuses, read off the Play tab: Weapon Focus "+1 bonus on all attack rolls"
  // and Weapon Specialization "+2 bonus on damage rolls", with Lightsabers only. STR and DEX are both
  // 10, so without them the lightsaber's and the pistol's attacks are equal.
  {
    // Found by name: the created array's order is not the order passed in.
    const made = await probe.createEmbeddedDocuments("Item", [await source("weapons", "Lightsaber"), await source("weapons", "Blaster Pistol")]);
    const saber = made.find((i) => i.name === "Lightsaber"), pistol = made.find((i) => i.name === "Blaster Pistol");
    await s3.render();
    s3.changeTab("play", "primary");
    const row = (item) => {
      const r = s3.element.querySelector(`[data-tab="play"] .list-row[data-item-id="${item.id}"]`);
      const [attack, damage] = [...r.querySelectorAll(".meta b")];
      return { attack: Number(attack.textContent), tooltip: attack.dataset.tooltipHtml, damage: damage.textContent.trim() };
    };
    const s = row(saber), p = row(pistol);
    s3.changeTab("effects", "primary");
    const focusText = [...s3.element.querySelectorAll('[data-list="item-effects"] .list-row')].find((r) => r.querySelector(".nm").textContent.trim() === "Weapon Focus")?.querySelector(".meta").textContent.trim();
    check("Weapon Focus (Lightsabers) adds 1 to lightsaber attacks only, named in the tooltip; Weapon Specialization adds 2 to its damage; the Effects tab reads '+1 attack with Lightsabers'",
      s.attack === p.attack + 1 && s.tooltip.includes("Weapon Focus") && !p.tooltip.includes("Weapon Focus") && s.damage === "3d8 + 2" && p.damage === "3d6"
      && focusText === "+1 attack with Lightsabers", { saber: s, pistol: { attack: p.attack, damage: p.damage }, focusText });
    s3.changeTab("build", "primary");
  }
  {
    // The warning is caught at ui.notifications.warn, which is put back by identity afterwards.
    const original = ui.notifications.warn;
    let warning = "";
    const warned = new Promise((resolve) => {
      ui.notifications.warn = function (message, ...rest) { warning = String(message); resolve(); return original.call(this, message, ...rest); };
    });
    const before = probe.items.size;
    const data = new DataTransfer();
    data.setData("text/plain", JSON.stringify({ type: "Item", uuid: uuidOf("feats", "Exotic Weapon Proficiency") }));
    s3.element.querySelector("section.tab.active").dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true }));
    await warned;
    if (ui.notifications.warn !== original) ui.notifications.warn = original;
    check("Exotic Weapon Proficiency has nothing to offer: a warning says why and nothing is added", probe.items.size === before
      && warning === "Exotic Weapon Proficiency: Choice Probe has nothing to choose: the weapon table has no exotic weapons.", { warning });
  }
  // The prerequisite marker reads the stored choice: Twin Attack (Lightsabers) needs Weapon Focus (Lightsabers).
  const twinMarker = async () => {
    shown = rendered();
    s3.element.querySelector('[data-action="browse"][data-target="powers"]').click();
    await shown;
    await click('[data-action="showTab"][data-tab="talents"]');
    await type("q", "twin attack");
    const badge = el().querySelector(`.result-row[data-uuid="${uuidOf("talents", "Twin Attack (Lightsabers)")}"] .badge.unmet`)?.textContent ?? "";
    await app().close();
    return badge;
  };
  const metWithLightsabers = await twinMarker();
  await probe.items.getName("Weapon Focus").update({ "system.choice": "pistols" });
  const unmetWithPistols = await twinMarker();
  check("Twin Attack (Lightsabers) is met with Weapon Focus (Lightsabers), and marked once the choice is Pistols", metWithLightsabers === "" && unmetWithPistols === "Prereq not met",
    { metWithLightsabers, unmetWithPistols });

  // A Skill Focus with no choice, as an item from before the picker arrives: its row says so, and opening it offers the choice.
  // Skill Focus offers trained skills, so the probe is trained in Use the Force first.
  await probe.update({ "system.skills.useTheForce.trained": true });
  const [bare] = await probe.createEmbeddedDocuments("Item", [await source("feats", "Skill Focus")]);
  await s3.render();
  const utfBefore = Number(s3.element.querySelector('[data-tab="play"] .skill[data-skill="useTheForce"] .total')?.textContent);
  const rowOf = () => s3.element.querySelector(`[data-list="feats"] [data-item-id="${bare.id}"]`);
  const playNote = rowOf()?.querySelector(".end")?.textContent.trim();
  w = once("renderCharacterSheet");
  rowOf().querySelector('button.unset[data-action="expand"]').click();
  await w;
  const pick = rowOf().querySelector('.detail [data-block="taken"] select');
  const offered = [...pick.options].map((o) => o.value);
  const updated = once("updateItem");
  pick.value = "useTheForce";
  pick.dispatchEvent(new Event("change", { bubbles: true }));
  await updated;
  await s3.render();
  check("a Skill Focus with no choice reads 'Choice not set'; that opens its row, which offers trained skills and stores Use the Force",
    playNote === "Choice not set" && offered.includes("useTheForce") && bare.system.choice === "useTheForce"
    && rowOf()?.querySelector(".nm").textContent.trim() === "Skill Focus (Use the Force)" && !rowOf()?.querySelector("button.unset"), { playNote, offered });
  // Skill Focus "+5 competence bonus on all Skill Checks made with that Skill": before the choice was set
  // it added nothing, now Use the Force reads 5 more, named in its tooltip.
  const utf = () => s3.element.querySelector('[data-tab="play"] .skill[data-skill="useTheForce"] .total');
  const utfAfter = { total: Number(utf()?.textContent), tooltip: utf()?.dataset.tooltipHtml ?? "" };
  check("Skill Focus (Use the Force) adds +5 competence to Use the Force, named in the tooltip", utfAfter.total === utfBefore + 5 && utfAfter.tooltip.includes("Skill Focus"),
    { before: utfBefore, after: utfAfter.total });
  await s3.close();
}

// A droid's systems from Build come installed; from the Inventory they wait to be. Its Small size trains Stealth free.
{
  const soldier = await source("classes", "Soldier");
  const droid = await Actor.create({ name: "Droid Probe", type: "character", flags: FLAG, items: [await source("species", "4th-Degree Droid"), soldier], system: { speciesSize: "small" } });
  await droid.update({ "system.progression": [{ class: droid.items.find((i) => i.type === "class").id }] });
  const s4 = droid.sheet;
  await s4.render({ force: true });
  s4.element.querySelector('[data-action="toggleMode"]').click();
  const until = async (test) => { for (const end = Date.now() + 5000; !test() && Date.now() < end;) await new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = resolve; c.port2.postMessage(0); }); };
  const chip = () => s4.element.querySelector('.still [data-target="droid"]');
  const kinds = () => [...s4.element.querySelectorAll(".still .slot .kind")].map((k) => k.textContent.trim());
  await until(chip);
  const first = { text: chip()?.textContent.trim(), kinds: kinds() };
  const add = async (button, name) => {
    shown = rendered();
    button.click();
    await shown;
    const banner = text(".cb-banner") ?? el().textContent.match(/Adding to[^.]*[.]/)?.[0];
    const row = [...el().querySelectorAll(".result-row")].find((r) => r.querySelector(".rname").textContent.trim() === name);
    row.querySelector('[data-action="add"]').click();
    await until(() => droid.items.getName(name));
    await app().close();
    return { banner, installed: droid.items.getName(name)?._source.system.installed };
  };
  const fromBuild = await add(chip(), "Vocabulator");
  await until(() => chip().textContent.includes("1 installed") && kinds().includes("Vocabulator language"));
  const second = { text: chip().textContent.trim(), tooltip: chip().dataset.tooltip, kinds: kinds() };
  // Its language: the button under the class goes to the list, and a pick there is saved.
  s4.changeTab("build", "primary");
  s4.element.querySelector('.still [data-action="goTo"][data-to="languages"]').click();
  const list = s4.element.querySelector('select[name="system.languages.vocabulator"]');
  const sent = s4.element.ownerDocument.activeElement === list;
  list.value = "Huttese";
  list.dispatchEvent(new Event("change", { bubbles: true }));
  await until(() => droid._source.system.languages.vocabulator === "Huttese" && !kinds().includes("Vocabulator language"));
  const speaks = s4.element.querySelector('[data-resource="speaks"]').textContent.replace(/[^ -~]| +/g, " ").trim();
  const targets = [...s4.element.querySelectorAll('.still [data-action="goTo"]')].map((b) => [b.querySelector(".kind").textContent, Boolean(s4.element.querySelector(`[data-tab="build"] [data-card="${b.dataset.to}"]`))]);
  check("the Vocabulator language button goes to its list; Huttese is saved and spoken besides Binary; every such button has a card to go to", sent && speaks === "SpeaksBinary, Huttese" && !kinds().includes("Vocabulator language") && targets.length > 1 && targets.every(([, there]) => there), { sent, speaks, targets });
  const fromInventory = await add(s4.element.querySelector('[data-tab="inventory"] [data-action="browse"][data-target="droid"]'), "Translator Unit");
  await until(() => chip().textContent.includes("1 removed"));
  check("a droid's Build card adds its systems installed and asks for the Vocabulator's language; one from the Inventory is added removed", first.text === "Droid systemsAdd" && fromBuild.installed === true && fromBuild.banner?.includes("droid systems, installed.")
    && second.text === "Droid systems1 installed" && second.tooltip === "Vocabulator" && !first.kinds.includes("Vocabulator language") && second.kinds.includes("Vocabulator language")
    && fromInventory.installed === false && !fromInventory.banner?.includes("installed") && chip().textContent.includes("1 installed, 1 removed"), { first, fromBuild, second, fromInventory, last: chip().textContent.trim() });
  check("skills and droid systems come before the feat", first.kinds.indexOf("Trained skills") < first.kinds.indexOf("Droid systems") && first.kinds.indexOf("Droid systems") < first.kinds.indexOf("Level 1 feat"), first.kinds);
  s4.element.querySelector('.still [data-action="pickSkills"]').click();
  await until(() => document.querySelector(".hc-skills .picked .n")?.textContent);
  const stealth = document.querySelector('.hc-skills input[value="stealth"]');
  const free = { checked: stealth.checked, disabled: stealth.disabled, says: stealth.closest("label").textContent.replace(/[^ -~]| +/g, " ").trim(), n: document.querySelector(".hc-skills .picked .n").textContent };
  document.querySelector('.hc-skills [data-action="ok"]').click();
  await until(() => !document.querySelector(".hc-skills"));
  check("a Small droid's Stealth is ticked free in the skill picker, is not counted, and Save does not mark it", free.checked && free.disabled && free.says.includes("Free: Small size") && free.n === "0" && droid._source.system.skills.stealth.trained === false, free);
  await s4.close();
}

// The results scroll (standing rule 19).
shown = rendered();
document.querySelector(".holocron-browser-button").click();
await shown;
app().setPosition({ height: 400 });
const pane = el().querySelector(".cb-results");
const before = { overflowY: getComputedStyle(pane).overflowY, scrollHeight: pane.scrollHeight, clientHeight: pane.clientHeight };
pane.scrollTop = pane.scrollHeight;
check("at 400 px the results pane scrolls", before.overflowY === "auto" && before.scrollHeight > before.clientHeight && pane.scrollTop > 0, { ...before, scrolledTo: pane.scrollTop });
await app().close();
await sheet.close();
return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
