/* global game, foundry, ui, document, Actor, Event, MessageChannel, getComputedStyle, __PACK_DOCS__, __ONCE__ */
// Talents and feats: the row a name opens on the character sheet, and the window (mockup 4) its pencil opens in Edit mode, driven through their own controls.
// pack-docs: feats/weapon-focus, feats/toughness, feats/skill-focus, feats/dual-weapon-mastery-iii, feats/advantageous-attack, talents/lightsaber-combat--dueling-stance, talents/jedi-consular--adept-negotiator, talents/jedi-consular--aggressive-negotiator, talents/bothan-spynet--spynet-agent, talents/weapon-master--greater-weapon-focus, talents/autonomy--swift-droid, weapons/lightsaber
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
const once = __ONCE__;
// The detail is copied now: it can hold live document data that later steps change.
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });

const old = game.actors.filter((a) => a.getFlag("holocron", "featSheetFixture")).map((a) => a.id);
if (old.length) await Actor.deleteDocuments(old);
check("previous fixtures deleted", old.every((id) => !game.actors.get(id)), { deleted: old.length });

const withoutKey = (doc) => Object.fromEntries(Object.entries(doc).filter(([key]) => key !== "_key"));
const embed = (path) => ({ ...withoutKey(DOCS[path]), effects: DOCS[path].effects.map(withoutKey) });
const jedi = foundry.utils.randomID();
const LATER = "talents/jedi-consular--adept-negotiator", SWIFT = "talents/autonomy--swift-droid";
const actor = await Actor.create({
  name: "Feat Probe", type: "character", flags: { holocron: { featSheetFixture: true } },
  system: { abilities: { str: { base: 14 } }, progression: [{ class: jedi }, { class: jedi }, { class: jedi }] },
  items: [{ _id: jedi, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30, weaponProficiencies: ["lightsabers", "pistols", "simple"] } },
    ...Object.keys(DOCS).filter((path) => path !== LATER && path !== SWIFT).map(embed)],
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
const own = (selector) => actor.sheet.element.querySelector(selector);
/** A feat's or talent's row on Talents & Feats, or on Play. */
const rowOf = (name, tab = "talents") => own(`[data-tab="${tab}"].tab [data-item-id="${item(name).id}"].list-row`);
/** Opens a row by its name, or closes it; the answer is its detail. */
const expand = async (name, tab = "talents") => {
  const was = Boolean(rowOf(name, tab).querySelector(".detail"));
  rowOf(name, tab).querySelector('button.nm[data-action="expand"]').click();
  await until(() => Boolean(rowOf(name, tab).querySelector(".detail")) !== was);
  return rowOf(name, tab).querySelector(".detail");
};
/** Something with the blocks of a row's detail, read as the window is. */
const asSheet = (name, tab) => ({ get element() { return rowOf(name, tab).querySelector(".detail"); } });
const noPencil = !own('[data-tab="talents"] [data-action="openItem"]');
const pictured = (img) => (img?.complete && img.naturalWidth === 256 ? img.getAttribute("src").split("/").slice(-2).join("/") : null);
const rowPicture = (name) => pictured(rowOf(name).querySelector(".item-img"));
await until(() => rowPicture("Toughness") && rowPicture("Dueling Stance") && rowPicture("Aggressive Negotiator"));
const rowPictures = { feat: rowPicture("Toughness"), talent: rowPicture("Dueling Stance"), other: rowPicture("Aggressive Negotiator"),
  play: [...actor.sheet.element.querySelectorAll('[data-list="usable"] [data-item-id]')].filter((r) => r.matches(".list-row")).map((r) => pictured(r.querySelector(".item-img"))) };
check("a feat's row has its own picture and a talent's its tree's, loaded, on Talents & Feats and on Play",
  rowPictures.feat === "feats/toughness.webp" && rowPictures.talent === "talents/lightsaber-combat.webp" && rowPictures.other === "talents/jedi-consular.webp"
  && rowPictures.play.length > 0 && rowPictures.play.every(Boolean), rowPictures);
own('[data-action="toggleMode"]').click();
await until(() => own('[data-tab="talents"] [data-action="openItem"]'));
/** Opens a feat or talent's window by the pencil on its row. */
const open = async (name) => {
  const it = item(name);
  rowOf(name).querySelector('button[data-action="openItem"]')?.click();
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

const nameStyles = [...actor.sheet.element.querySelectorAll('[data-tab="talents"] button.nm:not(.unset), [data-list="usable"] button.nm')].map((b) => getComputedStyle(b).textDecorationLine);
check("every talent's and feat's name is underlined without the mouse over it", nameStyles.length >= Object.keys(DOCS).length - 2 && nameStyles.every((s) => s === "underline"), nameStyles);
check("the pencil that opens the window is there in Edit mode only", noPencil && Boolean(rowOf("Toughness").querySelector('[data-action="openItem"]')), { noPencil });

const unset = (name) => rowOf(name).querySelector("button.unset");
const unsetOn = ["Greater Weapon Focus", "Skill Focus", "Toughness"].map((name) => Boolean(unset(name)));
unset("Skill Focus")?.click();
await until(() => block(asSheet("Skill Focus"), "taken"));
check("\"Choice not set\" shows on Talents & Feats for a talent and a feat, and opens the row; with no skill trained, Skill Focus says where to train one",
  unsetOn.join() === "true,true,false" && squash(block(asSheet("Skill Focus"), "taken"))?.includes("press Trained skills on Build") && !item("Skill Focus").sheet.rendered, { unsetOn, taken: squash(block(asSheet("Skill Focus"), "taken")) });
await expand("Skill Focus");

// The row: what the window says, in place.
await expand("Weapon Focus");
const inRow = asSheet("Weapon Focus");
const rowBefore = { name: squash(rowOf("Weapon Focus").querySelector(".nm")), line: lines(inRow, "adds")[0], attack: saberAttack() };
enter(inRow, '[data-block="taken"] select', "lightsabers");
await until(() => lines(inRow, "adds")[0]?.mark === "✓");
const rowAfter = { name: squash(rowOf("Weapon Focus").querySelector(".nm")), line: lines(inRow, "adds")[0], attack: saberAttack(), stored: item("Weapon Focus").system.choice };
const beside = await open("Weapon Focus");
const same = [...inRow.element.querySelectorAll(".feat-info > [data-block]")].map(squash).join("|") === [...beside.element.querySelectorAll(".feat-info > [data-block]")].map(squash).join("|");
await beside.close();
check("Weapon Focus opened in its row takes its choice there: named for Lightsabers, +1 to the attack; the window shows the same sections",
  rowBefore.name === "Weapon Focus" && rowBefore.attack === 5 && rowAfter.name === "Weapon Focus (Lightsabers)" && rowAfter.line.text === "+1 attack with Lightsabers" && rowAfter.attack === 6 && rowAfter.stored === "lightsabers"
  && same && inRow.element.querySelectorAll(".feat-info > [data-block]").length === 4, { rowBefore, rowAfter, same });
await expand("Weapon Focus");
check("the name closes the row again", !rowOf("Weapon Focus").querySelector(".detail"));
enter({ element: (await expand("Weapon Focus")) }, '[data-block="taken"] select', "");
await until(() => item("Weapon Focus").system.choice === "");
await expand("Weapon Focus");

// A talent's marks in the row follow the character, and the row opens on Play too.
await expand("Aggressive Negotiator");
const rowMark = () => lines(asSheet("Aggressive Negotiator"), "prerequisites")[0]?.state;
const marks = [rowMark()];
const [early] = await actor.createEmbeddedDocuments("Item", [embed(LATER)]);
await until(() => rowMark() === "met");
marks.push(rowMark());
await early.delete();
await until(() => rowMark() === "unmet");
marks.push(rowMark());
await expand("Aggressive Negotiator");
const onPlay = await expand("Dueling Stance", "play");
check("an open row's prerequisites follow the character; Dueling Stance opens in place on Play with its text", marks.join() === "unmet,met,unmet" && squash(onPlay.querySelector('[data-block="text"] .text'))?.length > 40, { marks });
await expand("Dueling Stance", "play");

// Send to chat: the choice in the name, the text as the card.
{
  await item("Weapon Focus").update({ "system.choice": "pistols" });
  await until(() => squash(rowOf("Weapon Focus").querySelector(".nm")) === "Weapon Focus (Pistols)");
  const posted = once("createChatMessage");
  rowOf("Weapon Focus").querySelector('[data-action="sendItem"][aria-label^="Send"]').click();
  const message = await posted;
  const html = await message.renderHTML();
  check("Send to chat posts the feat with its choice and its text, from the character", squash(html.querySelector(".flavor-text")) === "Weapon Focus (Pistols)" && message.speaker.actor === actor.id
    && squash(html.querySelector(".holocron-item"))?.length > 40, { flavor: squash(html.querySelector(".flavor-text")), text: squash(html.querySelector(".holocron-item"))?.slice(0, 80) });
  await message.delete();
  await item("Weapon Focus").update({ "system.choice": "" });
}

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
check("Dual Weapon Mastery III says what the system does for it, in place of the no-bonus line", squash(block(mastery, "automated"))?.includes("has no two-weapon penalty") && !block(mastery, "adds"), squash(block(mastery, "automated")));
await mastery.close();
const textOnly = await open("Advantageous Attack");
check("a feat with no bonus and nothing automatic says to use its text", squash(block(textOnly, "adds"))?.includes("No automatic bonus") && !block(textOnly, "automated"), squash(block(textOnly, "adds")));
await textOnly.close();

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
// Here for this check only: it is a Reaction, which Play would list below.
const [swiftDroid] = await actor.createEmbeddedDocuments("Item", [embed(SWIFT)]);
await until(() => rowOf("Swift Droid"));
const swift = await open("Swift Droid");
const autonomy = (name) => ({ name, type: "talent", system: { tree: "Autonomy" } });
const states = [];
for (const name of ["Probe Autonomy 1", "Probe Autonomy 2"]) {
  await actor.createEmbeddedDocuments("Item", [autonomy(name)]);
  await until(() => lines(swift, "prerequisites")[0]?.state === "met" || name.endsWith("1"));
  await swift.render();
  states.push(lines(swift, "prerequisites")[0]?.state);
}
check("Swift Droid, any two Autonomy talents, does not count itself: unmet with one other, met with two", states.join() === "unmet,met", states);
await swift.close();
await swiftDroid.delete();
const agent = await open("SpyNet Agent");
check("SpyNet Agent, \"Bothan, or two talents\", is not met by a character that is neither",
  lines(agent, "prerequisites")[0]?.state === "unmet", lines(agent, "prerequisites"));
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
await until(() => play().includes("Dueling Stance 2 Swift Send to chat"));
const twoSwift = play();
enter(stanceSheet, '[data-field="system.action"]', "Reaction");
await until(() => play().includes("Dueling Stance Reaction Send to chat"));
await stanceSheet.close();
check("Play lists only what is used, each with its action and a Use button; Talents & Feats lists every one; Passive in the edit view takes it off Play",
  usable.join() === "Dueling Stance Reaction Send to chat" && listed === actor.items.filter((i) => ["talent", "feat"].includes(i.type)).length && offeredActions[0] === "Passive" && offeredActions.includes("No Action")
  && made.length === 0 && twoSwift.join() === "Dueling Stance 2 Swift Send to chat", { usable, listed, offeredActions, made, twoSwift });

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
// Changes made before the last one is saved: a bonus typed and another added at once, then a double click on an x.
enter(sheet, `${row(1)} [data-part="amount"]`, "3");
press(sheet, '[data-action="addChange"]');
await until(() => sheet.element.querySelectorAll(".change").length === 2);
const quick = changesOf(tough).map((c) => c.value);
const x = sheet.element.querySelector(`${row(1)} [data-action="removeChange"]`);
x.click();
x.click();
await until(() => changesOf(tough).length < 2);
// A third change, saved after both clicks have been dealt with.
enter(sheet, `${row(1)} [data-part="condition"]`, "at night");
await until(() => changesOf(tough)[0]?.condition === "at night");
check("an amount typed just before Add a bonus is kept, and a double click on an x removes one bonus", quick.join() === "3,1" && changesOf(tough).map((c) => c.value).join() === "1", { quick, left: changesOf(tough).map((c) => c.value) });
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

// Someone who may only look: this client is the GM's, so the sheet is told so.
const locked = { get: () => false, configurable: true };
await focus.close();
Object.defineProperty(actor.sheet, "isEditable", locked);
await actor.sheet.render();
await expand("Weapon Focus");
const seen = { line: lines(asSheet("Weapon Focus"), "adds")[0]?.text, live: [...rowOf("Weapon Focus").querySelectorAll("button, select, input")].filter((c) => !c.disabled).map((c) => c.dataset.action ?? c.name), window: Boolean(own('[data-tab="talents"] [data-action="openItem"]')) };
delete actor.sheet.isEditable;
check("someone who may only look can open the row and change nothing", seen.line === "+1 attack with Lightsabers" && seen.live.join() === "expand,expand" && !seen.window, seen);
await actor.sheet.close();
document.activeElement?.blur();

return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
