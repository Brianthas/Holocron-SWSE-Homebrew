/* global game, CONFIG, Actor, MessageChannel, __PACK_DOCS__, __ONCE__ */
// Flat-footed, through the switch on the sheet's Effects tab (src/effects/flat-footed.ts).
//   DEX 14 (+2), no levels: Reflex 10 + 2 = 12, and 10 flat-footed. Battle Armor's 4 stands in for DEX:
//   14, and 10. Lightsaber Defense's +1: 13, and 10. DEX 8 (-1): 9 either way, a penalty is kept.
//   Attacks of Opportunity 1, and 0; with Combat Reflexes 3 either way. Uncanny Dodge I keeps the +2.
// The Block and Deflect prompt is in cards.page.js. Refuses any world but holocron-testing. Documents it
// creates carry flags.holocron.flatFootedFixture.
// pack-docs: armor/battle-armor

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const DOCS = __PACK_DOCS__;
const results = [];
const once = __ONCE__;
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const old = game.actors.filter((a) => a.getFlag("holocron", "flatFootedFixture")).map((a) => a.id);
if (old.length) await Actor.deleteDocuments(old);
check("previous fixtures deleted", old.every((id) => !game.actors.get(id)), { deleted: old.length });

const embed = (path) => Object.fromEntries(Object.entries(DOCS[path]).filter(([key]) => key !== "_key"));
const fromPack = async (pack, name) => {
  const p = game.packs.get(`holocron.${pack}`);
  return (await p.getDocument(p.index.getName(name)._id)).toObject();
};
const actor = await Actor.create({
  name: "Flat-footed Probe", type: "character", flags: { holocron: { flatFootedFixture: true } },
  system: { abilities: { dex: { base: 14 } } },
  items: [{ name: "Probe Species", type: "species", system: { size: "medium" } }, { name: "Armor Proficiency", type: "feat", system: {} }, embed("armor/battle-armor"), await fromPack("weapons", "Lightsaber"), await fromPack("talents", "Lightsaber Defense")],
});
const tick = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => resolve(); c.port2.postMessage(0); });
const until = async (test) => { for (const end = Date.now() + 5000; !test() && Date.now() < end;) await tick(); return test(); };
await actor.sheet.render({ force: true });
const el = () => actor.sheet.element;
const button = () => el().querySelector('[data-effect="flat-footed"] [data-action="toggleFlatFooted"]');
const shown = () => Number(/\d+/.exec(el().querySelector('[data-defense="reflex"] .total')?.textContent ?? "")?.[0]);
const toggle = async () => {
  const was = button().getAttribute("aria-pressed");
  button().click();
  await until(() => button()?.getAttribute("aria-pressed") !== was);
};
/** Reflex as the sheet shows it, once it agrees with the character. */
const reflex = async () => { await until(() => shown() === actor.system.defenses.reflex.total); return shown(); };
/** Off, on, off again. */
const both = async () => {
  const seen = [await reflex()];
  await toggle(); seen.push(await reflex());
  await toggle(); seen.push(await reflex());
  return seen;
};

try {
  check("the status is on the token's menu", CONFIG.statusEffects.some((s) => s.id === "flatFooted" && s.name === "Flat-footed" && s.hud !== false));
  const plain = await both();
  await toggle();
  const on = {
    tip: el().querySelector('[data-defense="reflex"]').outerHTML.includes("Flat-footed"), stored: actor.effects.filter((e) => e.statuses.has("flatFooted")).length,
    timed: el().querySelector('[data-list="timed"]').textContent.includes("Flat-footed"), text: button().textContent.trim(), others: [actor.system.defenses.fortitude.total, actor.system.defenses.will.total],
  };
  await toggle();
  check("DEX +2: Reflex 12, 10 flat-footed, 12 again; the breakdown names it, Fortitude and Will keep 10, and it has one row",
    same(plain, [12, 10, 12]) && on.tip && on.stored === 1 && !on.timed && on.text === "On" && same(on.others, [10, 10]) && actor.effects.size === 0, { plain, on });

  const armor = actor.items.getName("Battle Armor");
  await armor.update({ "system.worn": true });
  const armored = await both();
  await armor.update({ "system.worn": false });
  await actor.update({ "system.abilities.dex.base": 8 });
  const clumsy = await both();
  await actor.update({ "system.abilities.dex.base": 14 });
  check("Battle Armor's 4 goes with it (14, 10); a DEX penalty stays (9, 9)", same(armored, [14, 10, 14]) && same(clumsy, [9, 9, 9]), { armored, clumsy });

  await actor.items.getName("Lightsaber").update({ "system.carry": "hands" });
  const posted = once("createChatMessage");
  el().querySelector(`[data-action="useItem"][data-item-id="${actor.items.getName("Lightsaber Defense").id}"]`).click();
  const card = await posted;
  await until(() => actor.system.defenses.reflex.total === 13);
  const saber = await both();
  await card.delete();
  await actor.deleteEmbeddedDocuments("ActiveEffect", actor.effects.map((e) => e.id));
  check("Lightsaber Defense's +1 goes with it: 13, 10, and 13 again", same(saber, [13, 10, 13]), { saber });

  const count = () => actor.system.opportunities.total;
  const counts = [count()];
  await toggle(); counts.push(count());
  await actor.createEmbeddedDocuments("Item", [await fromPack("feats", "Combat Reflexes")]);
  counts.push(count());
  await toggle(); counts.push(count());
  check("Attacks of Opportunity: 1, none flat-footed, 3 with Combat Reflexes, flat-footed or not", same(counts, [1, 0, 3, 3]), { counts });

  await actor.createEmbeddedDocuments("Item", [await fromPack("talents", "Uncanny Dodge I")]);
  const dodge = await both();
  check("Uncanny Dodge I keeps the +2", same(dodge, [12, 12, 12]), { dodge });
} finally {
  await actor.sheet.close();
  await actor.delete();
}
return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
