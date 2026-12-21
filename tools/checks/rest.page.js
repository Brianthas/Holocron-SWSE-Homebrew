/* global game, foundry, Actor, User, Hooks, CONFIG, ChatMessage, setTimeout */
// F2 rest check, evaluated inside the running client by tools/checks/run.ts (rulings.md, Rest).
//
//   Rest Probe: Jedi 1 (level-1 HP 30), CON 12 (+1): HP max 31. Force Sensitivity: 2 Force Points per
//   day. Extra Second Wind: 2 Second Winds per day. Starts at 5 HP, 0 Force Points, 0 Second Winds,
//   Move Object 0 of 2 ready, Surge 1 of 1 ready. The sheet's Rest must restore 31, 2, 2 and Move
//   Object 2 of 2, and list Surge nowhere. A second Rest has nothing to restore.
//
//   Rest effects: "Until Rest" (Will +2, applied to the character, expiry "rest") must end on Rest;
//   "Standing" (Fortitude +1, no duration) and "Rest Talent" (Reflex +1, a feat's own effect with a
//   rest expiry) must not. Read off the sheet's Defenses.
//
//   New Day: a player owns Party Probe; nobody owns Loner Probe. Both start at 1 HP of 31. New Day must
//   restore Party Probe and leave Loner Probe at 1. Then a Rest message authored by the player must
//   end Party Probe's rest effect through this (GM) client.
//
// Refuses any world but holocron-testing. Its documents carry flags.holocron.restFixture, including one
// player user, "Rest Check Player", which New Day needs to find an owned character.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const results = [];
// The detail is copied now: it can hold live document data that later steps change.
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
const FLAG = { holocron: { restFixture: true } };
// Actors open the debug sheet, whose DOM these checks read (src/sheets/debug-sheet.ts).
const DEBUG_SHEET = { core: { sheetClass: "holocron.DebugSheet" } };

const oldActors = game.actors.filter((a) => a.getFlag("holocron", "restFixture")).map((a) => ({ id: a.id, name: a.name }));
const oldUsers = game.users.filter((u) => u.getFlag("holocron", "restFixture")).map((u) => ({ id: u.id, name: u.name }));
if (oldActors.length) await Actor.deleteDocuments(oldActors.map((a) => a.id));
if (oldUsers.length) await User.deleteDocuments(oldUsers.map((u) => u.id));
check("previous fixtures deleted", oldActors.every((a) => !game.actors.get(a.id)) && oldUsers.every((u) => !game.users.get(u.id)), { actors: oldActors, users: oldUsers });

const feat = (name, changes) => ({ name, type: "feat", effects: [{ name, transfer: true, system: { changes } }] });
const bonus = (key, value) => ({ key, type: "bonus", value, phase: "derived" });
const character = (name, system, extra = [], ownership = {}) => {
  const jedi = foundry.utils.randomID();
  return Actor.create({
    name, type: "character", flags: { ...FLAG, ...DEBUG_SHEET }, ownership,
    system: { abilities: { con: { base: 12 } }, progression: [{ class: jedi }], ...system },
    items: [
      { name: "Human", type: "species", system: { size: "medium" } },
      { _id: jedi, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30, weaponProficiencies: ["advancedMelee", "lightsabers", "pistols", "simple"] } },
      ...extra,
    ],
  });
};

// The sheet's Rest.
const probe = await character("Rest Probe", { hp: { value: 5 }, forcePoints: { value: 0 }, secondWind: { value: 0 } }, [
  feat("Force Sensitivity", [bonus("forcePoints", 1)]),
  feat("Extra Second Wind", [bonus("secondWind", 1)]),
  { name: "Move Object", type: "forcePower", system: { copies: 2, ready: 0 } },
  { name: "Surge", type: "forcePower", system: { copies: 1, ready: 1 } },
  // A talent's own effect with a rest expiry: item effects get no start, so core never tracks them.
  { name: "Rest Talent", type: "feat", effects: [{ name: "Rest Talent", transfer: true, duration: { expiry: "rest" },
    system: { changes: [bonus("defense.reflex", 1)] } }] },
]);
// Effects applied to the character after it exists, as at the table, so core stamps their start.
// Found by name: the created array's order is not the order passed in.
const applied = await probe.createEmbeddedDocuments("ActiveEffect", [
  { name: "Until Rest", duration: { expiry: "rest" }, system: { changes: [bonus("defense.will", 2)] } },
  { name: "Standing", system: { changes: [bonus("defense.fortitude", 1)] } },
]);
const untilRest = applied.find((e) => e.name === "Until Rest");
const standing = applied.find((e) => e.name === "Standing");
const registry = foundry.documents.ActiveEffect.registry;
check("the rest expiry event is registered and offered", CONFIG.ActiveEffect.expiryEvents.rest === "Long rest"
  && foundry.documents.ActiveEffect.EXPIRY_EVENTS.rest === "Long rest", {});
