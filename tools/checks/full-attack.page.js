/* global game, foundry, Actor, Scene, Combat, MouseEvent, Event, MessageChannel, __ONCE__ */
// Full Attack on Play, on a character of converted compendium documents, evaluated inside the running
// client by tools/checks/run.ts. Everything is picked, switched and rolled with the sheet's own controls.
//
//   Duelist: Jedi 1, every ability 10, so each attack is +1.
//   Lightsaber and Shotosaber: -8; Dual Weapon Mastery I -3; Shoto Master -1; Double Attack another -5.
//
// Refuses any world but holocron-testing. Documents it creates carry flags.holocron.fullAttackFixture;
// the previous run's are listed and deleted by id before new ones are made.

(async () => {
/** Shift+click, which rolls a character's attack or damage without its popup (roll-popup.page.js has the popup). */
const rollNow = (el) => el?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true }));
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const once = __ONCE__;
const results = [];
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const FLAG = { holocron: { fullAttackFixture: true } };
const mine = (docs) => docs.filter((d) => d.getFlag("holocron", "fullAttackFixture")).map((d) => d.id);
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
const classId = foundry.utils.randomID();
const human = { name: "Human", type: "species", system: { size: "medium" } };
const jedi = { _id: classId, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30, weaponProficiencies: ["advancedMelee", "lightsabers", "pistols", "simple"] } };
const duelist = await Actor.create({
  name: "Full Attack Duelist", type: "character", flags: FLAG, system: { progression: [{ class: classId }] },
  items: [human, jedi, ...await Promise.all(["Lightsaber", "Shotosaber", "Lightsaber Staff", "Blaster Pistol"].map((n) => fromPack("weapons", n)))],
});
const other = await Actor.create({ name: "Full Attack Other", type: "character", flags: FLAG, system: { progression: [{ class: classId }] }, items: [human, jedi] });
check("the compendium's Shotosaber and Lightsaber Staff lower the penalty, the Lightsaber does not",
  duelist.items.getName("Shotosaber").system.reducesDual && duelist.items.getName("Lightsaber Staff").system.reducesDual && !duelist.items.getName("Lightsaber").system.reducesDual);

