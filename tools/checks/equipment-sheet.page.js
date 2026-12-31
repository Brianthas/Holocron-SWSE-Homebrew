/* global game, ui, document, Actor, Event, MessageChannel, getComputedStyle, __PACK_DOCS__, __ONCE__ */
// Equipment: the row a name opens on the Inventory tab, its quantity, Send to chat, the window (mockup 4) its pencil opens in Edit mode, and when its bonuses count, driven through their own controls.
// pack-docs: equipment/all-temperature-cloak, equipment/computer-spike, equipment/glow-rod, equipment/power-gloves, equipment/security-kit
// The gear with a bonus of its own is read from the Equipment compendium, one at a time on Gear Bonus Probe, every ability 10.
//
//   Equipment Sheet Probe: every ability 10, no class. Glow Rod is Light, Security Kit a Kit, the cloak and the spike have no size.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const DOCS = __PACK_DOCS__;
const results = [];
const once = __ONCE__;
// The detail is copied now: it can hold live document data that later steps change.
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });

const old = game.actors.filter((a) => a.getFlag("holocron", "equipmentSheetFixture")).map((a) => a.id);
if (old.length) await Actor.deleteDocuments(old);
check("previous fixtures deleted", old.every((id) => !game.actors.get(id)), { deleted: old.length });

