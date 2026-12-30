/* global document, game, canvas, foundry, Hooks, Actor, Scene, Combat, MessageChannel */
// Staggered, Dying and Dead on a token (src/effects/hp-state.ts), and the labels the Health Estimate
// module draws from them (src/health-labels.ts), evaluated inside the running client by
// tools/checks/run.ts. Labels are read off the text the module put on the canvas. The module has to be
// switched on in the world.
//
// Refuses any world but holocron-testing. Documents it creates carry flags.holocron.healthFixture;
// the previous run's are listed and deleted by id before new ones are made. The user's own setting for
// when labels show is put back at the end.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const results = [];
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
const FLAG = { holocron: { healthFixture: true } };
const mine = (docs) => docs.filter((d) => d.getFlag("holocron", "healthFixture")).map((d) => d.id);
const old = { combats: mine(game.combats), actors: mine(game.actors), scenes: mine(game.scenes) };
if (old.combats.length) await Combat.deleteDocuments(old.combats);
if (old.actors.length) await Actor.deleteDocuments(old.actors);
if (old.scenes.length) await Scene.deleteDocuments(old.scenes);

// A MessageChannel yield, not setTimeout: Chrome throttles a hidden tab's timers.
const tick = () => new Promise((resolve) => {
  const channel = new MessageChannel();
  channel.port1.onmessage = () => resolve();
  channel.port2.postMessage(0);
});
const until = async (test, ms = 4000) => {
  for (const end = Date.now() + ms; !test() && Date.now() < end;) {
    // A hidden window gets no animation frames, so none of the canvas is redrawn: one here instead.
    if (document.hidden) canvas.app.ticker.update();
    await tick();
  }
  return Boolean(test());
};
const settle = (ms = 500) => until(() => false, ms);
const STATES = ["staggered", "dying", "dead"];
// Off the stored effects: the actor's own list of statuses has it before they do.
const stateOf = (a) => STATES.filter((s) => a.effects.some((e) => e.statuses.has(s))).join("+") || "none";
const ours = (a) => a.effects.filter((e) => e.getFlag("holocron", "hpState")).length;

