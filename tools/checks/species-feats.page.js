/* global game, document, Actor, DataTransfer, DragEvent, MessageChannel, fromUuid */
// What a species gives besides its size, with the species dropped on the character sheet from the Species
// compendium, as a player does.
//
//   Every probe: Jedi 1, all abilities 10, no +2 choice. A trained skill is +5, Skill Focus +5, half of
//   level 1 is 0. Hit points: Jedi level 1, 30.
//   Bothan: Gather Information 10 trained (5 + 5 Skill Focus), 0 untrained; Stealth 0 untrained.
//   Jawa (Small, DEX 12): Stealth trained by its size, 5 + 1 = 6, and Acrobatics 1.
//   Hutt (Large, DEX 8): Stealth -5 - 1 = -6, and Acrobatics -1.
//   Phindian: Knowledge (Technology) trained at 5, with no skill marked by hand; Knowledge (Tactics) 0.
//   Trandoshan on a character that picked Toughness: 30 + 5 + level 1 = 36, and 37 with the species' second
//   one, since the 5 counts once. Human in its place: the pick stays, 36.
//   Draethos: Weapon Proficiency (Advanced Melee). Tof: Rapid Shot or Rapid Strike, asked; Cancel adds nothing.
//   Arkanian Offshoot: Skill Focus in one of five skills, asked; 5 + 5 trained in it, 0 in it untrained.
//   Vultan: the same in one of the five Knowledge skills. Stereb: 5 trained in Mechanics, its Skill Focus listed as a condition.
//   Shard: Use Computer trained at 5, with no skill marked by hand. Kaminoan: Fortitude 2 over a Bothan's.
//   Trained skills allowed: Bothan 4 (Jedi), Mrlssi 5 with Scholarly Inclination, Shard 4. Krevaaki: Reflex and
//   Fortitude 1 over a Bothan's, from Carapace.
//   Yuuzhan Vong, Rakata and Ssi-Ruuk with Force Sensitivity: 2 Force Points a day (level 1 + the feat), and Use the
//   Force trained at 5 on the sheet.
//   Sorcerer of Rhand: Force Sensitivity and Force Training, both; Human takes the second away again.
//   Skakoan on a character whose level 1 pick was Armor Proficiency: one Armor Proficiency, its pick free.
//   Felucian then Human on a Jedi: Force Sensitivity stays, since it is the Jedi's starting feat.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const results = [];
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
const old = game.actors.filter((a) => a.getFlag("holocron", "speciesFeatFixture"));
if (old.length) await Actor.deleteDocuments(old.map((a) => a.id));

const tick = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
const until = async (test, what) => {
  for (const end = Date.now() + 10000; Date.now() < end;) { const v = test(); if (v) return v; await tick(); }
  throw new Error(`waited 10 seconds for ${what}`);
};
const uuidOf = (pack, name) => game.packs.get(`holocron.${pack}`).index.getName(name).uuid;
const copy = async (pack, name) => (await fromUuid(uuidOf(pack, name))).toObject();

const character = async (name, { skills = {}, feats = [] } = {}) => {
  const jedi = await copy("classes", "Jedi");
  const actor = await Actor.create({
    name, type: "character", flags: { holocron: { speciesFeatFixture: true } },
    system: { skills: Object.fromEntries(Object.entries(skills).map(([k, trained]) => [k, { trained }])) },
  });
  const [cls] = await actor.createEmbeddedDocuments("Item", [jedi]);
  await actor.update({ "system.progression": [{ class: cls.id, hitPoints: 0, increases: [] }] });
  if (feats.length) await actor.createEmbeddedDocuments("Item", feats);
  await actor.sheet.render({ force: true });
  return actor;
};
const speciesOf = (actor) => actor.items.filter((i) => i.type === "species").map((i) => i.name).join(", ");
const featsOf = (actor) => actor.items.filter((i) => i.type === "feat").map((i) => `${i.name}${i.system.choice ? ` (${i.system.choice})` : ""}`).sort();
const drop = (actor, name) => {
  const data = new DataTransfer();
  data.setData("text/plain", JSON.stringify({ type: "Item", uuid: uuidOf("species", name) }));
  actor.sheet.element.querySelector("section.tab.active").dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true }));
};
/** Drops a species and waits for its feat, `settled` naming what the last write leaves. */
const take = async (actor, name, settled = () => true) => {
  drop(actor, name);
  await until(() => speciesOf(actor) === name && settled(), `${name} on ${actor.name}`);
  await actor.sheet.render();
};
const skill = (actor, key) => actor.system.skillTotals[key].total;
const shown = (actor, key) => actor.sheet.element.querySelector(`.skill[data-skill="${key}"]`)?.textContent.replace(/\s+/g, " ").trim();

