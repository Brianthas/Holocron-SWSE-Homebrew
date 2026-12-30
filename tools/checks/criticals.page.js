/* global game, foundry, document, ui, CONFIG, Actor, Scene, MouseEvent, DragEvent, DataTransfer, MessageChannel, canvas */
// Critical hits past a natural 20 at double damage (src/rules/criticals.ts): what widens the range, Triple Crit's
// x3, a Dying target, and the krayt dragons, through the sheet's and the cards' own buttons. Dice are forced.
//
//   Sniper: Jedi 4, DEX 16, a Lightsaber, a Blaster Pistol, a Grenade and a Staff. Triple Crit (Pistols),
//     Extended Critical Range (Pistols and Simple Weapons), Flèche, Tae-Jitsu Training. The pistol is a critical on
//     19-20 at x3, the Staff on 19-20, the Lightsaber and the Grenade on 20 at x2.
//   Easy, Hard (DEX 60) and Down (Dying) stand on the scene.
//
// Refuses any world but holocron-testing. Documents it creates carry flags.holocron.criticalsFixture; the previous
// run's are listed and deleted by id before new ones are made.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const realUniform = foundry.dice.MersenneTwister.random;
if (CONFIG.Dice.randomUniform !== realUniform) return JSON.stringify({ refused: "CONFIG.Dice.randomUniform is not core's; reload the client" });
const results = [];
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const FLAG = { holocron: { criticalsFixture: true } };
const mine = (docs) => docs.filter((d) => d.getFlag("holocron", "criticalsFixture")).map((d) => d.id);
const old = { scenes: mine(game.scenes), actors: mine(game.actors) };
if (old.scenes.length) await Scene.deleteDocuments(old.scenes);
if (old.actors.length) await Actor.deleteDocuments(old.actors);
check("previous fixtures deleted", !old.actors.some((id) => game.actors.get(id)) && !old.scenes.some((id) => game.scenes.get(id)), old);

const tick = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => resolve(); c.port2.postMessage(0); });
const until = async (test, ms = 5000) => { for (const end = Date.now() + ms; !test() && Date.now() < end;) await tick(); return test(); };
const settle = () => until(() => false, 200);
const click = (el, options = {}) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...options }));
const text = (el) => el?.textContent.trim().replace(/\s+/g, " ") ?? null;
const fromPack = async (pack, name, choice) => {
  const p = game.packs.get(`holocron.${pack}`), id = p.index.find((e) => e.name === name)?._id;
  if (!id) throw new Error(`${name} is not in ${pack}`);
  const doc = { ...(await p.getDocument(id)).toObject(), _id: foundry.utils.randomID() };
  if (choice) doc.system.choice = choice;
  return doc;
};

const human = { name: "Human", type: "species", system: { size: "medium" } };
const classId = foundry.utils.randomID();
const jedi = { _id: classId, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30, weaponProficiencies: ["advancedMelee", "lightsabers", "pistols", "simple"] } };
const person = (name, abilities = {}, hp = 30) => Actor.create({ name: `Criticals ${name}`, type: "character", flags: FLAG, system: { progression: [{ class: classId, hitPoints: 0 }], abilities, hp: { value: hp } }, items: [human, jedi] });
const held = await fromPack("weapons", "Lightsaber");
held.system.carry = "hands";
held.system.crystal = { name: "", attack: 0, damage: 0 };
const sniper = await Actor.create({
  name: "Criticals Sniper", type: "character", flags: FLAG,
  system: { progression: Array(4).fill({ class: classId, hitPoints: 6 }), abilities: { dex: { base: 16 } }, hp: { value: 48 }, forcePoints: { value: 1 } },
  items: [human, jedi, held, await fromPack("weapons", "Blaster Pistol"), await fromPack("feats", "Triple Crit", "pistols"), await fromPack("talents", "Extended Critical Range (Pistols)"), await fromPack("feats", "Flèche"),
    await fromPack("talents", "Extended Critical Range (Simple Weapons)"), await fromPack("feats", "Tae-Jitsu Training"), await fromPack("weapons", "Grenade"), await fromPack("weapons", "Staff")],
});
const [easy, hard, down] = [await person("Easy"), await person("Hard", { dex: { base: 60 } }), await person("Down", {}, -5)];
const saber = sniper.items.getName("Lightsaber"), pistol = sniper.items.getName("Blaster Pistol");

