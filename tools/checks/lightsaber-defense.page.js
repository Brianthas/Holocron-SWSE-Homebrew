/* global game, ui, foundry, CONFIG, Actor, Scene, Combat, MouseEvent, MessageChannel, __ONCE__ */
// Lightsaber Defense, Makashi, Jar'Kai and Twin Strike's Jar'Kai line, on a character of converted
// compendium documents, evaluated inside the running client by tools/checks/run.ts. The talent is used
// with Play's Use button; Reflex is read off the sheet.
//
//   Guard: Jedi 1, DEX 10: Reflex 10 + level 1 = 11. Lightsaber Defense taken twice: +2, so 13.
//   Makashi, one Lightsaber in one hand: +4, 15. In two hands: 13.
//   A Shotosaber as well: 13. With Jar'Kai +4, 15; after Twin Strike +6, 17.
//
// Refuses any world but holocron-testing. Documents it creates carry flags.holocron.deflectionFixture;
// the previous run's are listed and deleted by id before new ones are made.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const realUniform = foundry.dice.MersenneTwister.random;
if (CONFIG.Dice.randomUniform !== realUniform) return JSON.stringify({ refused: "CONFIG.Dice.randomUniform is not core's; reload the client" });
const once = __ONCE__;
const results = [];
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
const FLAG = { holocron: { deflectionFixture: true } };
const mine = (docs) => docs.filter((d) => d.getFlag("holocron", "deflectionFixture")).map((d) => d.id);
const old = { actors: mine(game.actors), combats: mine(game.combats), scenes: mine(game.scenes) };
if (old.actors.length) await Actor.deleteDocuments(old.actors);
if (old.combats.length) await Combat.deleteDocuments(old.combats);
if (old.scenes.length) await Scene.deleteDocuments(old.scenes);
check("previous fixtures deleted", !old.actors.some((id) => game.actors.get(id)) && !old.scenes.some((id) => game.scenes.get(id)), old);

const fromPack = async (pack, name) => {
  const p = game.packs.get(`holocron.${pack}`);
  const id = p.index.find((e) => e.name === name)?._id;
  if (!id) throw new Error(`${name} is not in ${pack}`);
  return (await p.getDocument(id)).toObject();
};
const talent = (name) => fromPack("talents", name);
const defense = await talent("Lightsaber Defense");
const classId = foundry.utils.randomID();
const human = { name: "Human", type: "species", system: { size: "medium" } };
const jedi = { _id: classId, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30, weaponProficiencies: ["advancedMelee", "lightsabers", "pistols", "simple"] } };
const guard = await Actor.create({
  name: "Deflection Guard", type: "character", flags: FLAG, system: { progression: [{ class: classId }], skills: { useTheForce: { trained: true } } },
  items: [human, jedi, defense, await fromPack("weapons", "Lightsaber"), await fromPack("weapons", "Shotosaber"), await fromPack("weapons", "Lightsaber Staff"), await fromPack("force-powers", "Twin Strike")],
});
// The second time it is taken: embedded on its own, as the sheet adds one (sheets/add-item.ts), for an id of its own.
await guard.createEmbeddedDocuments("Item", [defense]);
check("Lightsaber Defense is on the character twice", guard.items.filter((i) => i.name === "Lightsaber Defense").length === 2);
const other = await Actor.create({ name: "Deflection Other", type: "character", flags: FLAG, system: { progression: [{ class: classId }] }, items: [human, jedi] });

const tick = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => resolve(); c.port2.postMessage(0); });
const until = async (test) => { for (const end = Date.now() + 5000; !test() && Date.now() < end;) await tick(); return test(); };
const sheet = guard.sheet;
await sheet.render({ force: true });
const reflexEl = () => sheet.element.querySelector('[data-defense="reflex"]');
// The sheet's own number, once it agrees with the character it is drawn from.
const reflex = async () => {
  const total = () => Number(/\d+/.exec(reflexEl()?.querySelector(".total")?.textContent ?? reflexEl()?.textContent ?? "")?.[0]);
  await until(() => total() === guard.system.defenses.reflex.total);
  return total();
};
const hold = async (states) => {
  await guard.updateEmbeddedDocuments("Item", Object.entries(states).map(([name, system]) => ({ _id: guard.items.getName(name).id, ...Object.fromEntries(Object.entries(system).map(([k, v]) => [`system.${k}`, v])) })));
};
const active = () => guard.effects.filter((e) => e.getFlag("holocron", "lightsaberDefense") && e.active);
const press = () => sheet.element.querySelector(`[data-list="usable"] [data-action="useItem"][data-item-id="${guard.items.getName("Lightsaber Defense").id}"]`)
  ?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const use = async () => { const posted = once("createChatMessage"); press(); await posted; await until(() => active().length === 1);
  // A click while the last Use is still being saved does nothing, as for a double click: one turn of the event loop lets it finish.
  await tick();
};