const tick = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => resolve(); c.port2.postMessage(0); });
const until = async (test) => { for (const end = Date.now() + 5000; !test() && Date.now() < end;) await tick(); return test(); };
const sheet = duelist.sheet;
await sheet.render({ force: true });
const row = () => sheet.element.querySelector('.list-row[data-pin-id="fullAttack"]');
const text = () => row().querySelector(".meta").textContent.trim();
const says = async (want) => { await until(() => text() === want); return text(); };
const button = () => row().querySelector('[data-action="toggleFullAttack"]');
const click = (el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const active = () => duelist.effects.filter((e) => e.getFlag("holocron", "fullAttack") && e.active);
const press = async (on) => { click(button()); await until(() => active().length === (on ? 1 : 0) && button().textContent.trim() === (on ? "End" : "Start")); };
const select = (which) => row().querySelector(`select[data-full-attack="${which}"]`);
const options = (which) => [...select(which)?.options ?? []].map((o) => (o.selected ? `[${o.text}]` : o.text));
const pick = async (which, label) => {
  const el = select(which);
  el.value = [...el.options].find((o) => o.text === label).value;
  const changed = once("updateActor");
  el.dispatchEvent(new Event("change", { bubbles: true }));
  await changed;
  await until(() => options(which).includes(`[${label}]`));
};
const idOf = (name) => (name === "Unarmed" ? "holocronUnarmed0" : duelist.items.getName(name).id);
const attackText = (name) => sheet.element.querySelector(`.list-row[data-item-id="${idOf(name)}"] .attack-text .meta b`).textContent;
const attacks = () => ["Lightsaber", "Shotosaber", "Blaster Pistol", "Unarmed"].map(attackText);
const shows = async (want) => { await until(() => same(attacks(), want)); return attacks(); };
const hold = (states) => duelist.updateEmbeddedDocuments("Item", Object.entries(states).map(([name, carry]) => ({ _id: duelist.items.getName(name).id, "system.carry": carry })));
const add = async (pack, name, system = {}) => { const doc = await fromPack(pack, name); Object.assign(doc.system, system); return duelist.createEmbeddedDocuments("Item", [doc]); };

const bare = { text: text(), first: options("first"), second: options("second"), disabled: button().disabled };
check("nothing in hands: Unarmed alone, one attack, and it cannot start", same(bare, { text: "One attack: it needs a second weapon in hands or Double Attack", first: ["[Unarmed]"], second: ["[None]"], disabled: true }), bare);

await hold({ "Lightsaber": "hands", "Shotosaber": "hands" });
const pair = { text: await says("2 attacks at -8"), first: options("first"), second: options("second"), extra: select("extra") !== null };
check("Lightsaber and Shotosaber in hands are picked by themselves: 2 attacks at -8, and no Extra attacks picker", same(pair,
  { text: "2 attacks at -8", first: ["[Lightsaber]", "Shotosaber", "Unarmed"], second: ["[Shotosaber]", "None"], extra: false }), pair);
await pick("first", "Unarmed");
const bareFist = [await says("One attack: it needs a second weapon in hands or Double Attack"), options("second")];
await pick("first", "Lightsaber");
await says("2 attacks at -8");
await add("equipment", "Power Gloves", { worn: true });
await until(() => options("second").includes("Unarmed"));
const gloved = options("second");
check("Unarmed goes with a weapon only in gloves: no second weapon beside a bare fist, and Unarmed offered beside the Lightsaber with Power Gloves worn",
  same(bareFist, ["One attack: it needs a second weapon in hands or Double Attack", ["[None]"]]) && same(gloved, ["[Shotosaber]", "Unarmed", "None"]), { bareFist, gloved });

await add("feats", "Dual Weapon Mastery I");
const mastery = await says("2 attacks at -3");
await press(true);
const during = await shows(["-2", "-2", "-2", "-2"]);
check("with Dual Weapon Mastery I it is -3; started, every attack goes from +1 to -2", mastery === "2 attacks at -3" && same(during, ["-2", "-2", "-2", "-2"]), { mastery, during });

const posted = once("createChatMessage");
rollNow(sheet.element.querySelector(`[data-action="attack"][data-item-id="${idOf("Shotosaber")}"]`));
const flag = (await posted).getFlag("holocron", "attack");
check("the Shotosaber's Attack button rolls at -2, with the full attack named in the roll", flag.bonus === -2 && flag.formula.includes("- 3[Full Attack]"), { bonus: flag.bonus, formula: flag.formula });

await hold({ "Shotosaber": "carried" });
const away = [await says("One attack: it needs a second weapon in hands or Double Attack"), active().length, await shows(["-2", "-2", "-2", "-2"]), button().disabled];
check("the Shotosaber put away mid-turn: the penalty stays, and the switch can still end it", same(away, ["One attack: it needs a second weapon in hands or Double Attack", 1, ["-2", "-2", "-2", "-2"], false]), away);
await press(false);
check("ended, the attacks are +1 again", same(await shows(["+1", "+1", "+1", "+1"]), ["+1", "+1", "+1", "+1"]), attacks());

await hold({ "Shotosaber": "hands" });
await says("2 attacks at -3");
await press(true);
await pick("second", "Unarmed");
const punched = [await says("2 attacks at -5"), await shows(["-4", "-4", "-4", "-4"])];
await pick("second", "None");
await until(() => active().length === 0);
const none = [text(), active().length, await shows(["+1", "+1", "+1", "+1"])];
check("picking Unarmed second while it is on makes it -5; picking None ends it", same(punched, ["2 attacks at -5", ["-4", "-4", "-4", "-4"]])
  && same(none, ["One attack: it needs a second weapon in hands or Double Attack", 0, ["+1", "+1", "+1", "+1"]]), { punched, none });
await pick("second", "Shotosaber");
await pick("first", "Shotosaber");
const swapped = [options("first"), options("second")];
check("the Shotosaber picked first as well: the Lightsaber becomes the second", same(swapped, [["Lightsaber", "[Shotosaber]", "Unarmed"], ["[Lightsaber]", "Unarmed", "None"]]), swapped);

await add("talents", "Shoto Master");
const master = await says("2 attacks at -1");
await add("talents", "Shoto Focus");
const focus = await shows(["+1", "+3", "+1", "+1"]);
await hold({ "Lightsaber": "carried" });
const alone = await shows(["+1", "+1", "+1", "+1"]);
await hold({ "Lightsaber": "hands" });
check("Shoto Master makes it -1; Shoto Focus adds 2 to the Shotosaber alone, while the Lightsaber is in hands", master === "2 attacks at -1" && same(focus, ["+1", "+3", "+1", "+1"]) && same(alone, ["+1", "+1", "+1", "+1"]), { master, focus, alone });

await add("feats", "Double Attack", { choice: "lightsabers" });
await until(() => select("extra"));
const offered = options("extra");
await pick("extra", "Double Attack");
const three = await says("3 attacks at -6");
await add("feats", "Triple Attack", { choice: "lightsabers" });
await until(() => options("extra").length === 3);
await pick("extra", "Double and Triple Attack");
const four = await says("4 attacks at -11");
const talent = "Multiattack Proficiency (Lightsabers)";
await add("talents", talent);
await add("talents", talent);
const lowered = await says("4 attacks at -7");
const tip = row().querySelector(".meta").dataset["tooltipHtml"];
check("Double Attack offers an extra attack: 3 at -6; with Triple Attack 4 at -11; Multiattack Proficiency twice, -7", same([offered, three, four, lowered], [["[None]", "Double Attack"], "3 attacks at -6", "4 attacks at -11", "4 attacks at -7"])
  && ["Dual Weapon Mastery I", "Shotosaber", "Shoto Master (Lightsaber)", "Double Attack", "Triple Attack", talent].every((t) => tip.includes(t)), { offered, three, four, lowered, tip });

await hold({ "Shotosaber": "carried", "Blaster Pistol": "hands" });
const mixed = await says("4 attacks at -15");
check("Lightsaber and Blaster Pistol: the Shotosaber's, Shoto Master's and Multiattack's reductions are gone", mixed === "4 attacks at -15", { mixed, first: options("first"), second: options("second") });

await pick("extra", "None");
await hold({ "Lightsaber": "carried", "Blaster Pistol": "carried", "Lightsaber Staff": "hands" });
const staff = [await says("2 attacks, no penalty"), select("second") === null, row().textContent.includes("Second weapon: its other end")];
check("a Lightsaber Staff is both weapons: 2 attacks at -3, and Multiattack Proficiency twice takes that to none", same(staff, ["2 attacks, no penalty", true, true]), staff);

await hold({ "Lightsaber Staff": "carried", "Lightsaber": "hands", "Shotosaber": "hands" });
click(row().querySelector('[data-action="togglePin"]'));
await until(() => sheet.element.querySelector('.pin-chip[data-pin-id="fullAttack"]'));
click(sheet.element.querySelector('.pin-chip[data-pin-id="fullAttack"]'));
await until(() => active().length === 1);
const pinned = active().length;
await until(() => button().textContent.trim() === "End");
await press(false);
check("pinned, its chip starts it", pinned === 1 && active().length === 0, { pinned });

// In combat, the duelist first of two. The two Multiattack talents go, so the penalty is not 0.
await duelist.deleteEmbeddedDocuments("Item", duelist.items.filter((i) => i.name === talent).map((i) => i.id));
await says("2 attacks at -1");
const scene = await Scene.create({ name: "Full Attack Scene", width: 800, height: 800, flags: FLAG });
const token = async (actor, x) => (await scene.createEmbeddedDocuments("Token", [{ ...(await actor.getTokenDocument({ x, y: 100 })).toObject(), actorLink: true }]))[0];
const duelistToken = await token(duelist, 100);
const otherToken = await token(other, 300);
const combat = await Combat.create({ scene: scene.id, active: true, flags: FLAG });
await combat.createEmbeddedDocuments("Combatant", [
  { tokenId: duelistToken.id, sceneId: scene.id, actorId: duelist.id, initiative: 20 },
  { tokenId: otherToken.id, sceneId: scene.id, actorId: other.id, initiative: 10 },
]);
const turn = async (go) => { const changed = once("combatTurnChange"); await go(); await changed; };
await turn(() => combat.startCombat());
await press(true);
const seen = [];
const look = async (want) => seen.push([combat.round, combat.combatant.name.replace("Full Attack ", ""), active().length, await shows(want)]);
await look(["+0", "+2", "+0", "+0"]);
await turn(() => combat.nextTurn());
await look(["+0", "+2", "+0", "+0"]);
await turn(() => combat.nextTurn());
await until(() => active().length === 0);
await look(["+1", "+3", "+1", "+1"]);
await until(() => button().textContent.trim() === "Start");
await press(true);
const again = duelist.effects.filter((e) => e.getFlag("holocron", "fullAttack")).length;
check("in combat it lasts through the other's turn, ends as the duelist's turn starts, and starts again as one effect", same(seen,
  [[1, "Duelist", 1, ["+0", "+2", "+0", "+0"]], [1, "Other", 1, ["+0", "+2", "+0", "+0"]], [2, "Duelist", 0, ["+1", "+3", "+1", "+1"]]]) && again === 1, { seen, again });
await combat.delete();
await scene.delete();
await sheet.close();
return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
