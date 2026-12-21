/* global game, foundry, ui, document, Actor, Event, MessageChannel, getComputedStyle, __PACK_DOCS__ */
// The feat and talent window (mockup 4), opened by a name on the character sheet and driven through its own controls.
// pack-docs: feats/weapon-focus, feats/toughness, feats/skill-focus, feats/dual-weapon-mastery-iii, talents/lightsaber-combat--dueling-stance, talents/jedi-consular--adept-negotiator, talents/jedi-consular--aggressive-negotiator, talents/bothan-spynet--spynet-agent, talents/weapon-master--greater-weapon-focus, talents/sabotage--malicious-glitches, weapons/lightsaber
//
//   Feat Probe: Jedi 3, STR 14 (+2), every other ability 10, so BAB 3.
//   Lightsaber: attack 3 + 2 = +5, and +6 with Weapon Focus (Lightsabers).
//   Toughness: 5 HP, 1 a level and 1 more from healing: changed to 8 it gives 3 more HP.
//   Will: 10 + 3 for the level = 13 with no class bonus here; +2 typed in the editor makes 15.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const DOCS = __PACK_DOCS__;
const results = [];
// The detail is copied now: it can hold live document data that later steps change.
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });

const old = game.actors.filter((a) => a.getFlag("holocron", "featSheetFixture")).map((a) => a.id);
if (old.length) await Actor.deleteDocuments(old);
check("previous fixtures deleted", old.every((id) => !game.actors.get(id)), { deleted: old.length });

const withoutKey = (doc) => Object.fromEntries(Object.entries(doc).filter(([key]) => key !== "_key"));
const embed = (path) => ({ ...withoutKey(DOCS[path]), effects: DOCS[path].effects.map(withoutKey) });
const jedi = foundry.utils.randomID();
const LATER = "talents/jedi-consular--adept-negotiator";
const actor = await Actor.create({
  name: "Feat Probe", type: "character", flags: { holocron: { featSheetFixture: true } },
  system: { abilities: { str: { base: 14 } }, progression: [{ class: jedi }, { class: jedi }, { class: jedi }] },
  items: [{ _id: jedi, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30, weaponProficiencies: ["lightsabers", "pistols", "simple"] } },
    ...Object.keys(DOCS).filter((path) => path !== LATER).map(embed)],
});
const item = (name) => actor.items.getName(name);
const will = () => actor.system.defenses.will.total;

// One yield to the page's event loop; a MessageChannel, not setTimeout, which a hidden tab throttles.
const tick = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => resolve(); c.port2.postMessage(0); });
/** Waits, at most three seconds, for a condition; the check after it reports what is shown either way. */
const until = async (test) => {
  for (const end = Date.now() + 3000; Date.now() < end; await tick()) if (test()) return true;
  return false;
};
const squash = (el) => el?.textContent.trim().replace(/\s+/g, " ") ?? null;
const warned = async (act) => {
  const texts = [];
  const real = ui.notifications.warn;
  ui.notifications.warn = (text) => { texts.push(text); };
  try { await act(); } finally { ui.notifications.warn = real; }
  return texts;
};

await actor.sheet.render({ force: true });
/** Opens a feat or talent by its name on the character sheet. */
const open = async (name) => {
  const it = item(name);
  actor.sheet.element.querySelector(`button.nm[data-action="openItem"][data-item-id="${it.id}"]`)?.click();
  await until(() => it.sheet.rendered && it.sheet.element?.querySelector(".hc-item-body"));
  return it.sheet;
};
const block = (sheet, name) => sheet.element?.querySelector(`[data-block="${name}"]`);
const lines = (sheet, name) => [...block(sheet, name)?.querySelectorAll("ul.marks li") ?? []].map((li) => ({ text: squash(li.lastElementChild), mark: squash(li.firstElementChild), state: li.dataset.state }));
const press = (sheet, selector) => sheet.element.querySelector(selector).click();
/** Sets a control the way a person does: the value, then its change event. */
const enter = (sheet, selector, value) => {
  const input = sheet.element.querySelector(selector);
  if (input.type === "checkbox") input.checked = value; else input.value = value;
  input.dispatchEvent(new Event("change", { bubbles: true }));
};
const edit = async (sheet, on) => {
  press(sheet, '[data-action="toggleMode"]');
  await until(() => Boolean(block(sheet, "changes")) === on);
};
const changesOf = (it) => it.effects.contents.flatMap((e) => e.toObject().system.changes);
/** The editor's row for the nth change; the block's heading is the first child. */
const row = (n) => `.change:nth-child(${n + 1})`;
const saberAttack = () => actor.system.attackFor(item("Lightsaber").system).total;

