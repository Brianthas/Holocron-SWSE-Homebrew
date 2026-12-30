/* global CONFIG, game, foundry, Actor, Combat, Event, MessageChannel, Scene */
// A Dying character's rolls (src/rules/dying.ts, src/dice/dying.ts), driven on the character sheet, an NPC's sheet
// and an unlinked token: the round count, advantage and disadvantage, Treat Injury at DC 15, and a natural 20.
// Dice are set for each roll and put back at the end.
//
// Refuses any world but holocron-testing. Its documents carry flags.holocron.dyingFixture.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const results = [];
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
const FLAG = { holocron: { dyingFixture: true } };
const mine = (docs) => docs.filter((d) => d.getFlag("holocron", "dyingFixture")).map((d) => d.id);
await Combat.deleteDocuments(mine(game.combats));
await Actor.deleteDocuments(mine(game.actors));
await Scene.deleteDocuments(mine(game.scenes));

const tick = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => resolve(); c.port2.postMessage(0); });
const until = async (test, ms = 5000) => { for (const end = Date.now() + ms; !test() && Date.now() < end;) await tick(); return Boolean(test()); };
const uniform = CONFIG.Dice.randomUniform;
// The faces the next dice show, in order; a d20 shows ceil((1 - r) * 20).
let faces = [];
CONFIG.Dice.randomUniform = () => (faces.length ? 1 - (faces.shift() - 0.5) / 20 : uniform());