const bothan = await character("Species Feat Bothan", { skills: { gatherInformation: true } });
await take(bothan, "Bothan");
const plain = await character("Species Feat Bothan Untrained");
await take(plain, "Bothan");
check("Bothan: Gather Information 10 trained, shown on the sheet; 0 untrained", skill(bothan, "gatherInformation") === 10 && shown(bothan, "gatherInformation")?.includes("10") && skill(plain, "gatherInformation") === 0,
  { trained: shown(bothan, "gatherInformation"), untrained: shown(plain, "gatherInformation") });

const jawa = await character("Species Feat Jawa");
await take(jawa, "Jawa");
check("Jawa: a Small species is trained in Stealth, 6, and in nothing else, Acrobatics 1", skill(jawa, "stealth") === 6 && skill(jawa, "acrobatics") === 1 && skill(plain, "stealth") === 0,
  { jawa: shown(jawa, "stealth"), acrobatics: shown(jawa, "acrobatics"), bothan: shown(plain, "stealth") });
const hutt = await character("Species Feat Hutt");
await take(hutt, "Hutt");
check("Hutt: Large takes -5 on Stealth only, -6 with DEX 8, Acrobatics -1", skill(hutt, "stealth") === -6 && skill(hutt, "acrobatics") === -1, { stealth: shown(hutt, "stealth"), acrobatics: shown(hutt, "acrobatics") });

const phindian = await character("Species Feat Phindian");
await take(phindian, "Phindian");
check("Phindian: trained in Knowledge (Technology) with no skill marked", skill(phindian, "knowledgeTechnology") === 5 && skill(phindian, "knowledgeTactics") === 0 && phindian.system.trainedSkillsMarked === 0,
  { technology: skill(phindian, "knowledgeTechnology"), tactics: skill(phindian, "knowledgeTactics"), marked: phindian.system.trainedSkillsMarked });

const hp = (actor) => actor.system.hpMax.total;
const trandoshan = await character("Species Feat Trandoshan", { feats: [await copy("feats", "Toughness")] });
const picked = hp(trandoshan);
await take(trandoshan, "Trandoshan", () => featsOf(trandoshan).length === 2);
const both = { hp: hp(trandoshan), feats: featsOf(trandoshan) };
await take(trandoshan, "Human", () => featsOf(trandoshan).length === 1);
check("Trandoshan adds a second Toughness to a picked one, 36 to 37 hit points; Human takes the species' away and leaves the pick, 36",
  picked === 36 && both.hp === 37 && hp(trandoshan) === 36 && featsOf(trandoshan).join() === "Toughness", { picked, both, after: { hp: hp(trandoshan), feats: featsOf(trandoshan) } });

const draethos = await character("Species Feat Draethos");
await take(draethos, "Draethos", () => featsOf(draethos).length === 1);
check("Draethos: Weapon Proficiency for Advanced Melee, no dialog", featsOf(draethos).join() === "Weapon Proficiency (advancedMelee)", { feats: featsOf(draethos) });