const nameStyles = [...actor.sheet.element.querySelectorAll('button.nm[data-action="openItem"]')].map((b) => getComputedStyle(b).textDecorationLine);
check("every name that opens a window is underlined without the mouse over it", nameStyles.length >= Object.keys(DOCS).length - 1 && nameStyles.every((s) => s === "underline"), nameStyles);

const unset = (name) => actor.sheet.element.querySelector(`button.unset[data-item-id="${item(name).id}"]`);
unset("Skill Focus")?.click();
await until(() => item("Skill Focus").sheet.rendered && block(item("Skill Focus").sheet, "taken"));
check("\"Choice not set\" shows on Talents & Feats for a talent and a feat, and opens the window; with no skill trained, Skill Focus says where to train one",
  unset("Greater Weapon Focus")?.closest("[data-tab]").dataset.tab === "talents" && !unset("Toughness") && squash(block(item("Skill Focus").sheet, "taken"))?.includes("train one on Play"), squash(block(item("Skill Focus").sheet, "taken")));
await item("Skill Focus").sheet.close();

// Taken for: the choice fills the bonus, and the character's numbers follow.
const focus = await open("Weapon Focus");
const titleBar = (sheet) => squash(sheet.element.querySelector(".window-title"));
const waiting = { title: titleBar(focus), line: lines(focus, "adds")[0], attack: saberAttack(), options: [...focus.element.querySelectorAll('[data-field="system.choice"] option')].map((o) => o.value) };
enter(focus, '[data-field="system.choice"]', "lightsabers");
await until(() => lines(focus, "adds")[0]?.mark === "✓");
const chosen = { title: titleBar(focus), line: lines(focus, "adds")[0], attack: saberAttack(), needs: lines(focus, "prerequisites")[0] };
check("Weapon Focus waits for its choice, offers the groups the character is proficient with, and once taken for Lightsabers adds 1 to the attack",
  waiting.title === "Weapon Focus" && waiting.line.text === "+1 attack with the chosen group Waits for the choice above" && waiting.line.mark === "•" && waiting.attack === 5
  && waiting.options.join() === ",simple,lightsabers,pistols" && chosen.title === "Weapon Focus (Lightsabers)" && chosen.line.text === "+1 attack with Lightsabers" && chosen.attack === 6, { waiting, chosen });
check("a feat's prerequisites are listed with the choice filled in and never marked, and it says why",
  chosen.needs?.text === "Proficient with Lightsabers" && chosen.needs.state === "" && chosen.needs.mark === "•" && squash(block(focus, "prerequisites")).includes("negotiable"), chosen.needs);
const mastery = await open("Dual Weapon Mastery III");
check("Dual Weapon Mastery III, none of it met, lists its four requirements unmarked with no warning",
  lines(mastery, "prerequisites").length === 4 && lines(mastery, "prerequisites").every((l) => l.mark === "•") && !block(mastery, "prerequisites").querySelector(".warn"), lines(mastery, "prerequisites"));
check("a feat with no bonus and nothing automatic says to use its text", squash(block(mastery, "adds")).includes("No automatic bonus") && !block(mastery, "automated"), squash(block(mastery, "adds")));
await mastery.close();

