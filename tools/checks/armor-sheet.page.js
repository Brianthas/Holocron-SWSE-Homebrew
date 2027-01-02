/* global game, ui, document, Actor, Event, MessageChannel, getComputedStyle, __PACK_DOCS__, __ONCE__ */
// Armor: the row a name opens on the Inventory tab, Send to chat, and the window (mockup 4) its pencil opens in Edit mode, driven through their own controls.
// pack-docs: armor/assault-armor, armor/battle-armor, armor/mesh-armor, armor/power-armor, feats/armor-proficiency
//
//   Armor Sheet Probe: STR 12 (+1), DEX 14 (+2), CON 10, WIS 10, no class, so no Armor Proficiency at first.
//   Battle Armor: +4 for DEX, DR 2 but not against lightsabers, -5 feet, -2 on five skills. Power Armor: +4, +2 STR while worn.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const DOCS = __PACK_DOCS__;
const results = [];
const once = __ONCE__;
// The detail is copied now: it can hold live document data that later steps change.
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });

const old = game.actors.filter((a) => a.getFlag("holocron", "armorSheetFixture")).map((a) => a.id);
if (old.length) await Actor.deleteDocuments(old);
check("previous fixtures deleted", old.every((id) => !game.actors.get(id)), { deleted: old.length });

const embed = (path) => Object.fromEntries(Object.entries(DOCS[path]).filter(([key]) => key !== "_key"));
const actor = await Actor.create({
  name: "Armor Sheet Probe", type: "character", flags: { holocron: { armorSheetFixture: true } },
  system: { abilities: { str: { base: 12 }, dex: { base: 14 }, con: { base: 10 }, int: { base: 10 }, wis: { base: 10 }, cha: { base: 10 } } },
  items: Object.keys(DOCS).filter((path) => path.startsWith("armor/")).map(embed),
});
const item = (name) => actor.items.getName(name);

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
actor.sheet.changeTab("inventory", "primary");
const own = (selector) => actor.sheet.element.querySelector(selector);
const rowOf = (name) => own(`[data-list="armor"] [data-item-id="${item(name).id}"].list-row`);
const detail = (name) => rowOf(name).querySelector(".detail");
/** Opens a row by its name, or closes it. */
const expand = async (name, control = "button.nm") => {
  const was = Boolean(detail(name));
  rowOf(name).querySelector(`${control}[data-action="expand"]`).click();
  await until(() => Boolean(detail(name)) !== was);
  return detail(name);
};
const block = (root, name) => root?.querySelector(`[data-block="${name}"]`);
const facts = (root) => Object.fromEntries([...block(root, "facts")?.querySelectorAll("dt") ?? []].map((dt) => [squash(dt), squash(dt.nextElementSibling)]));
const adds = (root) => [...block(root, "adds")?.querySelectorAll("li") ?? []].map((li) => squash(li));
const blocks = (root) => [...root.querySelectorAll(".feat-info > [data-block]")];
const wear = async (name, on) => {
  rowOf(name).querySelector('[data-action="toggleWorn"]').click();
  await until(() => item(name).system.worn === on && rowOf(name).querySelector('[data-action="toggleWorn"]')?.getAttribute("aria-pressed") === String(on));
};
const reflex = () => actor.system.defenses.reflex.total;
const FIVE = "-2 to Acrobatics, Athletics, Endurance, Initiative and Stealth";

check("every row starts closed", !own('[data-list="armor"] .detail') && own('[data-list="armor"]').children.length === 4);
await expand("Battle Armor");
const battle = { facts: facts(detail("Battle Armor")), warn: squash(detail("Battle Armor").querySelector(".warn")), text: squash(block(detail("Battle Armor"), "text")), blocks: blocks(detail("Battle Armor")).map((b) => b.dataset.block).join() };
check("Battle Armor's name opens its row: Reflex with the character's own Dexterity, Damage Reduction, speed and check penalty, and the warning without Armor Proficiency",
  battle.facts["Reflex Defense"] === "+4 in place of Dexterity (+2)" && battle.facts["Damage Reduction"] === "2, not against Lightsabers" && battle.facts.Speed === "5 feet slower"
  && battle.facts["Check penalty"] === FIVE && battle.warn === "Armor Sheet Probe does not have Armor Proficiency, so this armor gives no benefit. Its penalties still apply." && battle.blocks === "facts,text", battle);