const force = (natural) => { const queue = [1 - (natural - 0.5) / 20]; CONFIG.Dice.randomUniform = () => (queue.length ? queue.shift() : realUniform()); };
const live = (m) => document.querySelector(`.chat-message[data-message-id="${m.id}"] .hc-live`);
const posted = async (kind, go) => {
  const from = game.messages.contents.length, found = () => game.messages.contents.slice(from).find((m) => m.getFlag("holocron", kind));
  await go();
  await until(() => found() && live(found())?.querySelector(".res"));
  if (!found()) throw new Error(`no ${kind} card`);
  return found();
};
const button = (action, item) => sniper.sheet.element.querySelector(`[data-action="${action}"][data-item-id="${item.id}"], [data-item-id="${item.id}"] [data-action="${action}"]`);
const target = (...actors) => {
  for (const t of canvas.tokens.placeables) if (t.isTargeted) t.setTarget(false, { releaseOthers: false });
  for (const actor of actors) if (actor) canvas.tokens.placeables.find((t) => t.actor?.id === actor.id).setTarget(true, { releaseOthers: false });
};
// An attack at a natural roll, and the damage its card's button rolls.
const swing = async (item, natural, ...at) => {
  target(...at);
  force(natural);
  const attack = await posted("attack", () => click(button("attack", item), { shiftKey: true }));
  CONFIG.Dice.randomUniform = realUniform;
  const card = live(attack), press = card.querySelector('[data-hc="damage"]');
  const said = { word: text(card.querySelector(".word")), why: text(card.querySelector(".out .why")), button: text(press) };
  const damage = await posted("damage", () => click(press)), dealt = live(damage), { terms, total } = damage.rolls[0];
  return { ...said, natural: attack.getFlag("holocron", "attack").natural, total, before: terms[0].total, times: terms.length === 3 && terms[1].operator === "*" ? terms[2].total : 1, by: terms[2]?.flavor ?? "", shown: text(dealt.querySelector(".x2")), rows: [...dealt.querySelectorAll(".dmg-row:not(.sel-row)")].map((r) => [text(r.querySelector(".result")), Number(text(r.querySelector(".dmg-final")))]) };
};
const plain = (s) => s.word === "Hit" && s.button === "Roll damage" && s.times !== 3 && s.shown === null;
const popup = () => [...foundry.applications.instances.values()].find((a) => a.element?.classList.contains("hc-roll"))?.element;