// A talent's prerequisites follow the character while the window is open.
const negotiator = await open("Aggressive Negotiator");
const before = { lines: lines(negotiator, "prerequisites"), warn: squash(negotiator.element.querySelector(".warn")) };
const [adept] = await actor.createEmbeddedDocuments("Item", [embed(LATER)]);
await until(() => lines(negotiator, "prerequisites")[0]?.state === "met");
const after = { lines: lines(negotiator, "prerequisites"), warn: squash(negotiator.element.querySelector(".warn")) };
await adept.delete();
await until(() => lines(negotiator, "prerequisites")[0]?.state === "unmet");
check("Aggressive Negotiator's prerequisite is crossed with a warning, ticked once Adept Negotiator is taken, and crossed again without it",
  before.lines[0]?.mark === "✗" && before.lines[0].text === "Adept Negotiator talent" && before.warn === "Feat Probe does not meet every prerequisite." && after.lines[0]?.mark === "✓" && after.warn === null
  && lines(negotiator, "prerequisites")[0]?.state === "unmet", { before, after });
await negotiator.close();
const glitches = await open("Malicious Glitches");
const sabotage = (name) => ({ name, type: "talent", system: { tree: "Sabotage" } });
const states = [];
for (const name of ["Probe Sabotage 1", "Probe Sabotage 2"]) {
  await actor.createEmbeddedDocuments("Item", [sabotage(name)]);
  await until(() => lines(glitches, "prerequisites")[0]?.state === "met" || name.endsWith("1"));
  await glitches.render();
  states.push(lines(glitches, "prerequisites")[0]?.state);
}
check("Malicious Glitches, any two Sabotage talents, does not count itself: unmet with one other, met with two", states.join() === "unmet,met", states);
await glitches.close();
const agent = await open("SpyNet Agent");
check("SpyNet Agent, \"Bothan, or two talents\", is left for the player to check: no tick, no cross, no warning",
  lines(agent, "prerequisites")[0]?.state === "unread" && !agent.element.querySelector(".warn") && squash(block(agent, "prerequisites")).includes("for you to check"), lines(agent, "prerequisites"));
await agent.close();
const stance = await open("Dueling Stance");
check("Dueling Stance says what the system does for it, in place of the no-bonus line", squash(block(stance, "automated"))?.includes("asks whether to Block or Deflect") && !block(stance, "adds"), squash(block(stance, "automated")));
const heading = stance.element.querySelector(".text h4");
check("a heading in the rules text is in the sheet's font", heading && getComputedStyle(heading).fontFamily.includes("Chakra Petch") && getComputedStyle(heading).fontSize === "14px", heading && [getComputedStyle(heading).fontFamily, getComputedStyle(heading).fontSize]);
await stance.close();
const greater = await open("Greater Weapon Focus");
check("Greater Weapon Focus offers only the group Weapon Focus was taken for", [...greater.element.querySelectorAll('[data-field="system.choice"] option')].map((o) => o.value).join() === ",lightsabers",
  [...greater.element.querySelectorAll('[data-field="system.choice"] option')].map((o) => o.value));
await greater.close();

// Play holds what is used; the action a talent stores decides.
const play = () => [...actor.sheet.element.querySelectorAll('[data-list="usable"] .list-row[data-item-id]')].map((r) => `${squash(r.querySelector(".nm"))} ${squash(r.querySelector(".cost-tag"))} ${squash(r.querySelector('[data-action="useItem"]'))}`);
const listed = [...actor.sheet.element.querySelectorAll('[data-tab="talents"] .list-row')].length;
const usable = play();
const stanceSheet = await open("Dueling Stance");
await edit(stanceSheet, true).catch(() => null);
await until(() => stanceSheet.element.querySelector('[data-field="system.action"]'));
const offeredActions = [...stanceSheet.element.querySelectorAll('[data-field="system.action"] option')].map((o) => o.textContent);
enter(stanceSheet, '[data-field="system.action"]', "");
await until(() => !play().some((r) => r.startsWith("Dueling Stance")));
const made = play();
enter(stanceSheet, '[data-field="system.action"]', "2 Swift Actions");
await until(() => play().includes("Dueling Stance 2 Swift Use"));
const twoSwift = play();
enter(stanceSheet, '[data-field="system.action"]', "Reaction");
await until(() => play().includes("Dueling Stance Reaction Use"));
await stanceSheet.close();
check("Play lists only what is used, each with its action and a Use button; Talents & Feats lists every one; Passive in the edit view takes it off Play",
  usable.join() === "Dueling Stance Reaction Use" && listed === actor.items.filter((i) => ["talent", "feat"].includes(i.type)).length && offeredActions[0] === "Passive" && offeredActions.includes("No Action")
  && made.length === 0 && twoSwift.join() === "Dueling Stance 2 Swift Use", { usable, listed, offeredActions, made, twoSwift });

