/* global game, foundry, document, CONFIG, Actor, Scene, Event, MouseEvent, MessageChannel, canvas, Hooks, getComputedStyle */
// Crystals, Attuned and modifications (src/rules/crystals.ts, src/rules/modifications.ts), picked in the weapon's and the
// armor's window and read off the sheet, the roll popup and the cards.
//
//   Wielder: Jedi 4, DEX 16, WIS 16, Use the Force trained. Attack +4 +3; damage 3d8 + 3 + 2. Lightsaber Main in hands, Other
//     carried, a Blaster Pistol, Mesh and Battle Armor, Dueling Stance, Battle Strike (Self) and Vital Transfer.
//   Foe: the same class, with a Lightsaber in hands and Dueling Stance. The floating saber's numbers are in kinetic-combat.
//
// Refuses any world but holocron-testing. Documents it creates carry flags.holocron.crystalsFixture; the previous run's are
// deleted by id before new ones are made.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const realUniform = foundry.dice.MersenneTwister.random;
if (CONFIG.Dice.randomUniform !== realUniform) return JSON.stringify({ refused: "CONFIG.Dice.randomUniform is not core's; reload the client" });
const results = [];
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const FLAG = { holocron: { crystalsFixture: true } };
const mine = (docs) => docs.filter((d) => d.getFlag("holocron", "crystalsFixture")).map((d) => d.id);
const old = { scenes: mine(game.scenes), actors: mine(game.actors) };
if (old.scenes.length) await Scene.deleteDocuments(old.scenes);
if (old.actors.length) await Actor.deleteDocuments(old.actors);
check("previous fixtures deleted", !old.actors.some((id) => game.actors.get(id)) && !old.scenes.some((id) => game.scenes.get(id)), old);

const tick = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => resolve(); c.port2.postMessage(0); });
const until = async (test, ms = 5000) => { for (const end = Date.now() + ms; !test() && Date.now() < end;) await tick(); return test(); };
const click = (el, options = {}) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...options }));
const text = (el) => el?.textContent.trim().replace(/\s+/g, " ") ?? null;
const fromPack = async (pack, name, more = {}) => {
  const p = game.packs.get(`holocron.${pack}`), id = p.index.find((e) => e.name === name)?._id;
  if (!id) throw new Error(`${name} is not in ${pack}`);
  return foundry.utils.mergeObject({ ...(await p.getDocument(id)).toObject(), _id: foundry.utils.randomID() }, more);
};

const human = { name: "Human", type: "species", system: { size: "medium" } };
const classId = foundry.utils.randomID();
const jedi = { _id: classId, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30, weaponProficiencies: ["lightsabers", "pistols", "simple"] } };
const level = { class: classId, hitPoints: 6 };
const wielder = await Actor.create({
  name: "Crystals Wielder", type: "character", flags: FLAG,
  system: { progression: Array(4).fill(level), abilities: { dex: { base: 16 }, wis: { base: 16 } }, skills: { useTheForce: { trained: true } }, hp: { value: 48 } },
  items: [human, jedi, await fromPack("weapons", "Lightsaber", { name: "Main", "system.carry": "hands" }), await fromPack("weapons", "Lightsaber", { name: "Other", system: { carry: "carried", crystal: { name: "Old pearl", attack: 0, damage: 4 } } }),
    await fromPack("weapons", "Blaster Pistol"), await fromPack("armor", "Mesh Armor"), await fromPack("armor", "Battle Armor"), await fromPack("feats", "Armor Proficiency"),
    { name: "Dueling Stance", type: "talent", system: {} }, await fromPack("force-powers", "Battle Strike"), await fromPack("force-powers", "Vital Transfer")],
});
const foe = await Actor.create({
  name: "Crystals Foe", type: "character", flags: FLAG, system: { progression: [{ class: classId, hitPoints: 0 }], hp: { value: 30 } },
  items: [human, jedi, await fromPack("weapons", "Lightsaber", { name: "Blade", "system.carry": "hands" }), { name: "Dueling Stance", type: "talent", system: {} }],
});
const item = (name) => wielder.items.getName(name);

