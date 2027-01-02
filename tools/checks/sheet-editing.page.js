/* global game, Actor, KeyboardEvent, MouseEvent, CONFIG, fetch, fromUuid, setTimeout */
// Editing a sheet by hand: text half typed when the sheet redraws, on all three sheets; the tabs from the keyboard;
// a click on the biography; "Still to choose" past a budget; an NPC with class levels made a droid.
//
// Refuses any world but holocron-testing. Its documents carry flags.holocron.editingFixture and are deleted at the end.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const results = [];
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
const FLAG = { holocron: { editingFixture: true } };
const cleanUp = () => Actor.deleteDocuments(game.actors.filter((a) => a.getFlag("holocron", "editingFixture")).map((a) => a.id));
await cleanUp();
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (test, ms = 4000) => {
  for (const end = Date.now() + ms; !test() && Date.now() < end; await pause(30));
  return test();
};
const doc = async (pack, name) => (await fromUuid(game.packs.get(`holocron.${pack}`).index.getName(name).uuid)).toObject();

/**
 * Types in a box without leaving it, changes something else on the document so the sheet redraws, and leaves the box.
 * `at` finds the box by id, since the redraw replaces it.
 */
const typeThrough = async (at, value, change, saved) => {
  const box = at();
  box.focus();
  box.value = value;
  await change();
  await until(() => at() && at() !== box, 2000);
  await pause(100);
  const after = { redrawn: at() !== box, value: at().value, focused: at().ownerDocument.activeElement === at() };
  at().blur();
  await until(() => String(saved()) === value, 2000);
  return { ...after, saved: saved() };
};
const kept = (r, value) => r.redrawn && r.value === value && r.focused && String(r.saved) === value;

