/* global game, Actor, MessageChannel, __PACK_DOCS__, __ONCE__ */
// Speed on Play, in feet, through the sheet's own Worn and Installed buttons:
//   Medium 30; Battle Armor 25; Long Stride 40 with no armor or in Mesh Armor and 25 in Battle Armor; Juggernaut 30 there with Armor Proficiency.
//   Juggernaut also takes away the check penalty; Second Skin adds 1 to Reflex and Fortitude, Armor Mastery 1 to Reflex. None counts without the feat.
//   The Armor Mastery of the Knight's Armor tree, which a character may still hold, adds nothing.
//   A Small character 25. A droid: Magnetic Feet alone 30; Wheeled 40; Flying beside it, both named;
//   the same systems on a species that is no droid, 30.
//   A +10 speed bonus from an effect counts.
// Refuses any world but holocron-testing. Documents it creates carry flags.holocron.speedFixture.
// pack-docs: armor/battle-armor, droid-systems/wheeled, droid-systems/flying, droid-systems/magnetic-feet

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const DOCS = __PACK_DOCS__;
const results = [];
const once = __ONCE__;
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
const old = game.actors.filter((a) => a.getFlag("holocron", "speedFixture")).map((a) => a.id);
if (old.length) await Actor.deleteDocuments(old);
check("previous fixtures deleted", old.every((id) => !game.actors.get(id)), { deleted: old.length });

const embed = (path) => Object.fromEntries(Object.entries(DOCS[path]).filter(([key]) => key !== "_key"));
const talent = async (name) => {
  const pack = game.packs.get("holocron.talents");
  return (await pack.getDocument(pack.index.getName(name)._id)).toObject();
};
const actor = await Actor.create({
  name: "Speed Probe", type: "character", flags: { holocron: { speedFixture: true } },
  items: [{ name: "Probe Species", type: "species", system: { size: "medium" } }, ...Object.keys(DOCS).map(embed)],
});
const item = (name) => actor.items.getName(name);
const tick = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => resolve(); c.port2.postMessage(0); });
const until = async (test) => { for (const end = Date.now() + 5000; !test() && Date.now() < end;) await tick(); return test(); };
await actor.sheet.render({ force: true });
const strip = () => actor.sheet.element.querySelector("[data-speed]");
const text = () => strip()?.textContent.trim().replace(/\s+/g, " ") ?? null;
/** What the strip reads once it says `wanted`, or after five seconds what it says instead. */
const reads = async (wanted) => { await until(() => text() === wanted); return text(); };
const click = async (action, name) => {
  const changed = once("updateItem");
  actor.sheet.element.querySelector(`[data-action="${action}"][data-item-id="${item(name).id}"]`)?.click();
  await changed;
};