check("the text leaves out what is shown above it, and keeps the rest", battle.text === "Text Has 1 Upgrade Point. Without Armor Proficiency you gain none of this armor's benefits; its penalties still apply.Beskar'gam Upgrade (Mandalorians only): Damage Reduction 5.", { text: battle.text });
await expand("Battle Armor");
const closed = !detail("Battle Armor");
await expand("Battle Armor", "button.expander");
check("the name closes the row again, and the arrow opens it too", closed && Boolean(detail("Battle Armor")), { closed });
await expand("Assault Armor");
await expand("Mesh Armor");
await expand("Power Armor");
check("Assault Armor uses Strength; Mesh Armor has no penalties", facts(detail("Assault Armor"))["Reflex Defense"] === "Strength (+1) in place of Dexterity (+2)" && JSON.stringify(facts(detail("Mesh Armor"))) === '{"Reflex Defense":"+5 in place of Dexterity (+2)","Penalties":"None"}',
  { assault: facts(detail("Assault Armor")), mesh: facts(detail("Mesh Armor")) });

// Whether Power Armor's Strength counts: not worn, worn without the feat, worn with it.
const told = [adds(detail("Power Armor"))];
await wear("Power Armor", true);
await until(() => adds(detail("Power Armor"))[0] !== told[0][0]);
told.push(adds(detail("Power Armor")));
const [before, idleStr] = [reflex(), actor.system.scores.str.value];
await actor.createEmbeddedDocuments("Item", [embed("feats/armor-proficiency")]);
await until(() => !detail("Power Armor")?.querySelector(".warn"));
told.push(adds(detail("Power Armor")));
check("Power Armor's +2 STR says why it does not count, then counts once worn with the feat, and the warning goes; the sheet's numbers agree",
  told.join("|") === "•+2 STR Counts while worn|•+2 STR Needs Armor Proficiency|✓+2 STR" && !detail("Battle Armor").querySelector(".warn") && idleStr === 12 && actor.system.scores.str.value === 14 && reflex() === before + 2, { told, idleStr, str: actor.system.scores.str.value, reflex: [before, reflex()] });

// Send to chat.
const made = once("createChatMessage");
rowOf("Power Armor").querySelector('[data-action="useItem"]').click();
const message = await made;
const post = document.createElement("div");
post.innerHTML = message.content;
const sent = { flavor: message.flavor, speaker: message.speaker.alias, rolls: message.rolls.length, lines: [...post.querySelectorAll("p")].map(squash) };
check("Send to chat posts the armor: each line once, without the character's own numbers, then the rest of its text",
  sent.flavor === "Power Armor" && sent.speaker === actor.name && sent.rolls === 0 && sent.lines.slice(0, 4).join("|") === `Reflex Defense: +4 in place of Dexterity|Speed: 5 feet slower|Check penalty: ${FIVE}|Adds: +2 STR` && sent.lines.at(-1).startsWith("Beskar'gam Upgrade"), sent);
await message.delete();

// The window, by the pencil.
const pencil = '[data-list="armor"] [data-action="openItem"]';
const inPlay = Boolean(own(pencil));
own('[data-action="toggleMode"]').click();
await until(() => own(pencil));
check("the pencil is there in Edit mode only", !inPlay && Boolean(own(pencil)));
rowOf("Power Armor").querySelector('[data-action="openItem"]').click();
const power = item("Power Armor");
const sheet = power.sheet;
await until(() => sheet.rendered && sheet.element?.querySelector(".hc-item-body"));
const at = (selector) => sheet.element.querySelector(selector);
await until(() => at(".hc-item-band img")?.naturalWidth);
check("its window shows the same sections as its row, its picture, and Worn under its name", blocks(sheet.element).map(squash).join("|") === blocks(detail("Power Armor")).map(squash).join("|") && blocks(sheet.element).length === 3
  && [...at(".hc-item-band .tags").children].map(squash).join() === "Armor,Worn"
  && at(".hc-item-band img")?.getAttribute("src").endsWith("/power-armor.webp") && at(".hc-item-band img").naturalWidth === 256, { picture: at(".hc-item-band img")?.getAttribute("src"), blocks: blocks(sheet.element).map((b) => b.dataset.block), tags: squash(at(".hc-item-band .tags")) });

