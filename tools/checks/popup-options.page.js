/* global game, foundry, document, CONFIG, Actor, Scene, MouseEvent, MessageChannel, console, canvas */
// Feats and talents that count only at some moment, in the roll popup (src/rules/roll-rows.ts, tools/convert/packs/
// attack-bonuses.ts), read from the compendiums and switched with the popup's own controls. Dice are forced.
//
//   Duelist: Jedi 4, STR 10 DEX 16 CHA 8, a Lightsaber and a Blaster Pistol. Sneak Attack x3, Sentinel Strike x2, Dark
//     Side Scourge, Melee Smash; Rapid Strike, Rapid Shot, Powerful Charge.
//     Lightsaber: 3d8 + 3 DEX + 2 half level + 1 Melee Smash.
//   Guard, an NPC with Sneak Attack.
//   Everything: one of each feat and talent with an effect, so a value that cannot be read is reported.
//
// Refuses any world but holocron-testing. Documents it creates carry flags.holocron.popupOptionsFixture; the
// previous run's are listed and deleted by id before new ones are made.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const realUniform = foundry.dice.MersenneTwister.random;
if (CONFIG.Dice.randomUniform !== realUniform) return JSON.stringify({ refused: "CONFIG.Dice.randomUniform is not core's; reload the client" });
const results = [];
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const FLAG = { holocron: { popupOptionsFixture: true } };
const mine = (docs) => docs.filter((d) => d.getFlag("holocron", "popupOptionsFixture")).map((d) => d.id);
const old = { scenes: mine(game.scenes), actors: mine(game.actors) };
if (old.scenes.length) await Scene.deleteDocuments(old.scenes);
if (old.actors.length) await Actor.deleteDocuments(old.actors);
check("previous fixtures deleted", !old.actors.some((id) => game.actors.get(id)) && !old.scenes.some((id) => game.scenes.get(id)), old);

const tick = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => resolve(); c.port2.postMessage(0); });
const until = async (test, ms = 5000) => { for (const end = Date.now() + ms; !test() && Date.now() < end;) await tick(); return test(); };
const settle = () => until(() => false, 200);
const click = (el, options = {}) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...options }));
const text = (el) => el?.textContent.trim().replace(/\s+/g, " ") ?? null;
const fromPack = async (pack, name) => {
  const p = game.packs.get(`holocron.${pack}`), id = p.index.find((e) => e.name === name)?._id;
  if (!id) throw new Error(`${name} is not in ${pack}`);
  return { ...(await p.getDocument(id)).toObject(), _id: foundry.utils.randomID() };
};
const copies = async (n, pack, name) => Promise.all(Array.from({ length: n }, () => fromPack(pack, name)));
const force = (faces, ...values) => { const queue = values.map((n) => 1 - (n - 0.5) / faces); CONFIG.Dice.randomUniform = () => (queue.length ? queue.shift() : realUniform()); };

const human = { name: "Human", type: "species", system: { size: "medium" } };
const classId = foundry.utils.randomID();
const jedi = { _id: classId, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30, weaponProficiencies: ["advancedMelee", "lightsabers", "pistols", "simple"] } };
const held = async (name) => { const doc = await fromPack("weapons", name); doc.system.carry = "hands"; doc.system.crystal = { name: "", attack: 0, damage: 0 }; return doc; };
const progression = Array(4).fill({ class: classId, hitPoints: 6 });
const duelist = await Actor.create({
  name: "Options Duelist", type: "character", flags: FLAG,
  system: { progression, abilities: { str: { base: 10 }, dex: { base: 16 }, cha: { base: 8 } }, hp: { value: 48 } },
  items: [human, jedi, await held("Lightsaber"), await fromPack("weapons", "Blaster Pistol"), ...await copies(3, "talents", "Sneak Attack"), ...await copies(2, "talents", "Sentinel Strike"),
    await fromPack("talents", "Dark Side Scourge"), await fromPack("talents", "Melee Smash"), await fromPack("feats", "Rapid Strike"), await fromPack("feats", "Rapid Shot"), await fromPack("feats", "Powerful Charge")],
});
const guard = await Actor.create({ name: "Options Guard", type: "npc", flags: FLAG, items: [human, await held("Lightsaber"), await fromPack("talents", "Sneak Attack")] });
const foe = await Actor.create({ name: "Options Foe", type: "character", flags: FLAG, system: { progression: [{ class: classId, hitPoints: 0 }], hp: { value: 30 } }, items: [human, jedi] });