/** A control of an item's window, and a value put in it as a player does, waited for in the stored item. */
const at = (it, selector) => it.sheet.element?.querySelector(selector);
const open = async (it) => { await it.sheet.render({ force: true }); await until(() => at(it, ".hc-item-body")); };
const set = async (it, field, value) => {
  const input = at(it, `[data-field="system.${field}"]`);
  if (!input) throw new Error(`${it.name} has no ${field} control`);
  if (input.type === "checkbox") input.checked = value; else input.value = value;
  if (input.type !== "checkbox" && input.value !== String(value)) throw new Error(`${field} does not offer ${value}`);
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await until(() => String(foundry.utils.getProperty(it._source.system, field)) === String(value));
  await until(() => { const now = at(it, `[data-field="system.${field}"]`); return now && now !== input; }, 1500);
};
const row = (it) => wielder.sheet.element.querySelector(`.list-row[data-item-id="${it.id}"]`);
/** The attack, the damage, its type on the sheet, and what the window says under Crystal. */
const numbers = (it) => {
  const [attack, damage] = [...at(it, ".rolls").querySelectorAll(".total")].map(text);
  return [attack, damage, text(at(it, ".roll-card:nth-child(2) .hint")).replace("Damage, ", "")];
};
const force = (...faces) => { const queue = faces.map((n) => 1 - (n - 0.5) / 20); CONFIG.Dice.randomUniform = () => (queue.length ? queue.shift() : realUniform()); };
const live = (m) => document.querySelector(`.chat-message[data-message-id="${m.id}"] .hc-live`);
const posted = async (kind, go) => {
  const from = game.messages.contents.length, found = () => game.messages.contents.slice(from).find((m) => m.getFlag("holocron", kind));
  await go();
  if (!await until(found)) throw new Error(`no ${kind} card`);
  return found();
};
const popup = () => [...foundry.applications.instances.values()].find((a) => a.element?.classList.contains("hc-roll"))?.element;
const plain = (formula) => formula.replace(/\[[^\]]*\]|\s/g, "");
const before = game.scenes.viewed?.id;

