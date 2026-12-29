/* global game, canvas, foundry, fetch, CONFIG, Actor, Scene, MessageChannel,__PACK_DOCS__, __ONCE__ */
// The conditions (src/config/conditions.ts, src/rules/conditions.ts), through the token's status menu and the
// switches on the sheet's Effects tab. What they do to an attack's targets is in cards.page.js.
// Flat-footed:
//   DEX 14 (+2), no levels: Reflex 10 + 2 = 12, and 10 flat-footed. Battle Armor's 4 stands in for DEX:
//   14, and 10. Lightsaber Defense's +1: 13, and 10. DEX 8 (-1): 9 either way, a penalty is kept.
//   Attacks of Opportunity 1, and 0; with Combat Reflexes 3 either way. Uncanny Dodge I keeps the +2.
// The rest, DEX 14, WIS 14, medium: Helpless Reflex 10 - 5 = 5; Unconscious that and Will 5; Pinned and
//   Immobilized Reflex 10; Defensive Stance 17. Prone takes 5 off melee attacks, Grabbed 2 off a rifle and
//   nothing off a lightsaber (Light) or unarmed. Refuses any world but holocron-testing. Documents it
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
  system: { abilities: { dex: { base: 14 }, wis: { base: 14 } } },
  items: [{ name: "Probe Species", type: "species", system: { size: "medium" } }, { name: "Armor Proficiency", type: "feat", system: {} }, embed("armor/battle-armor"), await fromPack("weapons", "Lightsaber"), await fromPack("weapons", "Blaster Rifle"), await fromPack("talents", "Lightsaber Defense")],
});
const tick = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => resolve(); c.port2.postMessage(0); });
const until = async (test) => { for (const end = Date.now() + 5000; !test() && Date.now() < end;) await tick(); return test(); };
await actor.sheet.render({ force: true });
const el = () => actor.sheet.element;
const button = (id = "flatFooted") => el().querySelector(`[data-list="conditions"] [data-condition="${id}"]`);
const shown = () => Number(/\d+/.exec(el().querySelector('[data-defense="reflex"] .total')?.textContent ?? "")?.[0]);
const toggle = async (id = "flatFooted") => {
  const was = button(id).getAttribute("aria-pressed");
  button(id).click();
  await until(() => button(id)?.getAttribute("aria-pressed") !== was);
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
  // The token's status menu: its list, and a click on each condition there shows on the sheet.
  const before = game.scenes.viewed?.id;
  const scene = await Scene.create({ name: "Conditions Range", width: 1000, height: 1000, grid: { size: 100 }, flags: { holocron: { flatFootedFixture: true } } });
  const hud = canvas.tokens.hud;
  try {
    await scene.view();
    const [token] = await scene.createEmbeddedDocuments("Token", [{ ...(await actor.getTokenDocument({ x: 300, y: 300 })).toObject(), actorLink: true }]);
    await until(() => canvas.tokens.get(token.id));
    await hud.bind(canvas.tokens.get(token.id));
    const icon = (id) => hud.element.querySelector(`.status-effects [data-status-id="${id}"]`);
    const icons = [...hud.element.querySelectorAll(".status-effects [data-status-id]")];
    const menu = icons.map((i) => i.dataset.tooltipText ?? i.dataset.tooltip ?? i.title);
    const loaded = await Promise.all(icons.map(async (i) => (await fetch(i.getAttribute("src"))).ok));
    check("the token's status menu lists the eight conditions, then the six core statuses, each with a picture",
      same(icons.map((i) => i.dataset.statusId), ["defensiveStance", "flatFooted", "grabbed", "helpless", "immobilized", "pinned", "prone", "unconscious", "blind", "burrow", "dead", "fly", "hover", "invisible"]) && loaded.every(Boolean), { menu, loaded });
    const clicked = {};
    for (const { id } of CONFIG.statusEffects.filter((s) => s.order !== 1 && s.hud !== false)) {
      icon(id).click();
      const on = await until(() => button(id)?.getAttribute("aria-pressed") === "true" && icon(id)?.classList.contains("active"));
      icon(id).click();
      clicked[id] = [on, await until(() => button(id)?.getAttribute("aria-pressed") === "false" && !icon(id)?.classList.contains("active"))];
    }
    check("a click on each there turns its switch on the sheet on, and a second turns it off", Object.keys(clicked).length === 8 && Object.values(clicked).flat().every(Boolean) && actor.effects.size === 0, { clicked });
  } finally {
    await hud.close();
    if (before) await game.scenes.get(before).view();
    await scene.delete();
  }
  const plain = await both();
  await toggle();
  const on = {
    tip: el().querySelector('[data-defense="reflex"]').outerHTML.includes("Flat-footed"), stored: actor.effects.filter((e) => e.statuses.has("flatFooted")).length,
    timed: el().querySelector('[data-list="timed"]').textContent.includes("Flat-footed"), text: button().textContent.trim(), others: [actor.system.defenses.fortitude.total, actor.system.defenses.will.total],
  };
  await toggle();
  check("DEX +2: Reflex 12, 10 flat-footed, 12 again; the breakdown names it, Fortitude and Will keep 10 and 12, and it has one row",
    same(plain, [12, 10, 12]) && on.tip && on.stored === 1 && !on.timed && on.text === "On" && same(on.others, [10, 12]) && actor.effects.size === 0, { plain, on });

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

  // Every other condition: Reflex, Fortitude, Will, speed and Attacks of Opportunity as the sheet has them.
  const rifle = actor.items.getName("Blaster Rifle"), saberItem = actor.items.getName("Lightsaber");
  const defense = (key) => Number(/-?\d+/.exec(el().querySelector(`[data-defense="${key}"] .total`)?.textContent ?? "")?.[0]);
  const attackOf = (id) => Number(el().querySelector(`.list-row[data-item-id="${id}"] .meta b`)?.textContent);
  const attacks = () => [attackOf(saberItem.id), attackOf(rifle.id), attackOf("holocronUnarmed0")];
  const now = async () => {
    await reflex();
    return { defenses: ["reflex", "fortitude", "will"].map(defense), speed: Number(/\d+/.exec(el().querySelector("[data-speed]").textContent)[0]), opportunities: count(), attacks: attacks() };
  };
  const none = await now();
  const [melee, ranged, fists] = none.attacks;
  const want = {
    defensiveStance: { defenses: [17, 15, 17], speed: 30, opportunities: 0, attacks: [melee, ranged, fists] },
    grabbed: { defenses: [12, 10, 12], speed: 0, opportunities: 3, attacks: [melee, ranged - 2, fists] },
    helpless: { defenses: [5, 10, 12], speed: 0, opportunities: 0, attacks: [melee, ranged, fists] },
    immobilized: { defenses: [10, 10, 12], speed: 0, opportunities: 3, attacks: [melee, ranged, fists] },
    pinned: { defenses: [10, 10, 12], speed: 0, opportunities: 0, attacks: [melee, ranged, fists] },
    prone: { defenses: [12, 10, 12], speed: 30, opportunities: 3, attacks: [melee - 5, ranged, fists - 5] },
    unconscious: { defenses: [5, 10, 5], speed: 0, opportunities: 0, attacks: [melee - 5, ranged, fists - 5] },
  };
  check("with none: Defenses 12, 10, 12, speed 30, 3 Attacks of Opportunity", same({ ...none, attacks: null }, { defenses: [12, 10, 12], speed: 30, opportunities: 3, attacks: null }) && none.attacks.every(Number.isFinite), { none });
  for (const [id, expected] of Object.entries(want)) {
    await toggle(id);
    const got = await now();
    await toggle(id);
    check(`${id}: Defenses ${expected.defenses.join(", ")}, speed ${expected.speed}, ${expected.opportunities} Attacks of Opportunity, and its attack penalties`,
      same(got, expected) && same(await now(), none), { got, expected });
  }

  // "A Dying character is Helpless": from hit points, with nothing switched on.
  const jedi = foundry.utils.randomID();
  await actor.createEmbeddedDocuments("Item", [{ _id: jedi, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30 } }], { keepId: true });
  await actor.update({ "system.progression": [{ class: jedi }], "system.hp.value": 30 });
  const up = await now();
  await actor.update({ "system.hp.value": -5 });
  const down = await now();
  check("a Dying character is Helpless: Reflex 13 to 6, speed 0, no Attacks of Opportunity",
    up.defenses[0] === 13 && up.speed === 30 && up.opportunities === 3 && down.defenses[0] === 6 && down.speed === 0 && down.opportunities === 0, { up, down });
  await actor.update({ "system.hp.value": 30 });
  await until(() => !actor.effects.size);
  check("healed, it is not", same(await now(), up), { now: await now() });

  // "You must be conscious and not helpless in order to Second Wind."
  await actor.update({ "system.hp.value": 10, "system.secondWind.value": 1 });
  const wind = () => el().querySelector('[data-action="secondWind"]'), winds = {};
  await until(() => wind() && !wind().disabled);
  winds.none = wind().disabled;
  for (const id of ["helpless", "unconscious", "prone"]) {
    await toggle(id);
    await now();
    winds[id] = wind().disabled;
    if (winds[id]) wind().click();
    await toggle(id);
    await now();
  }
  check("Second Wind waits while Helpless or Unconscious, and not while Prone", same(winds, { none: false, helpless: true, unconscious: true, prone: false }) && actor.system.secondWind.value === 1 && actor.system.hp.value === 10, winds);
} finally {
  await actor.sheet.close();
  await actor.delete();
}
return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