const saber = duelist.items.getName("Lightsaber"), pistol = duelist.items.getName("Blaster Pistol");
const popups = () => [...foundry.applications.instances.values()].filter((a) => a.element?.classList.contains("hc-roll"));
const popup = () => popups()[0]?.element;
const button = (actor, action, item) => actor.sheet.element.querySelector(`[data-action="${action}"][data-item-id="${item.id}"], [data-item-id="${item.id}"] [data-action="${action}"]`);
const label = () => text(popup()?.querySelector('button[type="submit"]'));
const open = async (go) => { await go(); if (!await until(() => label())) throw new Error("no popup opened"); await settle(); };
const closed = () => until(() => !popups().length);
const shut = async () => { await popups()[0].close(); await closed(); };
const cardsAfter = (from, kind) => game.messages.contents.slice(from).filter((m) => m.getFlag("holocron", kind));
const card = async (kind, go) => { const from = game.messages.contents.length; await go(); await until(() => cardsAfter(from, kind).length); return cardsAfter(from, kind)[0]; };
const submit = () => popup().querySelector('button[type="submit"]').click();
const rows = (section) => Object.fromEntries([...popup().querySelectorAll(`[data-section="${section}"] .roll-row`)].map((r) =>
  [text(r.querySelector("b")), [text(r.querySelector(".num")), r.querySelector("input")?.checked ?? null, text(r.querySelector(".note")) ?? ""]]));
const formula = () => text(popup().querySelectorAll("h3 .num")[popup().querySelectorAll("h3 .num").length - 1]);
const flip = async (section, name, says) => {
  [...popup().querySelectorAll(`[data-section="${section}"] .roll-row`)].find((r) => text(r.querySelector("b")) === name).querySelector("input").click();
  return until(() => `${label()} / ${formula()}` === says);
};
const live = (m) => document.querySelector(`.chat-message[data-message-id="${m.id}"] .hc-live`);