try {
  await wielder.sheet.render({ force: true });
  if (wielder.sheet.element.dataset.mode === "edit") wielder.sheet.element.querySelector('[data-action="toggleMode"]').click();
  await until(() => wielder.sheet.element.dataset.mode !== "edit");
  const main = item("Main"), other = item("Other"), pistol = item("Blaster Pistol"), mesh = item("Mesh Armor");

  // The list.
  await open(main);
  const select = () => at(main, '[data-field="system.crystal.key"]'), options = [...select().options];
  const nothing = options.filter((o) => o.classList.contains("nothing"));
  check("the Crystal list has None, the 28 and Custom; the four that do nothing say so, in red",
    options.length === 30 && options[0].value === "none" && options.at(-1).value === "custom" && same(nothing.map(text), ["Phond crystal (does nothing)", "Dantari crystal (does nothing)", "Kaiburr Crystal shard (does nothing)", "Lambent crystal (does nothing)"])
    && getComputedStyle(nothing[0]).color !== getComputedStyle(options[1]).color && select().value === "none", { count: options.length, nothing: nothing.map(text) });

  // Each crystal picked from it. What is not listed here leaves the three numbers alone.
  const BASE = ["+7", "3d8 + 5", "Energy"];
  const CHANGES = {
    ilum: ["+8", "3d8 + 5", "Energy"], mephite: ["+8", "3d8 + 5", "Energy"], synthetic: ["+8", "3d8 + 5", "Energy"], kathracite: ["+8", "3d6 + 5", "Energy"],
    krayt: ["+7", "3d8 + 8", "Energy"], sigil: ["+7", "3d8 + 7", "Energy"], barab: ["+7", "3d8 + 5", "Burn"], bondar: ["+7", "3d8 + 5", "Stun"], firkraan: ["+7", "3d8 + 5", "Ion"],
  };
  const start = numbers(main), wrong = [];
  let silent = 0;
  for (const key of options.slice(1, -1).map((o) => o.value)) {
    await set(main, "crystal.key", key);
    await until(() => same(numbers(main), CHANGES[key] ?? BASE), 1500);
    const now = numbers(main), hint = text(select().closest(".field").querySelector(".hint"));
    if (!same(now, CHANGES[key] ?? BASE) || !hint) wrong.push([key, now, hint]);
    if (hint === "(does nothing)") silent += 1;
  }
  check("each of the 28 picked in turn gives the attack, the damage and the type the book says, with a line under it", same(start, BASE) && !wrong.length && silent === 4, { start, wrong, silent });
  await set(main, "crystal.key", "bondar");
  await until(() => text(row(main)?.querySelector(".tag")) === "Stun");
  check("a crystal's damage type is on the sheet's row, and neither the row nor the window offers to switch it", text(row(main).querySelector(".tag")) === "Stun" && !row(main).querySelector('[data-action="cycleDamageType"]') && !at(main, '[data-field="system.damageType"]'), { row: text(row(main)) });

  // Attuned, by itself.
  await set(main, "crystal.key", "none");
  await set(main, "attuned", true);
  await until(() => numbers(main)[0] === "+8");
  const attuned = { bare: [numbers(main)[0], text(at(main, ".roll-card .terms"))] };
  await set(main, "crystal.key", "ilum");
  await until(() => numbers(main)[0] === "+9");
  attuned.ilum = [numbers(main)[0], text(at(main, ".roll-card .terms"))];
  check("Attuned is +1 to attack by its own name, with no crystal and beside one", attuned.bare[0] === "+8" && attuned.bare[1].endsWith("+1 (Attuned)") && attuned.ilum[0] === "+9" && attuned.ilum[1].endsWith("+1 (Attuned), +1 (Ilum crystal)"), attuned);
  await set(main, "attuned", false);

  // Custom: one typed before the list, and None and back.
  await open(other);
  const custom = { key: at(other, '[data-field="system.crystal.key"]').value, name: at(other, '[data-field="system.crystal.name"]')?.value, damage: numbers(other)[1] };
  await set(other, "crystal.key", "none");
  await until(() => numbers(other)[1] === "3d8 + 5");
  custom.none = [numbers(other)[1], Boolean(at(other, '[data-field="system.crystal.name"]'))];
  await set(other, "crystal.key", "custom");
  await until(() => numbers(other)[1] === "3d8 + 9");
  custom.back = [numbers(other)[1], at(other, '[data-field="system.crystal.damage"]')?.value];
  check("a crystal typed before the list shows as Custom with its name and number; None stops it and hides them, and Custom brings them back",
    same(custom, { key: "custom", name: "Old pearl", damage: "3d8 + 9", none: ["3d8 + 5", false], back: ["3d8 + 9", "4"] }), custom);
  await other.sheet.close({ animate: false });

  // Modifications on a weapon.
  await open(pistol);
  const offered = [...at(pistol, '[data-field="system.modification"]').options].map(text);
  const modified = { crystal: Boolean(at(pistol, '[data-field="system.crystal.key"]')), attuned: Boolean(at(pistol, '[data-field="system.attuned"]')), base: numbers(pistol).slice(0, 2) };
  for (const key of ["improvedAccuracy", "improvedDamage", "superiorAccuracy", "superiorDamage", "superiorRange"]) {
    const was = text(at(pistol, ".rolls"));
    await set(pistol, "modification", key);
    await until(() => text(at(pistol, ".rolls")) !== was, key === "superiorRange" ? 500 : 3000);
    modified[key] = [...numbers(pistol).slice(0, 2), ...[...at(pistol, ".rolls").querySelectorAll(".terms")].map(text).join(", ").match(/(Improved|Superior) \w+/g) ?? []];
  }
  check("a Blaster Pistol offers the five modifications and no crystal or Attuned; each adds its number by name",
    offered.length === 6 && same(modified, {
      crystal: false, attuned: false, base: ["+7", "3d6 + 5"], improvedAccuracy: ["+8", "3d6 + 5", "Improved Accuracy"], improvedDamage: ["+7", "3d6 + 7", "Improved Damage"],
      superiorAccuracy: ["+9", "3d6 + 5", "Superior Accuracy"], superiorDamage: ["+7", "3d6 + 10", "Superior Damage"], superiorRange: ["+7", "3d6 + 5"],
    }), { offered, modified });
  await pistol.sheet.close({ animate: false });

  // Modifications on armor.
  const defenses = () => [wielder.system.defenses.reflex.total, wielder.system.defenses.fortitude.total, wielder.system.skillTotals.perception.total, wielder.system.speeds[0].breakdown.total, wielder.system.damageReductions[0]?.dr ?? 0];
  await mesh.update({ "system.worn": true });
  await open(mesh);
  at(mesh, '[data-action="toggleMode"]').click();
  await until(() => at(mesh, '[data-field="system.modification"]'));
  const stock = defenses(), moved = {};
  const barred = [...at(mesh, '[data-field="system.modification"]').options].filter((o) => o.disabled).map(text);
  for (const key of ["agile", "fortifying", "protective", "reinforced", "superiorAgile", "superiorFortifying", "superiorHelmet", "superiorProtective"]) {
    await set(mesh, "modification", key);
    moved[key] = defenses().map((n, i) => n - stock[i]);
  }
  check("Mesh Armor's modifications: Reflex, Fortitude, Perception and Damage Reduction move by what each says, and Mobile Armor is not for it",
    same(moved, { agile: [1, 0, 0, 0, 0], fortifying: [0, 1, 0, 0, 0], protective: [1, 0, 0, 0, 0], reinforced: [0, 0, 0, 0, 2], superiorAgile: [2, 0, 0, 0, 0], superiorFortifying: [0, 2, 0, 0, 0], superiorHelmet: [0, 0, 5, 0, 0], superiorProtective: [2, 0, 0, 0, 0] })
    && same(barred, ["Mobile Armor: medium and heavy armor only"]), { stock, moved, barred });
  const flat = { stored: mesh._source.system.reflex.flat, shown: at(mesh, '[data-field="system.reflex.flat"]').value, line: text(at(mesh, '[data-field="system.reflex.flat"]').closest(".field").querySelector(".hint")) };
  check("the armor's own number stays as it is, and the window says what the modification adds to it", same(flat, { stored: 5, shown: "5", line: "Its modification adds 2 to this." }), flat);
  await mesh.sheet.close({ animate: false });
  await mesh.update({ "system.worn": false });
  await item("Battle Armor").update({ system: { worn: true } });
  const slow = defenses();
  await item("Battle Armor").update({ "system.modification": "mobile" });
  const faster = defenses();
  await item("Battle Armor").update({ "system.modification": "reinforced" });
  check("Mobile Armor on Battle Armor is 5 feet; Reinforced Armor adds nothing to its Damage Reduction of 2", faster[3] - slow[3] === 5 && slow[4] === 2 && defenses()[4] === 2, { slow, faster, reinforced: defenses() });
  await item("Battle Armor").update({ system: { worn: false, modification: "" } });

  // Will and Treat Injury while it is wielded, and not once it is put away.
  const given = () => [wielder.system.defenses.will.total, wielder.system.skillTotals.treatInjury.total];
  const bare = given(), worn = {};
  for (const key of ["kasha", "ankarres"]) { await set(main, "crystal.key", key); worn[key] = given().map((n, i) => n - bare[i]); }
  await wielder.update({ "system.darkSide.value": 1 });
  worn.dark = given().map((n, i) => n - bare[i]);
  await wielder.update({ "system.darkSide.value": 0 });
  await set(main, "crystal.key", "kasha");
  await main.update({ "system.carry": "stowed" });
  worn.stowed = given().map((n, i) => n - bare[i]);
  await main.update({ "system.carry": "hands" });
  check("Kasha gives 2 to Will and the Ankarres Sapphire 5 to Treat Injury, only at a Dark Side score of 0 and only while the Lightsaber is wielded", same(worn, { kasha: [2, 0], ankarres: [0, 5], dark: [0, 0], stowed: [0, 0] }), worn);

  // On the map: the popup, a critical, Block and Deflect.
  const scene = await Scene.create({ name: "Crystals Range", width: 2000, height: 1000, padding: 0, grid: { size: 100, distance: 5, units: "ft" }, tokenVision: false, flags: FLAG });
  await scene.view();
  await until(() => canvas.ready && canvas.scene?.id === scene.id);
  for (const [i, who] of [wielder, foe].entries()) await scene.createEmbeddedDocuments("Token", [{ ...(await who.getTokenDocument({ x: 500 + i * 100, y: 500 })).toObject(), actorLink: true }]);
  // A target on a token that is not drawn yet stops the map's animation.
  await until(() => canvas.tokens.placeables.length === 2 && canvas.tokens.placeables.every((t) => t.targetArrows));
  const aim = (actor) => canvas.tokens.placeables.find((t) => t.actor?.id === actor.id).setTarget(true, { releaseOthers: true });
  const button = (actor, it, action) => actor.sheet.element.querySelector(`.list-row[data-item-id="${it.id}"] [data-action="${action}"]`);
  aim(foe);
  await set(main, "crystal.key", "hurikane");
  click(button(wielder, main, "attack"));
  await until(popup);
  const boxOf = (label) => [...popup().querySelectorAll(".roll-row")].find((r) => text(r.querySelector("b")) === label);
  const asked = { was: [boxOf("Hurikane crystal").querySelector("input").checked, text(popup().querySelector("h3 .num"))] };
  boxOf("Hurikane crystal").querySelector("input").click();
  await until(() => text(popup().querySelector("h3 .num")) === "+9");
  asked.now = text(popup().querySelector("h3 .num"));
  asked.note = text(boxOf("Hurikane crystal").querySelector(".note"));
  check("Hurikane's row starts off in the roll popup, says what it is against, and adds 2 when it is switched on", same(asked, { was: [false, "+7"], now: "+9", note: "force, against a target in armor" }), asked);
  popup().querySelector('button[type="submit"]').click();
  await until(() => !popup());

  const swing = async (natural) => {
    force(natural);
    const attack = await posted("attack", () => click(button(wielder, main, "attack"), { shiftKey: true }));
    CONFIG.Dice.randomUniform = realUniform;
    await until(() => live(attack)?.querySelector('[data-hc="damage"]'));
    const damage = await posted("damage", () => click(live(attack).querySelector('[data-hc="damage"]'))), roll = damage.rolls[0];
    await until(() => live(damage)?.querySelector(".dmg-row"));
    return { formula: plain(roll.formula), total: roll.total, before: damage.getFlag("holocron", "damage").before ?? null, last: roll.dice.at(-1).total, label: roll.terms.at(-1).flavor ?? "", named: text(live(damage)) };
  };
  await set(main, "crystal.key", "dragite");
  const critical = await swing(20), hit = await swing(15);
  check("a Dragite crystal adds a die to a critical after the multiplier, named in the roll, and nothing to a hit", critical.formula === "(3d8+3+2)*2+1d8" && critical.total === critical.before * 2 + critical.last && critical.label === "Dragite crystal" && hit.formula === "3d8+3+2", { critical, hit });

  // Rolled at the table: the weapon's dice, then the crystal's die by itself, which the multiplier leaves alone.
  await wielder.update({ "system.settings.rollAtTable": true });
  const sent = game.messages.contents.length, asks = [], dialog = () => [...foundry.applications.instances.values()].find((a) => a.element?.classList.contains("hc-table") && a.element.querySelector('input[name="face"]'))?.element;
  const enter = async (n) => {
    if (!await until(dialog)) throw new Error("no table entry");
    const was = dialog();
    asks.push(text(was.querySelector(".hc-table-entry")));
    was.querySelector('input[name="face"]').value = String(n);
    was.querySelector('[data-action="enter"]').click();
    await until(() => dialog() !== was);
  };
  const card = (kind) => game.messages.contents.slice(sent).find((m) => m.getFlag("holocron", kind));
  click(button(wielder, main, "attack"), { shiftKey: true });
  await enter(20);
  await until(() => card("attack") && live(card("attack"))?.querySelector('[data-hc="damage"]'));
  click(live(card("attack")).querySelector('[data-hc="damage"]'));
  await enter(14);
  await enter(6);
  await until(() => card("damage"));
  await wielder.update({ "system.settings.rollAtTable": false });
  const typed = { total: card("damage").rolls[0].total, before: card("damage").getFlag("holocron", "damage").before, asks };
  check("rolled at the table, a critical asks for the 3d8 and then for the crystal's 1d8: (14 + 5) x 2 + 6", typed.total === 44 && typed.before === 19 && /^3d8/.test(asks[1]) && asks[2].startsWith("1d8 more from Dragite crystal, added after the multiplier"), typed);

  // Block and Deflect: the prompt's number, and the check's terms.
  const prompt = () => [...foundry.applications.instances.values()].filter((a) => a.element?.classList.contains("hc-reaction-prompt") && a.element.querySelector(".hc-reaction"))[0];
  for (const a of [...foundry.applications.instances.values()]) if (a.element?.classList.contains("hc-reaction-prompt")) await a.close({ animate: false });
  const utf = wielder.system.skillTotals.useTheForce.total;
  const react = async (attacker, it, defender) => {
    await defender.unsetFlag("holocron", "dueling");
    aim(defender);
    force(19);
    await posted("attack", () => click(button(attacker, it, "attack"), { shiftKey: true }));
    CONFIG.Dice.randomUniform = realUniform;
    if (!await until(prompt)) throw new Error("no reaction prompt");
    const said = text(prompt().element.querySelector(".hc-reaction")).match(/(Block|Deflect): Use the Force (.*?) against DC/);
    const card = await posted("reaction", () => prompt().element.querySelector('[data-action="react"]').click());
    await until(() => !prompt());
    return { kind: said?.[1], shown: said?.[2], modifier: card.getFlag("holocron", "check").modifier };
  };
  await foe.sheet.render({ force: true });
  if (foe.sheet.element.dataset.mode === "edit") { foe.sheet.element.querySelector('[data-action="toggleMode"]').click(); await until(() => foe.sheet.element.dataset.mode !== "edit"); }
  await foe.createEmbeddedDocuments("Item", [await fromPack("weapons", "Blaster Pistol")]);
  const blade = foe.items.getName("Blade"), gun = foe.items.getName("Blaster Pistol");
  await until(() => button(foe, gun, "attack"));
  const blocks = {};
  for (const key of ["jenraux", "solari"]) { await set(main, "crystal.key", key); blocks[key] = [await react(foe, blade, wielder), await react(foe, gun, wielder)].map((r) => [r.kind, r.shown, r.modifier - utf]); }
  check("Jenraux gives 2 to Block and not to Deflect, Solari the other way round, in the prompt and in the check",
    same(blocks, { jenraux: [["Block", `+${utf + 2}`, 2], ["Deflect", `+${utf}`, 0]], solari: [["Block", `+${utf}`, 0], ["Deflect", `+${utf + 2}`, 2]] }), { utf, blocks });
  await set(main, "crystal.key", "compressed");
  const foeUtf = foe.system.skillTotals.useTheForce.total, pressed = await react(wielder, main, foe);
  check("Compressed takes 2 off the target's Block, and the prompt names it", pressed.kind === "Block" && pressed.shown.endsWith("-2 (Compressed crystal)") && pressed.modifier === foeUtf - 2, { foeUtf, pressed });

  // Powers on oneself, and Vital Transfer.
  const powers = {};
  for (const [key, name] of [["mantle", "Battle Strike"], ["mantle", "Vital Transfer"], ["ankarres", "Vital Transfer"], ["ankarres", "Battle Strike"]]) {
    await set(main, "crystal.key", key);
    wielder.sheet.changeTab("force", "primary");
    await item(name).update({ "system.ready": 1 });
    let dialog = null;
    const hook = Hooks.on("renderDialogV2", (app) => { dialog = app; });
    await until(() => wielder.sheet.element.querySelector(`[data-action="rollPower"][data-item-id="${item(name).id}"]`));
    click(wielder.sheet.element.querySelector(`[data-action="rollPower"][data-item-id="${item(name).id}"]`));
    await until(() => dialog?.element?.querySelector('button[data-action="roll"]'));
    Hooks.off("renderDialogV2", hook);
    const card = await posted("power", () => dialog.element.querySelector('button[data-action="roll"]').click());
    powers[`${key}, ${name}`] = card.getFlag("holocron", "check").modifier - utf;
    await until(() => item(name).system.ready === 0);
  }
  check("Mantle of the Force gives 2 to a power on oneself alone, and the Ankarres Sapphire 5 to Vital Transfer", same(powers, { "mantle, Battle Strike": 2, "mantle, Vital Transfer": 0, "ankarres, Vital Transfer": 5, "ankarres, Battle Strike": 0 }), powers);
} finally {
  CONFIG.Dice.randomUniform = realUniform;
  for (const app of [...foundry.applications.instances.values()]) if (app.element?.classList.contains("hc-reaction-prompt") || app.element?.classList.contains("hc-roll")) await app.close({ animate: false });
  for (const actor of [wielder, foe]) { for (const i of actor.items) if (i.sheet.rendered) await i.sheet.close({ animate: false }); await actor.sheet.close({ animate: false }); }
  if (before && game.scenes.get(before)) await game.scenes.get(before).view();
}
return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