// The edit view writes the effect the totals read.
const tough = item("Toughness");
const sheet = await open("Toughness");
const shown = lines(sheet, "adds");
const hp = actor.system.hpMax.total;
await edit(sheet, true);
const amounts = [...sheet.element.querySelectorAll('[data-part="amount"]')].map((i) => i.value);
const bad = await warned(async () => {
  enter(sheet, `${row(2)} [data-part="amount"]`, "lots");
  await until(() => sheet.element.querySelector(`${row(2)} [data-part="amount"]`).value === "5");
});
const kept = changesOf(tough)[1].value;
enter(sheet, `${row(2)} [data-part="amount"]`, "8");
await until(() => changesOf(tough)[1].value === 8);
check("Toughness reads as three lines; in the editor an amount that is not one is put back with a warning, and 8 for the 5 raises HP by 3",
  shown.map((l) => l.text).join("; ") === "+1 HP per level; +5 toughness bonus to HP; +1 healing received" && amounts.join() === "@level,5,1" && bad[0]?.includes("lots") && kept === 5 && actor.system.hpMax.total === hp + 3
  && changesOf(tough)[1].bonusType === "toughness", { shown, amounts, bad, kept, hp: [hp, actor.system.hpMax.total] });

const wasWill = will();
press(sheet, '[data-action="addChange"]');
await until(() => sheet.element.querySelectorAll(".change").length === 4);
const fresh = changesOf(tough)[3];
enter(sheet, `${row(4)} [data-part="target"]`, "defense.will");
await until(() => changesOf(tough)[3].key === "defense.will");
enter(sheet, `${row(4)} [data-part="amount"]`, "2");
await until(() => changesOf(tough)[3].value === 2);
const plain = will();
enter(sheet, `${row(4)} [data-part="condition"]`, "against fear");
await until(() => changesOf(tough)[3].condition === "against fear");
const conditional = { total: will(), listed: actor.system.defenses.will.situational.map((m) => [m.value, m.label, m.condition]) };
await edit(sheet, false);
const told = lines(sheet, "adds")[3];
check("Add a bonus: +2 to Will counts at once; \"against fear\" takes it out of the total, lists it, and the window says so",
  fresh.key === "attack.all" && fresh.value === 1 && fresh.phase === "derived" && plain === wasWill + 2 && conditional.total === wasWill && conditional.listed.some(([v, l, c]) => v === 2 && l === "Toughness" && c === "against fear")
  && told.text === "+2 Will Defense against fear Listed with the total, not added to it" && told.mark === "•", { fresh, wasWill, plain, conditional, told });

await edit(sheet, true);
enter(sheet, `${row(4)} [data-part="kind"]`, "dice");
await until(() => changesOf(tough)[3].type === "dice");
const dice = changesOf(tough)[3];
const offered = [...sheet.element.querySelectorAll(`${row(4)} [data-part="target"] option`)].every((o) => o.value.startsWith("damage."));
enter(sheet, `${row(4)} [data-part="kind"]`, "trained");
await until(() => changesOf(tough)[3].type === "grant");
enter(sheet, `${row(4)} [data-part="target"]`, "stealth");
await until(() => changesOf(tough)[3].value === "stealth");
const trained = actor.system.isTrained("stealth");
check("a change's kind can be extra dice, offering only damage and dropping the condition, or a trained skill, which trains it",
  dice.key === "damage.all" && dice.value === 1 && dice.condition === "" && offered && trained && !sheet.element.querySelector(`${row(4)} [data-part="amount"]`), { dice, offered, trained });

enter(sheet, 'input[name="name"]', "Hardy");
await until(() => tough.name === "Hardy" && tough.effects.contents[0].name === "Hardy");
check("renaming it renames its bonus where the totals list it", tough.effects.contents[0].name === "Hardy" && actor.system.hpMax.applied.some((m) => m.label === "Hardy") && !actor.system.hpMax.applied.some((m) => m.label === "Toughness"),
  actor.system.hpMax.applied.map((m) => m.label));