try {
  await hold({ "Lightsaber": { carry: "carried", grip: "one" }, "Shotosaber": { carry: "carried" }, "Lightsaber Staff": { carry: "carried" } });
  const base = await reflex();
  check("before use, Reflex is 11", base === 11, { base });

  // Nothing in hands: a notice, no effect, no card.
  const warnings = [];
  const warn = ui.notifications.warn;
  const cards = game.messages.size;
  ui.notifications.warn = (text) => { warnings.push(text); };
  press();
  await until(() => warnings.length > 0);
  ui.notifications.warn = warn;
  check("with no Lightsaber in hands, Use gives a notice and does nothing", warnings[0] === "Lightsaber Defense needs a Lightsaber in hands."
    && active().length === 0 && game.messages.size === cards && await reflex() === 11, { warnings, cards: game.messages.size - cards });

  await hold({ "Lightsaber": { carry: "hands" } });
  await use();
  const taken = await reflex();
  const tip = reflexEl()?.outerHTML ?? "";
  check("taken twice, one Lightsaber in hands: Use posts its card and Reflex is 13, a deflection bonus in the breakdown", taken === 13 && /Lightsaber Defense/.test(tip) && /deflection/.test(tip)
    && (game.messages.contents.at(-1).flavor ?? "").startsWith("Lightsaber Defense"), { taken, flavor: game.messages.contents.at(-1).flavor });
  await use();
  check("used again it is replaced, not added", active().length === 1 && await reflex() === 13, { active: active().length, reflex: await reflex() });

  await guard.createEmbeddedDocuments("Item", [await talent("Makashi")]);
  const makashi = [await reflex()];
  await hold({ "Lightsaber": { grip: "two" } });
  makashi.push(await reflex());
  await hold({ "Lightsaber": { grip: "one" }, "Shotosaber": { carry: "hands" } });
  makashi.push(await reflex());
  check("Makashi: 15 with the Lightsaber in one hand, 13 in two, 13 with a Shotosaber as well", JSON.stringify(makashi) === "[15,13,13]", { makashi });

  await guard.createEmbeddedDocuments("Item", [await talent("Jar'Kai")]);
  const jarKai = [await reflex()];
  await hold({ "Lightsaber": { carry: "carried" }, "Shotosaber": { carry: "carried" }, "Lightsaber Staff": { carry: "hands" } });
  jarKai.push(await reflex());
  await hold({ "Lightsaber Staff": { carry: "carried" } });
  jarKai.push(await reflex());
  check("Jar'Kai: 15 with two Lightsabers and 15 with the Lightsaber Staff; 11 with every Lightsaber put away", JSON.stringify(jarKai) === "[15,15,11]", { jarKai });

  // The staff takes both hands (rulings.md, Equipment): the carry button passes over In hands, each way round.
  const cycle = async (name) => {
    const item = guard.items.getName(name);
    const changed = once("updateItem");
    sheet.element.querySelector(`[data-action="cycleCarry"][data-item-id="${item.id}"]`)?.click();
    await changed;
    return item.system.carry;
  };
  await hold({ "Lightsaber": { carry: "carried" }, "Lightsaber Staff": { carry: "hands" } });
  const besideStaff = await cycle("Lightsaber");
  await hold({ "Lightsaber": { carry: "hands" }, "Lightsaber Staff": { carry: "carried" } });
  const staffBeside = await cycle("Lightsaber Staff");
  await hold({ "Lightsaber": { carry: "carried" }, "Lightsaber Staff": { carry: "carried" } });
  const staffAlone = await cycle("Lightsaber Staff");
  const pack = game.packs.get("holocron.weapons");
  const staffSheet = (await pack.getDocument(pack.index.getName("Lightsaber Staff")._id)).sheet;
  await staffSheet.render({ force: true });
  const says = staffSheet.element.textContent.includes("Two, as two one-handed weapons");
  await staffSheet.close();
  check("the Lightsaber Staff takes both hands: no Lightsaber goes In hands beside it, nor it beside one; alone it does, and its compendium window says so",
    JSON.stringify([besideStaff, staffBeside, staffAlone, says]) === JSON.stringify(["stowed", "stowed", "hands", true]), { besideStaff, staffBeside, staffAlone, says });
  await hold({ "Lightsaber Staff": { carry: "carried" } });
  await hold({ "Lightsaber": { carry: "hands" }, "Shotosaber": { carry: "hands" } });

  // In combat, the guard first of two. Twin Strike's check is forced: below DC 15, then at it.
  await guard.deleteEmbeddedDocuments("ActiveEffect", guard.effects.map((e) => e.id));
  const scene = await Scene.create({ name: "Deflection Scene", width: 800, height: 800, flags: FLAG });
  const token = async (actor, x) => (await scene.createEmbeddedDocuments("Token", [{ ...(await actor.getTokenDocument({ x, y: 100 })).toObject(), actorLink: true }]))[0];
  const guardToken = await token(guard, 100);
  const otherToken = await token(other, 300);
  const combat = await Combat.create({ scene: scene.id, active: true, flags: FLAG });
  await combat.createEmbeddedDocuments("Combatant", [
    { tokenId: guardToken.id, sceneId: scene.id, actorId: guard.id, initiative: 20 },
    { tokenId: otherToken.id, sceneId: scene.id, actorId: other.id, initiative: 10 },
  ]);
  const turn = async (go) => { const changed = once("combatTurnChange"); await go(); await changed; };
  await turn(() => combat.startCombat());
  await use();
  const utf = guard.system.skillTotals.useTheForce.total;
  const strike = async (total) => {
    await guard.items.getName("Twin Strike").update({ "system.ready": 1 });
    CONFIG.Dice.randomUniform = () => 1 - (total - utf - 0.5) / 20;
    const made = once("createChatMessage");
    sheet.element.querySelector(`[data-action="rollPower"][data-item-id="${guard.items.getName("Twin Strike").id}"]`)
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true }));
    const message = await made;
    CONFIG.Dice.randomUniform = realUniform;
    // Its copy is marked used after the card is made, and a click before that is dropped as a double click.
    await until(() => guard.items.getName("Twin Strike").system.ready === 0);
    return message.rolls[0]?.total;
  };
  const tripled = () => guard.effects.some((e) => e.getFlag("holocron", "powerBuff")?.name === "Twin Strike" && e.active);
  const missed = { check: await strike(14), tripled: tripled(), reflex: await reflex() };
  const landed = { check: await strike(15) };
  await until(tripled);
  Object.assign(landed, { tripled: tripled(), reflex: await reflex() });
  check("Twin Strike at 14 changes nothing (15); at 15 with Jar'Kai it triples the bonus (17)", JSON.stringify([missed, landed])
    === JSON.stringify([{ check: 14, tripled: false, reflex: 15 }, { check: 15, tripled: true, reflex: 17 }]), { missed, landed });

  // The bonus lasts to the start of the guard's next turn; Twin Strike's change, to the end of it.
  const seen = [];
  const look = async () => seen.push([combat.round, combat.combatant.name.replace("Deflection ", ""), active().length, tripled(), await reflex()]);
  await turn(() => combat.nextTurn());
  await tick(); await look();
  await turn(() => combat.nextTurn());
  await until(() => active().length === 0); await look();
  await use(); await look();
  await turn(() => combat.nextTurn());
  await until(() => !tripled()); await look();
  check("it lasts through the other's turn and ends as the guard's turn starts; used again it is still tripled until that turn ends, then doubled",
    JSON.stringify(seen) === JSON.stringify([[1, "Other", 1, true, 17], [2, "Guard", 0, true, 11], [2, "Guard", 1, true, 17], [2, "Other", 1, false, 15]]), { seen });

  // Dying ends it, and healing does not bring it back.
  await use();
  const full = guard.system.hp.value, dropped = [active().length];
  for (const value of [-1, full]) {
    await guard.update({ "system.hp.value": value });
    if (value < 0) await until(() => active().length === 0);
    dropped.push(active().length);
  }
  check("Lightsaber Defense goes when the character is Dying and is still off once healed", JSON.stringify(dropped) === "[1,0,0]" && await until(() => guard.system.defenses.reflex.total === base) && await reflex() === base,
    { dropped, reflex: await reflex(), base });
  await combat.delete();
  await scene.delete();
} finally {
  CONFIG.Dice.randomUniform = realUniform;
}
await sheet.close();
return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