const tof = await character("Species Feat Tof");
const dialog = () => document.querySelector('.holocron-choice select[name="choice"]')?.closest("dialog, .application");
drop(tof, "Tof");
const asked = await until(dialog, "Tof's dialog");
const offered = [...asked.querySelectorAll("option")].map((o) => o.textContent.trim());
asked.querySelector('button[data-action="cancel"]').click();
await until(() => !dialog(), "the dialog to close");
const cancelled = { species: speciesOf(tof), feats: featsOf(tof) };
drop(tof, "Tof");
const again = await until(dialog, "Tof's dialog again");
again.querySelector("select").value = "Rapid Strike";
again.querySelector('button[data-action="ok"]').click();
await until(() => featsOf(tof).length > 0 && !dialog(), "Tof's feat");
check("Tof: asks for Rapid Shot or Rapid Strike; Cancel adds nothing, and the one chosen is added alone", offered.join() === "Rapid Shot,Rapid Strike" && !cancelled.species && !cancelled.feats.length
  && speciesOf(tof) === "Tof" && featsOf(tof).join() === "Rapid Strike", { offered, cancelled, feats: featsOf(tof) });

const offshoot = await character("Species Feat Offshoot", { skills: { pilot: true } });
drop(offshoot, "Arkanian Offshoot");
const first = await until(dialog, "the Offshoot's dialog");
const five = [...first.querySelectorAll("option")].map((o) => o.textContent.trim());
first.querySelector('button[data-action="cancel"]').click();
await until(() => !dialog(), "the dialog to close");
const none = speciesOf(offshoot);
const pick = async (actor, name, species = "Arkanian Offshoot") => {
  drop(actor, species);
  const box = await until(dialog, `${species}'s dialog`);
  box.querySelector("select").value = name;
  box.querySelector('button[data-action="ok"]').click();
  await until(() => speciesOf(actor) === species && !dialog(), species);
  await actor.sheet.render();
};
await pick(offshoot, "Skill Focus (Pilot)");
const untrained = await character("Species Feat Offshoot Untrained");
await pick(untrained, "Skill Focus (Pilot)");
const ofFocus = (a) => a.items.find((i) => i.type === "species").effects.map((e) => e.name).filter((n) => n.startsWith("Skill Focus")).join();
check("Arkanian Offshoot asks for one of five skills; Cancel adds nothing; Pilot is 10 trained, 0 untrained, and Mechanics gets nothing",
  five.join() === "Endurance,Mechanics,Pilot,Survival,Treat Injury".split(",").map((s) => `Skill Focus (${s})`).join() && !none && ofFocus(offshoot) === "Skill Focus (Pilot)"
  && skill(offshoot, "pilot") === 10 && skill(untrained, "pilot") === 0 && skill(offshoot, "mechanics") === 0, { five, none, focus: ofFocus(offshoot), pilot: shown(offshoot, "pilot"), untrained: shown(untrained, "pilot"), mechanics: shown(offshoot, "mechanics") });

const vultan = await character("Species Feat Vultan", { skills: { knowledgeTactics: true } });
await pick(vultan, "Skill Focus (Knowledge (Tactics))", "Vultan");
check("Vultan asks for a Knowledge skill; Tactics is 10 trained and the other four get nothing", skill(vultan, "knowledgeTactics") === 10 && skill(vultan, "knowledgeSciences") === 0 && ofFocus(vultan) === "Skill Focus (Knowledge (Tactics))", { focus: ofFocus(vultan), tactics: shown(vultan, "knowledgeTactics") });

const stereb = await character("Species Feat Stereb", { skills: { mechanics: true } });
await take(stereb, "Stereb");
const shard = await character("Species Feat Shard");
await take(shard, "Shard");
const mrlssi = await character("Species Feat Mrlssi");
await take(mrlssi, "Mrlssi");
const krevaaki = await character("Species Feat Krevaaki");
await take(krevaaki, "Krevaaki");
const allowed = (actor) => actor.system.trainedSkillsAllowed.total;
const over = (key) => krevaaki.system.defenses[key].total - plain.system.defenses[key].total;
check("Trained skills allowed: Bothan 4, Mrlssi 5, Shard 4; Krevaaki: Reflex and Fortitude 1 more than a Bothan",
  allowed(plain) === 4 && allowed(mrlssi) === 5 && allowed(shard) === 4 && over("reflex") === 1 && over("fortitude") === 1,
  { bothan: allowed(plain), mrlssi: allowed(mrlssi), shard: allowed(shard), reflex: over("reflex"), fortitude: over("fortitude") });