const before = game.scenes.viewed?.id;
try {
  const scene = await Scene.create({ name: "Criticals Range", width: 2000, height: 1000, padding: 0, grid: { size: 100, distance: 5, units: "ft" }, tokenVision: false, flags: FLAG });
  await scene.view();
  await until(() => canvas.ready && canvas.scene?.id === scene.id);
  for (const [i, who] of [easy, hard, down].entries()) await scene.createEmbeddedDocuments("Token", [{ ...(await who.getTokenDocument({ x: 300 + i * 300, y: 500 })).toObject(), actorLink: true }]);
  await until(() => canvas.tokens.placeables.length === 3);
  await sniper.sheet.render({ force: true });
  await settle();

  const nineteen = await swing(pistol, 19, easy);
  check("Extended Critical Range: a 19 that hits with a pistol is a critical, and Triple Crit makes its damage x3, with the damage before it on the card",
    nineteen.natural === 19 && nineteen.word === "Critical" && nineteen.button === "Roll critical damage" && nineteen.times === 3 && nineteen.total === nineteen.before * 3
    && nineteen.by === "Critical, Triple Crit" && nineteen.shown === `${nineteen.before} x3Critical`, nineteen);
  const eighteen = await swing(pistol, 18, easy);
  check("an 18 is only a hit", eighteen.natural === 18 && plain(eighteen), eighteen);
  const short = await swing(pistol, 19, hard);
  check("a 19 that misses is a miss, with no critical damage", short.word === "Miss" && short.button === "Roll damage" && short.shown === null, short);
  const sabers = { nineteen: await swing(saber, 19, easy), twenty: await swing(saber, 20, easy) };
  check("neither counts for the Lightsaber: a 19 hits, a 20 is a critical at x2", plain(sabers.nineteen) && sabers.twenty.word === "Critical" && sabers.twenty.times === 2 && sabers.twenty.by === "Critical", sabers);
  const alone = await swing(pistol, 19, null);
  check("a 19 with no target says it is a critical if it hits, and rolls that damage", alone.word === "vs Reflex" && alone.why === "Critical if it hits" && alone.times === 3, alone);
  const dying = { low: await swing(saber, 12, down), state: down.system.hpState };
  check("any hit on a Dying target is a critical", dying.state === "dying" && dying.low.natural === 12 && dying.low.word === "Critical" && dying.low.times === 2, dying);

  const two = await swing(saber, 12, down, easy);
  check("one attack on a Dying target and a healthy one: the critical is for the first, and the second takes the damage before it",
    two.times === 2 && two.total === two.before * 2 && same(two.rows, [["Critical", two.total], ["Hit", two.before]]), two);

  // A Grenade is an area attack, and those are a critical only on a 20.
  const simple = { grenade: await swing(sniper.items.getName("Grenade"), 19, easy), twenty: await swing(sniper.items.getName("Grenade"), 20, easy), staff: await swing(sniper.items.getName("Staff"), 19, easy) };
  check("Extended Critical Range (Simple Weapons) counts for a Staff and not for a Grenade: a 19 is a critical with the one and a hit with the other, whose 20 is a critical",
    simple.staff.word === "Critical" && plain(simple.grenade) && simple.twenty.word === "Critical", simple);

  // Only the creature it is aimed at, the first target, can take a critical from it.
  const grenade = sniper.items.getName("Grenade"), [flamer] = await sniper.createEmbeddedDocuments("Item", [await fromPack("weapons", "Flamethrower")]);
  await until(() => button("attack", flamer));
  const area = { atDown: await swing(flamer, 12, down, easy), atEasy: await swing(flamer, 12, easy, down), twenty: await swing(flamer, 20, easy, down) };
  check("a Flamethrower aimed at a Dying target is a critical on it alone; aimed at another, a hit on the Dying one is only a hit; a 20 is a critical on the first target and a hit on the second",
    same(area.atDown.rows, [["Critical", area.atDown.total], ["Hit", area.atDown.before]]) && area.atDown.times === 2
    && area.atEasy.button === "Roll damage" && same(area.atEasy.rows, [["Hit", area.atEasy.total], ["Hit", area.atEasy.total]])
    && same(area.twenty.rows, [["Critical", area.twenty.total], ["Hit", area.twenty.before]]), area);
  const lone = await swing(grenade, 12, down), bursts = { twelve: await swing(grenade, 12, down, easy), twenty: await swing(grenade, 20, down, easy) };
  check("a Grenade thrown at a Dying creature alone is a critical; its burst is aimed at nobody, and is none on a hit or on a 20",
    lone.word === "Critical" && Object.values(bursts).every((b) => b.button === "Roll damage" && same(b.rows, [["Hit", b.total], ["Hit", b.total]])), { lone, bursts });
  target(easy, down);
  force(12);
  const thrown = await posted("attack", () => click(button("attack", flamer), { shiftKey: true }));
  const verdicts = () => [...live(thrown).querySelectorAll(".target")].map((r) => [text(r.querySelector(".result")), text(r.querySelector(".why"))]);
  const first = verdicts();
  ui.chat.element.querySelector(`.message[data-message-id="${thrown.id}"]`).dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }));
  const entry = () => [...document.querySelectorAll("#context-menu .context-item")].find((li) => /Force Point/.test(li.textContent));
  if (!await until(entry)) throw new Error("the right-click menu has no Force Point entry");
  force(20);
  click(entry());
  await until(() => thrown.getFlag("holocron", "attack").natural === 20);
  await settle();
  CONFIG.Dice.randomUniform = realUniform;
  const rerolled = verdicts();
  check("the card says who is in the area, and a reroll to a 20 keeps to the same: a critical on the first target alone",
    same(first, [["Hit", null], ["Hit", "In the area"]]) && same(rerolled, [["Critical", null], ["Hit", "In the area"]]), { first, rerolled });

  // "When attacking a square there is a -5 penalty and must hit DC 10. Natural 20s always hit but do not provide a critical effect."
  const said = (m) => [...m.querySelectorAll(".card-title .tag, .tags .tag")].map(text);
  const asked = async (item, natural, ticks, ...at) => {
    target(...at);
    click(button("attack", item));
    await until(() => popup()?.querySelector('button[type="submit"]'));
    await settle();
    const rows = () => Object.fromEntries([...popup().querySelectorAll('[data-section="attack"] .roll-row')].filter((r) => ["Burst", "At a square", "Half damage on a miss"].includes(text(r.querySelector("b"))))
      .map((r) => [text(r.querySelector("b")), r.querySelector("input").checked]));
    const bonus = () => Number(/([+-]\d+)$/.exec(text(popup().querySelector('button[type="submit"]')))[1]);
    const opened = { rows: rows(), bonus: bonus() };
    for (const name of ticks) {
      const was = bonus();
      [...popup().querySelectorAll('[data-section="attack"] .roll-row')].find((r) => text(r.querySelector("b")) === name).querySelector("input").click();
      await until(() => JSON.stringify(rows()) !== JSON.stringify(opened.rows) || bonus() !== was, 1500);
      await settle();
    }
    const set = { rows: rows(), bonus: bonus(), range: /A critical on/.test(text(popup())) };
    force(natural);
    const attack = await posted("attack", () => popup().querySelector('button[type="submit"]').click());
    CONFIG.Dice.randomUniform = realUniform;
    await until(() => !popup());
    const flag = attack.getFlag("holocron", "attack"), card = live(attack), press = card.querySelector('[data-hc="damage"]'), tags = said(card.closest(".message"));
    const result = { total: flag.total, reaction: flag.reaction, word: text(card.querySelector(".word")), under: text(card.querySelector(".out")), press: text(press), targets: flag.targets.map((t) => t.outcome), tags };
    const damage = await posted("damage", () => click(press)), dealt = damage.getFlag("holocron", "damage");
    const lines = [...live(damage).querySelectorAll(".dmg-row:not(.sel-row)")].map((r) => [text(r.querySelector(".result")), Number(text(r.querySelector(".dmg-final")))]);
    return { opened, set, ...result, lines, rolled: dealt.total, crit: dealt.crit };
  };
  const [cannon, assault] = await sniper.createEmbeddedDocuments("Item", [await fromPack("weapons", "Repeating Cannon"), await fromPack("weapons", "Assault Cannon")]).then((made) => ["Repeating Cannon", "Assault Cannon"].map((n) => made.find((i) => i.name === n)));
  await until(() => button("attack", assault));

  const near = await asked(grenade, 8, [], easy), spread = await asked(grenade, 12, [], easy, hard);
  check("a Grenade's popup offers its Burst alone: off on one target and on with two, for -5",
    same(near.opened.rows, { Burst: false }) && same(spread.opened.rows, { Burst: true }) && spread.opened.bonus === near.opened.bonus - 5
    && spread.total === 12 + spread.opened.bonus && spread.tags.includes("Burst") && !near.tags.includes("Burst"), { near, spread });
  const plus = near.opened.bonus - 5, at = (total) => total - plus;
  const square = { under: await asked(grenade, at(9), [], easy, hard), ten: await asked(grenade, at(10), [], easy, hard), over: await asked(grenade, 13, [], easy, hard), twenty: await asked(grenade, 20, [], down, hard) };
  const flame = { off: await asked(flamer, 12, [], easy), on: await asked(flamer, 12, ["At a square"], easy) };
  const half = (r) => Math.floor(r.rolled / 2);
  check("a burst has one -5 and no critical range; a Flamethrower has At a square instead, for the same -5",
    Object.values(square).every((s) => same(s.set.rows, { Burst: true }) && s.set.bonus === plus && !s.set.range && s.tags.includes("Burst"))
    && same(flame.off.opened.rows, { "At a square": false }) && flame.on.set.bonus === flame.off.opened.bonus - 5 && flame.on.tags.includes("At a square"), { plus, square, flame });
  check("a burst's total of 9 misses the area and nobody takes damage; at 10 each Reflex Defense is compared, a miss for half",
    square.under.total === 9 && same(square.under.targets, ["wide", "wide"]) && same(square.under.lines, [["Miss", 0], ["Miss", 0]])
    && square.ten.total === 10 && square.ten.targets[1] === "miss" && square.ten.lines[1][1] === half(square.ten)
    && same(square.over.targets, ["hit", "miss"]) && same(square.over.lines, [["Hit", square.over.rolled], ["Miss", half(square.over)]]), square);
  check("a natural 20 with a burst hits everyone, a Reflex Defense out of reach and a Dying creature included, with no critical",
    same(square.twenty.targets, ["hit", "hit"]) && square.twenty.press === "Roll damage" && !square.twenty.crit && same(square.twenty.lines, [["Hit", square.twenty.rolled], ["Hit", square.twenty.rolled]]), square.twenty);
  const empty = { hit: await asked(grenade, 13, ["Burst"]), miss: await asked(grenade, 2, ["Burst"]), twenty: await asked(grenade, 20, ["Burst"]) };
  check("with nobody targeted the card says whether the burst reached DC 10",
    same(Object.values(empty).map((e) => e.word), ["Hit", "Miss", "Hit"]) && /DC 10/.test(empty.hit.under) && empty.twenty.press === "Roll damage", empty);
  const bolts = { one: await asked(cannon, 12, [], easy), burst: await asked(cannon, 20, [], easy, hard), assault: await asked(assault, 5, [], hard), chosen: await asked(assault, 5, ["Half damage on a miss"], hard) };
  check("a Repeating Cannon's shot can be deflected and its burst cannot; a 20 with the burst hits both and is no critical",
    bolts.one.reaction === "Deflect" && bolts.burst.reaction === null && bolts.burst.opened.bonus === bolts.one.opened.bonus - 5 && same(bolts.burst.targets, ["hit", "hit"]), bolts);
  check("an Assault Cannon deals nothing on a miss, or half with its choice, for -5",
    same(bolts.assault.opened.rows, { "Half damage on a miss": false }) && same(bolts.assault.lines, [["Miss", 0]]) && bolts.chosen.set.bonus === bolts.assault.opened.bonus - 5 && same(bolts.chosen.lines, [["Miss", half(bolts.chosen)]]), bolts);
  // Shift, with no popup: the burst counts on two targets, as in the popup.
  target(easy, hard);
  force(12);
  const quick = await posted("attack", () => click(button("attack", cannon), { shiftKey: true }));
  CONFIG.Dice.randomUniform = realUniform;
  check("Shift+click on two targets takes the burst's -5 too", quick.getFlag("holocron", "attack").bonus === bolts.burst.opened.bonus && said(live(quick).closest(".message")).includes("Burst"), { bonus: quick.getFlag("holocron", "attack").bonus });

  // Tae-Jitsu Training: the popup's row has the die that is rolled.
  const fist = async (natural) => {
    target(easy);
    force(natural);
    const attack = await posted("attack", () => click(button("attack", { id: "holocronUnarmed0" }), { shiftKey: true }));
    CONFIG.Dice.randomUniform = realUniform;
    click(live(attack).querySelector('[data-hc="damage"]'), { shiftKey: true });
    await until(() => popup()?.querySelector('button[type="submit"]'));
    await settle();
    const row = text(popup().querySelector('[data-section="damage"] .roll-row .num')), label = text(popup().querySelector('button[type="submit"]'));
    const damage = await posted("damage", () => popup().querySelector('button[type="submit"]').click());
    await until(() => !popup()); // a closing popup is still found
    return { row, label: /\d+d\d+/.exec(label)?.[0], rolled: /\d+d\d+/.exec(damage.rolls[0].formula)?.[0] };
  };
  const fists = { hit: await fist(12), critical: await fist(20) };
  check("Tae-Jitsu Training: in the popup of an unarmed critical, the row, the button and the roll all have the larger die; a hit's have the plain one",
    fists.hit.row === fists.hit.label && fists.hit.row === fists.hit.rolled && fists.critical.row === fists.critical.label && fists.critical.row === fists.critical.rolled && fists.hit.row !== fists.critical.row, fists);

  // The popup: each thing that widens the range has a switch.
  target(easy);
  click(button("attack", pistol));
  await until(() => popup()?.querySelector('button[type="submit"]'));
  await settle();
  const row = (name) => [...popup().querySelectorAll('[data-section="attack"] .roll-row')].find((r) => text(r.querySelector("b")) === name);
  const read = () => ({ hint: text(popup().querySelector(".hint:has(+ *), .roll-foot .hint") ?? popup().querySelector(".hint")), range: /A critical on ([\d-]+)\./.exec(text(popup()))?.[1] ?? null, on: ["Extended Critical Range (Pistols)", "Flèche"].map((n) => row(n)?.querySelector("input").checked ?? null) });
  const steps = [read()];
  for (const name of ["Flèche", "Extended Critical Range (Pistols)", "Flèche"]) {
    const was = steps.at(-1).range;
    row(name).querySelector("input").click();
    await until(() => read().range !== was, 1500);
    steps.push(read());
  }
  check("the popup says 19-20; Flèche, off until ticked, makes it 17-20 whether or not the other is on; with both off nothing is said",
    same(steps.map((s) => s.range), ["19-20", "17-20", "17-20", null]) && same(steps[0].on, [true, false]) && same(steps[3].on, [false, false]), steps);
  await foundry.applications.instances.get(popup().id)?.close({ animate: false });

  // The book's krayt dragons have it for Simple Weapons, which natural weapons are.
  const dragons = [];
  for (const name of ["Krayt Dragon, Canyon", "Krayt Dragon, Greater"]) {
    const beast = await Actor.create({ ...(await fromPack("beasts", name)), name: `Criticals ${name}`, flags: FLAG });
    dragons.push({ name, times: Object.fromEntries(beast.items.filter((i) => i.type === "weapon").map((w) => [w.name, beast.system.criticalFor(w.system).times])) });
  }
  check("both krayt dragons' natural weapons are a critical at x3", same(dragons.map((d) => d.times), [{ Bite: 3, Claw: 3 }, { Bite: 3, "Tail Slap": 3 }]), dragons);

  // The sheet's own browser asks for the group: what Triple Crit and Brutal Attack offer.
  const offered = async (actor, pack, name) => {
    const p = game.packs.get(`holocron.${pack}`), dialog = () => [...foundry.applications.instances.values()].find((a) => a.element?.querySelector(".holocron-choice"));
    const drop = new DataTransfer();
    drop.setData("text/plain", JSON.stringify({ type: "Item", uuid: p.index.find((e) => e.name === name).uuid }));
    actor.sheet.element.querySelector(".window-content").dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: drop }));
    await until(dialog);
    const options = [...(dialog()?.element.querySelectorAll("option") ?? [])].map((o) => o.textContent.trim());
    await dialog()?.close({ animate: false });
    await settle();
    return options;
  };
  await sniper.createEmbeddedDocuments("Item", [await fromPack("feats", "Weapon Focus", "lightsabers")]);
  await settle();
  const offers = { triple: await offered(sniper, "feats", "Triple Crit"), brutal: await offered(sniper, "talents", "Brutal Attack"), accurate: await offered(sniper, "talents", "Accurate Blow") };
  check("dropped on the sheet, Triple Crit offers the proficient groups but Pistols, which it has; Brutal Attack the one with Weapon Focus; Accurate Blow the melee ones",
    same(offers, { triple: ["Simple Weapons", "Advanced Melee Weapons", "Lightsabers"], brutal: ["Lightsabers"], accurate: ["Simple Weapons", "Advanced Melee Weapons", "Lightsabers"] }), offers);
} finally {
  CONFIG.Dice.randomUniform = realUniform;
  target(null);
  for (const app of foundry.applications.instances.values()) if (app.element?.classList.contains("hc-roll")) await app.close({ animate: false });
  await sniper.sheet.close({ animate: false });
  await game.scenes.get(before)?.view();
}
return JSON.stringify({ world: game.world.id, build: CONFIG.HOLOCRON?.buildId, results });
})()