const enter = (selector, value) => {
  const input = at(selector);
  input.value = value;
  input.dispatchEvent(new Event("change", { bubbles: true }));
};
const field = (name) => `[data-field="system.${name}"]`;
at('[data-action="toggleMode"]').click();
await until(() => at(field("damageReduction")));
const held = ["reflex.ability", "reflex.flat", "damageReduction", "drBypass", "material", "beskarReduction", "speedPenalty", "armorCheckPenalty"].map((name) => at(field(name))?.value);
check("its edit view holds every field and its bonus", held.join() === ",4,0,,,,5,2" && sheet.element.querySelectorAll(".change").length === 1 && at('[data-part="target"]').value === "ability.str" && Boolean(at("prose-mirror")), { held });

// Damage Reduction 2. Then a bypass, the penalties and the number.
enter(field("damageReduction"), "2");
await until(() => power.system.damageReduction === 2);
enter(field("drBypass"), "rifles");
await until(() => power.system.drBypass === "rifles");
enter(field("speedPenalty"), "0");
await until(() => power.system.speedPenalty === 0);
enter(field("armorCheckPenalty"), "1");
await until(() => power.system.armorCheckPenalty === 1);
const was = reflex();
enter(field("reflex.flat"), "6");
await until(() => power.system.reflex.flat === 6 && facts(detail("Power Armor"))["Reflex Defense"]?.startsWith("+6"));
const edited = { ...facts(detail("Power Armor")), text: squash(block(detail("Power Armor"), "text")), reflex: [was, reflex()] };
check("each field saves, the open row follows, and Reflex goes up by the 2 added to its number", edited["Damage Reduction"] === "2, not against Rifles" && !edited.Speed && edited["Check penalty"].startsWith("-1 to") && edited.text.includes("Reduces speed by 5 feet") && edited.reflex[1] === edited.reflex[0] + 2, edited);

const texts = [];
const real = ui.notifications.warn;
ui.notifications.warn = (text) => { texts.push(text); };
try {
  for (const bad of ["", "two", "-3"]) {
    enter(field("damageReduction"), bad);
    await until(() => at(field("damageReduction")).value === "2");
  }
} finally { ui.notifications.warn = real; }
check("a number that is not a whole number is refused in words, and the old one comes back", texts.length === 3 && texts[1] === 'Damage Reduction is a whole number, like 2; "two" is not.' && power.system.damageReduction === 2 && at(field("damageReduction")).value === "2", { texts });

// Beskar'gam: its number takes the place of the 2, and nothing gets through it. The sheet's sidebar and its tags say so.
const worn = () => actor.system.damageReductions.map((r) => [r.name, r.dr, r.bypass].join(":")).join("|");
const plain = { worn: worn(), field: Boolean(at(field("beskarReduction"))), tags: squash(at(".hc-item-band .tags")) };
enter(field("material"), "beskar");
await until(() => power.system.material === "beskar" && at(field("beskarReduction")) && facts(detail("Power Armor"))["Damage Reduction"] !== edited["Damage Reduction"]);
const beskar = { worn: worn(), line: facts(detail("Power Armor"))["Damage Reduction"], given: at(field("beskarReduction")).value, tags: [...at(".hc-item-band .tags").children].map(squash).join(), sidebar: squash(own('[data-defense="dr"]')) };
enter(field("beskarReduction"), "5");
await until(() => power.system.beskarReduction === 5);
beskar.raised = worn();
enter(field("material"), "");
await until(() => power.system.material === "" && !at(field("beskarReduction")));
check("Beskar'gam gives its own Damage Reduction against everything in place of the armor's, by a field that shows with it, and Standard puts the armor's own back",
  plain.worn === "Power Armor:2:rifles" && !plain.field && beskar.worn === "Power Armor (Beskar'gam):2:" && beskar.line === "2 Beskar'gam" && beskar.given === "2" && beskar.tags === "Armor,Beskar'gam,Worn" && beskar.sidebar === "Damage Reduction2"
  && beskar.raised === "Power Armor (Beskar'gam):5:" && worn() === plain.worn, { plain, beskar });

