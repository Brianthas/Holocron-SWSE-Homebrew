/* global game, foundry, document, ui, CONFIG, Actor, Scene, Combat, MouseEvent, Event, MessageChannel, canvas */
// What an attack uses up, in its popup (src/apps/roll-popup.ts) and after it (src/dice/buffs.ts): Battle Strike,
// Improved Battle Strike, Combat Trance, Convection, a denied Dexterity bonus, and a bonus typed but not
// added. Powers are cast from the sheet and attacks made with its buttons. Dice are forced.
//
//   Each character: Jedi 4, STR 10 DEX 16 WIS 14, a Lightsaber and a Shotosaber in hands.
//
// Refuses any world but holocron-testing. Documents it creates carry flags.holocron.popupBuffsFixture; the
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
const FLAG = { holocron: { popupBuffsFixture: true } };
const mine = (docs) => docs.filter((d) => d.getFlag("holocron", "popupBuffsFixture")).map((d) => d.id);
const old = { combats: mine(game.combats), scenes: mine(game.scenes), actors: mine(game.actors) };
if (old.combats.length) await Combat.deleteDocuments(old.combats);
if (old.scenes.length) await Scene.deleteDocuments(old.scenes);
if (old.actors.length) await Actor.deleteDocuments(old.actors);
check("previous fixtures deleted", !old.actors.some((id) => game.actors.get(id)) && !old.scenes.some((id) => game.scenes.get(id)) && !old.combats.some((id) => game.combats.get(id)), old);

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
const force = (faces, ...values) => { const queue = values.map((n) => 1 - (n - 0.5) / faces); CONFIG.Dice.randomUniform = () => (queue.length ? queue.shift() : realUniform()); };

const human = { name: "Human", type: "species", system: { size: "medium" } };
const classId = foundry.utils.randomID();
const jedi = { _id: classId, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30, weaponProficiencies: ["advancedMelee", "lightsabers", "pistols", "simple"] } };
const held = async (name) => { const doc = await fromPack("weapons", name); doc.system.carry = "hands"; doc.system.crystal = { name: "", attack: 0, damage: 0 }; return doc; };
const character = async (name, items = []) => Actor.create({
  name, type: "character", flags: FLAG,
  system: { progression: Array(4).fill({ class: classId, hitPoints: 6 }), abilities: { dex: { base: 16 }, wis: { base: 14 } }, skills: { useTheForce: { trained: true } }, forcePoints: { value: 3 }, hp: { value: 48 } },
  items: [human, jedi, await held("Lightsaber"), await held("Shotosaber"), await fromPack("force-powers", "Battle Strike"), ...items],
});
const TRANCE = "Combat Trance", IMPROVED = "Improved Battle Strike";
const plain = await character("Buffs Plain", [await fromPack("force-powers", "Convection"), await fromPack("force-powers", "Mind Trick")]);
const improved = await character("Buffs Improved", [await fromPack("force-techniques", IMPROVED)]);
const entranced = await character("Buffs Entranced", [await fromPack("talents", TRANCE)]);
const both = await character("Buffs Both", [await fromPack("talents", TRANCE), await fromPack("force-techniques", IMPROVED)]);
const foe = await Actor.create({ name: "Buffs Foe", type: "character", flags: FLAG, system: { progression: [{ class: classId, hitPoints: 0 }], abilities: { dex: { base: 14 } }, hp: { value: 30 } }, items: [human, jedi] });
const other = await Actor.create({ name: "Buffs Other", type: "character", flags: FLAG, system: { progression: [{ class: classId, hitPoints: 0 }], hp: { value: 30 } }, items: [human, jedi] });

const popups = () => [...foundry.applications.instances.values()].filter((a) => a.element?.classList.contains("hc-roll"));
const popup = () => popups()[0]?.element;
const itemId = (who, name) => (name === "Unarmed" ? "holocronUnarmed0" : who.items.getName(name).id);
const shown = async (who) => { if (!who.sheet.rendered) { await who.sheet.render({ force: true }); await settle(); } return who.sheet.element; };
const button = async (who, action, name) => (await shown(who)).querySelector(`.list-row[data-item-id="${itemId(who, name)}"] [data-action="${action}"]`);
const cardsAfter = (from, kind) => game.messages.contents.slice(from).filter((m) => m.getFlag("holocron", kind));
const card = async (kind, go) => { const from = game.messages.contents.length; await go(); await until(() => cardsAfter(from, kind).length); await settle(); return cardsAfter(from, kind)[0]; };
const live = (m) => document.querySelector(`.chat-message[data-message-id="${m.id}"] .hc-live`);
const press = async (m, action) => { await until(() => live(m)?.querySelector(`[data-hc="${action}"]`)); click(live(m).querySelector(`[data-hc="${action}"]`)); await settle(); };
const rows = (section) => Object.fromEntries([...popup().querySelectorAll(`[data-section="${section}"] .roll-row`)].map((r) =>
  [text(r.querySelector("b")), [text(r.querySelector(".num")), r.querySelector("input")?.checked ?? null, text(r.querySelector(".note")) ?? ""]]));
