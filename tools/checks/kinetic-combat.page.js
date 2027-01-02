/* global game, foundry, CONFIG, Actor, Scene, Combat, MouseEvent, Event, MessageChannel, Hooks, canvas */
// Kinetic Combat, from the sheet's button to its end, evaluated inside the running client by
// tools/checks/run.ts. Powers, sabers and attacks are used with their own windows' controls; dice are forced.
//
//   Adept: Jedi 4, WIS 16, Use the Force trained, Weapon Focus (Lightsabers), Improved Kinetic Combat.
//   Attack: 4 base + 3 WIS + 1 Weapon Focus = 8. Damage: weapon dice + 2 half level + 3 WIS.
//   An effect adds 7 to every attack: a floating saber takes none of it.
//
// Refuses any world but holocron-testing. Documents it creates carry flags.holocron.kineticFixture; the
// previous run's are listed and deleted by id before new ones are made.

(async () => {
/** Shift+click, which rolls a character's attack or damage without its popup (roll-popup.page.js has the popup). */
const rollNow = (el) => el?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true }));
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const realUniform = foundry.dice.MersenneTwister.random;
if (CONFIG.Dice.randomUniform !== realUniform) return JSON.stringify({ refused: "CONFIG.Dice.randomUniform is not core's; reload the client" });
const results = [];
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const FLAG = { holocron: { kineticFixture: true } };
const mine = (docs) => docs.filter((d) => d.getFlag("holocron", "kineticFixture")).map((d) => d.id);
const old = { combats: mine(game.combats), scenes: mine(game.scenes), actors: mine(game.actors) };
if (old.combats.length) await Combat.deleteDocuments(old.combats);
if (old.scenes.length) await Scene.deleteDocuments(old.scenes);
if (old.actors.length) await Actor.deleteDocuments(old.actors);
check("previous fixtures deleted", !old.actors.some((id) => game.actors.get(id)) && !old.scenes.some((id) => game.scenes.get(id)), old);

const tick = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => resolve(); c.port2.postMessage(0); });
const until = async (test, ms = 5000) => { for (const end = Date.now() + ms; !test() && Date.now() < end;) await tick(); return test(); };
const click = (el, options = {}) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...options }));
const change = (el, value) => { if (typeof value === "boolean") el.checked = value; else el.value = value; el.dispatchEvent(new Event("change", { bubbles: true })); };
const fromPack = async (pack, name) => {
  const p = game.packs.get(`holocron.${pack}`);
  const id = p.index.find((e) => e.name === name)?._id;
  if (!id) throw new Error(`${name} is not in ${pack}`);
  return (await p.getDocument(id)).toObject();
};

const classId = foundry.utils.randomID();
const human = { name: "Human", type: "species", system: { size: "medium" } };
const jedi = { _id: classId, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30, weaponProficiencies: ["advancedMelee", "lightsabers", "pistols", "simple"] } };
const level = { class: classId, hitPoints: 6 };
const focus = await fromPack("feats", "Weapon Focus");
focus.system.choice = "lightsabers";
const saber = async (pack, name, crystal, carry) => { const doc = await fromPack("weapons", pack); Object.assign(doc.system, { crystal, carry }); return { ...doc, name, _id: foundry.utils.randomID() }; };
const adept = await Actor.create({
  name: "Kinetic Adept", type: "character", flags: FLAG,
  system: { progression: Array(4).fill(level), abilities: { wis: { base: 16 } }, skills: { useTheForce: { trained: true } }, forcePoints: { value: 6 }, hp: { value: 48 } },
  items: [human, jedi, focus, await fromPack("force-powers", "Kinetic Combat"), await fromPack("force-techniques", "Improved Kinetic Combat"),
    await saber("Lightsaber", "Blue", { name: "Ilum crystal", attack: 1, damage: 0 }, "hands"), await saber("Lightsaber", "Green", { name: "", attack: 0, damage: 2 }, "stowed"),
    await saber("Shotosaber", "Short", { name: "", attack: 0, damage: 0 }, "carried"), await saber("Lightsaber", "Spare", { name: "", attack: 0, damage: 0 }, "carried"), await fromPack("weapons", "Lightsaber Staff")],
  effects: [{ name: "Every attack", system: { changes: [{ key: "attack.all", type: "bonus", value: 7, phase: "derived" }] } }],
});
const foeData = { type: "character", flags: FLAG, system: { progression: [{ class: classId, hitPoints: 0 }], hp: { value: 30 } }, items: [human, jedi] };
const foe = await Actor.create({ ...foeData, name: "Kinetic Foe" });
const friend = await Actor.create({ ...foeData, name: "Kinetic Friend" });