const before = game.scenes.viewed?.id;
try {
  const scene = await Scene.create({ name: "Options Range", width: 2000, height: 1000, padding: 0, grid: { size: 100, distance: 5, units: "ft" }, tokenVision: false, flags: FLAG });
  await scene.view();
  await until(() => canvas.ready && canvas.scene?.id === scene.id);
  await scene.createEmbeddedDocuments("Token", [{ ...(await foe.getTokenDocument({ x: 500, y: 500 })).toObject(), actorLink: true }]);
  await until(() => canvas.tokens.placeables.length === 1);
  canvas.tokens.placeables[0].setTarget(true, { releaseOthers: true });
  await duelist.sheet.render({ force: true });
  await settle();

  // The sheet's own numbers.
  const [, number] = duelist.sheet.element.querySelectorAll(`.list-row[data-item-id="${saber.id}"] .meta [data-tooltip-html]`);
  const seen = { shown: text(number), tip: number.dataset.tooltipHtml.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ") };
  check("the sheet's damage has Melee Smash's +1 and none of the dice that depend on the moment, which its tooltip lists",
    seen.shown === "3d8 + 3 + 2 + 1" && /Sneak Attack: against one Flat-Footed.*\+3d8/.test(seen.tip) && /Sentinel Strike.*\+2d6/.test(seen.tip), seen);

  // What the popup opens with.
  await open(() => click(button(duelist, "attack", saber)));
  const attack = rows("attack"), damage = rows("damage");
  const FLAT = "against one Flat-Footed or denied DEX", STRIKE = "when you use it (a Light weapon is always at -2)";
  check("each starts off with its condition beside it; copies are one row, of the weapon's die or their own",
    label() === "Attack: 1d20 +7" && formula() === "3d8 + 3 + 2 + 1" && same(damage["Sneak Attack x3"], ["+3d8", false, FLAT]) && same(damage["Sentinel Strike x2"], ["+2d6", false, FLAT])
    && same(damage["Rapid Strike"], ["+1d8", false, STRIKE]) && same(attack["Rapid Strike"], ["-2", false, STRIKE]) && !attack["Rapid Shot"] && !damage["Rapid Shot"], { attack, damage });
  check("formulas: half of level 4 on a Charge, and a Charisma of 8 gives the minimum of 1", same(damage["Powerful Charge"], ["+2", false, "on a Charge"]) && same(damage["Dark Side Scourge"], ["+1", false, "against one with a Dark Side Score"]), damage);

  // One choice, one switch.
  const steps = [];
  steps.push(await flip("attack", "Rapid Strike", "Attack: 1d20 +5 / 4d8 + 3 + 2 + 1"), rows("damage")["Rapid Strike"][1] === true);
  steps.push(await flip("damage", "Rapid Strike", "Attack: 1d20 +7 / 3d8 + 3 + 2 + 1"), rows("attack")["Rapid Strike"][1] === false);
  steps.push(await flip("damage", "Rapid Strike", "Attack: 1d20 +5 / 4d8 + 3 + 2 + 1"));
  check("Rapid Strike's penalty and die switch together, from either row", steps.every(Boolean), steps);
  const more = [await flip("damage", "Sneak Attack x3", "Attack: 1d20 +5 / 7d8 + 3 + 2 + 1"), rows("damage")["Sentinel Strike x2"][1] === false, await flip("damage", "Sentinel Strike x2", "Attack: 1d20 +5 / 7d8 + 2d6 + 3 + 2 + 1")];
  check("Sneak Attack's three dice go on with one tick, of the weapon's size; Sentinel Strike's stay d6s", more.every(Boolean), { more, formula: formula() });

  // A critical doubles all of it, and the card remembers.
  force(20, 20);
  const crit = await card("attack", submit);
  await closed();
  await until(() => live(crit)?.querySelector('[data-hc="damage"]'));
  CONFIG.Dice.randomUniform = () => 0.99999;
  const dealt = await card("damage", () => click(live(crit).querySelector('[data-hc="damage"]')));
  CONFIG.Dice.randomUniform = realUniform;
  check("a critical doubles the ticked dice with the rest: 7d8 + 2d6 of ones + 6 is 15, twice",
    crit.rolls[0].total === 25 && dealt.rolls[0].formula === "(3d8[Lightsaber] + 3d8[Sneak Attack] + 1d8[Rapid Strike] + 2d6[Sentinel Strike] + 3[DEX] + 2[Half heroic level] + 1[Melee Smash]) * 2[Critical]" && dealt.rolls[0].total === 30 && dealt.getFlag("holocron", "damage").total === 30,
    { attack: crit.rolls[0].total, formula: dealt.rolls[0].formula, rolled: dealt.rolls[0].total, total: dealt.getFlag("holocron", "damage").total });

  // The ranged half, and a score that changes the penalty.
  await open(() => click(button(duelist, "attack", pistol)));
  const shot = { attack: rows("attack"), damage: rows("damage") };
  check("on a pistol Rapid Shot shows and what is for melee or Lightsabers does not; STR 10 makes it -5",
    same(shot.attack["Rapid Shot"], ["-5", false, "when you use it"]) && shot.damage["Rapid Shot"]?.[1] === false && shot.damage["Sneak Attack x3"] && !shot.damage["Sentinel Strike x2"] && !shot.damage["Rapid Strike"] && !shot.damage["Melee Smash"], shot);
  await shut();
  await duelist.update({ "system.abilities.str.base": 13 });
  await open(() => click(button(duelist, "attack", pistol)));
  check("STR 13 makes it -2", rows("attack")["Rapid Shot"][0] === "-2", rows("attack")["Rapid Shot"]);
  await shut();

  // The feat's own window says it in words.
  const feat = duelist.items.getName("Rapid Shot");
  await feat.sheet.render({ force: true });
  await settle();
  const words = text(feat.sheet.element);
  check("Rapid Shot's window says what it does", words.includes("-2 (-5 with STR under 13) ranged attack when you use it") && words.includes("+1 die of ranged damage when you use it Off in the roll popup until you tick it"), { words: words.slice(0, 500) });
  await feat.sheet.close({ animate: false });
  await duelist.sheet.close({ animate: false });

  // An NPC rolls at once, without them; Shift offers them.
  await guard.sheet.render({ force: true });
  await settle();
  const own = guard.items.getName("Lightsaber");
  const plain = await card("damage", () => click(button(guard, "damage", own)));
  await open(() => click(button(guard, "damage", own), { shiftKey: true }));
  const offered = rows("damage")["Sneak Attack"], base = formula();
  await flip("damage", "Sneak Attack", `Damage: ${base.replace("3d8", "4d8")} / ${base.replace("3d8", "4d8")}`);
  check("an NPC's Damage rolls without the die, and Shift offers it", plain.rolls[0].formula.startsWith("3d8") && offered?.[1] === false && formula().startsWith("4d8"), { rolled: plain.rolls[0].formula, offered, formula: formula() });
  await shut();
  await guard.sheet.close({ animate: false });

  // Every one the compendiums have, on one character and on one NPC.
  const all = [];
  for (const pack of ["feats", "talents"]) for (const doc of await game.packs.get(`holocron.${pack}`).getDocuments()) if (doc.effects.size) all.push({ ...doc.toObject(), _id: foundry.utils.randomID() });
  const reported = [], realError = console.error;
  for (const item of all) if (item.system.choiceList) item.system.choice = item.system.choiceList.toLowerCase().includes("skill") ? "stealth" : "lightsabers";
  console.error = (...args) => { reported.push(args.map(String).join(" ").slice(0, 200)); realError.call(console, ...args); };
  let everything, npc;
  try {
    everything = await Actor.create({ name: "Options Everything", type: "character", flags: FLAG, system: { progression, abilities: { dex: { base: 16 } } }, items: [human, jedi, await held("Lightsaber"), await fromPack("weapons", "Blaster Pistol"), ...all] });
    npc = await Actor.create({ name: "Options Everything NPC", type: "npc", flags: FLAG, items: [human, await held("Lightsaber"), ...all] });
  } finally { console.error = realError; }
  await everything.sheet.render({ force: true });
  await settle();
  await open(() => click(button(everything, "attack", everything.items.getName("Lightsaber"))));
  const list = popup().querySelectorAll(".roll-row"), body = popup().querySelector(".roll-body");
  const broken = [...list].map((r) => text(r)).filter((t) => /undefined|NaN|@/.test(t));
  const ticked = [...list].filter((r) => { const box = r.querySelector("input"); return box?.checked && text(r.querySelector(".note"))?.length > 0; }).map((r) => text(r.querySelector("b")));
  check(`all ${all.length} feats and talents with an effect, on a character and an NPC, give no error; the popup lists every row and scrolls`,
    all.length > 180 && !reported.length && npc.items.size === all.length + 2 && list.length > 80 && !broken.length && body.scrollHeight > body.clientHeight, { rows: list.length, reported, broken, ticked });
  await shut();
  await open(() => click(button(everything, "attack", everything.items.getName("Blaster Pistol"))));
  const shots = Object.keys({ ...rows("attack"), ...rows("damage") }), idle = ["Burst Fire", "Autofire Assault", "Heavy Gunner"];
  check("the feats and talents for Autofire are on the character and offer nothing on a pistol; Rapid Shot does",
    idle.every((n) => everything.items.getName(n)?.effects.size) && !shots.some((s) => idle.some((n) => s.startsWith(n))) && shots.includes("Rapid Shot"), { shots });
  await shut();
  await everything.sheet.close({ animate: false });
} catch (error) {
  check("the suite ran to its end", false, { error: String(error?.stack ?? error).slice(0, 700) });
} finally {
  CONFIG.Dice.randomUniform = realUniform;
  for (const p of popups()) await p.close({ animate: false });
  if (before && before !== game.scenes.viewed?.id) await game.scenes.get(before)?.view();
}
return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})()