const label = () => text(popup()?.querySelector('button[type="submit"]'));
const open = async (who, name, action = "attack") => { click(await button(who, action, name)); if (!await until(() => label())) throw new Error("no popup opened"); await settle(); };
const submit = () => popup().querySelector('button[type="submit"]').click();
const type = (section, box, value) => {
  const input = popup().querySelector(`[data-own="${section}"] [data-draft="${section}-${box}"]`);
  input.value = value;
  for (const event of ["input", "change"]) input.dispatchEvent(new Event(event, { bubbles: true }));
};
/** Casts from the sheet at an exact total. */
const cast = async (who, name, total) => {
  const power = who.items.getName(name);
  if (power.system.ready < 1) await power.update({ "system.ready": power.system.copies });
  await shown(who);
  force(20, total - who.system.skillTotals.useTheForce.total);
  return card("power", () => click(who.sheet.element.querySelector(`[data-action="rollPower"][data-item-id="${who.items.getName(name).id}"]`), { shiftKey: true }));
};
const buffs = (who, name = "Battle Strike") => who.effects.filter((e) => e.getFlag("holocron", "powerBuff")?.name === name);
const buff = (who, name) => buffs(who, name)[0];
const strike = async (who, total = 20) => { const m = await cast(who, "Battle Strike", total); await until(() => buff(who)?.getFlag("holocron", "powerBuff").message === m.id && buff(who).active); await settle(); return m; };
/** One attack through its popup: what the popup said of Battle Strike, and what its card has. */
const swing = async (who, name = "Lightsaber", before = () => undefined) => {
  await open(who, name);
  await before();
  const said = Object.entries(rows("attack")).find(([k]) => k.startsWith("Battle Strike"))?.[1] ?? null, dice = rows("damage")["Battle Strike"] ?? null;
  force(20, 10);
  const m = await card("attack", submit);
  await until(() => !popups().length);
  await settle();
  const flag = m.getFlag("holocron", "attack");
  return { said, dice, bonus: flag.bonus, tagged: (flag.buffs ?? []).includes("Battle Strike"), rolled: flag.damage.dice.some((d) => d.on && d.label === "Battle Strike") };
};
const hasIt = (s, base) => s.bonus === base + 1 && s.tagged && s.rolled;
const hasNot = (s, base) => s.bonus === base && !s.tagged && !s.rolled && !s.said && !s.dice;
const fullAttack = async (who, on) => { click((await shown(who)).querySelector('.list-row[data-pin-id="fullAttack"] [data-action="toggleFullAttack"]')); await until(() => who.effects.some((e) => e.getFlag("holocron", "fullAttack") && e.active) === on); await settle(); };
const NEXT = "used by this attack", FULL = "on every attack of this full attack";