const before = game.scenes.viewed?.id;
const setting = game.settings.get("holocron", "flanking");
const item = (name) => adept.items.getName(name);
const carry = (name) => item(name).system.carry;
const points = () => adept.system.forcePoints.value;
const utf = () => adept.system.skillTotals.useTheForce.total;
const live = (m) => document.querySelector(`.chat-message[data-message-id="${m.id}"] .hc-live`);
const document = globalThis.document;
/** Every d20 rolled next shows this face. */
const face = (n) => { CONFIG.Dice.randomUniform = () => 1 - (n - 0.5) / 20; };
/** The first card to match after `go`. */
const card = async (go, test) => { const from = game.messages.contents.length; await go(); await until(() => game.messages.contents.slice(from).some(test)); return game.messages.contents.slice(from).find(test); };
/** The dialog of that title `go` opens, by its own render: an answered one can still be closing. */
const opened = async (title, go) => {
  let found = null;
  const hook = Hooks.on("renderDialogV2", (app) => { if (app.title === title) found = app; });
  await go();
  await until(() => found);
  Hooks.off("renderDialogV2", hook);
  if (!found) throw new Error(`no "${title}" dialog opened`);
  return found.element;
};
const press = (el, action) => click(el.querySelector(`button[data-action="${action}"]`));