const before = game.scenes.viewed?.id;
const module = game.modules.get("healthEstimate");
const shown = module?.active ? game.settings.get("healthEstimate", "display") : null;
try {
  check("the Health Estimate module is switched on, and its list ends with one label each for Staggered, Unconscious, Dying and Dead",
    module?.active && JSON.stringify(game.settings.get("healthEstimate", "core.estimations").slice(-4).map((t) => [[...t.statusEffects].join(), t.estimates.map((e) => e.label).join()])) === '[["staggered","Staggered"],["unconscious","Unconscious"],["dying","Dying"],["dead","Dead"]]',
    { active: module?.active, version: module?.version });
  if (!module?.active) return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG.HOLOCRON.buildId, results });
  if (shown !== "always") await game.settings.set("healthEstimate", "display", "always");

  const jediId = foundry.utils.randomID();
  const jedi = { _id: jediId, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30 } };
  const system = (hp) => ({ abilities: { con: { base: 10 } }, progression: [{ class: jediId }], hp: { value: hp } });
  const make = (name, hp, extra = {}) => Actor.create({ name, type: "character", flags: FLAG, system: system(hp), items: [jedi], ...extra });
  const actor = await make("Health Linked", 30);
  const scene = await Scene.create({ name: "Health Range", width: 2400, height: 1600, grid: { size: 100 }, flags: FLAG });
  await scene.view();
  const place = async (a, x, y) => (await scene.createEmbeddedDocuments("Token", [(await a.getTokenDocument({ x, y })).toObject()]))[0];
  const token = await place(actor, 600, 600);
  await until(() => canvas.tokens.get(token.id)?.bars?.children.length);
  const drawn = (t) => {
    const text = game.healthEstimate._cache[t.id];
    return text && !text.destroyed && text.visible ? text.text : null;
  };
  const icons = (t) => { const o = canvas.tokens.get(t.id); return { small: o.effects.children.filter((c) => c !== o.effects.bg && c !== o.effects.overlay).length, overlay: Boolean(o.effects.overlay) }; };

  // The label and the status at each boundary. A maximum of 30.
  const want = { 30: ["Unharmed", "none"], 29: ["Barely Injured", "none"], 22: ["Injured", "none"], 15: ["Badly Injured", "none"], 7: ["Near Death", "none"], 1: ["Near Death", "none"],
    0: ["Staggered", "staggered"], "-1": ["Dying", "dying"], "-30": ["Dying", "dying"], "-31": ["Dead", "dead"] };
  const got = {};
  for (const [hp, [label, state]] of Object.entries(want).sort((a, b) => b[0] - a[0])) {
    await actor.update({ "system.hp.value": Number(hp) });
    await until(() => stateOf(actor) === state && drawn(token) === label);
    got[hp] = [drawn(token), stateOf(actor)];
  }
  check("the label drawn on the token and the status, from 30 of 30 down to -31: five labels by share, Staggered at exactly 0, Dying at -1 and -30, Dead at -31",
    actor.system.hpMax.total === 30 && Object.entries(want).every(([hp, w]) => JSON.stringify(got[hp]) === JSON.stringify(w)), got);

  await until(() => icons(token).overlay);
  const dead = { ...icons(token), effects: ours(actor) };
  await actor.update({ "system.hp.value": -5 });
  await until(() => stateOf(actor) === "dying" && icons(token).small === 1 && !icons(token).overlay);
  const dying = { ...icons(token), effects: ours(actor), img: actor.effects.contents[0]?.img };
  await actor.update({ "system.hp.value": 9 });
  await until(() => stateOf(actor) === "none" && icons(token).small === 0);
  const up = { ...icons(token), effects: ours(actor), label: drawn(token) };
  check("on the token, Dead is drawn over the whole of it and Dying as one icon; healed to 9, neither is left and the label is Badly Injured",
    dead.overlay && dead.small === 0 && dead.effects === 1 && !dying.overlay && dying.small === 1 && dying.effects === 1 && dying.img === "systems/holocron/icons/dying.svg"
    && up.small === 0 && !up.overlay && up.effects === 0 && up.label === "Badly Injured", { dead, dying, up });

  // In the same update as the hit points, before the effect is stored, or a label would read Dead first.
  const first = [];
  const watch = Hooks.on("updateActor", (a) => { if (a.id === actor.id) first.push([a.system.hp.value, stateOf(a), STATES.filter((s) => a.statuses.has(s)).join()]); });
  await actor.update({ "system.hp.value": 0 });
  Hooks.off("updateActor", watch);
  await until(() => stateOf(actor) === "staggered");
  check("the update that sets 0 hit points already has the status, before its effect is stored", JSON.stringify(first) === '[[0,"none","staggered"]]' && stateOf(actor) === "staggered", { first });

  // Changes that do not wait for each other.
  await Promise.all([0, -5, 0, -40, -5].map((v) => actor.update({ "system.hp.value": v })));
  await settle();
  check("five changes at once leave one status, the last one's", actor.system.hp.value === -5 && stateOf(actor) === "dying" && ours(actor) === 1, { hp: actor.system.hp.value, state: stateOf(actor), effects: ours(actor) });

  // The maximum moves the edge between Dying and Dead.
  await actor.update({ "system.hp.value": -33 });
  await until(() => stateOf(actor) === "dead");
  const at30 = stateOf(actor);
  const [tough] = await actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Probe Tough", system: { changes: [{ key: "hp.max", type: "bonus", value: 5, phase: "derived" }] } }]);
  await until(() => stateOf(actor) === "dying");
  const at35 = stateOf(actor);
  await tough.delete();
  await until(() => stateOf(actor) === "dead");
  check("-33 is Dead with a maximum of 30, Dying while an effect makes it 35, and Dead again without it", at30 === "dead" && at35 === "dying" && stateOf(actor) === "dead", { at30, at35, after: stateOf(actor) });

  // The combat tracker.
  const combat = await Combat.create({ scene: scene.id, flags: FLAG });
  const [fighter] = await combat.createEmbeddedDocuments("Combatant", [{ tokenId: token.id, sceneId: scene.id, actorId: actor.id }]);
  const defeated = fighter.isDefeated;
  await actor.update({ "system.hp.value": 0 });
  await until(() => stateOf(actor) === "staggered");
  check("a Dead combatant counts as defeated, a Staggered one does not", defeated && !fighter.isDefeated, { defeated, staggered: fighter.isDefeated });

  // Defeated by the GM, with hit points left: not ours to remove.
  await actor.update({ "system.hp.value": 20 });
  await until(() => stateOf(actor) === "none");
  await actor.toggleStatusEffect("dead", { active: true, overlay: true });
  await actor.update({ "system.hp.value": 19 });
  await settle();
  const kept = { state: stateOf(actor), label: drawn(token) };
  await actor.toggleStatusEffect("dead", { active: false });
  check("a GM's own Dead on a character with 20 hit points stays when they change, and is labelled Dead", kept.state === "dead" && kept.label === "Dead" && stateOf(actor) === "none", { kept, after: stateOf(actor) });

  // The sheet names it once, and the token's status menu does not offer it.
  await actor.update({ "system.hp.value": 0 });
  await until(() => stateOf(actor) === "staggered");
  await actor.sheet.render({ force: true });
  await until(() => actor.sheet.element?.querySelector('[data-list="conditions"] .nm'));
  const listed = {
    conditions: actor.sheet.element.querySelector('[data-list="conditions"] .nm').textContent.trim(),
    timed: actor.sheet.element.querySelector('[data-list="timed"]').textContent.trim(),
  };
  await actor.sheet.close();
  const hud = canvas.tokens.hud;
  await hud.bind(canvas.tokens.get(token.id));
  const menu = [...hud.element.querySelectorAll("[data-status-id]")].map((e) => e.dataset.statusId);
  await hud.close();
  check("the sheet's Effects tab says Staggered under Conditions and not under Timed; the token's status menu has Dead and not the other two",
    listed.conditions === "Staggered" && listed.timed === "None." && menu.includes("dead") && !menu.includes("staggered") && !menu.includes("dying"), { listed, menu: menu.length });

  // Unlinked tokens follow the character until they have hit points of their own.
  const trooper = await make("Health Trooper", 30, { prototypeToken: { actorLink: false } });
  const one = await place(trooper, 1000, 600);
  const two = await place(trooper, 1300, 600);
  await one.actor.update({ "system.hp.value": 0 });
  await until(() => drawn(one) === "Staggered");
  await settle();
  const alone = [stateOf(one.actor), stateOf(two.actor), stateOf(trooper)];
  await one.actor.update({ "system.hp.value": 12 });
  await until(() => stateOf(one.actor) === "none");
  await trooper.update({ "system.hp.value": -3 });
  await until(() => stateOf(two.actor) === "dying" && drawn(two) === "Dying");
  await settle();
  const follow = [stateOf(one.actor), stateOf(two.actor), stateOf(trooper)];
  const labels = [drawn(one), drawn(two)];
  await trooper.update({ "system.hp.value": 30 });
  await until(() => stateOf(two.actor) === "none");
  await settle();
  const healed = [stateOf(one.actor), stateOf(two.actor), stateOf(trooper)];
  check("one of two unlinked tokens at 0 is Staggered alone; then with 12 of its own it stays up while the character's -3 makes the other Dying; both are clear after healing",
    alone.join() === "staggered,none,none" && follow.join() === "none,dying,dying" && labels.join() === "Badly Injured,Dying" && healed.join() === "none,none,none", { alone, follow, labels, healed });

  const blank = await Actor.create({ name: "Health Blank", type: "character", flags: FLAG });
  await settle();
  const late = await make("Health New", 0);
  await until(() => stateOf(late) === "staggered");
  check("a new character without a class has no status at 0 of 0; one created at 0 of 30 is Staggered", blank.system.hpMax.total === 0 && stateOf(blank) === "none" && stateOf(late) === "staggered",
    { blank: stateOf(blank), max: blank.system.hpMax.total, late: stateOf(late) });
} catch (error) {
  check("the run finished", false, String(error.stack ?? error));
} finally {
  if (module?.active && shown !== "always") await game.settings.set("healthEstimate", "display", shown);
  if (before && game.scenes.get(before) && game.scenes.viewed?.id !== before) await game.scenes.get(before).view();
}
return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG.HOLOCRON.buildId, results });
})()