const before = game.scenes.viewed?.id;
const warnings = [], warn = ui.notifications.warn;
try {
  const scene = await Scene.create({ name: "Buffs Range", width: 2000, height: 1000, padding: 0, grid: { size: 100, distance: 5, units: "ft" }, tokenVision: false, flags: FLAG });
  await scene.view();
  await until(() => canvas.ready && canvas.scene?.id === scene.id);
  const cast_ = [plain, improved, entranced, both, foe, other];
  await scene.createEmbeddedDocuments("Token", await Promise.all(cast_.map(async (a, i) => ({ ...(await a.getTokenDocument({ x: 100 + i * 200, y: 500 })).toObject(), actorLink: true }))));
  await until(() => canvas.tokens.placeables.length === cast_.length);
  const tokenOf = (a) => canvas.tokens.placeables.find((t) => t.document.actorId === a.id);
  const aim = (a) => tokenOf(a).setTarget(true, { releaseOthers: true });
  aim(foe);

  // Battle Strike: on, with no switch, used and tagged.
  const base = (await swing(plain)).bonus;
  await strike(plain);
  const used = await swing(plain);
  check("Battle Strike's two rows are on with no switch and say this attack uses it; the roll and the card have both, and it is used",
    same(used.said, ["+1", null, `force, ${NEXT}`]) && same(used.dice, ["+2d6", null, NEXT]) && hasIt(used, base) && buff(plain).active === false && buff(plain).getFlag("holocron", "powerBuff").used === true, used);
  const next = await swing(plain);
  check("the next attack has neither row nor bonus", hasNot(next, base), next);

  await plain.createEmbeddedDocuments("ActiveEffect", [{ name: "Greater Force", flags: FLAG, system: { changes: [{ phase: "derived", type: "bonus", key: "attack.all", value: 3, bonusType: "force" }] } }]);
  await strike(plain);
  const under = await swing(plain);
  check("beaten by a higher Force bonus, it says so and is used all the same", same(under.said, ["+1", null, `force, does not stack, ${NEXT}`]) && under.bonus === base + 3 && buff(plain).active === false, under);
  await plain.deleteEmbeddedDocuments("ActiveEffect", plain.effects.filter((e) => e.name === "Greater Force").map((e) => e.id));

  // An attack with no popup: its card's damage popup names the dice.
  await strike(plain);
  force(20, 10);
  const quick = await card("attack", async () => click(await button(plain, "attack", "Lightsaber"), { shiftKey: true }));
  await until(() => live(quick)?.querySelector('[data-hc="damage"]'));
  click(live(quick).querySelector('[data-hc="damage"]'), { shiftKey: true });
  await until(() => label());
  await settle();
  const named = rows("damage");
  check("after an attack with no popup, Shift on Roll damage names Battle Strike's dice", named["Battle Strike"]?.[0] === "+2d6" && !named["Force power"], named);
  await popups()[0].close({ animate: false });

  // Typed but not added.
  ui.notifications.warn = (t) => { warnings.push(t); };
  await open(plain, "Lightsaber");
  type("attack", "value", "+2"); type("damage", "value", "banana");
  let count = game.messages.size;
  submit();
  await settle();
  const refused = { open: popups().length, rolled: game.messages.size - count, warnings: warnings.length, text: warnings[0], attack: rows("attack").Other ?? null, boxes: ["attack", "damage"].map((s) => popup()?.querySelector(`[data-draft="${s}-value"]`).value) };
  check("with banana in a box the popup warns, stays open, rolls nothing and adds nothing", same([refused.open, refused.rolled, refused.warnings, refused.attack, refused.boxes], [1, 0, 1, null, ["+2", "banana"]]) && /banana/.test(refused.text), refused);
  type("damage", "value", "1d6");
  force(20, 10);
  const typed = await card("attack", submit);
  await until(() => !popups().length);
  const typedFlag = typed.getFlag("holocron", "attack");
  check("+2 and 1d6 left in the boxes count, once", typedFlag.bonus === base + 2 && same(typedFlag.damage.dice.filter((d) => d.added).map((d) => d.dice), ["1d6"]) && !popups().length, { bonus: typedFlag.bonus, dice: typedFlag.damage.dice });
  await open(plain, "Lightsaber", "damage");
  type("damage", "value", "4");
  const doubled = await card("damage", () => click(popup().querySelector('[data-action="critical"]')));
  await until(() => !popups().length);
  check("and so does one left when Critical is pressed", doubled.rolls[0].formula.includes("+ 4[Other]) * 2[Critical]") && doubled.getFlag("holocron", "damage").crit === true, { formula: doubled.rolls[0].formula });
  ui.notifications.warn = warn;

  // Convection: never used up, and off the card when its row is off.
  await cast(plain, "Convection", 20);
  await until(() => buff(plain, "Convection")?.active);
  await open(plain, "Unarmed");
  const fire = rows("damage").Convection;
  const on = await card("attack", submit);
  await until(() => !popups().length);
  await open(plain, "Unarmed");
  popup().querySelector('[data-section="damage"] [data-row^="dice:Convection"]').click();
  await until(() => rows("damage").Convection?.[1] === false);
  const off = await card("attack", submit);
  await until(() => !popups().length);
  const tags = (m) => m.getFlag("holocron", "attack").buffs ?? [];
  check("Convection has a switch; on, the card is tagged; off, it is not; the effect stays", fire?.[1] === true && same(tags(on), ["Convection"]) && same(tags(off), []) && buff(plain, "Convection").active, { fire, on: tags(on), off: tags(off) });

  // A denied Dexterity bonus: Mind Trick on its target alone, Technometry on anyone.
  const denials = () => [...popup().querySelectorAll(".denial")].map(text);
  const trick = await cast(plain, "Mind Trick", Math.max(foe.system.defenses.will.total, plain.system.skillTotals.useTheForce.total + 1));
  await press(trick, "deny");
  const denial = () => plain.effects.find((e) => e.getFlag("holocron", "denial") && e.active);
  await until(denial);
  await open(plain, "Lightsaber");
  const onFoe = denials();
  aim(other);
  await until(() => !denials().length);
  const onOther = denials();
  aim(foe);
  await until(() => denials().length);
  const back = denials();
  check("Mind Trick's line shows for its target only, and follows the target while the popup is open", same(onFoe, [`Mind Trick: ${NEXT}`]) && same(onOther, []) && same(back, onFoe), { onFoe, onOther, back });
  await popups()[0].close({ animate: false });
  const { name, flags } = denial().toObject();
  await denial().update({ name: name.replace("Mind Trick", "Technometry"), flags: { holocron: { denial: { ...flags.holocron.denial, name: "Technometry", anyAttack: true } } } });
  aim(other);
  await open(plain, "Lightsaber");
  const any = denials();
  force(20, 10);
  const jam = await card("attack", submit);
  await until(() => !popups().length && !denial());
  check("Technometry's shows whoever the target is, and that attack uses it", same(any, [`Technometry: ${NEXT}`]) && tags(jam).includes("Technometry") && !denial(), { any, tags: tags(jam) });
  aim(foe);
  await plain.sheet.close({ animate: false });

  // Out of combat, Improved Battle Strike without a full attack, then with one switched off.
  await strike(improved);
  const lone = await swing(improved);
  check("Improved Battle Strike with no full attack: the next attack uses it", lone.said?.[2] === `force, ${NEXT}` && hasIt(lone, base) && buff(improved).active === false, lone);
  await fullAttack(improved, true);
  const slow = await swing(improved);
  await strike(improved);
  const kept = await swing(improved), again = await swing(improved, "Lightsaber");
  const during = buff(improved).active;
  await fullAttack(improved, false);
  await until(() => buff(improved).active === false);
  const ended = await swing(improved);
  check("in a full attack both swings have the bonus and the dice; switching Full Attack off ends it",
    kept.said?.[2] === `force, ${FULL}` && kept.dice?.[2] === FULL && hasIt(kept, slow.bonus) && hasIt(again, slow.bonus) && during && hasNot(ended, base), { slow: slow.bonus, kept, again, during, ended });

  // In combat.
  const fight = async (...who) => {
    const combat = await Combat.create({ scene: scene.id, active: true, flags: FLAG });
    await combat.createEmbeddedDocuments("Combatant", who.map((a, i) => ({ tokenId: tokenOf(a).id, sceneId: scene.id, actorId: a.id, initiative: 20 - i })));
    await combat.startCombat();
    await until(() => combat.combatant?.actorId === who[0].id);
    await settle();
    return combat;
  };
  /** To the next turn of `who`. */
  const turnOf = async (combat, who) => { do { await combat.nextTurn(); await settle(); } while (combat.combatant?.actorId !== who.id); };

  const one = await fight(improved, foe);
  await strike(improved);
  await fullAttack(improved, true);
  const first = await swing(improved), second = await swing(improved, "Shotosaber");
  const seize = async () => { popup().querySelector('[data-switch="opportunity"]').click(); await until(() => Object.entries(rows("attack")).find(([k]) => k.startsWith("Battle Strike"))?.[1][2].endsWith(NEXT)); };
  await one.nextTurn();
  await until(() => !buff(improved)?.active);
  const penalty = improved.effects.some((e) => e.getFlag("holocron", "fullAttack") && e.active);
  const afterTurn = await swing(improved);
  check("in combat a full attack's second swing still has it; it ends with that turn, while Full Attack's penalty stays on",
    hasIt(first, slow.bonus) && second.tagged && second.rolled && penalty && hasNot(afterTurn, slow.bonus), { first, second, penalty, afterTurn });
  await turnOf(one, improved);
  await strike(improved);
  await fullAttack(improved, true);
  const seized = await swing(improved, "Lightsaber", seize);
  check("an Attack of Opportunity is no part of the full attack and uses it", seized.said?.[2] === `force, ${NEXT}` && seized.tagged && buff(improved).active === false, seized);
  await strike(improved);
  const castIn = one.round;
  await turnOf(one, improved);
  await fullAttack(improved, true);
  const late = [await swing(improved), await swing(improved)], lasts = buff(improved)?.active, usedIn = one.round;
  await one.nextTurn();
  await until(() => !buff(improved)?.active);
  check("cast in one round and used in a full attack of the next, both swings have it, and it ends with that turn",
    usedIn === castIn + 1 && late.every((s) => hasIt(s, slow.bonus)) && lasts === true && !buff(improved)?.active, { castIn, usedIn, late, lasts });
  await one.delete();
  await improved.sheet.close({ animate: false });

  const two = await fight(entranced, foe);
  await strike(entranced);
  const t1 = await swing(entranced);
  await turnOf(two, entranced);
  await until(() => buff(entranced).active);
  const t2 = await swing(entranced);
  check("Combat Trance in round 2: the attack row is back, locked, with no dice", hasIt(t1, base) && same(t2.said, ["+1", null, `force, ${NEXT}`]) && t2.dice === null && t2.bonus === base + 1 && buff(entranced).active === false, { t1, t2 });
  await two.delete();
  await entranced.sheet.close({ animate: false });

  // Both: one or the other, picked on the card.
  const three = await fight(both, foe);
  const says = (m) => [...live(m).querySelectorAll(".hint, [data-hc=\"switch-buff\"]")].map(text).filter((t) => /This use|instead/.test(t));
  const a = await strike(both);
  await until(() => says(a).length === 2);
  const start = says(a);
  await fullAttack(both, true);
  const a1 = await swing(both), a2 = await swing(both);
  await turnOf(three, both);
  await until(() => buff(both).active);
  const a3 = await swing(both);
  check("with both, it starts on Combat Trance: one swing of the full attack, then round 2's first",
    same(start, [`This use gets ${TRANCE}.`, `Use ${IMPROVED} instead`]) && hasIt(a1, slow.bonus) && hasNot(a2, slow.bonus) && a3.said && !a3.dice && a3.tagged, { start, a1, a2, a3 });

  const b = await strike(both);
  await until(() => says(b).length === 2);
  await press(b, "switch-buff");
  await until(() => says(b)[0] === `This use gets ${IMPROVED}.`);
  const switched = { says: says(b), effects: buffs(both).length, duration: [buff(both).duration.expiry, buff(both).duration.value], flag: buff(both).getFlag("holocron", "powerBuff") };
  await press(b, "switch-buff");
  await until(() => says(b)[0] === `This use gets ${TRANCE}.`);
  const undone = { says: says(b), effects: buffs(both).length, expiry: buff(both).duration.expiry, trance: buff(both).getFlag("holocron", "powerBuff").trance, improved: buff(both).getFlag("holocron", "powerBuff").improved ?? null };
  await press(b, "switch-buff");
  await until(() => says(b)[0] === `This use gets ${IMPROVED}.`);
  check("its card switches one effect to the other and back", switched.effects === 1 && same(switched.duration, ["turnEnd", 1]) && switched.flag.improved === true && !switched.flag.trance
    && undone.effects === 1 && undone.expiry === "combatEnd" && undone.trance === true && undone.improved === null, { switched, undone });
  await fullAttack(both, true);
  const b1 = await swing(both), b2 = await swing(both);
  const locked = same(says(b), []);
  await turnOf(three, both);
  const b3 = await swing(both);
  check("on Improved Battle Strike both swings have it, the choice is closed once used, and round 3 gives nothing back",
    hasIt(b1, slow.bonus) && hasIt(b2, slow.bonus) && locked && hasNot(b3, base), { b1, b2, locked, b3 });
  await three.delete();
  await both.sheet.close({ animate: false });
} catch (error) {
  check("the run reached its end", false, String(error?.stack ?? error));
} finally {
  CONFIG.Dice.randomUniform = realUniform;
  ui.notifications.warn = warn;
  for (const app of popups()) await app.close({ animate: false });
  if (before) await game.scenes.get(before)?.view();
}
return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