try {
  const scene = await Scene.create({ name: "Kinetic Range", width: 3000, height: 2000, padding: 0, grid: { size: 100, distance: 5, units: "ft" }, tokenVision: false, flags: FLAG });
  await scene.view();
  await until(() => canvas.ready && canvas.scene?.id === scene.id);
  const place = async (actor, i, j, disposition) => (await scene.createEmbeddedDocuments("Token", [{ ...(await actor.getTokenDocument({ x: i * 100, y: j * 100 })).toObject(), actorLink: true, disposition }]))[0];
  const me = await place(adept, 10, 10, 1);
  const enemy = await place(foe, 16, 10, -1);
  await place(friend, 18, 10, 1);
  const sabers = () => scene.tokens.filter((t) => t.flags.holocron?.saber);
  const token = (name) => sabers().find((t) => t.name === name);
  const at = ({ _source: t }) => [t.x / 100, t.y / 100];
  const near = (t) => Math.max(...at(t).map((v, i) => Math.abs(v - at(me)[i]))) === 1;
  const move = (t, i, j) => t.update({ x: i * 100, y: j * 100 });

  const sheet = adept.sheet;
  await sheet.render({ force: true });
  const pressUse = () => click(sheet.element.querySelector(`[data-action="rollPower"][data-item-id="${item("Kinetic Combat").id}"]`));
  // Each use takes the one copy: it is ready again for the next.
  const use = async () => { await item("Kinetic Combat").update({ "system.ready": 1 }); pressUse(); };
  /** A use marks its copy after its card is made, and a click before that is dropped as a double click. */
  const copyTaken = () => until(() => item("Kinetic Combat").system.ready === 0);
  const win = () => foundry.applications.instances.get(`holocron-sabers-Actor-${adept.id}`)?.element;
  const part = (name, what) => win()?.querySelector(`.saber[data-saber="${token(name)?.id}"] ${what}`);

  // The attack row on the sheet takes the crystal and the +7; the saber's own does not take the +7.
  const row = (name) => sheet.element.querySelector(`.list-row[data-item-id="${item(name).id}"] .attack-text .meta b`)?.textContent;
  const weaponSheet = item("Spare").sheet;
  await weaponSheet.render({ force: true });
  const field = (name) => weaponSheet.element.querySelector(`[data-field="system.crystal.${name}"]`);
  change(field("key"), "custom");
  await until(() => field("name"));
  for (const [name, value] of [["name", "Test crystal"], ["attack", "2"], ["damage", "3"]]) { change(field(name), value); await until(() => String(item("Spare").system.crystal[name]) === value); }
  check("the weapon's window saves a crystal's name, attack and damage, and the attack takes them", same({ ...item("Spare").system.crystal }, { key: "custom", name: "Test crystal", attack: 2, damage: 3 })
    && adept.system.attackFor(item("Spare").system).applied.some((m) => m.label === "Test crystal" && m.value === 2) && adept.system.damageFor(item("Spare").system).formula === "3d8 + 2 + 3", { crystal: item("Spare").system.crystal, row: row("Spare"), damage: adept.system.damageFor(item("Spare").system).formula });
  await weaponSheet.close({ animate: false });

  // The choice of sabers, and a failed check.
  let ask = await opened("Kinetic Combat", use);
  const boxes = () => [...ask.querySelectorAll('input[name="saber"]')];
  const offered = boxes().map((b) => b.closest("label").querySelector("span").firstChild.textContent.trim());
  const pick = (names) => { for (const b of boxes().filter((x) => x.checked)) change(b, false); for (const n of names) change(boxes().find((b) => b.value === item(n).id), true); };
  check("it offers the one-handed Lightsabers, those in hands first, three picked and the fourth held back", same(offered, ["Blue", "Green", "Short", "Spare"]) && same(boxes().map((b) => [b.checked, b.disabled]), [[true, false], [true, false], [true, false], [false, true]]), { offered });
  change(ask.querySelector('[name="point"]'), true);
  face(1);
  const failed = await card(() => press(ask, "roll"), (m) => m.flags.holocron?.power?.kinetic);
  await until(() => live(failed)?.textContent.includes("Failed"));
  await copyTaken();
  check("a check under 20 raises nothing and spends no Force Point", failed.rolls[0].total === 1 + utf() && !sabers().length && points() === 6 && carry("Blue") === "hands" && live(failed)?.textContent.includes("no saber leaves"), { total: failed.rolls[0].total, points: points(), text: live(failed)?.textContent });

  const slots = () => adept.system.slotsUsed.light;
  const slotsBefore = slots();
  const raise = async (names, point) => {
    ask = await opened("Kinetic Combat", use);
    pick(names);
    change(ask.querySelector('[name="point"]'), point);
    face(19);
    const made = await card(() => press(ask, "roll"), (m) => m.flags.holocron?.power?.kinetic);
    await until(() => names.every((n) => carry(n) === "floating" && part(n, ".top")));
    await copyTaken();
    return made;
  };
  await raise(["Blue", "Green", "Short"], true);
  await until(() => points() === 5);
  check("at 20 or more three sabers stand next to the character, each linked to its Lightsaber, and the Force Point is spent",
    sabers().length === 3 && sabers().every(near) && new Set(sabers().map((t) => at(t).join())).size === 3 && sabers().every((t) => t.actor === null && t.flags.holocron.saber.item === item(t.name).id) && points() === 5,
    { at: sabers().map((t) => [t.name, ...at(t)]), points: points() });
  check("floating, they are in no hand and use no slot", slotsBefore === 3 && slots() === 2 && ["Blue", "Green", "Short"].every((n) => carry(n) === "floating"), { before: slotsBefore, floating: slots() });

  // Its row on Play: the floating numbers, and both buttons open the window.
  await until(() => row("Blue") === "+9");
  const rowOf = sheet.element.querySelector(`.list-row[data-item-id="${item("Blue").id}"]`);
  const opens = [];
  for (const action of ["attack", "damage"]) {
    await foundry.applications.instances.get(`holocron-sabers-Actor-${adept.id}`).close({ animate: false });
    const count = game.messages.size;
    click(rowOf.querySelector(`[data-action="${action}"]`));
    await until(() => part("Blue", ".top"));
    opens.push(Boolean(win()) && game.messages.size === count);
  }
  check("a floating saber's row on Play reads 8 + 1 crystal, without the effect's 7, and its Attack and Damage open the window", row("Blue") === "+9" && adept.system.damageFor(item("Green").system).formula === "3d8 + 3 + 2 + 2" && same(opens, [true, true]), { row: row("Blue"), damage: adept.system.damageFor(item("Green").system).formula, opens });

  // The first Standard Action: 12 squares, one attack.
  await move(token("Blue"), 15, 11);
  await until(() => part("Blue", "select"));
  const text = (name) => win()?.querySelector(`.saber[data-saber="${token(name).id}"]`)?.textContent.replace(/\s+/g, " ").trim();
  check("the window gives the distance and offers the enemy beside the saber; out of combat no movement is counted", part("Blue", "select").selectedOptions[0].textContent === "Kinetic Foe" && /5 of 12 squares from Kinetic Adept/.test(text("Blue")) && !part("Blue", ".moves") && /up to 12 squares/.test(win().innerText) && /Nobody next to it/.test(text("Green")), { blue: text("Blue"), green: text("Green") });
  const bold = (name) => [...win().querySelectorAll(`.saber[data-saber="${token(name).id}"] .line b`)].map((b) => b.textContent);

  // Each saber has its own crystal, Attuned and modification, which count while it floats.
  const outfit = async (system) => { const was = bold("Blue").join(); await item("Blue").update({ system }); await until(() => bold("Blue").join() !== was); return bold("Blue"); };
  const fitted = { lowered: await outfit({ attuned: true, modification: "superiorDamage", crystal: { key: "kathracite" } }), armored: await outfit({ modification: "superiorAccuracy", crystal: { key: "hurikane" } }) };
  change(part("Blue", '[data-pick="met"]'), true);
  await until(() => bold("Blue")[0] !== fitted.armored[0]);
  fitted.met = bold("Blue");
  face(15);
  fitted.bonus = (await card(() => press(win(), "attack"), (m) => m.flags.holocron?.attack)).flags.holocron.attack.bonus;
  check("a floating saber's own crystal, Attuned and modification count: 8 + 1 Force Point + 1 Attuned, then + 1 Kathracite with its smaller die and + 5 damage, or + 2 Superior Accuracy, and Hurikane's 2 once its box is ticked",
    same(fitted, { lowered: ["1d20 + 11", "3d6 + 3 + 2 + 5"], armored: ["1d20 + 12", "3d8 + 3 + 2"], met: ["1d20 + 14", "3d8 + 3 + 2"], bonus: 14 }), fitted);
  await outfit({ attuned: false, modification: "", crystal: { key: "opila" } });
  await until(() => part("Blue", '[data-pick="met"]') === null);
  face(20);
  const twenty = await card(() => press(win(), "attack"), (m) => m.flags.holocron?.attack);
  await until(() => live(twenty)?.querySelector('[data-hc="damage"]'));
  const crit = await card(() => click(live(twenty).querySelector('[data-hc="damage"]')), (m) => m.flags.holocron?.damage);
  const critical = { formula: crit.rolls[0].formula.replace(/\[[^\]]*\]|\s/g, ""), last: crit.rolls[0].dice.at(-1).total, total: crit.rolls[0].total, before: crit.flags.holocron.damage.before };
  check("its Opila crystal adds a die to a critical after the multiplier", critical.formula === "(3d8+3+2)*2+1d8" && critical.total === critical.before * 2 + critical.last, critical);
  await outfit({ crystal: { key: "ilum" } });

  const plain = bold("Blue");
  change(part("Blue", '[data-pick="flanks"]'), true);
  await until(() => bold("Blue")[0] !== plain[0]);
  change(part("Blue", '[data-pick="twice"]'), true);
  await until(() => win().querySelector('[data-action="attack"]').textContent.includes("Force Point"));
  check("attack 8 + 1 crystal + 1 Force Point, 2 more flanking, without the effect's 7; damage 3d8 + 3 + 2", same([plain, bold("Blue")], [["1d20 + 10", "3d8 + 3 + 2"], ["1d20 + 12", "3d8 + 3 + 2"]]), { plain, flanking: bold("Blue") });
  face(15);
  const attack = await card(() => press(win(), "attack"), (m) => m.flags.holocron?.attack);
  await until(() => points() === 4);
  const flag = attack.flags.holocron.attack;
  check("one attack is made, on 2d20 for a Force Point, against the one target; the two sabers with nobody beside them make none",
    flag.bonus === 12 && flag.formula.startsWith("2d20kh") && flag.targets.length === 1 && flag.targets[0].uuid === enemy.uuid && flag.targets[0].hit && points() === 4 && game.messages.contents.filter((m) => m.id > "" && m.flags.holocron?.attack?.floating && m.timestamp >= attack.timestamp).length === 1, { flag, points: points() });
  await until(() => live(attack)?.querySelector('[data-hc="damage"]'));
  const damage = await card(() => click(live(attack).querySelector('[data-hc="damage"]')), (m) => m.flags.holocron?.damage);
  const hpBefore = foe.system.hp.value;
  await until(() => live(damage)?.querySelector('[data-hc="apply"]'));
  click(live(damage).querySelector('[data-hc="apply"]'));
  await until(() => foe.system.hp.value !== hpBefore);
  check("its damage card rolls that saber's damage and applies it", damage.rolls[0].formula.replace(/\[[^\]]*\]|\s/g, "") === "3d8+3+2" && hpBefore - foe.system.hp.value === damage.rolls[0].total, { formula: damage.rolls[0].formula, took: hpBefore - foe.system.hp.value });

  // Moving: those beside the character follow, the one sent out stays.
  const was = Object.fromEntries(sabers().map((t) => [t.name, at(t)]));
  await move(me, 10, 12);
  await until(() => at(token("Green"))[1] === was["Green"][1] + 2 && at(token("Short"))[1] === was["Short"][1] + 2);
  await Promise.all([move(me, 10, 13).then(() => move(me, 10, 14))]);
  await until(() => at(token("Green"))[1] === was["Green"][1] + 4 && at(token("Short"))[1] === was["Short"][1] + 4);
  check("sabers beside the character follow it, through two quick moves as well; the one sent out stays", ["Green", "Short"].every((n) => same(at(token(n)), [was[n][0], was[n][1] + 4])) && same(at(token("Blue")), was["Blue"]), { was, now: sabers().map((t) => [t.name, ...at(t)]) });

  // Attacks of Opportunity and upkeep, in combat.
  const combat = await Combat.create({ scene: scene.id, active: true, flags: FLAG });
  await combat.createEmbeddedDocuments("Combatant", [{ tokenId: me.id, sceneId: scene.id, actorId: adept.id, initiative: 20 }, { tokenId: enemy.id, sceneId: scene.id, actorId: foe.id, initiative: 10 }]);
  const upkeep = (m) => m.flags.holocron?.kinetic?.damage === null;
  const first = await card(() => combat.startCombat(), upkeep);
  await combat.nextTurn();
  await until(() => part("Blue", '[data-action="opportunity"]')?.textContent.includes("(1 left)"));
  const strike = await card(() => click(part("Blue", '[data-action="opportunity"]')), (m) => m.flags.holocron?.attack);
  await until(() => part("Blue", '[data-action="opportunity"]')?.disabled);
  check("a saber's Attack of Opportunity comes out of the character's own pool", strike.flags.holocron.attack.opportunity === true && strike.flags.holocron.attack.bonus === 10 && adept.getFlag("holocron", "opportunities") === 1 && /0 left/.test(part("Blue", '[data-action="opportunity"]').textContent), { left: part("Blue", '[data-action="opportunity"]')?.textContent });
  const reminder = await card(() => combat.nextTurn(), upkeep);
  await until(() => live(reminder)?.querySelector('[data-hc="maintain"]'));
  click(live(reminder).querySelector('[data-hc="maintain"]'));
  await until(() => live(reminder)?.textContent.includes("Maintained"));
  check("each of the character's turns asks for the Swift Action, and Maintain answers it", Boolean(first) && sabers().length === 3 && live(reminder).textContent.includes("Maintained with a Swift Action"), { text: live(reminder)?.textContent });

  // Movement: 6 squares a turn, counted by core along the path walked, and given back at the start of the next turn.
  const left = (name) => part(name, ".moves")?.textContent;
  const reads = async (name, words) => { await until(() => left(name) === words); return left(name); };
  const start = at(token("Green"));
  const moves = [await reads("Green", "6 squares left")];
  await move(token("Green"), start[0] + 2, start[1]);
  moves.push(await reads("Green", "4 squares left"));
  await canvas.tokens.undoHistory();
  moves.push(await reads("Green", "6 squares left"), same(at(token("Green")), start));
  await move(token("Green"), start[0] + 2, start[1]);
  await reads("Green", "4 squares left");
  await move(token("Green"), start[0], start[1]);
  moves.push(await reads("Green", "2 squares left"));
  await move(token("Green"), start[0] + 3, start[1]);
  moves.push(await reads("Green", "1 square too far"), part("Green", ".moves").classList.contains("over"));
  await move(token("Green"), start[0], start[1]);
  const { x, y } = me._source;
  await move(me, 10, y / 100 - 1);
  await until(() => at(token("Green"))[1] === start[1] - 1);
  moves.push(await reads("Short", "6 squares left"));
  await me.update({ x, y });
  await until(() => at(token("Green"))[1] === start[1]);
  await card(async () => { await combat.nextTurn(); await combat.nextTurn(); }, upkeep);
  moves.push(await reads("Green", "6 squares left"));
  check("each saber has 6 squares a turn, counted along its path; going along with the character costs none; undoing a move gives it back; the next turn renews them",
    same(moves, ["6 squares left", "4 squares left", "6 squares left", true, "2 squares left", "1 square too far", true, "6 squares left", "6 squares left"]), { moves });
  // The drag ruler: the same count, red past it. A token has its ruler once it is drawn.
  await until(() => token("Green").object?.ruler && me.object?.ruler);
  const ruler = token("Green").object.ruler;
  const point = (squares) => ({ ...token("Green")._source, measurement: { distance: squares * 5, cost: squares * 5, backward: { distance: 5 } }, cost: 5, index: 1, explicit: true, next: null, previous: { elevation: 0 }, ray: { distance: 100 }, actionConfig: CONFIG.Token.movement.actions.walk, center: { x: 0, y: 0 }, stage: "pending", userId: game.user.id });
  const label = (squares) => { const c = ruler._getWaypointLabelContext(point(squares), {}); return `${c.cost.total} ${c.cost.units}`; };
  const colours = [5, 8].map((n) => ruler._getSegmentStyle(point(n)).color === 0xd03030);
  check("the drag ruler of a saber reads the squares left and turns red past them; a character's is core's", same([label(5), label(8)], ["1 square left", "2 squares too far"]) && same(colours, [false, true])
    && me.object.ruler._getSegmentStyle(point(8)).color !== 0xd03030, { labels: [label(5), label(8)], colours });

  // Damage: one check for every saber.
  const hurt = async (n) => card(() => adept.update({ "system.hp.value": adept.system.hp.value - n }), (m) => m.flags.holocron?.kinetic?.damage === n);
  const hold = async (prompt, n) => {
    await until(() => live(prompt)?.querySelector('[data-hc="concentrate"]'));
    const box = await opened("Use the Force check", () => click(live(prompt).querySelector('[data-hc="concentrate"]')));
    face(n);
    const made = await card(() => press(box, "roll"), (m) => m.flags.holocron?.concentration);
    await until(() => live(made)?.querySelector(".result"));
    return made;
  };
  const seven = await hurt(7);
  const held = await hold(seven, 17 - utf());
  check("7 damage asks for DC 17, once, and 17 keeps every saber", live(seven).textContent.includes("DC 17") && held.rolls[0].total === 17 && live(held).textContent.includes("Success") && sabers().length === 3, { prompt: live(seven).textContent, total: held.rolls[0].total });
  const slipped = await hold(await hurt(8), 17 - utf());
  const waits = [live(slipped).textContent.includes("Failed"), Boolean(live(slipped).querySelector('[data-hc="drop"]')), sabers().length];
  const ended = await card(() => click(live(slipped).querySelector('[data-hc="drop"]')), (m) => m.content.includes("Kinetic Combat ends"));
  await until(() => !adept.getFlag("holocron", "kinetic") && ["Blue", "Green", "Short"].every((n) => carry(n) !== "floating") && !win());
  check("17 against DC 18 fails: it waits for a Force Point reroll, and Let the sabers drop takes down all three", same(waits, [true, true, 3]) && !sabers().length && ended.content.includes("Concentration was lost"), { waits, left: sabers().length, ended: ended.content });
  check("each Lightsaber is back where it was carried", same([carry("Blue"), carry("Green"), carry("Short")], ["hands", "stowed", "carried"]), [carry("Blue"), carry("Green"), carry("Short")]);

  // A failed check with no Force Point left drops them at once.
  await adept.update({ "system.forcePoints.value": 0 });
  await raise(["Blue", "Green"], false);
  await hold(await hurt(5), 1);
  await until(() => !sabers().length && !adept.getFlag("holocron", "kinetic") && carry("Blue") !== "floating");
  check("with no Force Point to roll again, a failed check drops them at once", !sabers().length && carry("Blue") === "hands", { left: sabers().length, blue: carry("Blue") });
  await adept.update({ "system.forcePoints.value": 5 });

  // Removing one, and the last.
  await raise(["Blue", "Green"], false);
  click(part("Green", '[data-action="remove"]'));
  await until(() => sabers().length === 1 && carry("Green") === "stowed");
  const one = [sabers().length, Boolean(adept.getFlag("holocron", "kinetic")), carry("Blue")];
  await card(() => token("Blue").delete(), (m) => m.content.includes("Blue was the last saber up"));
  check("Remove takes one saber down and leaves the other; deleting the last token ends the power", same(one, [1, true, "floating"]) && !adept.getFlag("holocron", "kinetic") && carry("Blue") === "hands", { one });

  // Range: 12 squares holds, 13 asks.
  await raise(["Blue"], false);
  const row0 = at(me)[1];
  await move(token("Blue"), 22, row0);
  const edge = at(token("Blue"));
  const kept = at(me)[0];
  const answer = async (go, action) => press(await opened("Kinetic Combat would end", go), action);
  await answer(() => move(me, 9, row0), "no");
  const stayed = [at(me)[0] === kept, sabers().length];
  await answer(() => move(token("Blue"), 23, row0), "no");
  const saberStayed = same(at(token("Blue")), edge);
  await answer(() => move(me, 9, row0), "yes");
  await until(() => !sabers().length && at(me)[0] === 9 && carry("Blue") === "hands");
  check("12 squares holds; a move to 13, by either, stops and asks; Move and end it does both", same(edge, [22, row0]) && same(stayed, [true, 1]) && saberStayed && !sabers().length && at(me)[0] === 9 && carry("Blue") === "hands", { edge, stayed, saberStayed, me: at(me) });

  // The other ends: an item gone, Dying, the combat, the token.
  // Its window closed by hand: Use opens it again, with no copy ready, and takes none.
  {
    await raise(["Blue"], false);
    await until(() => win());
    await item("Kinetic Combat").update({ "system.ready": 0 });
    await foundry.applications.instances.get(`holocron-sabers-Actor-${adept.id}`).close({ animate: false });
    await sheet.render({ force: true });
    const button = sheet.element.querySelector(`[data-action="rollPower"][data-item-id="${item("Kinetic Combat").id}"]`), closedWindow = !win(), cards = game.messages.size;
    pressUse();
    await until(() => win());
    check("with sabers up, its window closed and no copy ready, Use opens the window again, rolls nothing and takes no copy", closedWindow && !button.disabled && Boolean(win()) && game.messages.size === cards && item("Kinetic Combat").system.ready === 0 && sabers().length === 1,
      { closedWindow, disabled: button.disabled, open: Boolean(win()), cards: game.messages.size - cards, ready: item("Kinetic Combat").system.ready });
    press(win(), "dismiss");
    await until(() => !sabers().length && !win());
  }

  const ends = {};
  const ends_ = async (name, go) => { await raise(["Blue"], false); await go(); await until(() => !sabers().length && !adept.getFlag("holocron", "kinetic")); ends[name] = [sabers().length, Boolean(adept.getFlag("holocron", "kinetic"))]; };
  await ends_("0 hit points keeps it", async () => { await adept.update({ "system.hp.value": 0 }); ends.zero = sabers().length; await adept.update({ "system.hp.value": -1 }); });
  await adept.update({ "system.hp.value": 40 });
  await ends_("knocked out", () => adept.update({ "system.hp.value": 0, "system.knockedOut": true }));
  await adept.update({ "system.hp.value": 40 });
  await ends_("combat", () => combat.delete());
  await ends_("dismissed", async () => press(win(), "dismiss"));
  await ends_("token", () => me.delete());
  const again = await place(adept, 9, 9, 1);
  await until(() => canvas.tokens.get(again.id));
  await raise(["Spare"], false);
  await item("Spare").delete();
  await until(() => !sabers().length && !adept.getFlag("holocron", "kinetic"));
  ends.item = [sabers().length, Boolean(adept.getFlag("holocron", "kinetic"))];
  check("it ends when the character is Dying or knocked out, not at 0 hit points, and with the combat, Dismiss, the character's token and the Lightsaber", ends.zero === 1 && Object.entries(ends).every(([k, v]) => k === "zero" || same(v, [0, false])), ends);

  // The general switch: melee attacks only, and gone with the setting.
  await sheet.render({ force: true });
  const flank = () => sheet.element.querySelector('[data-action="toggleFlanking"]');
  await adept.createEmbeddedDocuments("Item", [await fromPack("weapons", "Blaster Pistol")]);
  await until(() => row("Blaster Pistol"));
  const offRows = [row("Blue"), row("Blaster Pistol")];
  click(flank());
  await until(() => row("Blue") !== offRows[0]);
  const onRows = [row("Blue"), row("Blaster Pistol")];
  face(10);
  const swing = await card(() => rollNow(sheet.element.querySelector(`[data-action="attack"][data-item-id="${item("Blue").id}"]`)), (m) => m.flags.holocron?.attack);
  await game.settings.set("holocron", "flanking", false);
  await until(() => !flank());
  check("Flanking on the sheet adds 2 to melee and nothing to ranged, the attack rolls it, and the setting takes it away",
    Number(onRows[0]) - Number(offRows[0]) === 2 && onRows[1] === offRows[1] && swing.flags.holocron.attack.bonus === Number(onRows[0]) && !flank() && row("Blue") === offRows[0], { offRows, onRows, bonus: swing.flags.holocron.attack.bonus, after: row("Blue") });
  await sheet.close({ animate: false });
} catch (error) {
  // What ran before it is still worth reading.
  check("the run reached its end", false, String(error?.stack ?? error));
} finally {
  CONFIG.Dice.randomUniform = realUniform;
  if (game.settings.get("holocron", "flanking") !== setting) await game.settings.set("holocron", "flanking", setting);
  if (before) await game.scenes.get(before)?.view();
}
return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