try {
  const jedi = await doc("classes", "Jedi");
  const actor = await Actor.create({
    name: "Editing Probe", type: "character", flags: FLAG,
    system: { progression: [{ class: jedi._id }], hp: { value: 5 }, abilityEntry: "buy", abilities: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((k) => [k, { base: 18 }])), defensePoints: { reflex: 9 } },
    items: [await doc("species", "Human"), jedi, await doc("weapons", "Lightsaber")],
  }, { keepEmbeddedIds: true });
  const sheet = actor.sheet;
  await sheet.render({ force: true });
  const q = (s) => sheet.element.querySelector(s);
  if (sheet.element.dataset.mode !== "edit") { q('[data-action="toggleMode"]').click(); await until(() => sheet.element.dataset.mode === "edit"); }

  const typed = await typeThrough(() => q('[id$="-hp"].hp-input'), "12", () => actor.update({ "system.forcePoints.value": 1 }), () => actor._source.system.hp.value);
  check("character: hit points half typed are still there after a redraw, and are saved on leaving the box", kept(typed, "12"), typed);

  const saber = actor.items.getName("Lightsaber").sheet;
  await saber.render({ force: true });
  if (!saber.element.querySelector('[id$="-crystal"]')) { saber.element.querySelector('[data-action="toggleMode"]')?.click(); await until(() => saber.element.querySelector('[id$="-crystal"]')); }
  await actor.items.getName("Lightsaber").update({ "system.crystal.key": "custom" });
  await until(() => saber.element.querySelector('[id$="-crystal-attack"]'));
  const crystal = await typeThrough(() => saber.element.querySelector('[id$="-crystal-attack"]'), "2", () => actor.items.getName("Lightsaber").update({ "system.crystal.name": "Probe" }), () => actor.items.getName("Lightsaber")._source.system.crystal.attack);
  check("item window: a crystal's attack half typed is too", kept(crystal, "2"), crystal);
  await saber.close({ animate: false });

  // Tabs.
  const tabs = () => [...sheet.element.querySelectorAll('nav.sheet-tabs [role="tab"]')];
  const key = async (name) => { tabs().find((t) => t.classList.contains("active")).dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true })); await pause(50); };
  const open = () => ({ active: tabs().filter((t) => t.classList.contains("active")).map((t) => t.dataset.tab).join(), selected: tabs().filter((t) => t.getAttribute("aria-selected") === "true").map((t) => t.dataset.tab).join(), shown: [...sheet.element.querySelectorAll(".tab[data-tab].active")].map((t) => t.dataset.tab).join(), focus: sheet.element.ownerDocument.activeElement?.dataset.tab });
  tabs()[0].click();
  await pause(50);
  const order = tabs().map((t) => t.dataset.tab), walked = [];
  for (const k of ["ArrowRight", "End", "ArrowRight", "ArrowLeft", "Home"]) { await key(k); walked.push(open()); }
  check("the arrow keys, Home and End move through the tabs, wrapping, and each says it is the one selected", order.length > 3 && walked.map((w) => w.active).join() === [order[1], order.at(-1), order[0], order.at(-1), order[0]].join()
    && walked.every((w) => w.active === w.selected && w.active === w.shown && w.active === w.focus), { order, walked });

  const iconOf = (t) => /url\("(.+?)"\)/.exec(sheet.element.ownerDocument.defaultView.getComputedStyle(t, "::before").maskImage)?.[1] ?? "";
  const icons = await Promise.all(tabs().map(async (t) => { const src = iconOf(t); return { tab: t.dataset.tab, src, ok: src !== "" && (await fetch(src)).ok }; }));
  const nav = sheet.element.querySelector("nav.sheet-tabs");
  check("each tab has an icon of its own that loads, and the row fits the sheet", icons.length > 3 && icons.every((i) => i.ok) && new Set(icons.map((i) => i.src)).size === icons.length && nav.scrollWidth <= nav.clientWidth, { icons, row: [nav.scrollWidth, nav.clientWidth] });

  // Past a budget.
  sheet.changeTab("build", "primary");
  const still = Object.fromEntries([...sheet.element.querySelectorAll('.still [data-action="goTo"]')].map((b) => [b.querySelector(".kind").textContent, b.textContent.replace(b.querySelector(".kind").textContent, "").trim()]));
  check("Still to choose says how far past point buy and Defense points it is", /^\d+ over$/.test(still["Point buy"] ?? "") && /^\d+ over$/.test(still["Defense points"] ?? ""), { still });

  // The biography.
  sheet.changeTab("notes", "primary");
  const editor = () => q('prose-mirror[name="system.details.biography"]');
  editor().dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  const editing = await until(() => editor().open && editor().querySelector(".ProseMirror"));
  check("a click on the biography opens its editor", Boolean(editing), { open: editor()?.open });
  await sheet.close({ animate: false });

  // An NPC.
  const npc = await Actor.create({ name: "Editing NPC", type: "npc", flags: FLAG, system: { npc: { kind: "heroic" }, progression: [{ class: jedi._id, hitPoints: 5 }], hp: { value: 9 } }, items: [jedi] }, { keepEmbeddedIds: true });
  await npc.sheet.render({ force: true });
  const n = (s) => npc.sheet.element.querySelector(s);
  await until(() => n("[data-now]"));
  const now = await typeThrough(() => n("[data-now]"), "14", () => npc.update({ "system.npc.cl": "3" }), () => npc._source.system.hp.value);
  check("NPC: hit points half typed are still there after a redraw, and are saved on leaving the box", kept(now, "14"), now);
  const was = npc.system.droid;
  n('input[name="system.npc.droid"]').click();
  await until(() => npc.system.droid);
  check("an NPC with class levels is a droid once ticked", was === false && npc.system.droid === true, { was, now: npc.system.droid });
  await npc.update({ "system.npc.kind": "beast" });
  await until(() => !n('input[name="system.npc.droid"]'));
  check("a beast has no such box, and is no droid with it ticked before", !n('input[name="system.npc.droid"]') && npc.system.droid === false, { droid: npc.system.droid });
  await npc.sheet.close({ animate: false });
} catch (error) {
  check("the check ran to its end", false, { error: String(error?.stack ?? error).slice(0, 600) });
} finally {
  await cleanUp();
}
return JSON.stringify({ world: game.world.id, build: CONFIG.HOLOCRON?.buildId, results });
})();
