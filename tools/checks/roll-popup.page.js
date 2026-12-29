/* global game, foundry, document, CONFIG, Actor, Scene, MouseEvent, KeyboardEvent, Event, MessageChannel, canvas, getComputedStyle */
// The popup of an attack and its damage (src/apps/roll-popup.ts), opened and used by its own controls. Dice are forced.
//
//   Duelist: Jedi 4, STR 10 DEX 16, a Lightsaber in one hand, 2 Force Points.
//     Attack: 4 base + 3 DEX + 2 insight = 9. A second insight bonus of 1 is beaten; +5 against droids starts off.
//     Damage: 3d8 + 1d8 from an effect, + 3 DEX + 2 half level = 4d8 + 3 + 2.
//   Guard, an NPC with a Lightsaber: a click rolls, Shift opens the popup.
//
// Refuses any world but holocron-testing. Documents it creates carry flags.holocron.popupFixture; the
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
const FLAG = { holocron: { popupFixture: true } };
const mine = (docs) => docs.filter((d) => d.getFlag("holocron", "popupFixture")).map((d) => d.id);
const old = { scenes: mine(game.scenes), actors: mine(game.actors) };
if (old.scenes.length) await Scene.deleteDocuments(old.scenes);
if (old.actors.length) await Actor.deleteDocuments(old.actors);
check("previous fixtures deleted", !old.actors.some((id) => game.actors.get(id)) && !old.scenes.some((id) => game.scenes.get(id)), old);

const tick = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => resolve(); c.port2.postMessage(0); });
const until = async (test, ms = 5000) => { for (const end = Date.now() + ms; !test() && Date.now() < end;) await tick(); return test(); };
const settle = () => until(() => false, 300);
const click = (el, options = {}) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...options }));
const text = (el) => el?.textContent.trim().replace(/\s+/g, " ") ?? null;
const fromPack = async (pack, name) => {
  const p = game.packs.get(`holocron.${pack}`), id = p.index.find((e) => e.name === name)?._id;
  if (!id) throw new Error(`${name} is not in ${pack}`);
  return { ...(await p.getDocument(id)).toObject(), _id: foundry.utils.randomID() };
};
/** Every die rolled next shows these uniform values, then core's own. */
const force = (faces, ...values) => { const queue = values.map((n) => 1 - (n - 0.5) / faces); CONFIG.Dice.randomUniform = () => (queue.length ? queue.shift() : realUniform()); };

const effect = (name, change) => ({ name, system: { changes: [{ phase: "derived", type: "bonus", ...change }] } });
const human = { name: "Human", type: "species", system: { size: "medium" } };
const classId = foundry.utils.randomID();
const jedi = { _id: classId, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30, weaponProficiencies: ["advancedMelee", "lightsabers", "pistols", "simple"] } };
const held = async (name, carry) => { const doc = await fromPack("weapons", name); doc.system.carry = carry; doc.system.crystal = { name: "", attack: 0, damage: 0 }; return doc; };
const duelist = await Actor.create({
  name: "Popup Duelist", type: "character", flags: FLAG,
  system: { progression: Array(4).fill({ class: classId, hitPoints: 6 }), abilities: { str: { base: 10 }, dex: { base: 16 } }, forcePoints: { value: 2 }, hp: { value: 48 } },
  items: [human, jedi, await held("Lightsaber", "hands"), await fromPack("weapons", "Blaster Pistol")],
  effects: [
    effect("Meditation", { key: "attack.all", value: 2, bonusType: "insight" }), effect("Perception", { key: "attack.all", value: 1, bonusType: "insight" }),
    effect("Droid Hunter", { key: "attack.all", value: 5, condition: "against droids" }), effect("Extra Die", { key: "damage.all", type: "dice", value: 1 }),
  ],
});
const guard = await Actor.create({ name: "Popup Guard", type: "npc", flags: FLAG, items: [human, await held("Lightsaber", "hands")] });
const foe = await Actor.create({ name: "Popup Foe", type: "character", flags: FLAG, system: { progression: [{ class: classId, hitPoints: 0 }], hp: { value: 30 } }, items: [human, jedi] });