try {
  const bare = await reads("Speed 30 ft.");
  await click("toggleWorn", "Battle Armor");
  const armored = await reads("Speed 25 ft.");
  const tip = strip()?.querySelector("b")?.dataset.tooltipHtml ?? "";
  check("a Medium character moves 30 ft., 25 in Battle Armor, which the breakdown names", bare === "Speed 30 ft." && armored === "Speed 25 ft." && /Size/.test(tip) && /Battle Armor/.test(tip), { bare, armored, tip });

  await actor.createEmbeddedDocuments("Item", [await talent("Long Stride")]);
  const stride = [text(), /Long Stride/.test(strip()?.querySelector("b")?.dataset.tooltipHtml ?? "")];
  const numbers = () => [actor.system.speeds[0].breakdown.total, actor.system.skillTotals.stealth.total, actor.system.defenses.reflex.total, actor.system.defenses.fortitude.total, actor.system.defenses.will.total];
  const bareSkill = numbers();
  await actor.createEmbeddedDocuments("Item", [await talent("Juggernaut"), await talent("Second Skin"), await talent("Armor Mastery")]);
  const unproficient = numbers();
  const feats = game.packs.get("holocron.feats");
  await actor.createEmbeddedDocuments("Item", [(await feats.getDocument(feats.index.getName("Armor Proficiency")._id)).toObject()]);
  stride.push(await reads("Speed 30 ft."));
  const proficient = numbers();
  await item("Armor Mastery").update({ "system.tree": "Knight's Armor" });
  const otherMastery = numbers();
  await actor.deleteEmbeddedDocuments("Item", [item("Armor Mastery").id]);
  const noMastery = numbers();
  await actor.deleteEmbeddedDocuments("Item", [item("Second Skin").id]);
  const noSkin = numbers();
  await actor.deleteEmbeddedDocuments("Item", [item("Juggernaut").id]);
  const noJuggernaut = numbers();
  await actor.createEmbeddedDocuments("Item", [await talent("Juggernaut")]);
  await reads("Speed 30 ft.");
  // DEX 10: Battle Armor's 4 stands in for 0, its check penalty is 2.
  check("without Armor Proficiency, Juggernaut, Second Skin and Armor Mastery change nothing in Battle Armor", JSON.stringify(unproficient) === JSON.stringify(bareSkill), { bareSkill, unproficient });
  const [, stealth, reflex, fortitude, will] = bareSkill;
  check("with it, Juggernaut takes away the speed and check penalties, Second Skin adds 1 to Reflex and Fortitude, and Armor Mastery 1 to Reflex, in its own tree only",
    JSON.stringify([proficient, otherMastery, noMastery, noSkin, noJuggernaut]) === JSON.stringify([[30, stealth + 2, reflex + 6, fortitude + 1, will], [30, stealth + 2, reflex + 5, fortitude + 1, will], [30, stealth + 2, reflex + 5, fortitude + 1, will], [30, stealth + 2, reflex + 4, fortitude, will], [25, stealth, reflex + 4, fortitude, will]]),
    { bareSkill, proficient, otherMastery, noMastery, noSkin, noJuggernaut });
  await click("toggleWorn", "Battle Armor");
  stride.push(await reads("Speed 40 ft."));
  const meshPack = game.packs.get("holocron.armor");
  await actor.createEmbeddedDocuments("Item", [(await meshPack.getDocument(meshPack.index.getName("Mesh Armor")._id)).toObject()]);
  await until(() => actor.sheet.element.querySelector(`[data-action="toggleWorn"][data-item-id="${item("Mesh Armor").id}"]`));
  await click("toggleWorn", "Mesh Armor");
  stride.push(await reads("Speed 40 ft."), item("Mesh Armor").system.worn);
  await click("toggleWorn", "Mesh Armor");
  check("Long Stride gives nothing in Battle Armor (25, and 30 with Juggernaut and Armor Proficiency), and 40 with no armor and in Mesh Armor",
    JSON.stringify(stride) === JSON.stringify(["Speed 25 ft.", false, "Speed 30 ft.", "Speed 40 ft.", "Speed 40 ft.", true]), { stride });
  await actor.deleteEmbeddedDocuments("Item", [item("Long Stride").id, item("Juggernaut").id]);

  await actor.items.getName("Probe Species").update({ "system.size": "small" });
  const small = await reads("Speed 25 ft.");
  await actor.items.getName("Probe Species").update({ "system.size": "medium" });
  await reads("Speed 30 ft.");
  const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Speed Implant", system: { changes: [{ key: "speed", type: "bonus", value: 10, phase: "derived" }] } }]);
  const boosted = await reads("Speed 40 ft.");
  await effect.delete();
  await reads("Speed 30 ft.");
  check("a Small character moves 25 ft.; a +10 speed bonus on an effect makes Medium 40", small === "Speed 25 ft." && boosted === "Speed 40 ft.", { small, boosted });

  await item("Probe Species").update({ "system.droid": true });
  await until(() => actor.sheet.element.querySelector('[data-list="droidSystems"] [data-action="toggleInstalled"]'));
  await click("toggleInstalled", "Magnetic Feet");
  await until(() => item("Magnetic Feet").system.installed);
  await actor.sheet.render();
  const droid = [text()];
  await click("toggleInstalled", "Wheeled");
  droid.push(await reads("Speed 40 ft."));
  await click("toggleInstalled", "Flying");
  await until(() => /Flying/.test(text() ?? ""));
  droid.push(text());
  check("Magnetic Feet are not a way of moving; Wheeled is 40; with Flying as well both are named",
    droid[0] === "Speed 30 ft." && droid[1] === "Speed 40 ft." && /Wheeled 40 ft\./.test(droid[2]) && /Flying 60 ft\./.test(droid[2]), { droid });
  check("the strip fits the Play tab's width with two speeds", strip().getBoundingClientRect().right <= strip().closest(".tab").getBoundingClientRect().right, { right: strip().getBoundingClientRect().right });
  await item("Probe Species").update({ "system.droid": false });
  const organic = await reads("Speed 30 ft.");
  check("installed systems give no speed to a character who is no droid", organic === "Speed 30 ft.", { organic });
} finally {
  await actor.sheet.close();
  await actor.delete();
}
return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