enter(field("reflex.ability"), "wis");
await until(() => power.system.reflex.ability === "wis" && !at(field("reflex.flat")));
const wis = { line: facts(detail("Power Armor"))["Reflex Defense"], reflex: reflex(), flat: Boolean(at(field("reflex.flat"))) };
enter(field("reflex.ability"), "");
await until(() => power.system.reflex.ability === "" && at(field("reflex.flat")));
check("Reflex can use an ability instead, which hides the number and changes the total; the number comes back with its value", wis.line === "Wisdom (+0) in place of Dexterity (+2)" && wis.reflex === edited.reflex[1] - 6 && !wis.flat && at(field("reflex.flat")).value === "6" && reflex() === edited.reflex[1], { wis, reflex: reflex() });

// The bonus editor, moved to a Defense and to another ability: each counts at once.
const stored = () => power.effects.contents[0].toObject().system.changes[0];
const will = actor.system.defenses.will.total;
enter('[data-part="target"]', "defense.will");
await until(() => stored().key === "defense.will");
const toWill = { will: actor.system.defenses.will.total - will, str: actor.system.scores.str.value, phase: stored().phase };
enter('[data-part="target"]', "ability.con");
await until(() => stored().key === "ability.con");
const toCon = { will: actor.system.defenses.will.total - will, con: actor.system.scores.con.value, phase: stored().phase };
check("its bonus moved from STR to Will adds 2 there, and then to CON raises the score", toWill.will === 2 && toWill.str === 12 && toWill.phase === "derived" && toCon.will === 0 && toCon.con === 12 && toCon.phase === "initial", { toWill, toCon });

sheet.setPosition({ height: 260 });
const body = at(".hc-item-body");
body.scrollTop = 40;
check("a short window scrolls its body", getComputedStyle(body).overflowY === "auto" && body.scrollHeight > body.clientHeight + 40 && body.scrollTop === 40, { scroll: body.scrollHeight, client: body.clientHeight });
await sheet.close();

// In the compendium: no character's numbers, and nothing to edit.
const pack = game.packs.get("holocron.armor");
const packed = await pack.getDocument(pack.index.getName("Power Armor")._id);
await packed.sheet.render({ force: true });
await until(() => packed.sheet.element?.querySelector(".feat-info"));
const inPack = { facts: facts(packed.sheet.element), adds: adds(packed.sheet.element), warn: Boolean(packed.sheet.element.querySelector(".warn")), lock: Boolean(packed.sheet.element.querySelector(".lock")), tags: squash(packed.sheet.element.querySelector(".tags")) };
check("in the compendium it names no character's numbers, warns of nothing and has no padlock", inPack.facts["Reflex Defense"] === "+4 in place of Dexterity" && inPack.adds.join() === "•+2 STR" && !inPack.warn && !inPack.lock && inPack.tags === "Armor", inPack);
await packed.sheet.close();

// Someone who may only look: this client is the GM's, so the sheet is told so.
Object.defineProperty(actor.sheet, "isEditable", { get: () => false, configurable: true });
await actor.sheet.render();
await expand("Mesh Armor");
await expand("Mesh Armor");
const seen = { sections: blocks(detail("Mesh Armor") ?? document.createElement("div")).length, live: [...rowOf("Mesh Armor").querySelectorAll("button, select, input")].filter((c) => !c.disabled).map((c) => c.dataset.action) };
delete actor.sheet.isEditable;
check("someone who may only look can open the row and change nothing", seen.sections === 2 && seen.live.join() === "expand,expand", seen);
await actor.sheet.close();
document.activeElement?.blur();

return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