const saber = duelist.items.getName("Lightsaber"), pistol = duelist.items.getName("Blaster Pistol");
const popups = () => [...foundry.applications.instances.values()].filter((a) => a.element?.classList.contains("hc-roll"));
const popup = () => popups()[0]?.element;
const button = (actor, action, item) => actor.sheet.element.querySelector(`[data-action="${action}"][data-item-id="${item.id}"], [data-item-id="${item.id}"] [data-action="${action}"]`);
const open = async (go) => { await go(); if (!await until(() => popup()?.querySelector('button[type="submit"]'))) throw new Error("no popup opened"); await settle(); return popup(); };
const closed = () => until(() => !popups().length);
const cardsAfter = (from, kind) => game.messages.contents.slice(from).filter((m) => m.getFlag("holocron", kind));
/** The first card of the kind that `go` makes. */
const card = async (kind, go) => { const from = game.messages.contents.length; await go(); await until(() => cardsAfter(from, kind).length); return cardsAfter(from, kind)[0]; };
const submit = () => popup().querySelector('button[type="submit"]').click();
const rows = (section) => Object.fromEntries([...popup().querySelectorAll(`[data-section="${section}"] .roll-row`)].map((r) =>
  [text(r.querySelector("b")), [text(r.querySelector(".num")), r.querySelector("input")?.checked ?? null, text(r.querySelector(".note")) ?? ""]]));
const box = (section, name) => [...popup().querySelectorAll(`[data-section="${section}"] .roll-row`)].find((r) => text(r.querySelector("b")) === name)?.querySelector("input");
const label = () => text(popup().querySelector('button[type="submit"]'));
/** Moves a switch the way a click does, and waits for the button to say so. */
const flip = async (find, says) => { find().click(); return until(() => label() === says); };
const type = (section, box_, value) => {
  const input = popup().querySelector(`[data-own="${section}"] [data-draft="${section}-${box_}"]`);
  input.value = value;
  for (const event of ["input", "change"]) input.dispatchEvent(new Event(event, { bubbles: true }));
  return input;
};
const switchOf = (name) => popup().querySelector(`[data-switch="${name}"]`);
const live = (m) => document.querySelector(`.chat-message[data-message-id="${m.id}"] .hc-live`);