for (let left = 3; left >= 0; left -= 1) {
  press(sheet, `${row(1)} [data-action="removeChange"]`);
  await until(() => sheet.element.querySelectorAll(".change").length === left);
}
const emptied = { effects: tough.effects.size, hp: actor.system.hpMax.total };
press(sheet, '[data-action="addChange"]');
await until(() => tough.effects.size === 1 && sheet.element.querySelectorAll(".change").length === 1);
check("removing every bonus leaves no effect behind, and Add a bonus makes one named for the feat", emptied.effects === 0 && emptied.hp === hp - 8 && tough.effects.contents[0]?.name === "Hardy" && tough.effects.contents[0].transfer, emptied);
enter(sheet, '[data-field="system.repeatable"]', false);
await until(() => tough.system.repeatable === false);
check("Can be taken more than once saves", tough.system.repeatable === false);

// The body is the scroller.
sheet.setPosition({ height: 260 });
const body = sheet.element.querySelector(".hc-item-body");
body.scrollTop = 40;
check("a short window scrolls its body", getComputedStyle(body).overflowY === "auto" && body.scrollHeight > body.clientHeight + 40 && body.scrollTop === 40, { scroll: body.scrollHeight, client: body.clientHeight });
await sheet.close();

// Prerequisite text and choice, on a choice feat.
const skill = await open("Skill Focus");
await edit(skill, true);
const field = '[data-field="system.prerequisite.text"]';
const token = skill.element.querySelector(field).value;
enter(skill, field, "Trained in {choice}, and the GM's word");
await until(() => item("Skill Focus").system.prerequisite.nodes === null);
const stored = item("Skill Focus").system.prerequisite.text;
await item("Skill Focus").update({ "system.choice": "stealth" });
await edit(skill, false);
const typed = lines(skill, "prerequisites").map((l) => l.text);
await edit(skill, true);
enter(skill, '[data-field="system.choiceList"]', "weaponFocus");
await until(() => item("Skill Focus").system.choiceList === "weaponFocus");
check("prerequisite text shows its choice as {choice}, is stored as typed with nothing left to check, and reads with the choice filled in; another choice list clears the choice",
  token.startsWith("Trained in {choice}") && stored === "Trained in #payload#, and the GM's word" && typed.join() === "Trained in Stealth, and the GM's word" && item("Skill Focus").system.choice === "", { token, stored, typed });
await skill.close();

// In the compendium: nothing to mark, nothing to edit.
const pack = game.packs.get("holocron.feats");
const packed = await pack.getDocument([...pack.index].find((e) => e.name === "Weapon Focus")._id);
await packed.sheet.render({ force: true });
await until(() => block(packed.sheet, "adds"));
check("in the compendium it says the choice is made later, marks nothing, and has no padlock", squash(block(packed.sheet, "taken")).includes("Chosen when a character takes it") && lines(packed.sheet, "adds")[0]?.text === "+1 attack with the chosen group"
  && lines(packed.sheet, "adds")[0].mark === "•" && !packed.sheet.element.querySelector(".lock"), { adds: lines(packed.sheet, "adds"), taken: squash(block(packed.sheet, "taken")) });
await packed.sheet.close();

// Someone who may only look: this client is the GM's, so the two sheets are told so.
const locked = { get: () => false, configurable: true };
await focus.close();
Object.defineProperty(actor.sheet, "isEditable", locked);
Object.defineProperty(focus, "isEditable", locked);
await actor.sheet.render();
await open("Weapon Focus");
const seen = { line: lines(focus, "adds")[0]?.text, live: [...focus.element?.querySelectorAll(".hc-item-body button, .hc-item-body select, .hc-item-body input") ?? []].filter((c) => !c.disabled).length, lock: Boolean(focus.element?.querySelector(".lock")) };
await focus.close();
delete actor.sheet.isEditable;
delete focus.isEditable;
check("someone who may only look can open it from the character sheet and change nothing", seen.line === "+1 attack with Lightsabers" && seen.live === 0 && !seen.lock, seen);
await actor.sheet.close();
document.activeElement?.blur();

return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