try {
  const jediId = foundry.utils.randomID();
  const jedi = { _id: jediId, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30 } };
  const actor = await Actor.create({ name: "Dying Probe", type: "character", flags: FLAG, items: [jedi],
    system: { abilities: { con: { base: 10 } }, progression: [{ class: jediId }, { class: jediId, hitPoints: 6 }, { class: jediId, hitPoints: 6 }], hp: { value: 5 } } });
  await actor.sheet.render({ force: true });
  const root = () => actor.sheet.element;
  const card = () => root().querySelector('[data-resource="dying"]');
  const clean = (e) => e?.textContent.replace(/\s+/g, " ").trim() ?? "";
  const read = () => (card() ? {
    round: clean(card().querySelector('[data-part="round"]')), roll: clean(card().querySelector('[data-action="rollDying"]')),
    healed: card().querySelector('[data-part="healed"]').ariaPressed, damaged: card().querySelector('[data-part="damaged"]').ariaPressed, hint: clean(card().querySelector(".hint")), off: card().querySelector('[data-action="rollDying"]').disabled,
  } : null);
  // Typed into the sheet's own hit point box, as a player does.
  const hp = async (text, value) => {
    const box = root().querySelector(".hp-input");
    box.value = text;
    box.dispatchEvent(new Event("change", { bubbles: true }));
    await until(() => actor._source.system.hp.value === value && root().querySelector(".hp-input").value === String(value));
  };
  const said = async (press) => {
    const n = game.messages.size;
    press.click();
    await until(() => game.messages.size > n);
    const message = game.messages.contents.at(-1);
    await until(() => !message.getFlag("holocron", "dying")?.rounds || read()?.round);
    const shown = await message.renderHTML();
    return { formula: message.rolls[0].formula, total: message.rolls[0].total, line: [".out .word", ".out .sub"].map((q) => clean(shown.querySelector(q))).join(": "), die: clean(shown.querySelector("svg.d20 text")), tags: message.content.includes("Treat Injury DC 15") };
  };
  const press = (action) => card().querySelector(`[data-action="${action}"]`);

  const before = { card: read(), wind: Boolean(root().querySelector('[data-resource="secondWind"]')) };
  await hp("-9", -4);
  const fell = read();
  check("at 5 hit points there is no Dying card; -9 typed in the box puts it in Second Wind's place on round 1 of 3, rolling one d20 for the blow that dropped them",
    before.card === null && before.wind && !root().querySelector('[data-resource="secondWind"]') && JSON.stringify(fell) === JSON.stringify({ round: "Round 1 of 3", roll: "Roll d20", healed: "false", damaged: "false", hint: "A 20 is up with 1 hit point. Dead below -42.", off: false }), { before, fell });

  await hp("-2", -6);
  const hurt = read();
  faces = [20, 7];
  const low = await said(press("rollDying"));
  await until(() => read().round === "Round 2 of 3");
  check("damaged, they roll 2d20 and keep the lower: 20 and 7 is 7, still Dying on round 2, and the disadvantage is used up",
    hurt.damaged === "true" && hurt.roll === "Roll 2d20" && hurt.hint.startsWith("Rolls with disadvantage.") && low.formula === "2d20kl" && low.total === 7 && low.line === "Still Dying: Next: round 2 of 3" && low.die === "7" && read().damaged === "false" && actor.system.hp.value === -6, { hurt, low, after: read() });

  await hp("+1", -5);
  const helped = read();
  await hp("-1", -6);
  const both = read();
  check("healed but still below 0 they roll with advantage and the rounds start again; damaged as well, neither counts",
    helped.round === "Round 1 of 3" && helped.healed === "true" && helped.roll === "Roll 2d20" && helped.hint.startsWith("Rolls with advantage.") && both.healed === "true" && both.damaged === "true" && both.roll === "Roll d20", { helped, both });

  faces = [3, 11];
  const treated = await said(press("treatDying"));
  await until(() => read().roll === "Roll 2d20" && read().damaged === "false");
  const steady = read();
  faces = [4, 5];
  await said(press("rollDying"));
  await until(() => read().round === "Round 2 of 3");
  const kept = read();
  const click = async (part) => { const was = JSON.stringify(read()); card().querySelector(`[data-part="${part}"]`).click(); await until(() => JSON.stringify(read()) !== was, 2000); return read(); };
  const off = await click("healed"), on = await click("healed");
  await click("healed");
  faces = [6, 7];
  await said(press("treatDying"));
  await until(() => read().roll === "Roll 2d20");
  const struck = await click("damaged"), unstruck = await click("damaged");
  check("after Treat Injury, Healed clicks off and on again, and Damaged clicked on ends its advantage for good",
    off.healed === "false" && off.roll === "Roll d20" && on.healed === "true" && on.roll === "Roll 2d20" && struck.healed === "false" && struck.damaged === "true" && struck.hint.startsWith("Rolls with disadvantage.") && unstruck.healed === "false" && unstruck.roll === "Roll d20", { off, on, struck, unstruck });
  faces = [6, 7];
  await said(press("treatDying"));
  await until(() => read().roll === "Roll 2d20");
  await hp("-1", -7);
  const lost = read();
  check("Treat Injury DC 15 rolls at once with advantage and takes no round; the advantage lasts past the next roll and ends when damaged",
    treated.formula === "2d20kh" && treated.total === 11 && treated.tags && steady.round === "Round 1 of 3" && kept.roll === "Roll 2d20" && kept.healed === "true" && lost.healed === "false" && lost.damaged === "true", { treated, steady, kept, lost });

  // The switches correct what hit points did not show; the round's own starts again after the last.
  for (const part of ["damaged", "healed", "round", "round"]) await click(part);
  const set = read();
  faces = [2, 2];
  const last = await said(press("rollDying"));
  await until(() => read().round === "Out of rounds");
  const over = read();
  card().querySelector('[data-part="round"]').click();
  await until(() => read().round === "Round 1 of 3");
  check("clicked: Damaged off, Healed on, round 3; a failed roll on the last round says they die and stops the rolls, and changes no hit points; a click starts the rounds again",
    set.damaged === "false" && set.healed === "true" && set.round === "Round 3 of 3" && last.line === "Dies: Not healed in 3 rounds" && over.off && over.hint === "Not healed in time: the character dies." && actor.system.hp.value === -7 && !read().off, { set, last, over });

  faces = [20];
  const rose = await said(press("rollDying"));
  await until(() => !card());
  check("a natural 20 is up with 1 hit point, the card is gone and Second Wind is back", rose.total === 20 && rose.line === "No longer Dying: Up with 1 hit point" && actor._source.system.hp.value === 1 && !card()
    && Boolean(root().querySelector('[data-resource="secondWind"]')) && actor._source.system.dying.rounds === 0 && !actor._source.system.dying.healed, { rose, hp: actor._source.system.hp.value, stored: actor._source.system.dying });

  // Rolled at the table: the face is asked for.
  await actor.update({ "system.settings.rollAtTable": true });
  await hp("-3", -2);
  const count = game.messages.size;
  press("rollDying").click();
  const dialog = () => [...foundry.applications.instances.values()].find((a) => a.title === "Dying: rolled at the table");
  await until(() => dialog()?.element?.querySelector('[name="face"]'));
  const asked = { total: Boolean(dialog().element.querySelector('[name="total"]')) };
  dialog().element.querySelector('[name="face"]').value = "13";
  dialog().element.querySelector('[data-action="enter"]').click();
  await until(() => game.messages.size > count && read()?.round === "Round 2 of 3");
  check("with dice rolled at the table it asks for the face alone, and a 13 is a round passed", !asked.total && game.messages.contents.at(-1).rolls[0].total === 13 && read().round === "Round 2 of 3", { asked, total: game.messages.contents.at(-1).rolls[0].total, now: read() });
  await actor.update({ "system.settings.rollAtTable": false });

  // Healed above 0 and dropped again, in a combat: advantage until the end of the turn they stood through.
  const scene = await Scene.create({ name: "Dying Range", width: 1200, height: 1200, flags: FLAG });
  const [token] = await scene.createEmbeddedDocuments("Token", [(await actor.getTokenDocument({ x: 300, y: 300 })).toObject()]);
  const combat = await Combat.create({ scene: scene.id, flags: FLAG });
  await combat.createEmbeddedDocuments("Combatant", [{ tokenId: token.id, sceneId: scene.id, actorId: actor.id, initiative: 20 }]);
  await combat.createEmbeddedDocuments("Combatant", [{ name: "Someone else", initiative: 10 }]);
  await combat.activate();
  await combat.startCombat();
  await hp("+6", 4);
  await hp("-6", -2);
  const again = read();
  await hp("+6", 4);
  await combat.nextTurn();
  await until(() => !actor._source.system.dying.healed);
  await hp("-6", -2);
  const later = read();
  check("in combat, healed above 0 and dropped again before their turn ends is still healed; after a turn on their feet it is not", again?.healed === "true" && again.roll === "Roll 2d20" && later?.healed === "false" && later.roll === "Roll d20", { again, later });
  await actor.sheet.close({ animate: false });

  // An NPC with class levels, on an unlinked token of its own.
  const boss = await Actor.create({ name: "Dying Boss", type: "npc", flags: FLAG, items: [jedi], system: { npc: { kind: "heroic" }, progression: [{ class: jediId }, { class: jediId, hitPoints: 6 }], hp: { value: 10 } } });
  const [stand] = await scene.createEmbeddedDocuments("Token", [(await boss.getTokenDocument({ x: 600, y: 600, actorLink: false })).toObject()]);
  // A power bonus as dice/buffs.ts writes it, on the token's own actor.
  await stand.actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Dark Rage +4", flags: { holocron: { powerBuff: { message: "", name: "Dark Rage" } } }, system: { changes: [{ key: "attack.melee", type: "bonus", value: 4, phase: "derived", bonusType: "rage" }] } }]);
  const rage = () => stand.actor.effects.getName("Dark Rage +4")?.active;
  const raging = rage();
  await stand.actor.update({ "system.hp.value": -3 });
  await until(() => rage() === false);
  const calm = rage();
  await stand.actor.update({ "system.hp.value": -5 });
  await stand.actor.sheet.render({ force: true });
  const theirs = () => stand.actor.sheet.element?.querySelector('[data-resource="dying"]');
  await until(theirs);
  const npc = { round: clean(theirs()?.querySelector('[data-part="round"]')), damaged: theirs()?.querySelector('[data-part="damaged"]').ariaPressed, base: boss._source.system.dying };
  faces = [20, 20];
  theirs()?.querySelector('[data-action="rollDying"]').click();
  await until(() => stand.actor.system.hp.value === 1);
  check("an NPC's token with class levels has the card on its own sheet, damaged from its own hit points; two 20s put it at 1 and leave the NPC in the sidebar alone",
    npc.round === "Round 1 of 2" && npc.damaged === "true" && npc.base.damaged === false && stand.actor.system.hp.value === 1 && boss.system.hp.value === 10, { npc, hp: stand.actor.system.hp.value, base: boss.system.hp.value });
  await stand.actor.sheet.close({ animate: false });
  check("the token's own power bonus goes when it is Dying", raging === true && calm === false, { raging, calm });
  await stand.actor.update({ "system.hp.value": 5 });
  await stand.actor.effects.getName("Dark Rage +4").update({ disabled: false });
  await stand.actor.update({ "system.hp.value": 0 });
  const staggered = rage();
  await stand.actor.update({ "system.knockedOut": true });
  await until(() => rage() === false);
  check("it stays at 0 hit points and goes when knocked out", staggered === true && rage() === false, { staggered, out: rage() });

  // "Dying is not Dead (yet), at least for Characters with Heroic Classes": an NPC without one is dead below 0.
  const status = (a) => a.effects.contents.filter((e) => e.getFlag("holocron", "hpState")).map((e) => [...e.statuses].join()).join();
  const kinds = {};
  for (const kind of ["nonheroic", "beast", "droid"]) {
    const one = await Actor.create({ name: `Dying ${kind}`, type: "npc", flags: FLAG, system: { npc: { kind, level: 3 }, hp: { value: 5 } } }), seen = [];
    for (const [value, want] of [[0, "staggered"], [-1, "dead"], [-60, "dead"], [4, ""]]) {
      await one.update({ "system.hp.value": value });
      await until(() => status(one) === want);
      seen.push([one.system.hpState, status(one)].join("/"));
    }
    kinds[kind] = seen.join(" ");
  }
  check("a nonheroic NPC, a beast and a droid are Staggered at 0, Dead at -1 with Dead on the token, and healthy once healed",
    Object.values(kinds).every((k) => k === "staggered/staggered dead/dead dead/dead healthy/"), kinds);
  const turned = await Actor.create({ name: "Dying Turncoat", type: "npc", flags: FLAG, items: [jedi], system: { npc: { kind: "heroic" }, progression: [{ class: jediId }], hp: { value: -3 } } });
  await until(() => status(turned) === "dying");
  const heroic = status(turned);
  await turned.update({ "system.npc": { kind: "nonheroic", level: 1 } });
  await until(() => status(turned) === "dead");
  check("with class levels the same NPC is Dying at -3, and Dead when it is built as nonheroic", heroic === "dying" && status(turned) === "dead", { heroic, now: status(turned) });

  const thug = await Actor.create({ name: "Dying Thug", type: "npc", flags: FLAG, system: { npc: { kind: "nonheroic", level: 3 }, hp: { value: -1 } } });
  await thug.sheet.render({ force: true });
  await until(() => thug.sheet.element?.querySelector('[data-action="rollSkill"]'));
  check("a nonheroic NPC below 0 reads Dead on its sheet and has no card", clean(thug.sheet.element.querySelector(".hp .state")) === "Dead" && !thug.sheet.element.querySelector('[data-resource="dying"]'), { state: thug.system.hpState, shown: clean(thug.sheet.element.querySelector(".hp .state")) });
  await thug.sheet.close({ animate: false });
} catch (error) {
  check("the run finished", false, String(error.stack ?? error));
} finally {
  CONFIG.Dice.randomUniform = uniform;
  await Combat.deleteDocuments(mine(game.combats));
  await Scene.deleteDocuments(mine(game.scenes));
}
return JSON.stringify({ world: game.world.id, build: CONFIG.HOLOCRON.buildId, results });
})()