const before = game.scenes.viewed?.id;
const setting = game.settings.get("holocron", "flanking");
try {
  if (!setting) await game.settings.set("holocron", "flanking", true);
  const scene = await Scene.create({ name: "Popup Range", width: 2000, height: 1000, padding: 0, grid: { size: 100, distance: 5, units: "ft" }, tokenVision: false, flags: FLAG });
  await scene.view();
  await until(() => canvas.ready && canvas.scene?.id === scene.id);
  await scene.createEmbeddedDocuments("Token", [{ ...(await foe.getTokenDocument({ x: 500, y: 500 })).toObject(), actorLink: true }]);
  await until(() => canvas.tokens.placeables.length === 1);
  canvas.tokens.placeables[0].setTarget(true, { releaseOthers: true });
  await duelist.sheet.render({ force: true });
  await settle();

  // What it opens with.
  let count = game.messages.size;
  await open(() => click(button(duelist, "attack", saber)));
  check("a click on a character's Attack opens the popup and rolls nothing", game.messages.size === count && popups().length === 1 && popups()[0].title === "Lightsaber: attack", { title: popups()[0].title });
  const attack = rows("attack"), damage = rows("damage");
  check("its rows are the attack's terms: the beaten insight bonus says so, the conditional one and Flanking start off",
    same(attack["Base attack bonus"], ["+4", true, ""]) && same(attack.Meditation, ["+2", true, "insight"]) && same(attack.Perception, ["+1", true, "insight, does not stack"])
    && same(attack["Droid Hunter"], ["+5", false, "against droids"]) && same(attack.Flanking, ["+2", false, ""]) && Object.keys(attack).length === 6, attack);
  check("the damage half names the weapon's dice, with no switch, and what gives the extra die", same(damage.Lightsaber, ["3d8", null, ""]) && same(damage["Extra Die"], ["+1d8", true, ""]) && Object.keys(damage).length === 4, damage);
  check("the button says what it rolls, and has the focus, so Enter rolls it", label() === "Attack: 1d20 +9" && document.activeElement === popup().querySelector('button[type="submit"]'), { label: label(), focus: document.activeElement?.id });

  // Its switches.
  const steps = [];
  steps.push(await flip(() => box("attack", "Meditation"), "Attack: 1d20 +8"), rows("attack").Perception[2] === "insight");
  steps.push(await flip(() => box("attack", "Meditation"), "Attack: 1d20 +9"));
  steps.push(await flip(() => box("attack", "Droid Hunter"), "Attack: 1d20 +14"), await flip(() => box("attack", "Flanking"), "Attack: 1d20 +16"));
  check("a switch moves the total at once; the lower insight bonus counts while the higher is off", steps.every(Boolean), steps);
  check("the Force Point tick rolls 2d20, keep the higher", await flip(() => switchOf("point"), "Attack: 2d20, keep the higher, +16") && /2 left/.test(text(popup().querySelector(".roll-switch.point"))), { label: label() });

  // Rows of one's own.
  type("attack", "name", "High ground");
  const value = type("attack", "value", "+1");
  value.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  const added = await until(() => label() === "Attack: 2d20, keep the higher, +17");
  type("damage", "name", "Oil"); type("damage", "value", "1d6");
  click(popup().querySelector('[data-own="damage"] [data-action="add"]'));
  await until(() => rows("damage").Oil);
  type("damage", "value", "-1");
  click(popup().querySelector('[data-own="damage"] [data-action="add"]'));
  await until(() => rows("damage").Other);
  const own = { attack: rows("attack")["High ground"], oil: rows("damage").Oil, other: rows("damage").Other, sum: text(popup().querySelectorAll("h3 .num")[1]), empty: popup().querySelector('[data-draft="attack-value"]').value };
  check("Enter in a row of one's own adds it; dice and numbers go on the damage", added && own.attack && own.oil?.[0] === "+1d6" && own.other?.[0] === "-1" && own.sum === "4d8 + 1d6 + 3 + 2 - 1" && own.empty === "", own);
  type("damage", "value", "six");
  click(popup().querySelector('[data-own="damage"] [data-action="add"]'));
  await settle();
  check("anything else is refused and stays in its box", Object.keys(rows("damage")).length === 6 && popup().querySelector('[data-draft="damage-value"]').value === "six", rows("damage"));
  click(popup().querySelector('[data-section="damage"] [data-row*="own"][data-action="drop"]'));
  check("its x takes a row off again", await until(() => !rows("damage").Oil) && rows("damage").Other, rows("damage"));
  box("damage", "Extra Die").click();
  await until(() => rows("damage")["Extra Die"][1] === false);

  // More rows than fit: the body scrolls, with the button in view.
  for (let i = 1; i <= 12; i++) {
    type("damage", "name", `Row ${i}`); type("damage", "value", "1");
    click(popup().querySelector('[data-own="damage"] [data-action="add"]'));
    await until(() => rows("damage")[`Row ${i}`]);
  }
  await settle();
  const body = popup().querySelector(".roll-body");
  body.scrollTop = 9999;
  const edge = popup().getBoundingClientRect(), foot = popup().querySelector(".roll-foot").getBoundingClientRect();
  check("more rows than fit scroll, with the button in view", body.scrollHeight > body.clientHeight && body.scrollTop > 0 && getComputedStyle(body).overflowY === "auto" && foot.bottom <= Math.min(edge.bottom, globalThis.innerHeight) + 1 && foot.top > edge.top,
    { screen: globalThis.innerHeight, scroll: [body.scrollHeight, body.clientHeight, body.scrollTop], foot: [foot.top, foot.bottom], edge: [edge.top, edge.bottom] });

  for (let i = 1; i <= 12; i++) {
    click([...popup().querySelectorAll('[data-section="damage"] .roll-row')].find((r) => text(r.querySelector("b")) === `Row ${i}`).querySelector('[data-action="drop"]'));
    await until(() => !rows("damage")[`Row ${i}`]);
  }

  // The roll, and what its card remembers.
  force(20, 4, 15);
  const hit = await card("attack", submit), flag = hit.getFlag("holocron", "attack");
  await closed();
  check("it rolls as set: 2d20 keep 15, + 17, on a card tagged Flanking and Force Point, with one Force Point spent",
    hit.rolls[0].formula.startsWith("2d20kh") && flag.total === 32 && flag.bonus === 17 && /Flanking/.test(hit.content) && /Force Point/.test(hit.content) && await until(() => duelist.system.forcePoints.value === 1) && !popups().length,
    { formula: hit.rolls[0].formula, total: flag.total, points: duelist.system.forcePoints.value });
  await until(() => live(hit)?.querySelector('[data-hc="damage"]'));
  force(8, 2, 2, 2);
  const dealt = await card("damage", () => click(live(hit).querySelector('[data-hc="damage"]')));
  check("its card rolls the damage as it was left, with no popup: 3d8 of 2 + 3 + 2 - 1 = 10", dealt.rolls[0].formula === "3d8[Lightsaber] + 3[DEX] + 2[Half heroic level] - 1[Other]" && dealt.rolls[0].total === 10 && !popups().length, { formula: dealt.rolls[0].formula, total: dealt.rolls[0].total });

  // Shift on the card opens the damage half again.
  await open(() => click(live(hit).querySelector('[data-hc="damage"]'), { shiftKey: true }));
  const again = { title: popups()[0].title, label: label(), die: rows("damage")["Extra Die"]?.[1], attack: Boolean(popup().querySelector('[data-section="attack"]')), critical: Boolean(popup().querySelector('[data-action="critical"]')), point: Boolean(switchOf("point")) };
  check("Shift on the card opens the damage as it was left, without the attack or the critical choice", same(again, { title: "Lightsaber: damage", label: "Damage: 3d8 + 3 + 2 - 1", die: false, attack: false, critical: false, point: false }), again);
  await flip(() => box("damage", "Extra Die"), "Damage: 4d8 + 3 + 2 - 1");
  force(8, 1, 1, 1, 1);
  const more = await card("damage", submit);
  await closed();
  check("and rolls what is switched there, on the same attack", more.rolls[0].formula === "3d8[Lightsaber] + 1d8[Extra Die] + 3[DEX] + 2[Half heroic level] - 1[Other]" && more.getFlag("holocron", "damage").attackId === hit.id, { formula: more.rolls[0].formula });

  // A natural 20: the card doubles, and so does its popup.
  await open(() => click(button(duelist, "attack", saber)));
  check("the next popup starts afresh", label() === "Attack: 1d20 +9" && !rows("damage").Other, { label: label() });
  force(20, 20);
  const crit = await card("attack", submit);
  await closed();
  await until(() => live(crit)?.querySelector('[data-hc="damage"]'));
  await open(() => click(live(crit).querySelector('[data-hc="damage"]'), { shiftKey: true }));
  const doubled = label();
  force(8, 1, 1, 1, 1);
  const big = await card("damage", submit);
  await closed();
  check("a critical's damage popup says so and rolls it", doubled === "Critical: (4d8 + 3 + 2) \u00d7 2" && big.getFlag("holocron", "damage").crit === true && big.getFlag("holocron", "damage").total === 18, { doubled, total: big.getFlag("holocron", "damage").total });

  // The Damage button.
  await open(() => click(button(duelist, "damage", saber)));
  const alone = { label: label(), critical: text(popup().querySelector('[data-action="critical"]')), attack: Boolean(popup().querySelector('[data-section="attack"]')) };
  force(8, 1, 1, 1, 1);
  const single = await card("damage", () => click(popup().querySelector('[data-action="critical"]')));
  await closed();
  check("the Damage button opens the damage half, whose Critical button doubles it", alone.label === "Damage: 4d8 + 3 + 2" && alone.critical?.startsWith("Critical") && !alone.attack && single.getFlag("holocron", "damage").total === 18, { ...alone, total: single.getFlag("holocron", "damage").total });

  // Attack of Opportunity, ranged weapons, closing, and Shift.
  await open(() => click(button(duelist, "attack", pistol)));
  const ranged = rows("attack");
  switchOf("opportunity").click();
  await until(() => switchOf("opportunity").checked);
  force(20, 10);
  const seized = await card("attack", submit);
  await closed();
  check("a ranged attack has no Flanking row; the Attack of Opportunity switch makes the card one", !ranged.Flanking && seized.getFlag("holocron", "attack").opportunity === true && /Attack of Opportunity/.test(seized.content), { rows: Object.keys(ranged), opportunity: seized.getFlag("holocron", "attack").opportunity });

  count = game.messages.size;
  await open(() => click(button(duelist, "attack", saber)));
  await flip(() => switchOf("point"), "Attack: 2d20, keep the higher, +9");
  switchOf("point").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  await closed();
  await settle();
  check("Escape closes it, rolls nothing and spends nothing", !popups().length && game.messages.size === count && duelist.system.forcePoints.value === 1, { messages: game.messages.size - count, points: duelist.system.forcePoints.value });
  force(20, 10);
  const quick = await card("attack", () => click(button(duelist, "attack", saber), { shiftKey: true }));
  await settle();
  check("Shift+click on a character rolls at once: 10 + 9", quick.getFlag("holocron", "attack").total === 19 && !popups().length, { total: quick.getFlag("holocron", "attack").total });

  await duelist.update({ "system.forcePoints.value": 0 });
  await open(() => click(button(duelist, "attack", saber)));
  check("with no Force Points left the tick is there and off limits", switchOf("point").disabled && /None left/.test(text(popup().querySelector(".roll-switch.point"))), { text: text(popup().querySelector(".roll-switch.point")) });
  click(button(duelist, "attack", saber));
  await settle();
  check("a second click on Attack leaves one popup", popups().length === 1, { open: popups().length });
  await popups()[0].close();
  await duelist.sheet.close({ animate: false });

  // An NPC, the other way round.
  await guard.sheet.render({ force: true });
  await settle();
  const own_ = guard.items.getName("Lightsaber");
  force(20, 10);
  const swing = await card("attack", () => click(button(guard, "attack", own_)));
  const struck = await card("damage", () => click(button(guard, "damage", own_)));
  await settle();
  check("a click on an NPC's Attack or Damage rolls at once", swing && struck && struck.getFlag("holocron", "damage").crit === false && !popups().length, { attack: swing?.rolls[0].formula, damage: struck?.rolls[0].formula });
  await open(() => click(button(guard, "attack", own_), { shiftKey: true }));
  const npc = { label: label(), point: Boolean(switchOf("point")), bonus: swing.getFlag("holocron", "attack").bonus };
  check("Shift+click opens an NPC's popup at the same bonus", npc.label === `Attack: 1d20 ${npc.bonus < 0 ? "" : "+"}${npc.bonus}`, npc);
  await popups()[0].close();

  // Numbers typed over on its sheet, in its popup.
  await guard.update({ system: { npc: { typed: { [`attack_${own_.id}`]: 11 }, typedDamage: { [own_.id]: "2d6 + 4" } } } });
  await settle();
  await open(() => click(button(guard, "attack", own_), { shiftKey: true }));
  const typed = { label: label(), attack: rows("attack"), damage: rows("damage"), sum: text(popup().querySelectorAll("h3 .num")[1]) };
  check("an attack and damage typed over on the NPC sheet are what its popup rolls", typed.label === "Attack: 1d20 +11" && typed.sum === "2d6 + 4" && typed.damage.Lightsaber?.[0] === "2d6", typed);
  await popups()[0].close();
  await guard.sheet.close({ animate: false });
} catch (error) {
  // What ran before it is still worth reading.
  check("the run reached its end", false, String(error?.stack ?? error));
} finally {
  CONFIG.Dice.randomUniform = realUniform;
  for (const app of popups()) await app.close({ animate: false });
  if (game.settings.get("holocron", "flanking") !== setting) await game.settings.set("holocron", "flanking", setting);
  if (before) await game.scenes.get(before)?.view();
}
return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
