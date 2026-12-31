/* global game, ui, Actor, Combat, foundry, MouseEvent, CONFIG, setTimeout, document */
// What class features and Exceptional Skill add, from the compendium's own classes: Trusty Sidearm, the Elite
// Trooper's Damage Reduction, Familiar Foe, Hunter's Target, and the die Exceptional Skill rolls. The dice are forced
// through CONFIG.Dice.randomUniform (a value u is the face ceil((1 - u) * faces)) and put back.
//
//   Fixture: Soldier 7, Gunslinger 4, Elite Trooper 5, Bounty Hunter 3. Half levels: 2, 2, 1. DEX 10.
//
// Refuses any world but holocron-testing. Its documents carry flags.holocron.featuresFixture and are deleted at the end.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const results = [];
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
const FLAG = { holocron: { featuresFixture: true } };
const mine = (docs) => docs.filter((d) => d.getFlag("holocron", "featuresFixture")).map((d) => d.id);
const cleanUp = async () => { await Combat.deleteDocuments(mine(game.combats)); await Actor.deleteDocuments(mine(game.actors)); };
await cleanUp();
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (test, ms = 6000) => {
  for (const end = Date.now() + ms; !test() && Date.now() < end; await pause(30));
  return test();
};
const pack = async (name, what) => (await game.packs.get(`holocron.${name}`).getDocuments()).find((d) => what === d.name || what === `${d.system.tree}/${d.name}`).toObject();
const real = foundry.dice.MersenneTwister.random;
if (CONFIG.Dice.randomUniform !== real) return JSON.stringify({ refused: "CONFIG.Dice.randomUniform is not core's; reload the client" });
const forced = [];
const face = (...faces) => forced.push(...faces.map((f) => 1 - (f - 0.5) / 20));
CONFIG.Dice.randomUniform = () => (forced.length ? forced.shift() : real());