check("the rest effect is tracked, the others are not", registry.has(untilRest) && !registry.has(standing)
  && !probe.items.getName("Rest Talent").effects.some((e) => registry.has(e)), { start: untilRest.start });
const sheet = probe.sheet;
await sheet.render({ force: true });
const shown = (key) => sheet.element.querySelector(`[data-resource="${key}"] .total`)?.textContent.trim();
const defense = (key) => Number(sheet.element.querySelector(`[data-defense="${key}"] .total`)?.textContent);
const before = { hp: shown("hp"), fp: shown("forcePointsLeft"), sw: shown("secondWind") };
const defensesBefore = { will: defense("will"), fortitude: defense("fortitude"), reflex: defense("reflex") };

const restMessage = () => new Promise((resolve) => Hooks.once("createChatMessage", resolve));
let posted = restMessage();
sheet.element.querySelector('[data-action="rest"]').click();
const first = await posted;
await sheet.render({ force: true });
const after = { hp: shown("hp"), fp: shown("forcePointsLeft"), sw: shown("secondWind") };
check("the sheet's Rest heals to full and restores Force Points and Second Wind", before.hp === "5 / 31" && after.hp === "31 / 31"
  && after.fp === "2 / 2" && after.sw === "2 / 2", { before, after });
const defensesAfter = { will: defense("will"), fortitude: defense("fortitude"), reflex: defense("reflex") };
check("Rest ends the rest effect (Will -2 on the sheet) and leaves the others", probe.effects.get(untilRest.id)._source.duration.expired === true
  && !probe.effects.get(standing.id)._source.duration.expired
  && defensesAfter.will === defensesBefore.will - 2 && defensesAfter.fortitude === defensesBefore.fortitude
  && defensesAfter.reflex === defensesBefore.reflex, { defensesBefore, defensesAfter });
check("every Force power is ready again, and only the spent one is listed", probe.items.getName("Move Object").system.ready === 2
  && first.getFlag("holocron", "rest").some((c) => c.includes("Move Object")) && !first.getFlag("holocron", "rest").some((c) => c.includes("Surge")), {
  changed: first.getFlag("holocron", "rest"),
});
posted = restMessage();
sheet.element.querySelector('[data-action="rest"]').click();
const second = await posted;
check("a second Rest has nothing to restore", second.getFlag("holocron", "rest").length === 0 && second.content.includes("Nothing to restore"), {
  changed: second.getFlag("holocron", "rest"),
});
await sheet.close();

// New Day.
const [player] = await User.createDocuments([{ name: "Rest Check Player", role: 1, flags: FLAG }]);
const party = await character("Party Probe", { hp: { value: 1 } }, [], { [player.id]: 3 });
const loner = await character("Loner Probe", { hp: { value: 1 } });
check("ownership as set up", party.hasPlayerOwner && !loner.hasPlayerOwner, { party: party.hasPlayerOwner, loner: loner.hasPlayerOwner });
const summary = await game.holocron.newDay();
check("New Day rests the player's character and not the unowned one", party.system.hp.value === 31 && loner.system.hp.value === 1
  && Object.keys(summary).includes("Party Probe") && !Object.keys(summary).includes("Loner Probe"), {
  party: party.system.hp.value, loner: loner.system.hp.value, summary,
});

// A player's Rest: their client posts the message, and the GM's client (this one) ends the effects.
// Imitated here by a message whose author is the player; the second client is not exercised.
const [playerEffect] = await party.createEmbeddedDocuments("ActiveEffect", [
  { name: "Until Rest", duration: { expiry: "rest" }, system: { changes: [bonus("defense.will", 2)] } },
]);
const expired = new Promise((resolve) => Hooks.once("updateActiveEffect", resolve));
const timeout = new Promise((resolve) => setTimeout(() => resolve("timeout"), 3000));
await ChatMessage.create({ author: player.id, speaker: { actor: party.id }, flavor: "Long rest", content: "<p>Nothing to restore.</p>",
  flags: { holocron: { rest: [] } } });
const outcome = await Promise.race([expired, timeout]);
check("a player's Rest message ends their rest effects on the GM's client", outcome !== "timeout"
  && party.effects.get(playerEffect.id)._source.duration.expired === true, { outcome: outcome === "timeout" ? "timeout" : "updated" });

return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