const embed = (path) => Object.fromEntries(Object.entries(DOCS[path]).filter(([key]) => key !== "_key"));
const ten = { base: 10 };
const actor = await Actor.create({
  name: "Equipment Sheet Probe", type: "character", flags: { holocron: { equipmentSheetFixture: true } },
  system: { abilities: { str: ten, dex: ten, con: ten, int: ten, wis: ten, cha: ten } }, items: Object.keys(DOCS).map(embed),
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
const rowOf = (name) => own(`[data-list="equipment"] [data-item-id="${item(name).id}"].list-row`);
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
const slots = () => ({ ...actor.system.slotsUsed });

check("every row starts closed", !own('[data-list="equipment"] .detail') && own('[data-list="equipment"]').children.length === 5);
const pictured = (img) => (img?.complete && img.naturalWidth === 256 ? img.getAttribute("src").split("/").slice(-2).join("/") : null);
const rowPictures = () => [...own('[data-list="equipment"]').querySelectorAll(".list-row .item-img")].map(pictured);
await until(() => rowPictures().every(Boolean));
check("each row has its item's own picture, loaded", rowPictures().join() === "equipment/all-temperature-cloak.webp,equipment/computer-spike.webp,equipment/glow-rod.webp,equipment/power-gloves.webp,equipment/security-kit.webp", { pictures: rowPictures() });
await expand("Security Kit");
const kit = { facts: facts(detail("Security Kit")), blocks: blocks(detail("Security Kit")).map((b) => b.dataset.block).join(), text: squash(block(detail("Security Kit"), "text")) };
check("Security Kit's name opens its row: how many, its size with the slots it uses now, its cost and its text",
  kit.facts.Quantity === "- 1 +" && kit.facts.Size === "Kit Uses 1 Kit slot now." && kit.facts.Cost === "750 credits" && kit.blocks === "facts,text" && kit.text.startsWith("Text A Security Kit is a set of special tools"), kit);
await expand("Security Kit");
const closed = !detail("Security Kit");
await expand("Security Kit", "button.expander");
check("the name closes the row again, and the arrow opens it too", closed && Boolean(detail("Security Kit")), { closed });
await expand("Computer Spike");
check("a price that varies points at the text, and an item with no size says so", facts(detail("Computer Spike")).Cost === "Varies; the text gives it" && facts(detail("Computer Spike")).Size.startsWith("None set, so it uses no slots"), facts(detail("Computer Spike")));

// Quantity, by its own buttons: two clicks before the first is saved, then down to none.
await expand("Glow Rod");
const step = (name, by) => detail(name).querySelector(`[data-action="stepQuantity"][data-step="${by}"]`);
const before = slots().light;
const more = step("Glow Rod", 1);
more.click();
more.click();
await until(() => item("Glow Rod").system.quantity === 3 && facts(detail("Glow Rod")).Quantity === "- 3 +");
const three = { ...facts(detail("Glow Rod")), used: slots().light - before, meta: squash(rowOf("Glow Rod").querySelector(".meta")) };
check("two quick clicks on + make 3 Glow Rods, which use 3 Light slots at 10 credits each", three.Quantity === "- 3 +" && three.Size === "Light Uses 3 Light slots now." && three.Cost === "10 credits each" && three.used === 2 && three.meta === "x3", three);
for (const left of [2, 1, 0]) {
  step("Glow Rod", -1).click();
  await until(() => item("Glow Rod").system.quantity === left && facts(detail("Glow Rod")).Quantity === `- ${left} +`);
}
const none = { quantity: item("Glow Rod").system.quantity, meta: squash(rowOf("Glow Rod").querySelector(".meta")), less: step("Glow Rod", -1).disabled, more: step("Glow Rod", 1).disabled, size: facts(detail("Glow Rod")).Size };
check("down to none it stays on the sheet as None left, uses no slots, and only + works", none.quantity === 0 && none.meta === "None left" && none.less && !none.more && none.size === "Light Uses no slots now.", none);

// Gloves: worn, then switched off as the Play tab's damage type does.
await expand("Power Gloves");
const line = () => facts(detail("Power Gloves"))["Unarmed attacks"];
const gloves = [line()];
rowOf("Power Gloves").querySelector('[data-action="toggleWorn"]').click();
await until(() => item("Power Gloves").system.worn && line() !== gloves[0]);
gloves.push(line());
own('[data-action="cycleDamageType"][data-item-id="holocronUnarmed0"]').click();
await until(() => line() !== gloves[1]);
gloves.push(line());
check("gloves say their die and type, that they count while worn, and when they are switched off; their one sentence is not repeated",
  gloves[0] === "+1 die, Energy damage Counts while worn." && gloves[1] === "+1 die, Energy damage" && gloves[2].startsWith("+1 die, Energy damage Switched off: Physical damage") && !block(detail("Power Gloves"), "text"), { gloves });

// Send to chat.
const made = once("createChatMessage");
rowOf("Security Kit").querySelector('[data-action="useItem"]').click();
const message = await made;
const post = document.createElement("div");
post.innerHTML = message.content;
const sent = { flavor: message.flavor, speaker: message.speaker.alias, rolls: message.rolls.length, lines: [...post.querySelectorAll("p")].map(squash) };
check("Send to chat posts its size, cost and text, without what this character uses", sent.flavor === "Security Kit" && sent.speaker === actor.name && sent.rolls === 0 && sent.lines[0] === "Size: Kit" && sent.lines[1] === "Cost: 750 credits" && sent.lines[2].startsWith("A Security Kit is"), sent);
await message.delete();

// The window, by the pencil.
const pencil = '[data-list="equipment"] [data-action="openItem"]';
const inPlay = Boolean(own(pencil));
own('[data-action="toggleMode"]').click();
await until(() => own(pencil));
check("the pencil is there in Edit mode only", !inPlay && Boolean(own(pencil)));
await expand("All-Temperature Cloak");
rowOf("All-Temperature Cloak").querySelector('[data-action="openItem"]').click();
const cloak = item("All-Temperature Cloak");
const sheet = cloak.sheet;
await until(() => sheet.rendered && sheet.element?.querySelector(".hc-item-body"));
const at = (selector) => sheet.element.querySelector(selector);
const tags = () => [...at(".hc-item-band .tags").children].map(squash).join();
await until(() => pictured(at(".hc-item-band img")));
check("its window shows the same sections as its row, its picture, and where it is under its name", blocks(sheet.element).map(squash).join("|") === blocks(detail("All-Temperature Cloak")).map(squash).join("|") && blocks(sheet.element).length === 2 && tags() === "Equipment,Carried" && pictured(at(".hc-item-band img")) === "equipment/all-temperature-cloak.webp",
  { blocks: blocks(sheet.element).map((b) => b.dataset.block), tags: tags(), picture: at(".hc-item-band img")?.getAttribute("src") });
at('[data-action="stepQuantity"][data-step="1"]').click();
await until(() => cloak.system.quantity === 2 && facts(sheet.element).Quantity === "- 2 +");
check("the window's own + adds one too", cloak.system.quantity === 2 && facts(detail("All-Temperature Cloak")).Quantity === "- 2 +", { quantity: cloak.system.quantity });

const enter = (selector, value) => {
  const input = at(selector);
  if (input.type === "checkbox") input.checked = value; else input.value = value;
  input.dispatchEvent(new Event("change", { bubbles: true }));
};
const field = (name) => `[data-field="system.${name}"]`;
at('[data-action="toggleMode"]').click();
await until(() => at(field("cost")));
const held = ["quantity", "slot", "cost", "unarmed"].map((name) => at(field(name))?.value);
check("its edit view holds every field and the bonus editor", held.join() === `2,none,${cloak.system.cost},` && at(field("integrated")).checked === false && Boolean(at('[data-action="addChange"]')) && Boolean(at("prose-mirror")), { held });
const kitBefore = slots().kit;
enter(field("slot"), "kit");
await until(() => cloak.system.slot === "kit");
enter(field("integrated"), true);
await until(() => cloak.system.integrated);
enter(field("quantity"), "1");
await until(() => cloak.system.quantity === 1);
enter(field("cost"), "1200");
await until(() => cloak.system.cost === 1200 && facts(detail("All-Temperature Cloak")).Cost === "1,200 credits");
const edited = { ...facts(detail("All-Temperature Cloak")), kit: slots().kit - kitBefore };
enter(field("cost"), "");
await until(() => cloak.system.cost === null && facts(detail("All-Temperature Cloak")).Cost?.startsWith("Varies"));
check("size, Integrated, quantity and cost save, and the open row and the slots used follow; a blank cost varies",
  edited.Size === "Kit, integrated: twice the slots Uses 2 Kit slots now." && edited.kit === 2 && edited.Cost === "1,200 credits" && cloak.system.cost === null, edited);

const texts = [];
const real = ui.notifications.warn;
ui.notifications.warn = (text) => { texts.push(text); };
try {
  for (const [name, bad] of [["quantity", ""], ["quantity", "-1"], ["cost", "free"]]) {
    enter(field(name), bad);
    await until(() => at(field(name)).value === (name === "cost" ? "" : "1"));
  }
} finally { ui.notifications.warn = real; }
check("a number that is not a whole number is refused in words, and the old one comes back", texts.length === 3 && texts[1] === 'The quantity is a whole number, like 2; "-1" is not.' && texts[2] === 'The cost is a whole number of credits, like 250, or blank if it varies; "free" is not.'
  && cloak.system.quantity === 1 && cloak.system.cost === null && at(field("quantity")).value === "1", { texts });

// A bonus: on while carried or in hands, off when stowed or used up.
const fortitude = () => actor.system.defenses.fortitude.total;
const base = fortitude();
at('[data-action="addChange"]').click();
await until(() => at('[data-part="target"]'));
enter('[data-part="target"]', "defense.fortitude");
await until(() => cloak.effects.contents[0]?.toObject().system.changes[0].key === "defense.fortitude");
enter('[data-part="amount"]', "5");
await until(() => fortitude() === base + 5);
const seen = {};
const note = async (state, ready) => {
  await until(ready);
  seen[state] = [fortitude() - base, adds(detail("All-Temperature Cloak"))[0]];
};
const carry = async (to) => {
  for (let i = 0; i < 3 && cloak.system.carry !== to; i += 1) {
    const was = cloak.system.carry;
    rowOf("All-Temperature Cloak").querySelector('[data-action="cycleCarry"]').click();
    await until(() => cloak.system.carry !== was);
  }
};
await note("carried", () => adds(detail("All-Temperature Cloak")).length);
await carry("hands");
await note("hands", () => true);
await carry("stowed");
await note("stowed", () => adds(detail("All-Temperature Cloak"))[0]?.includes("stowed"));
await carry("carried");
await note("again", () => !adds(detail("All-Temperature Cloak"))[0]?.includes("stowed"));
await cloak.update({ "system.quantity": 0 });
await note("none", () => adds(detail("All-Temperature Cloak"))[0]?.includes("None left"));
await cloak.update({ "system.quantity": 1 });
check("a bonus added in the window counts while the item is carried or in hands, and not while stowed or with none left; the row says why",
  JSON.stringify(seen) === JSON.stringify({ carried: [5, "✓+5 Fortitude Defense"], hands: [5, "✓+5 Fortitude Defense"], stowed: [0, "•+5 Fortitude Defense Not while stowed"], again: [5, "✓+5 Fortitude Defense"], none: [0, "•+5 Fortitude Defense None left"] }), seen);

// The same bonus on gloves waits for them to be worn.
enter(field("unarmed"), "Stun");
await until(() => cloak.system.unarmed === "Stun" && adds(detail("All-Temperature Cloak"))[0]?.includes("Counts while worn"));
const asGloves = { off: fortitude() - base, line: facts(detail("All-Temperature Cloak"))["Unarmed attacks"], wornBefore: item("Power Gloves").system.worn };
rowOf("All-Temperature Cloak").querySelector('[data-action="toggleWorn"]').click();
await until(() => cloak.system.worn && !item("Power Gloves").system.worn && fortitude() === base + 5);
check("made into gloves, its bonus counts once worn, and putting it on takes off the other pair", asGloves.off === 0 && asGloves.line === "+1 die, Stun damage Counts while worn." && asGloves.wornBefore && fortitude() === base + 5 && !item("Power Gloves").system.worn, asGloves);

sheet.setPosition({ height: 260 });
const body = at(".hc-item-body");
body.scrollTop = 40;
check("a short window scrolls its body", getComputedStyle(body).overflowY === "auto" && body.scrollHeight > body.clientHeight + 40 && body.scrollTop === 40, { scroll: body.scrollHeight, client: body.clientHeight });
await sheet.close();

// In the compendium: nothing about a character, and nothing to edit.
const pack = game.packs.get("holocron.equipment");
const packed = await pack.getDocument(pack.index.getName("Power Gloves")._id);
await packed.sheet.render({ force: true });
await until(() => packed.sheet.element?.querySelector(".feat-info"));
const inPack = { facts: facts(packed.sheet.element), step: Boolean(packed.sheet.element.querySelector('[data-action="stepQuantity"]')), lock: Boolean(packed.sheet.element.querySelector(".lock")), tags: squash(packed.sheet.element.querySelector(".tags")) };
check("in the compendium it has no quantity, no slots in use and no padlock", JSON.stringify(inPack.facts) === '{"Unarmed attacks":"+1 die, Energy damage","Size":"Light"}' && !inPack.step && !inPack.lock && inPack.tags === "EquipmentLightGloves", inPack);
await packed.sheet.close();

// The gear that comes with a bonus: counts once added, and not while stowed.
const wearer = await Actor.create({ name: "Gear Bonus Probe", type: "character", flags: { holocron: { equipmentSheetFixture: true } }, system: { abilities: { str: ten, dex: ten, con: ten, int: ten, wis: ten, cha: ten } } });
const read = () => ({
  fortitude: wearer.system.defenses.fortitude.total, will: wearer.system.defenses.will.total, dt: wearer.system.maneuver.total,
  ...Object.fromEntries(["useComputer", "mechanics", "treatInjury", "stealth"].map((k) => [k, wearer.system.skillTotals[k].total])),
});
const bare = read(), gives = {}, stowed = {};
const change = () => Object.entries(read()).filter(([k, v]) => v !== bare[k]).map(([k, v]) => `${k} ${v - bare[k]}`).join(", ");
for (const name of ["Flight Suit", "Space Suit", "Neural Band", "Computer Interface Visor", "Mechanical Interface Visor", "Medical Interface Visor", "Camouflage Poncho", "Celegian Life-Support Chamber"]) {
  const source = await pack.getDocument(pack.index.getName(name)._id);
  const [on] = await wearer.createEmbeddedDocuments("Item", [source.toObject()]);
  gives[name] = change();
  await on.update({ "system.carry": "stowed" });
  stowed[name] = change();
  await on.delete();
}
check("each of the eight items with a bonus gives it while carried, and nothing while stowed", JSON.stringify(gives) === JSON.stringify({
  "Flight Suit": "fortitude 1, dt 1", "Space Suit": "fortitude 2, dt 2", "Neural Band": "will 2, dt -2", "Computer Interface Visor": "useComputer 2",
  "Mechanical Interface Visor": "mechanics 2", "Medical Interface Visor": "treatInjury 2", "Camouflage Poncho": "stealth 5", "Celegian Life-Support Chamber": "fortitude 5, dt 5",
}) && Object.values(stowed).every((v) => v === ""), { gives, stowed });

// Someone who may only look: this client is the GM's, so the sheet is told so.
Object.defineProperty(actor.sheet, "isEditable", { get: () => false, configurable: true });
await actor.sheet.render();
const live = [...rowOf("Security Kit").querySelectorAll("button, select, input")].filter((c) => !c.disabled).map((c) => c.dataset.action);
delete actor.sheet.isEditable;
check("someone who may only look can open the row and change nothing", Boolean(detail("Security Kit")) && live.join() === "expand,expand", { live });
await actor.sheet.close();
document.activeElement?.blur();

return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