try {
  const names = ["Soldier", "Gunslinger", "Elite Trooper", "Bounty Hunter"], classes = await Promise.all(names.map((n) => pack("classes", n)));
  const id = Object.fromEntries(classes.map((c) => [c.name, c._id]));
  const levels = { Soldier: 7, Gunslinger: 4, "Elite Trooper": 5, "Bounty Hunter": 3 };
  const exceptional = { ...await pack("talents", "Superior Skills/Exceptional Skill") };
  const actor = await Actor.create({
    name: "Features Probe", type: "character", flags: FLAG,
    system: {
      progression: names.flatMap((n) => Array(levels[n]).fill({ class: id[n], hitPoints: 5 })), hp: { value: 50 }, forcePoints: { value: 2 },
      abilities: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((k) => [k, { base: 10 }])),
      skills: { stealth: { trained: true }, initiative: { trained: true }, useTheForce: { trained: true } },
    },
    items: [...classes, await pack("species", "Human"), await pack("weapons", "Blaster Pistol"), await pack("weapons", "Lightsaber"), await pack("talents", "Bounty Hunter/Hunter's Target")],
  }, { keepEmbeddedIds: true });
  const s = () => actor.system;
  const item = (name) => actor.items.getName(name);
  const damage = (name) => s().damageFor(item(name).system).flat;
  const named = (list, label) => list.filter((m) => m.label === label).map((m) => [m.value, m.condition ?? ""].join("|"));

  // The three classes and the talent.
  const rifle = (await actor.createEmbeddedDocuments("Item", [await pack("weapons", "Blaster Rifle")]))[0];
  const got = { pistol: named(damage("Blaster Pistol").applied, "Trusty Sidearm"), rifle: named(s().damageFor(rifle.system).flat.applied, "Trusty Sidearm"), saber: named(damage("Lightsaber").applied, "Trusty Sidearm") };
  check("Trusty Sidearm at Gunslinger 4 is +2 damage with a pistol and with a rifle, and nothing with a Lightsaber", got.pistol.join() === "2|" && got.rifle.join() === "2|" && !got.saber.length, got);
  const foe = { attack: named(s().modifiers["attack.all"] ?? [], "Familiar Foe"), reflex: named(s().defenses.reflex.situational, "Familiar Foe"), damage: named(damage("Blaster Pistol").situational, "Hunter's Target") };
  check("Familiar Foe at Bounty Hunter 3 is +1 attack and Reflex, and Hunter's Target +3 damage, all off until they apply", foe.attack.join() === "1|against a foe you observed" && foe.reflex.join() === "1|against a foe you observed" && foe.damage.join() === "3|against your Hunter's Target", foe);

  const sheet = actor.sheet;
  await sheet.render({ force: true });
  const q = (selector) => sheet.element.querySelector(selector);
  const row = () => q('[data-defense="dr"] .total');
  const bare = { total: row()?.textContent, tip: row()?.dataset.tooltip };
  await actor.createEmbeddedDocuments("Item", [{ name: "Armor Proficiency", type: "feat", system: {} }, { name: "Probe Plate", type: "armor", system: { reflex: { ability: "", flat: 4 }, damageReduction: 5, drBypass: "lightsabers", worn: true } }]);
  await until(() => row()?.textContent === "5");
  const armored = { total: row()?.textContent, tip: row()?.dataset.tooltip };
  check("Damage Reduction 2 at Elite Trooper 5 is on the sheet; in armor with 5 the row says 5, not 7, and its hover lists both", bare.total === "2" && bare.tip === "Elite Trooper Damage Reduction 2, not against Lightsabers"
    && armored.total === "5" && armored.tip === "Probe Plate 5, not against Lightsabers; Elite Trooper Damage Reduction 2, not against Lightsabers. The one that helps most counts.", { bare, armored });

  // Exceptional Skill.
  await actor.createEmbeddedDocuments("Item", [foundry.utils.mergeObject(exceptional, { system: { choice: "stealth" } })]);
  await sheet.render({ force: true });
  const mod = (k) => s().skillTotals[k].total;
  const roll = async (skill, ...faces) => {
    face(...faces);
    const from = game.messages.contents.length;
    (q(`.hc-sidebar [data-action="rollSkill"][data-skill="${skill}"]`) ?? q(`[data-action="rollSkill"][data-skill="${skill}"]`)).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true }));
    await until(() => game.messages.contents.length > from);
    return game.messages.contents.at(-1);
  };
  const seen = {};
  for (const f of [1, 2, 7, 8, 20]) seen[f] = (await roll("stealth", f)).rolls[0].total - mod("stealth");
  check("Stealth with Exceptional Skill: a 2 or a 7 counts as 8, a 1 as 1, an 8 as 8 and a 20 as 20", JSON.stringify(seen) === JSON.stringify({ 1: 1, 2: 8, 7: 8, 8: 8, 20: 20 }), seen);
  const other = await roll("perception", 3);
  check("another skill's 3 stays 3", other.rolls[0].total - mod("perception") === 3, { total: other.rolls[0].total, mod: mod("perception") });

  const card = await roll("stealth", 3);
  const shown = () => document.querySelector(`.chat-message[data-message-id="${card.id}"]`);
  await until(() => shown()?.querySelector(".hc-live, .res"));
  shown().querySelector(".res")?.click();
  await pause(100);
  const text = shown().textContent.replace(/\s+/g, " ");
  check("its card shows the total with 8, and says what the die counts as", text.includes("counts as 8") && text.includes(String(8 + mod("stealth"))), { text: text.slice(0, 300) });

  // Rerolled with a Force Point from its card's right-click.
  const reroll = () => [...document.querySelectorAll("#context-menu .context-item")].find((li) => li.textContent.includes("take a new roll"));
  // The card in the log: a new card is also shown beside it, where the menu is not.
  for (let i = 0; i < 4 && !reroll(); i++) {
    ui.chat.element.querySelector(`.message[data-message-id="${card.id}"]`)?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }));
    await until(reroll, 1500);
  }
  face(6);
  const points = s().forcePoints.value;
  reroll()?.click();
  await until(() => s().forcePoints.value === points - 1 && card.rolls[0].dice[0].results.some((r) => r.result === 6));
  check("a reroll with a Force Point counts its 6 as 8 too", card.rolls[0].total === 8 + mod("stealth") && card.rolls[0].dice[0].results.some((r) => r.result === 6), { total: card.rolls[0].total, faces: card.rolls[0].dice[0].results, points: s().forcePoints.value });
  await actor.update({ "system.forcePoints.value": 2 });

  // With a Force Point the higher die is kept, then counted.
  face(3, 5);
  const from = game.messages.contents.length;
  q('.skill [data-action="rollSkill"][data-skill="stealth"]').click();
  const dialog = () => [...foundry.applications.instances.values()].find((a) => a instanceof foundry.applications.api.DialogV2)?.element;
  await until(dialog);
  dialog().querySelector('input[name="mode"][value="advantage"]').checked = true;
  dialog().querySelector('[data-action="roll"]').click();
  await until(() => game.messages.contents.length > from);
  const two = game.messages.contents.at(-1).rolls[0];
  check("with a Force Point, 3 and 5 on 2d20 count as 8, once", two.total === 8 + mod("stealth") && two.dice[0].results.length === 2, { total: two.total, formula: two.formula, mod: mod("stealth") });

  // Its die in the combat tracker, and dice rolled at the table.
  await actor.items.getName("Exceptional Skill").update({ "system.choice": "initiative" });
  const combat = await Combat.create({ flags: FLAG });
  const [combatant] = await combat.createEmbeddedDocuments("Combatant", [{ actorId: actor.id }]);
  face(4);
  await combat.rollInitiative([combatant.id]);
  const tracked = combat.combatants.get(combatant.id).initiative;
  await actor.items.getName("Exceptional Skill").update({ "system.choice": "stealth" });
  face(4);
  await combat.rollInitiative([combatant.id]);
  const plain = combat.combatants.get(combatant.id).initiative;
  check("the combat tracker's roll uses it for Initiative: a 4 counts as 8, and as 4 once the talent is for Stealth", tracked === 8 + mod("initiative") && plain === 4 + mod("initiative"), { tracked, plain, mod: mod("initiative") });

  await actor.update({ "system.settings.rollAtTable": true });
  await sheet.render({ force: true });
  const enter = async (n) => {
    await until(() => !dialog());
    const start = game.messages.contents.length;
    q('.hc-sidebar [data-action="rollSkill"][data-skill="stealth"], .skill [data-action="rollSkill"][data-skill="stealth"]').dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true }));
    await until(() => dialog()?.querySelector('input[name="face"]'));
    dialog().querySelector('input[name="face"]').value = String(n);
    dialog().querySelector('[data-action="enter"]').click();
    await until(() => game.messages.contents.length > start);
    return game.messages.contents.at(-1).rolls[0].total - mod("stealth");
  };
  const entered = [await enter(5), await enter(1), await enter(15)];
  check("a face entered at the table counts the same: 5 as 8, 1 as 1, 15 as 15", entered.join() === "8,1,15", { entered });
  await actor.update({ "system.settings.rollAtTable": false });

  // A skill standing in for another brings its talent along.
  await actor.items.getName("Exceptional Skill").update({ "system.choice": "useTheForce" });
  await actor.createEmbeddedDocuments("Item", [await pack("talents", "Sense/Force Stealth").catch(() => null) ?? await pack("talents", "Force Stealth")]);
  await actor.update({ "system.abilities.wis.base": 18 });
  await sheet.render({ force: true });
  const swapped = (await roll("stealth", 3)).rolls[0];
  check("Force Stealth rolls Stealth with Use the Force, and so with its Exceptional Skill", s().skillTotals.stealth.standsIn === "useTheForce" && swapped.total === 8 + mod("stealth") && swapped.dice[0].results[0].result === 3, { stands: s().skillTotals.stealth.standsIn, total: swapped.total, force: mod("useTheForce"), formula: swapped.formula, faces: swapped.dice[0].results });
  await sheet.close({ animate: false });
  check("every forced die was used", !forced.length, { left: forced.length });
} catch (error) {
  check("the check ran to its end", false, { error: String(error?.stack ?? error).slice(0, 700) });
} finally {
  CONFIG.Dice.randomUniform = real;
  await cleanUp();
}
return JSON.stringify({ world: game.world.id, build: CONFIG.HOLOCRON?.buildId, results });
})();