const users = [];
for (const name of ["Yuuzhan Vong", "Rakata", "Ssi-Ruuk"]) {
  const actor = await character(`Species Feat Force ${name}`, { skills: { useTheForce: true }, feats: [await copy("feats", "Force Sensitivity")] });
  await take(actor, name);
  users.push({ name, points: actor.system.forcePointsPerDay.total, check: skill(actor, "useTheForce"), shown: shown(actor, "useTheForce"), feat: featsOf(actor).includes("Force Sensitivity"), problems: actor.system.problems });
}
check("Yuuzhan Vong, Rakata and Ssi-Ruuk with Force Sensitivity: 2 Force Points a day, Use the Force 5 on the sheet, no problem reported",
  users.every((f) => f.points === 2 && f.check === 5 && f.shown?.includes("5") && f.feat && !f.problems.some((p) => /force/i.test(p))), users);
const kaminoan = await character("Species Feat Kaminoan");
await take(kaminoan, "Kaminoan");
const fort = (a) => a.system.defenses.fortitude.total;
check("Stereb: Mechanics 5 trained, without its Skill Focus for stone; Shard: Use Computer trained, 5, with none marked; Kaminoan: Fortitude 2 more than a Bothan",
  skill(stereb, "mechanics") === 5 && skill(shard, "useComputer") === 5 && shard.system.trainedSkillsMarked === 0 && fort(kaminoan) - fort(plain) === 2,
  { stereb: shown(stereb, "mechanics"), shard: shown(shard, "useComputer"), kaminoan: fort(kaminoan), bothan: fort(plain) });

const rhand = await character("Species Feat Rhand");
await take(rhand, "Sorcerer of Rhand", () => featsOf(rhand).length === 2);
const gifts = featsOf(rhand);
await take(rhand, "Human", () => featsOf(rhand).length === 1);
check("Sorcerer of Rhand adds Force Sensitivity and Force Training, unasked; Human in its place leaves the Jedi's Force Sensitivity", gifts.join() === "Force Sensitivity,Force Training" && featsOf(rhand).join() === "Force Sensitivity", { gifts, after: featsOf(rhand) });

const armor = { ...(await copy("feats", "Armor Proficiency")), flags: { holocron: { slot: { level: 1, kind: "feat" } } } };
const skakoan = await character("Species Feat Skakoan", { feats: [armor] });
const slotOf = () => skakoan.items.find((i) => i.name === "Armor Proficiency")?.getFlag("holocron", "slot");
const before = slotOf();
await take(skakoan, "Skakoan", () => !slotOf());
check("Skakoan on a character that picked Armor Proficiency: still one, and its level 1 pick is free", before?.level === 1 && !slotOf() && featsOf(skakoan).join() === "Armor Proficiency", { before, after: slotOf() ?? null, feats: featsOf(skakoan) });

const felucian = await character("Species Feat Felucian");
await take(felucian, "Felucian", () => featsOf(felucian).length === 1);
const force = featsOf(felucian);
await take(felucian, "Human");
check("Felucian adds Force Sensitivity; it stays on a Jedi, whose starting feat it is, when Human replaces the species", force.join() === "Force Sensitivity" && featsOf(felucian).join() === "Force Sensitivity", { force, after: featsOf(felucian) });

// The closing animation never ends in a hidden tab.
for (const a of game.actors.filter((x) => x.getFlag("holocron", "speciesFeatFixture"))) await a.sheet.close({ animate: false });
return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
