/* global game, canvas, ui, foundry, CONFIG, Actor, Scene, Combat, ChatMessage, Roll, Hooks, MouseEvent, Event, document, setTimeout, MessageChannel, getComputedStyle */
// Attack and damage cards (mockup 2), evaluated inside the running client by tools/checks/run.ts.
// The dice are forced through CONFIG.Dice.randomUniform (core maps a value u to the face
// ceil((1 - u) * faces), dice.mjs:366) and put back afterwards. Every result is read off the chat
// log's rendered card, and every button pressed is the one on that card or on the character sheet.
//
// Refuses any world but holocron-testing. Documents it creates carry flags.holocron.cardsFixture;
// the previous run's are listed and deleted by id before new ones are made.

(async () => {
/** Shift+click, which rolls a character's attack or damage without its popup (roll-popup.page.js has the popup). */
const rollNow = (el) => el?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true }));
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const results = [];
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
const FLAG = { holocron: { cardsFixture: true } };

const oldActors = game.actors.filter((a) => a.getFlag("holocron", "cardsFixture")).map((a) => a.id);
const oldScenes = game.scenes.filter((s) => s.getFlag("holocron", "cardsFixture")).map((s) => s.id);
if (oldActors.length) await Actor.deleteDocuments(oldActors);
if (oldScenes.length) await Scene.deleteDocuments(oldScenes);
const oldCombats = game.combats.filter((c) => c.getFlag("holocron", "cardsFixture")).map((c) => c.id);
if (oldCombats.length) await Combat.deleteDocuments(oldCombats);
check("previous fixtures deleted", ![...oldActors.map((id) => game.actors.get(id)), ...oldScenes.map((id) => game.scenes.get(id))].some(Boolean),
  { actors: oldActors.length, scenes: oldScenes.length });

// Each character is a level-1 Jedi, so level terms resolve.
const character = (name, { abilities = {}, items = [], system = {} } = {}) => {
  const classId = foundry.utils.randomID();
  return Actor.create({
    name, type: "character", flags: FLAG,
    system: { abilities: { str: { base: 10 }, dex: { base: 10 }, con: { base: 10 }, int: { base: 10 }, wis: { base: 10 }, cha: { base: 10 }, ...abilities }, progression: [{ class: classId }], ...system },
    items: [{ _id: classId, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30, weaponProficiencies: ["advancedMelee", "heavyWeapons", "lightsabers", "pistols", "rifles", "simple"] } }, ...items],
  });
};
const human = { name: "Human", type: "species", system: { size: "medium" } };
const packWeapons = await game.packs.get("holocron.weapons").getDocuments();
const attacker = await character("Cards Attacker", {
  abilities: { dex: { base: 14 } },
  system: { forcePoints: { value: 3 } },
  items: [human,
    { name: "Probe Lift", type: "forcePower", system: { skill: "useTheForce", descriptors: ["telekinetic"], action: "Standard Action", copies: 1, ready: 1,
      bands: [{ dc: 15, text: "Medium" }, { dc: 20, text: "Large" }, { dc: 25, text: "Huge" }] } },
    { name: "Lightsaber", type: "weapon", system: { category: "melee", group: "lightsabers", damage: "3d8", damageTypes: ["Energy"] } },
    { name: "Blaster Pistol", type: "weapon", system: { category: "ranged", group: "pistols", damage: "3d6", damageTypes: ["Energy", "Stun"] } },
    { name: "Frag Grenade", type: "weapon", system: { category: "ranged", group: "simple", damage: "4d6", damageTypes: ["Stun"], halfOnMiss: true, thrown: true } },
    { name: "Bow", type: "weapon", system: { category: "ranged", group: "simple", damage: "2d8", damageTypes: ["Physical"] } },
    ...["Blaster Carbine", "Repeating Cannon", "Grenade", "Flamethrower"].map((n) => packWeapons.find((w) => w.name === n).toObject())],
});
// Battle Armor as the house table has it: Reflex 4 in place of DEX, DR 2/Lightsabers.
const trooper = await character("Cards Trooper", {
  items: [human, { name: "Armor Proficiency", type: "feat", system: {} }, { name: "Battle Armor", type: "armor", system: { reflex: { ability: "", flat: 4 }, damageReduction: 2, drBypass: "lightsabers", worn: true } }],
  system: { hp: { value: 30, temp: 5 } },
});
const scout = await character("Cards Scout", { items: [human], system: { hp: { value: 25, temp: 0 } } });
const droid = await character("Cards Droid", {
  abilities: { dex: { base: 16 } },
  items: [{ name: "Cards Droid Model", type: "species", system: { size: "medium", droid: true } }],
  system: { hp: { value: 20, temp: 0 }, defensePoints: { reflex: 2 } },
});
// A Jedi with Dueling Stance, Use the Force trained (+5) and a lightsaber in hands.
const jedi = await character("Cards Jedi", {
  items: [human,
    { name: "Dueling Stance", type: "talent", system: {} },
    { name: "Lightsaber", type: "weapon", system: { category: "melee", group: "lightsabers", damage: "3d8", damageTypes: ["Energy"], carry: "hands" } }],
  system: { hp: { value: 30, temp: 0 }, forcePoints: { value: 2 }, skills: { useTheForce: { trained: true } } },
});
const reflex = (a) => a.system.defenses.reflex.total;
check("fixtures: the droid's Reflex is one above the trooper's, the scout's below both",
  reflex(droid) === reflex(trooper) + 1 && reflex(scout) < reflex(trooper),
  { trooper: reflex(trooper), droid: reflex(droid), scout: reflex(scout), armorDr: trooper.items.find((i) => i.type === "armor")?.system.damageReduction });

// The droid's token is unlinked: damage must land on the token's own actor, not the base actor.
const scene = await Scene.create({ name: "Cards Range", width: 1400, height: 800, grid: { size: 100 }, flags: FLAG });
await scene.view();
const tokenData = async (actor, x, link) => ({ ...(await actor.getTokenDocument({ x, y: 300 })).toObject(), actorLink: link });
const tokens = await scene.createEmbeddedDocuments("Token", [
  await tokenData(attacker, 100, true), await tokenData(trooper, 400, true), await tokenData(scout, 700, true), await tokenData(droid, 1000, false),
  { ...(await jedi.getTokenDocument({ x: 1200, y: 600 })).toObject(), actorLink: true },
]);
const tokenOf = (actor) => canvas.tokens.get(tokens.find((t) => t.actorId === actor.id).id);
const target = (...actors) => {
  game.user.targets.forEach((t) => t.setTarget(false, { releaseOthers: false }));
  actors.forEach((a, i) => tokenOf(a).setTarget(true, { releaseOthers: i === 0 }));
};
canvas.tokens.releaseAll();

// Core's own source (config.mjs: dice.MersenneTwister.random). Anything else is a patch left behind,
// and the run refuses rather than keep it as the thing to put back.
const realUniform = foundry.dice.MersenneTwister.random;
if (CONFIG.Dice.randomUniform !== realUniform) {
  return JSON.stringify({ refused: "CONFIG.Dice.randomUniform is not core's; reload the client" });
}
const forced = [];
const force = (die, ...faces) => forced.push(...faces.map((f) => 1 - (f - 0.5) / die));
CONFIG.Dice.randomUniform = () => (forced.length ? forced.shift() : realUniform());

// Waits for a hook whose first argument passes the test, or gives up after 20 seconds and resolves
// null, so a missing update fails its check instead of hanging the run (a timed-out eval keeps
// running in the page, with the dice still forced).
// One yield to the page's event loop. A MessageChannel message, not setTimeout: the Foundry tab is
// usually hidden, where Chrome throttles timers so hard that one setTimeout(0) can outlast a ten-
// second poll (standing rule 20).
const tick = () => new Promise((resolve) => {
  const channel = new MessageChannel();
  channel.port1.onmessage = () => resolve();
  channel.port2.postMessage(0);
});
const waitHook = (name, test = () => true, ms = 20000) => new Promise((resolve) => {
  const id = Hooks.on(name, (doc, ...rest) => {
    if (!test(doc, ...rest)) return;
    Hooks.off(name, id);
    resolve(doc);
  });
  setTimeout(() => {
    Hooks.off(name, id);
    resolve(null);
  }, ms);
});
// The card as the chat log shows it, once the log's render queue has drawn it.
const shown = async (message) => {
  await ui.chat.updateMessage(message);
  return ui.chat.element.querySelector(`.message[data-message-id="${message.id}"]`);
};
const rows = (el) => {
  const lines = [...(el?.querySelectorAll(".dmg-row:not(.sel-row), .target") ?? [])], out = el?.querySelector(".res .out");
  // One target alone has no line: it stands beside the total.
  const alone = out?.querySelector(".result:not(.accent)") && ![undefined, "No target"].includes(out.querySelector(".sub")?.textContent) ? [out] : [];
  return (lines.length ? lines : alone).map((r) => ({
    text: (r === out ? [".sub", ".why", ".gm-only"].map((s) => r.querySelector(s)?.textContent.trim() ?? "").join(" ") : r.querySelector("div > div, span")?.textContent.trim()),
    result: r.querySelector(".result")?.textContent.trim(),
    n: r.querySelector(".dmg-final")?.textContent.trim(),
    chips: [...r.querySelectorAll(".dchip")].map((c) => c.textContent.trim()),
    button: r.querySelector("button")?.textContent.trim() ?? null,
  }));
};
const press = async (el, selector, hook = "updateChatMessage") => {
  const done = waitHook(hook);
  const button = el.querySelector(selector);
  if (!button) return null;
  button.click();
  return done;
};
const hp = (a) => ({ hp: a.system.hp.value, temp: a.system.hp.temp });

const sheet = attacker.sheet;
await sheet.render({ force: true });
const weaponRow = (name) => sheet.element.querySelector(`.list-row[data-item-id="${attacker.items.getName(name).id}"]`);
const bonusOf = (name) => Number(weaponRow(name).querySelector(".meta b").textContent);
const attack = async (name, face) => {
  force(20, face);
  const created = waitHook("createChatMessage");
  rollNow(weaponRow(name).querySelector('[data-action="attack"]'));
  const message = await created;
  return { message, el: await shown(message) };
};

try {
  // 1. Lightsaber at the trooper and the droid: the total meets the trooper's Reflex exactly (a hit)
  // and is one short of the droid's (a miss).
  const saberBonus = bonusOf("Lightsaber");
  target(trooper, droid);
  const a1 = await attack("Lightsaber", reflex(trooper) - saberBonus);
  const r1 = rows(a1.el);
  check("attack card: meeting Reflex hits, one short misses; the GM sees each margin; the speaker's token image heads the card",
    r1[0]?.result === "Hit" && r1[0].text.includes(`vs Reflex ${reflex(trooper)}, by 0`) && r1[1]?.result === "Miss" && r1[1].text.includes(`vs Reflex ${reflex(droid)}, missed by 1`)
    && a1.el.querySelector(".message-header img.hc-token") && a1.el.querySelector('button[data-hc="damage"]')?.textContent.trim() === "Roll damage",
    { rows: r1, total: a1.message.rolls[0]?.total, bonus: saberBonus, token: a1.el.querySelector(".hc-token")?.getAttribute("src") });

  // 2. Its damage: 3d8 forced to 15, + DEX 2 (over STR 0) + half level 0. Lightsabers bypass Battle Armor; the miss deals nothing.
  force(8, 5, 5, 5);
  const d1 = await press(a1.el, 'button[data-hc="damage"]', "createChatMessage");
  let el = await shown(d1);
  let r = rows(el);
  check("damage card: the trooper takes 17 through Battle Armor (bypassed by lightsabers); the missed droid takes 0 with no Apply",
    d1.rolls[0]?.total === 17 && r[0]?.n === "17" && r[0].chips.includes("Battle Armor DR 2: bypassed by lightsabers") && r[0].button === "Apply"
    && r[1]?.n === "0" && r[1].chips.includes("Miss: no damage") && r[1].button === null,
    { total: d1.rolls[0]?.total, rows: r });
  check("with targets and no token selected, nothing asks for one", !el.querySelector(".sel-row") && !el.textContent.includes("Select a token"), { body: el.querySelector(".hc-body")?.textContent.trim() });

  // 3. Apply: temporary hit points first (5), then 12 from 30. Undo gives both back.
  await press(el, `button[data-hc="apply"][data-uuid="${tokenOf(trooper).document.uuid}"]`);
  el = await shown(d1);
  r = rows(el);
  const afterApply = hp(trooper);
  check("Apply takes 5 temporary then 12 hit points (30 to 18), and the row reads Took 17 (HP 30 to 18) with Undo",
    afterApply.hp === 18 && afterApply.temp === 0 && r[0].chips.includes("Took 17 (HP 30 to 18)") && r[0].button === "Undo",
    { trooper: afterApply, row: r[0] });
  await press(el, `button[data-hc="undo"][data-uuid="${tokenOf(trooper).document.uuid}"]`);
  el = await shown(d1);
  r = rows(el);
  check("Undo puts back 30 hit points and 5 temporary, and the row offers Apply again",
    trooper.system.hp.value === 30 && trooper.system.hp.temp === 5 && r[0].button === "Apply" && !r[0].chips.some((c) => c.startsWith("Took")),
    { trooper: hp(trooper), row: r[0] });

  // 4. Frag grenade (Stun, half damage on a miss) at the trooper, the scout and the droid: the total
  // meets the trooper's Reflex (so beats the scout's) and misses the droid's.
  const grenadeBonus = bonusOf("Frag Grenade");
  target(trooper, scout, droid);
  const a2 = await attack("Frag Grenade", reflex(trooper) - grenadeBonus);
  force(6, 4, 4, 4, 4);
  const d2 = await press(a2.el, 'button[data-hc="damage"]', "createChatMessage");
  el = await shown(d2);
  r = rows(el);
  const g = d2.rolls[0]?.total;
  check(`grenade damage ${g}: DR 2 applies to Stun (trooper ${g - 2}), the scout takes ${g}, the missed droid's half is stopped by its Stun immunity`,
    g === 16 + attacker.system.scores.dex.mod && r[0]?.n === String(g - 2) && r[0].chips.includes(`Battle Armor DR 2 (${g} to ${g - 2})`)
    && r[1]?.n === String(g) && r[2]?.n === "0" && r[2].chips.includes(`Miss: half (${g} to ${Math.floor(g / 2)})`) && r[2].chips.includes("Droid: immune to Stun")
    && el.querySelector('button[data-hc="apply-all"]'),
    { total: g, rows: r });

  // Two rows pressed together: each keeps its own result on the card.
  {
    const button = (a, act) => el.querySelector(`button[data-hc="${act}"][data-uuid="${tokenOf(a).document.uuid}"]`), was = [hp(trooper), hp(scout)];
    const both = async (act, chips) => {
      button(trooper, act).click();
      button(scout, act).click();
      const took = () => rows(ui.chat.element.querySelector(`.message[data-message-id="${d2.id}"]`)).slice(0, 2).filter((x) => x.chips.some((c) => c.startsWith("Took"))).length;
      for (const end = Date.now() + 5000; took() !== chips && Date.now() < end;) await tick();
      el = await shown(d2);
      return rows(el).slice(0, 2).map((x) => x.button);
    };
    const applied = await both("apply", 2), after = [hp(trooper), hp(scout)], undone = await both("undo", 0), back = [hp(trooper), hp(scout)];
    check("Apply pressed on two rows at once takes from both and both rows say so; Undo on both gives it all back", applied.join() === "Undo,Undo" && after[1].hp === was[1].hp - g && after[0].hp + after[0].temp === was[0].hp + was[0].temp - (g - 2)
      && undone.join() === "Apply,Apply" && JSON.stringify(back) === JSON.stringify(was), { applied, after, undone, was, back });

    // A second Damage Reduction, a class's: the higher counts and they do not add.
    const [own] = await trooper.createEmbeddedDocuments("ActiveEffect", [{ name: "Trained Reduction", system: { changes: [{ key: "dr", type: "bonus", value: 6, phase: "derived", bonusType: "", condition: "" }] } }]);
    el = await shown(d2);
    const better = rows(el)[0];
    await own.delete();
    el = await shown(d2);
    check("DR 6 beside Battle Armor's 2 takes 6 off, not 8", better.n === String(g - 6) && better.chips.includes(`Trained Reduction DR 6 (${g} to ${g - 6})`) && !better.chips.some((c) => c.startsWith("Battle Armor")) && rows(el)[0].n === String(g - 2), { better, after: rows(el)[0] });
  }

  // Stun knocks people out at 0 hit points and Ion droids, where other damage goes below 0 (rulings.md, Combat).
  {
  const state = (a) => [a.system.hp.value, a.system.hpState, a.effects.filter((e) => e.getFlag("holocron", "hpState")).map((e) => [...e.statuses].join()).join()].join("/");
  const turns = (a, want) => { const end = Date.now() + 5000; return (async () => { while (state(a) !== want && Date.now() < end) await tick(); return state(a); })(); };
  const rowButton = (a, act) => `button[data-hc="${act}"][data-uuid="${tokenOf(a).document.uuid}"]`;
  const onScout = async (act) => { el = await shown(d2); await press(el, rowButton(scout, act)); el = await shown(d2); return rows(el)[1]; };
  await scout.update({ "system.hp.value": 3 });
  const outRow = await onScout("apply"), out = await turns(scout, "0/unconscious/unconscious");
  const lying = ["prone", "helpless"].every((id) => scout.system.conditions.has(id)), drawn = tokenOf(scout).document.actor.statuses.has("unconscious");
  const backRow = await onScout("undo"), back = await turns(scout, "3/healthy/");
  check(`${g} Stun on 3 hit points stops at 0 and knocks out: Unconscious, prone and helpless, on the token too; the row says so, and Undo wakes them at 3`,
    out === "0/unconscious/unconscious" && lying && drawn && outRow.chips.includes("Knocked out") && outRow.chips.some((c) => c.startsWith("Took 3")) && back === "3/healthy/" && backRow.button === "Apply", { out, outRow, back, backRow });
  await onScout("apply");
  const again = await turns(scout, "0/unconscious/unconscious");
  await scout.update({ "system.hp.value": 2 });
  const woken = await turns(scout, "2/healthy/");
  await scout.update({ "system.hp.value": 0 });
  const standing = await turns(scout, "0/staggered/staggered");
  await scout.update({ "system.knockedOut": true });
  const held = await turns(scout, "0/unconscious/unconscious");
  await scout.toggleStatusEffect("unconscious", { active: false });
  const byHand = await turns(scout, "0/staggered/staggered");
  await scout.update({ "system.knockedOut": true });
  await scout.update({ "system.hp.value": -4 });
  const worse = await turns(scout, "-4/dying/dying");
  check("healing wakes them, and 0 hit points afterwards is Staggered; Unconscious taken off by hand leaves Staggered; other damage makes them Dying",
    again === "0/unconscious/unconscious" && held === again && woken === "2/healthy/" && standing === "0/staggered/staggered" && byHand === standing && worse === "-4/dying/dying", { again, held, woken, standing, byHand, worse });
  await scout.update({ "system.hp.value": 3 });
  await turns(scout, "3/healthy/");
  await scout.toggleStatusEffect("unconscious", { active: true });
  await scout.update({ "system.hp.value": 0, "system.knockedOut": true });
  const own = await turns(scout, "0/unconscious/"), count = () => scout.effects.filter((e) => e.statuses.has("unconscious")).length, one = count();
  await scout.toggleStatusEffect("unconscious", { active: false });
  const cleared = await turns(scout, "0/staggered/staggered");
  check("an Unconscious the GM put on before the knock-out is the only one, and taking it off once wakes them", own === "0/unconscious/" && one === 1 && cleared === "0/staggered/staggered" && count() === 0, { own, one, cleared, left: count() });
  await onScout("undo");
  await scout.update({ "system.hp.value": -4 });
  await scout.update({ "system.dying": { rounds: 1, healed: false, damaged: false } });
  await onScout("apply");
  const still = [state(scout), scout.system.dying.rounds, scout.system.dying.damaged].join();
  check("Stun does nothing more to one who is Dying: no hit points, and not damaged for the next roll", still === "-4/dying/dying,1,false", { still });
  await onScout("undo");
  await scout.update({ "system.hp.value": 25 });

  const [ion] = await attacker.createEmbeddedDocuments("Item", [{ name: "Ion Pistol", type: "weapon", system: { category: "ranged", group: "pistols", damage: "9d6", damageTypes: ["Ion"] } }]);
  target(droid, scout);
  for (const end = Date.now() + 5000; !weaponRow("Ion Pistol") && Date.now() < end;) await tick();
  const a3 = await attack("Ion Pistol", 19);
  const d3 = await press(a3.el, 'button[data-hc="damage"]', "createChatMessage");
  el = await shown(d3);
  const ionRows = rows(el), model = tokenOf(droid).document.actor;
  await model.update({ "system.hp.value": 4 });
  await press(el, rowButton(droid, "apply"));
  const shut = await turns(model, "0/unconscious/unconscious");
  check("Ion knocks a droid out at 0 the same way, on its own token, and does nothing to a person", shut === "0/unconscious/unconscious" && droid.system.hp.value === 20 && ionRows[1].n === "0" && ionRows[1].chips.includes("Organic: immune to Ion"), { shut, base: droid.system.hp.value, ionRows });
  await model.update({ "system.hp.value": 20 });
  await ion.delete();
  }

  // The card's look: its head, and the list a click opens.
  target(trooper);
  const look = await attack("Lightsaber", reflex(trooper) - saberBonus);
  const folded = (card) => ({ open: !card.querySelector(".sum").hidden, says: [".res", ".more"].map((s) => card.querySelector(s).getAttribute("aria-expanded")).join() });
  const head = look.el.querySelector(".message-header"), art = head.querySelector(".hc-art");
  check("the head: the speaker's name, the weapon, what it is, and with no picture of its own the speaker's face; Foundry's flavor line and roll are not shown",
    head.querySelector(".message-sender").textContent.trim() === "Cards Attacker" && head.querySelector(".card-title h4").textContent === "Lightsaber" && [...head.querySelectorAll(".tag:not(.quiet)")].map((t) => t.textContent).join() === "Melee attack,Energy"
    && art.matches(".face") && art.getAttribute("src") === head.querySelector(".hc-token").getAttribute("src") && [".flavor-text", ".dice-roll"].every((s) => getComputedStyle(look.el.querySelector(s)).display === "none"),
    { head: head.textContent.replace(/\s+/g, " ").trim(), art: art.getAttribute("src") });
  const list = () => [...look.el.querySelectorAll(".sum > div")].map((d) => [d.querySelector("span").firstChild.textContent, Number(d.querySelector("b").textContent)]);
  const parts = list(), closed = folded(look.el);
  look.el.querySelector(".res").click();
  const opened = folded(look.el);
  look.el = await shown(look.message);
  const kept = folded(look.el);
  look.el.querySelector(".more").click();
  const shut = folded(look.el);
  check("a click on the result opens every die and bonus, which add up to the total; it stays open when the card is drawn again, and a click on its row closes it",
    !closed.open && closed.says === "false,false" && opened.open && opened.says === "true,true" && kept.open && !shut.open && shut.says === "false,false"
    && parts[0][0] === "1d20" && parts.at(-1)[0] === "Total" && parts.at(-1)[1] === look.message.rolls[0].total && parts.slice(0, -1).reduce((n, [, v]) => n + v, 0) === parts.at(-1)[1] && parts.length > 2,
    { closed, opened, kept, shut, parts });

  // Nothing targeted: no verdict, and the damage waits for a token.
  target();
  const bareAttack = await attack("Lightsaber", 12);
  const bareOut = [".word", ".sub"].map((s) => bareAttack.el.querySelector(`.out ${s}`)?.textContent);
  const bareDamage = await shown(await press(bareAttack.el, 'button[data-hc="damage"]', "createChatMessage"));
  check("with nothing targeted the attack reads vs Reflex, No target, and its damage asks for a token", bareOut.join() === "vs Reflex,No target" && bareDamage.querySelector(".hc-body")?.textContent.trim() === "Select a token to apply this damage to it" && !bareDamage.querySelector(".dmg-row"),
    { out: bareOut, body: bareDamage.querySelector(".hc-body")?.textContent.trim() });

  // A card from before the list: no labels on its dice, no damage before the critical, no picture.
  const before = await new Roll("(3d8 + 2) * 2").evaluate();
  const stored = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: attacker }), rolls: [before], flavor: "Lightsaber damage",
    content: `<div class="holocron holocron-card"><div class="card-title"><h4>Lightsaber damage</h4><div class="tags"><span class="tag type-energy">Energy</span><span class="tag">Critical</span></div></div>${await before.render()}<div class="hc-extra"></div><div class="hc-live"></div></div>`,
    flags: { holocron: { damage: { weapon: "Lightsaber", type: "Energy", group: "lightsabers", halfOnMiss: false, total: before.total, crit: true, attackId: null, targets: [{ name: "Cards Scout", uuid: tokenOf(scout).document.uuid, outcome: "crit" }], applied: [], selected: null } } },
  });
  const past = await shown(stored), old1 = rows(past)[0];
  check("a critical from before gets the new look: its title, the damage before the critical, its sum, and Apply",
    past.querySelector(".message-header h4:not(.message-sender)")?.textContent === "Lightsaber damage" && past.querySelector(".x2")?.textContent === `${before.total / 2} x2Critical` && past.querySelector(".total")?.textContent === String(before.total)
    && [...past.querySelectorAll(".sum > div > span")].map((s) => s.firstChild.textContent).join() === "3d8,Modifier,Before the critical,Critical,Total" && old1?.n === String(before.total) && old1.button === "Apply", { row: old1, times: past.querySelector(".x2")?.textContent });

  // Without Armor Proficiency the same card gives the trooper no DR; with the feat back, it does.
  await trooper.items.getName("Armor Proficiency").delete();
  const bare = rows(await shown(d2))[0];
  await trooper.createEmbeddedDocuments("Item", [{ name: "Armor Proficiency", type: "feat", system: {} }]);
  el = await shown(d2);
  check(`without Armor Proficiency the trooper's Battle Armor stops nothing (${g}); with the feat back, ${g - 2}`,
    bare?.n === String(g) && !bare.chips.some((c) => c.includes("DR")) && rows(el)[0]?.n === String(g - 2), { bare, back: rows(el)[0] });

  // 5. Apply all applies the two open rows.
  await press(el, 'button[data-hc="apply-all"]');
  el = await shown(d2);
  r = rows(el);
  check(`Apply all: trooper ${g - 2} (5 temporary, then 30 to ${30 - (g - 2 - 5)}), scout ${g} (25 to ${25 - g}); both rows read Took with Undo`,
    trooper.system.hp.value === 30 - (g - 2 - 5) && trooper.system.hp.temp === 0 && scout.system.hp.value === 25 - g
    && r[0].button === "Undo" && r[1].button === "Undo" && r[1].chips.includes(`Took ${g} (HP 25 to ${25 - g})`),
    { trooper: hp(trooper), scout: hp(scout), rows: r });
  for (const a of [trooper, scout]) {
    await press(el, `button[data-hc="undo"][data-uuid="${tokenOf(a).document.uuid}"]`);
    el = await shown(d2);
  }
  check("undoing both puts the trooper and the scout back", trooper.system.hp.value === 30 && trooper.system.hp.temp === 5 && scout.system.hp.value === 25,
    { trooper: hp(trooper), scout: hp(scout) });

  // 6. Damage from the sheet with no attack: its popup rolls a normal hit or a critical. Normal, nothing targeted.
  target();
  const askAndRoll = async (answer, ...faces) => {
    const dialog = waitHook("renderApplicationV2", (app) => app.title === "Blaster Pistol: damage");
    const created = waitHook("createChatMessage");
    weaponRow("Blaster Pistol").querySelector('[data-action="damage"]').click();
    const app = await dialog;
    const buttons = [...app.element.querySelectorAll(".roll-foot button")], offered = buttons.map((b) => b.textContent.trim());
    force(6, ...faces);
    buttons[answer === "crit" ? 1 : 0].click();
    const message = await created;
    return { message, offered };
  };
  const p1 = await askAndRoll("normal", 3, 3, 3);
  const pistol = p1.message.rolls[0]?.total;
  el = await shown(p1.message);
  check(`the sheet's Damage opens its popup, with a normal hit or a critical; normal rolls 3d6 + DEX (${pistol}) with no target rows`,
    p1.offered.length === 2 && p1.offered[0].startsWith("Damage: 3d6") && p1.offered[1].startsWith("Critical") && pistol === 9 + attacker.system.scores.dex.mod && rows(el).length === 0,
    { offered: p1.offered, total: pistol, formula: p1.message.rolls[0]?.formula });

  // 7. The selected token: controlling the droid's unlinked token redraws the card with its row.
  const redrawn = waitHook("renderChatMessageHTML", (m) => m.id === p1.message.id);
  tokenOf(droid).control({ releaseOthers: true });
  await redrawn;
  el = await shown(p1.message);
  const sel = el.querySelector(".sel-row");
  check(`selecting the droid's token offers Apply ${pistol} and Half ${Math.floor(pistol / 2)}`,
    sel?.textContent.includes("Cards Droid") && sel.querySelector('[data-how="selected"]')?.textContent.trim() === `Apply ${pistol}`
    && sel.querySelector('[data-how="half"]')?.textContent.trim() === `Half ${Math.floor(pistol / 2)}`,
    { row: sel?.textContent.trim() });
  const synthetic = () => tokenOf(droid).document.actor;
  await press(el, '[data-hc="apply-selected"][data-how="selected"]');
  el = await shown(p1.message);
  check(`Apply hits the unlinked token's own actor (20 to ${20 - pistol}); the base actor keeps 20; the row reads Took with Undo`,
    synthetic().system.hp.value === 20 - pistol && droid.system.hp.value === 20 && el.querySelector(".sel-row")?.textContent.includes(`Took ${pistol}`)
    && el.querySelector('[data-hc="undo-selected"]'),
    { token: synthetic().system.hp.value, base: droid.system.hp.value, row: el.querySelector(".sel-row")?.textContent.trim() });
  await press(el, '[data-hc="undo-selected"]');
  el = await shown(p1.message);
  check("Undo gives the token its 20 back and the row offers Apply again",
    synthetic().system.hp.value === 20 && el.querySelector('[data-hc="apply-selected"]'), { token: synthetic().system.hp.value });
  // Undo is not healing: a Dying character's rounds and its next roll go back to what they were.
  await synthetic().update({ "system.hp.value": -3 });
  await synthetic().update({ "system.dying.rounds": 1 });
  const dying = () => { const { rounds, healed, damaged } = synthetic().system.dying; return [synthetic().system.hp.value, rounds, healed, damaged].join(); };
  el = await shown(p1.message);
  await press(el, '[data-hc="apply-selected"][data-how="selected"]');
  const marked = dying();
  el = await shown(p1.message);
  await press(el, '[data-hc="undo-selected"]');
  const restored = dying();
  check("damage on a Dying token marks it damaged, and Undo takes the mark back without counting as healing", marked === `${-3 - pistol},1,false,true` && restored === "-3,1,false,false", { marked, restored });
  await synthetic().update({ "system.hp.value": 20 });
  canvas.tokens.releaseAll();

  // 8. Critical from the sheet: the whole result doubles, and the card gives the damage before it.
  const p2 = await askAndRoll("crit", 6, 6, 6);
  el = await shown(p2.message);
  const tags = [...el.querySelectorAll(".card-title .tag")].map((t) => t.textContent.trim());
  const once = 18 + attacker.system.scores.dex.mod, times = el.querySelector(".x2")?.textContent.replace(/\s+/g, " ").trim();
  check("Critical doubles the whole result: (18 + DEX) x 2, titled Critical damage, with the damage before it beside the total",
    p2.message.rolls[0]?.total === once * 2 && tags.includes("Critical damage") && times === `${once} x2Critical` && el.querySelector(".total")?.textContent === String(once * 2),
    { total: p2.message.rolls[0]?.total, formula: p2.message.rolls[0]?.formula, tags, times });

  // 9. A natural 20 at the droid: Critical on the attack card, and its damage card doubles.
  target(droid);
  const a3 = await attack("Blaster Pistol", 20);
  const r3 = rows(a3.el);
  force(6, 2, 2, 2);
  const d3 = await press(a3.el, 'button[data-hc="damage"]', "createChatMessage");
  el = await shown(d3);
  check("a natural 20 reads Critical (natural 20 for the GM) and offers Roll critical damage, which doubles",
    r3[0]?.result === "Critical" && r3[0].text.includes("natural 20") && d3.rolls[0]?.total === (6 + attacker.system.scores.dex.mod) * 2
    && rows(el)[0]?.result === "Critical",
    { attack: r3, damage: d3.rolls[0]?.total, row: rows(el)[0] });

  // 10. The Play tab's type tag switches the pistol to Stun; Stun damage does nothing to the droid.
  const pistolItem = attacker.items.getName("Blaster Pistol");
  const switched = waitHook("updateItem");
  weaponRow("Blaster Pistol").querySelector('[data-action="cycleDamageType"]').click();
  await switched;
  await sheet.render({ force: true });
  const tagText = weaponRow("Blaster Pistol").querySelector('[data-action="cycleDamageType"]')?.textContent.trim();
  target(droid);
  const p3 = await askAndRoll("normal", 3, 3, 3);
  el = await shown(p3.message);
  const r4 = rows(el);
  check("the tag reads Stun after a click; the pistol's Stun damage card gives the droid 0 (immune)",
    pistolItem.system.damageType === "Stun" && tagText === "Stun" && r4[0]?.n === "0" && r4[0].chips.includes("Droid: immune to Stun") && r4[0].button === null,
    { stored: pistolItem.system.damageType, tagText, row: r4[0] });
  const back = waitHook("updateItem");
  weaponRow("Blaster Pistol").querySelector('[data-action="cycleDamageType"]').click();
  await back;
  check("a second click goes back to Energy", pistolItem.system.damageType === "Energy", { stored: pistolItem.system.damageType });

  // 11. Force Point reroll, from the chat log's right-click menu. The menu builds its items before
  // its open animation, so they are found by polling, then clicked.
  const REROLL = "Spend a Force Point: take a new roll";
  // A closed menu stays in the DOM until its close animation ends, and a new one replaces it only after
  // an await (core context-menu.mjs close, render), so the item must come from a menu that was not
  // there before this right-click: an old one belongs to another card.
  // The card is found by its message id at the moment of the right-click, and right-clicked again if
  // a re-render has replaced it: a detached element's event never reaches the chat log's listener.
  // A hidden tab never ends a menu's animated close: the menu stays, and so does the card's "context"
  // class, with which a right-click closes instead of opening (core context-menu.mjs _onActivate). So
  // end the animation, as a visible tab does; its _close then removes the menu. Right-click again if
  // no menu has appeared.
  const menuEntry = async (card) => {
    const id = card.dataset.messageId;
    for (const end = Date.now() + 5000; document.querySelector("#context-menu") && Date.now() < end; await tick()) {
      for (const animation of document.querySelector("#context-menu").getAnimations()) animation.finish();
    }
    const before = new Set(document.querySelectorAll("#context-menu"));
    let clicked = null;
    let sent = 0;
    // Bounded by time, not ticks: a hidden tab throttles timers, so twenty ticks can end too soon.
    for (const end = Date.now() + 10000; Date.now() < end;) {
      const open = [...document.querySelectorAll("#context-menu")].some((m) => !before.has(m));
      if (!clicked?.isConnected || (!open && Date.now() - sent > 1500)) {
        clicked = ui.chat.element.querySelector(`.message[data-message-id="${id}"]`);
        clicked?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }));
        sent = Date.now();
      }
      const menu = [...document.querySelectorAll("#context-menu")].find((m) => !before.has(m));
      const item = [...(menu?.querySelectorAll(".context-item") ?? [])].find((li) => li.textContent.trim() === REROLL);
      if (item) return item;
      await tick();
    }
    return null;
  };
  const fp = () => attacker.system.forcePoints.value;
  const tagsOf = (card) => [...card.querySelectorAll(".card-title .tag")].map((t) => t.textContent.trim());

  // An attack that misses both targets by one or more, its damage rolled (both rows 0), rerolled to a natural 20.
  target(trooper, droid);
  const a4 = await attack("Lightsaber", reflex(trooper) - saberBonus - 1);
  force(8, 5, 5, 5);
  const d4 = await press(a4.el, 'button[data-hc="damage"]', "createChatMessage");
  el = await shown(d4);
  const before4 = rows(el);
  const was4 = a4.message.rolls[0].total;
  const fp4 = fp();
  let entry = await menuEntry(await shown(a4.message));
  force(20, 20);
  const attackUpdated = waitHook("updateChatMessage", (m) => m.id === a4.message.id);
  const damageFollowed = waitHook("updateChatMessage", (m) => m.id === d4.id);
  entry?.click();
  await attackUpdated;
  await damageFollowed;
  const a4el = await shown(a4.message);
  el = await shown(d4);
  const after4 = rows(a4el), dmg4 = rows(el);
  check(`Force Point reroll of a missed attack to a natural 20: both targets Critical, tagged "Rerolled, was ${was4}", one Force Point spent; the damage card's rows turn to Hit (17, Apply), not doubled`,
    entry && before4.every((r) => r.result === "Miss" && r.n === "0") && after4.every((r) => r.result === "Critical") && tagsOf(a4el).includes(`Rerolled, was ${was4}`)
    && fp() === fp4 - 1 && a4el.querySelector('[data-hc="damage"]')?.textContent.trim() === "Roll critical damage" && !a4el.textContent.includes("Right-click")
    && dmg4[0]?.result === "Hit" && dmg4[0].n === "17" && dmg4[0].button === "Apply" && d4.rolls[0].total === 17,
    { entry: Boolean(entry), before: before4, after: after4, damage: dmg4, tags: tagsOf(a4el), fp: [fp4, fp()] });

  // A Force power: the first total reaches the 15 band only; the reroll reaches 20, so the bands move.
  const lift = attacker.items.getName("Probe Lift");
  const utf = attacker.system.skillTotals.useTheForce.total;
  force(20, 16 - utf);
  let created = waitHook("createChatMessage");
  sheet.element.querySelector(`[data-action="rollPower"][data-item-id="${lift.id}"]`).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true }));
  const p4 = await created;
  let pel = await shown(p4);
  const bandsOf = (card) => [...card.querySelectorAll(".ladder .band")].map((b) => (b.matches(".top") ? "reached" : b.matches(".met") ? "cleared" : "dim"));
  const b1 = bandsOf(pel), powerTotal = p4.rolls[0].total;
  entry = await menuEntry(pel);
  force(20, 20 - utf);
  // The Force Point and the card are two updates, so both are waited for.
  const spent = (m) => Promise.all([waitHook("updateChatMessage", (x) => x.id === m.id), waitHook("updateActor", (a) => a.id === attacker.id)]);
  let updated = spent(p4);
  entry?.click();
  await updated;
  pel = await shown(p4);
  check(`power card: titled with the power and its tags; the reroll redraws the bands (Medium reached at ${powerTotal}, then Large reached and Medium cleared at ${p4.rolls[0].total})`,
    pel.querySelector(".card-title h4")?.textContent.trim() === "Probe Lift" && tagsOf(pel).includes("Telekinetic") && tagsOf(pel).includes("Standard")
    && JSON.stringify(b1) === '["reached","dim","dim"]' && JSON.stringify(bandsOf(pel)) === '["cleared","reached","dim"]'
    && JSON.stringify(p4.getFlag("holocron", "power")?.reached) === "[1]" && tagsOf(pel).includes(`Rerolled, was ${powerTotal}`) && fp() === fp4 - 2,
    { before: b1, after: bandsOf(pel), tags: tagsOf(pel), reached: p4.getFlag("holocron", "power")?.reached, fp: fp() });

  // A skill check: Perception rerolled from a 5 to a 15, which spends the last Force Point.
  force(20, 5);
  created = waitHook("createChatMessage");
  sheet.element.querySelector('[data-action="rollSkill"][data-skill="perception"]').dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true }));
  const c4 = await created;
  let cel = await shown(c4);
  const c1 = c4.rolls[0].total;
  entry = await menuEntry(cel);
  force(20, 15);
  updated = spent(c4);
  entry?.click();
  await updated;
  cel = await shown(c4);
  check(`skill card: titled Perception; the reroll takes ${c1} to ${c1 + 10} and spends the last Force Point`,
    cel.querySelector(".card-title h4")?.textContent.trim() === "Perception" && c4.rolls[0].total === c1 + 10 && c4.getFlag("holocron", "check")?.total === c1 + 10
    && tagsOf(cel).includes(`Rerolled, was ${c1}`) && fp() === 0, { before: c1, after: c4.rolls[0].total, tags: tagsOf(cel), fp: fp() });

  // With no Force Point left the entry warns and changes nothing: the forced die stays unused.
  entry = await menuEntry(cel);
  force(20, 1);
  entry?.click();
  // The warning is the sign the click was handled; only after it is "nothing changed" a finding.
  const warned = () => document.querySelector("#notifications")?.textContent.includes("has no Force Points left");
  for (const end = Date.now() + 3000; !warned() && Date.now() < end;) await tick();
  check("with no Force Points the reroll warns and changes nothing", entry && warned() && c4.rolls[0].total === c1 + 10 && forced.length === 1 && fp() === 0,
    { warned: warned(), total: c4.rolls[0].total, unusedDice: forced.length });
  forced.length = 0;

  // 11a. With 3D dice: a stand-in for Dice So Nice's two calls, whose dice land when the check says.
  // (The module itself is off in this world.) A reroll changes nothing until its dice land, a second
  // one on the same card in the meantime does nothing, and a throw that fails still rerolls.
  const pollFor = async (test, ms = 5000) => {
    for (const end = Date.now() + ms; !test() && Date.now() < end;) await tick();
    return Boolean(test());
  };
  const hadDice3d = game.dice3d;
  const thrown = [];
  let land = null;
  await attacker.update({ "system.forcePoints.value": 3 });
  game.dice3d = {
    waitFor3DAnimationByMessageID: async () => true,
    animateRoll: (roll, message) => {
      thrown.push({ total: roll.total, card: message.id });
      return new Promise((resolve) => { land = resolve; });
    },
  };
  try {
    const old = c4.rolls[0].total;
    const base = c1 - 5;
    entry = await menuEntry(cel);
    force(20, 9);
    entry?.click();
    await pollFor(() => land);
    entry = await menuEntry(cel);
    entry?.click();
    await pollFor(() => thrown.length > 1, 1000);
    const flying = { total: c4.rolls[0].total, text: (await shown(c4)).querySelector(".res .total")?.textContent.trim(), fp: fp(), thrown: [...thrown], offered: Boolean(entry) };
    updated = waitHook("updateChatMessage", (m) => m.id === c4.id);
    land?.(true);
    await updated;
    check(`3D dice: while the reroll's ${base + 9} is in the air the card keeps ${old}, a second reroll of it does nothing, and one Force Point is spent; it changes when they land`,
      flying.total === old && flying.text === String(old) && flying.fp === 2 && flying.offered && JSON.stringify(flying.thrown) === JSON.stringify([{ total: base + 9, card: c4.id }]) && c4.rolls[0].total === base + 9 && fp() === 2,
      { flying, after: c4.rolls[0].total, fp: fp() });
    game.dice3d.animateRoll = () => Promise.reject(new Error("a throw that fails, on purpose"));
    entry = await menuEntry(cel);
    force(20, 11);
    updated = waitHook("updateChatMessage", (m) => m.id === c4.id);
    entry?.click();
    await updated;
    check("a 3D throw that fails still rerolls the card", c4.rolls[0].total === base + 11 && fp() === 1, { total: c4.rolls[0].total, fp: fp() });
  } finally {
    game.dice3d = hadDice3d;
    await attacker.update({ "system.forcePoints.value": 0 });
  }
  forced.length = 0;

  // 11b. Dueling Stance (mockup 2, item 4). The GM owns the Jedi, so the prompt opens on this client.
  const isPrompt = (app) => app?.options?.classes?.includes("hc-reaction-prompt");
  const usesOf = () => jedi.getFlag("holocron", "dueling")?.uses ?? 0;
  const jediReflex = reflex(jedi);
  // Attacks the Jedi with a weapon, its d20 set so the total is `over` above the Jedi's Reflex; resolves
  // with the attack card and the prompt that opened (null after 3 seconds without one).
  const duelAttack = async (weapon, over) => {
    target(jedi);
    const prompted = waitHook("renderDialogV2", isPrompt, 3000);
    const a = await attack(weapon, jediReflex - bonusOf(weapon) + over);
    return { ...a, prompt: await prompted };
  };
  const promptText = (app) => app?.element.querySelector(".hc-reaction")?.textContent.replace(/\s+/g, " ").trim();
  // The use is counted after the card is made, so a reaction also waits for the Jedi's update.
  const answer = async (app, action, ...faces) => {
    if (!app) return null;
    force(20, ...faces);
    const made = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "reaction")), action === "no" ? 3000 : 20000);
    const counted = action === "no" ? null : waitHook("updateActor", (a) => a.id === jedi.id);
    app.element.querySelector(`button[data-action="${action}"]`)?.click();
    const [card] = await Promise.all([made, counted]);
    return card;
  };
  const utfJedi = jedi.system.skillTotals.useTheForce.total;

  // The prompt says what the attack rolled, so it waits for the attack's 3D dice.
  let settle = null;
  game.dice3d = { waitFor3DAnimationByMessageID: () => new Promise((resolve) => { settle = resolve; }) };
  try {
    const openPrompts = () => [...foundry.applications.instances.values()].filter(isPrompt).length;
    target(jedi);
    await attack("Blaster Pistol", jediReflex - bonusOf("Blaster Pistol") + 2);
    await pollFor(() => openPrompts() > 0, 1000);
    const early = openPrompts();
    const prompted = waitHook("renderDialogV2", isPrompt, 3000);
    settle?.(true);
    const late = await prompted;
    check("3D dice: the Dueling Stance prompt opens once the attack's dice have landed, not before", early === 0 && Boolean(late), { early, opened: Boolean(late) });
    await answer(late, "no");
  } finally {
    game.dice3d = hadDice3d;
  }

  // Flat-footed: hit through the lost Dexterity, named on the card, with no prompt.
  await jedi.toggleStatusEffect("flatFooted", { active: true });
  const kf = await duelAttack("Blaster Pistol", 2);
  await jedi.toggleStatusEffect("flatFooted", { active: false });
  check("a flat-footed Jedi gets no Block or Deflect prompt, and the card says why its Reflex is lower",
    kf.message.getFlag("holocron", "attack").targets[0].reflexWhy === "Flat-footed" && kf.message.getFlag("holocron", "attack").targets[0].outcome === "hit" && !kf.prompt,
    { target: kf.message.getFlag("holocron", "attack").targets[0], prompt: Boolean(kf.prompt) });

  // Conditions on the target: Prone melee +5 and ranged -5, Helpless melee +5 and DEX 0, Defensive Stance +5
  // to Reflex and no reactions. A total 5 short of Reflex is a hit where the +5 counts.
  const jediDex = jedi.system.scores.dex.mod;
  const struck = async (condition, weapon, over) => {
    await jedi.toggleStatusEffect(condition, { active: true });
    const { message, prompt } = await duelAttack(weapon, over);
    await jedi.toggleStatusEffect(condition, { active: false });
    if (prompt) await answer(prompt, "no");
    const { bonus = 0, why = "", outcome, reflex: value, reflexWhy = "" } = message.getFlag("holocron", "attack").targets[0];
    return [bonus, why, outcome, value - jediReflex, reflexWhy, Boolean(prompt)];
  };
  const seen = {
    "prone, lightsaber 5 short": await struck("prone", "Lightsaber", -5), "prone, pistol 4 over": await struck("prone", "Blaster Pistol", 4),
    "helpless, lightsaber": await struck("helpless", "Lightsaber", 0), "stance, pistol 5 over": await struck("defensiveStance", "Blaster Pistol", 5),
    "pinned, pistol": await struck("pinned", "Blaster Pistol", 0),
  };
  const dexLost = Math.max(0, jediDex);
  check("a target's conditions: Prone, Helpless, Defensive Stance and Pinned change the attack, its Reflex and the prompt, and the card names them", JSON.stringify(seen) === JSON.stringify({
    "prone, lightsaber 5 short": [5, "Prone", "hit", 0, "", true], "prone, pistol 4 over": [-5, "Prone", "miss", 0, "", false],
    "helpless, lightsaber": [5, "Helpless", "hit", -5 - jediDex, "Helpless", false], "stance, pistol 5 over": [0, "", "hit", 5, "", false],
    "pinned, pistol": [0, "", "hit", dexLost ? -dexLost : 0, "Pinned", false],
  }), { seen, jediDex });

  // A pistol hit: the Deflect prompt, no penalty yet; a natural 20 negates it.
  const k1 = await duelAttack("Blaster Pistol", 2);
  const k1Text = promptText(k1.prompt);
  const re1 = await answer(k1.prompt, "react", 20);
  let k1Card = await shown(k1.message);
  check(`a hit on a Jedi with Dueling Stance and a lightsaber in hands prompts Deflect at +${utfJedi} against the attack total; a success reads Deflected and counts one use`,
    k1.prompt && k1Text.includes(`Deflect: Use the Force +${utfJedi} against DC ${k1.message.rolls[0].total}`) && k1Text.includes("Uses since your last turn: 0")
    && re1?.getFlag("holocron", "reaction")?.success === true && rows(k1Card)[0]?.result === "Deflected" && usesOf() === 1,
    { prompt: k1Text, reaction: re1?.getFlag("holocron", "reaction"), row: rows(k1Card)[0], uses: usesOf() });
  force(6, 3, 3, 3);
  const k1Damage = await press(k1Card, 'button[data-hc="damage"]', "createChatMessage");
  el = await shown(k1Damage);
  check("its damage card gives the Jedi 0: Negated, Dueling Stance: negated, no Apply",
    rows(el)[0]?.result === "Negated" && rows(el)[0].n === "0" && rows(el)[0].chips.includes("Dueling Stance: negated") && rows(el)[0].button === null, { row: rows(el)[0] });

  // A lightsaber hit: Block at -5 for the earlier use; a natural 1 fails and the hit stands.
  const k2 = await duelAttack("Lightsaber", 2);
  const k2Text = promptText(k2.prompt);
  const r2 = await answer(k2.prompt, "react", 1);
  let k2Card = await shown(k2.message);
  check(`a melee hit prompts Block, -5 for one earlier use; a failure leaves the hit (${1 + utfJedi - 5} against DC ${k2.message.rolls[0].total})`,
    k2Text?.includes("Block: Use the Force") && k2Text.includes("-5") && k2Text.includes("Uses since your last turn: 1")
    && r2?.rolls[0].total === 1 + utfJedi - 5 && r2.getFlag("holocron", "reaction")?.success === false && rows(k2Card)[0]?.result === "Hit" && usesOf() === 2,
    { prompt: k2Text, total: r2?.rolls[0].total, row: rows(k2Card)[0], uses: usesOf() });

  // A Force Point reroll of the failed Block to a natural 20 negates the attack after all.
  const jediFp = jedi.system.forcePoints.value;
  entry = await menuEntry(await shown(r2));
  // Forced only once the entry is found, so a missing menu cannot leave a die for a later roll.
  if (entry) {
    force(20, 20);
    const k2Updated = Promise.all([waitHook("updateChatMessage", (m) => m.id === r2.id), waitHook("updateActor", (a) => a.id === jedi.id)]);
    entry.click();
    await k2Updated;
  }
  k2Card = await shown(k2.message);
  check("a Force Point reroll of the Block to a natural 20 turns the attack card's row to Blocked and spends the Jedi's Force Point",
    entry && r2.getFlag("holocron", "reaction")?.success === true && rows(k2Card)[0]?.result === "Blocked" && jedi.system.forcePoints.value === jediFp - 1,
    { entry: Boolean(entry), reaction: r2.getFlag("holocron", "reaction"), row: rows(k2Card)[0], fp: [jediFp, jedi.system.forcePoints.value] });

  // Soresu: the failed Deflect is rerolled once, for free.
  await jedi.createEmbeddedDocuments("Item", [{ name: "Soresu", type: "talent", system: {} }]);
  const k3 = await duelAttack("Blaster Pistol", 0);
  const k3Text = promptText(k3.prompt);
  const soresuDone = waitHook("updateChatMessage", (m) => Boolean(m.getFlag("holocron", "reaction")?.soresuUsed) && m.rolls[0].total !== 2 + utfJedi - 10);
  const re3 = await answer(k3.prompt, "react", 2, 20);
  await soresuDone;
  const r3Card = await shown(re3);
  check(`Soresu: Deflect at -10 fails at ${2 + utfJedi - 10}, is rerolled for free to ${20 + utfJedi - 10} and succeeds; the prompt said so`,
    k3Text?.includes("-10") && k3Text.includes("Soresu: a failed check is rerolled") && re3.rolls[0].total === 20 + utfJedi - 10
    && re3.getFlag("holocron", "reaction")?.success === true && tagsOf(r3Card).includes(`Soresu reroll, was ${2 + utfJedi - 10}`)
    && rows(await shown(k3.message))[0]?.result === "Deflected" && jedi.system.forcePoints.value === jediFp - 1,
    { prompt: k3Text, total: re3.rolls[0].total, tags: tagsOf(r3Card), fp: jedi.system.forcePoints.value });

  // Shii-Cho: -2 for each earlier use instead of -5, so three uses cost 6, not 15; with Soresu also
  // held, a failed check is rerolled at the same -6.
  await jedi.createEmbeddedDocuments("Item", [{ name: "Shii-Cho", type: "talent", system: {} }]);
  const ks = await duelAttack("Blaster Pistol", 0);
  const ksText = promptText(ks.prompt);
  const ksSoresu = waitHook("updateChatMessage", (m) => Boolean(m.getFlag("holocron", "reaction")?.soresuUsed) && m.rolls[0].total !== 1 + utfJedi - 6);
  const reS = await answer(ks.prompt, "react", 1, 20);
  await ksSoresu;
  check(`Shii-Cho: three earlier uses cost -6, not -15 (the prompt says so); with Soresu the failed ${1 + utfJedi - 6} is rerolled at the same -6 to ${20 + utfJedi - 6}`,
    ksText?.includes("-6") && !ksText.includes("-15") && ksText.includes("Uses since your last turn: 3 (Shii-Cho: -2 each)")
    && reS?.rolls[0].formula.includes("6[Dueling Stance, used 3 times (Shii-Cho)]") && reS.rolls[0].total === 20 + utfJedi - 6
    && reS.getFlag("holocron", "reaction")?.success === true && usesOf() === 4,
    { prompt: ksText, formula: reS?.rolls[0].formula, total: reS?.rolls[0].total, uses: usesOf() });

  // Don't react: no card, no use.
  const k4 = await duelAttack("Blaster Pistol", 1);
  const re4 = await answer(k4.prompt, "no");
  check("Don't react posts nothing and counts no use; the hit stands", k4.prompt && re4 === null && usesOf() === 4 && rows(await shown(k4.message))[0]?.result === "Hit",
    { posted: re4?.id, uses: usesOf() });

  // A lightsaber not in hands is not ignited: no prompt. Its carry button on the sheet, as a player:
  // In hands, Stowed, then Carried, then In hands again.
  const saber = jedi.items.getName("Lightsaber");
  await jedi.sheet.render({ force: true });
  const carryClick = async () => {
    const changed = waitHook("updateItem", (i) => i.id === saber.id);
    jedi.sheet.element.querySelector(`[data-action="cycleCarry"][data-item-id="${saber.id}"]`)?.click();
    await changed;
    return saber.system.carry;
  };
  const putAway = await carryClick();
  const k5 = await duelAttack("Blaster Pistol", 1);
  check("with the lightsaber stowed from the sheet, not in hands, there is no prompt", putAway === "stowed" && k5.prompt === null, { putAway, prompted: Boolean(k5.prompt) });
  const drawn = [await carryClick(), await carryClick()];
  await jedi.sheet.close();
  check("the sheet's carry button puts the lightsaber back: Carried, then In hands", JSON.stringify(drawn) === '["carried","hands"]', { drawn });

  // The count starts again at the start of the Jedi's turn, not the attacker's.
  const combat = await Combat.create({ scene: scene.id, flags: FLAG });
  await combat.createEmbeddedDocuments("Combatant", [
    { tokenId: tokenOf(attacker).id, sceneId: scene.id, actorId: attacker.id, initiative: 20 },
    { tokenId: tokenOf(jedi).id, sceneId: scene.id, actorId: jedi.id, initiative: 10 },
  ]);
  await combat.startCombat();
  const firstUp = combat.combatant?.actor?.name;
  const usesOnAttackerTurn = usesOf();
  const reset = waitHook("updateActor", (a) => a.id === jedi.id);
  await combat.nextTurn();
  await reset;
  check("in combat the count survives the attacker's turn and starts again at the Jedi's", firstUp === "Cards Attacker" && usesOnAttackerTurn === 4 && combat.combatant?.actor?.id === jedi.id && usesOf() === 0,
    { firstUp, usesOnAttackerTurn, now: combat.combatant?.actor?.name, uses: usesOf() });
  await combat.delete();

  // Redirection Stance: one free counter-attack per turn after a negated attack.
  await jedi.createEmbeddedDocuments("Item", [{ name: "Redirection Stance", type: "talent", system: {} }]);
  const counterButton = (card) => card?.querySelector('button[data-hc="counter"]')?.textContent.trim() ?? null;
  const k6 = await duelAttack("Blaster Pistol", 1);
  const re6 = await answer(k6.prompt, "react", 20);
  let re6Card = await shown(re6);
  const offered6 = counterButton(re6Card);
  // Redirect Shot at the trooper: the Jedi's own ranged attack, BAB + DEX, no weapon-group bonus.
  target(trooper);
  force(20, 15);
  const redirected = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "attack")));
  re6Card.querySelector('button[data-hc="counter"]')?.click();
  const rd = await redirected;
  const rdFlag = rd?.getFlag("holocron", "attack");
  const jediRanged = jedi.system.bab + jedi.system.scores.dex.mod;
  await waitHook("updateActor", (a) => a.id === jedi.id, 3000);
  re6Card = await shown(re6);
  check(`a deflected pistol bolt offers "send the bolt back"; it is the Jedi's ranged attack (+${jediRanged}) at the trooper, and the counter is then used`,
    offered6 === "Redirection Stance: send the bolt back" && rd?.speaker.actor === jedi.id && rdFlag?.weapon === "Redirected Blaster Pistol bolt" && rdFlag.bonus === jediRanged
    && rdFlag.targets[0]?.name === "Cards Trooper" && rdFlag.redirectFrom === attacker.uuid && counterButton(re6Card) === null && jedi.getFlag("holocron", "dueling")?.counter === true,
    { offered: offered6, flag: rdFlag && { weapon: rdFlag.weapon, bonus: rdFlag.bonus, target: rdFlag.targets[0]?.name, from: rdFlag.redirectFrom }, jediRanged, after: counterButton(re6Card) });
  // Its damage is the bolt's: the attacker's pistol damage, dice and modifiers.
  const pistolFlat = Number(weaponRow("Blaster Pistol").querySelectorAll(".meta b")[1].textContent.split("+")[1] ?? 0);
  force(6, 4, 4, 4);
  const rdDamage = await press(await shown(rd), 'button[data-hc="damage"]', "createChatMessage");
  check(`the redirected bolt's damage is the attacker's pistol damage: 12 + ${pistolFlat}, posted by the Jedi`,
    rdDamage?.rolls[0].total === 12 + pistolFlat && rdDamage.speaker.actor === jedi.id, { total: rdDamage?.rolls[0].total, formula: rdDamage?.rolls[0].formula });

  // The same turn, a second Deflect offers no counter.
  const k7 = await duelAttack("Blaster Pistol", 1);
  const re7 = await answer(k7.prompt, "react", 20);
  check("a second deflect in the same turn offers no counter-attack", re7?.getFlag("holocron", "reaction")?.success && counterButton(await shown(re7)) === null, { button: counterButton(await shown(re7)) });

  // A new turn (the reset is tested above; here it is set by hand): a Block offers Riposte at the attacker.
  await jedi.unsetFlag("holocron", "dueling");
  const k8 = await duelAttack("Lightsaber", 1);
  const re8 = await answer(k8.prompt, "react", 20);
  const re8Card = await shown(re8);
  const offered8 = counterButton(re8Card);
  force(20, 15);
  const riposted = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "attack")));
  // The counter is marked used after the attack card exists; the next step's reset must come after it.
  const ripostedUsed = waitHook("updateActor", (a) => a.id === jedi.id && a.getFlag("holocron", "dueling")?.counter === true);
  re8Card.querySelector('button[data-hc="counter"]')?.click();
  const [rp] = await Promise.all([riposted, ripostedUsed]);
  const rpFlag = rp?.getFlag("holocron", "attack");
  check("a successful Block offers Riposte: the Jedi's lightsaber attack against the attacker",
    offered8 === "Redirection Stance: Riposte" && rp?.speaker.actor === jedi.id && rpFlag?.weapon === "Lightsaber" && rpFlag.targets[0]?.name === "Cards Attacker" && !rpFlag.redirectFrom,
    { offered: offered8, flag: rpFlag && { weapon: rpFlag.weapon, target: rpFlag.targets[0]?.name } });

  // A Riposte is an attack with a Lightsaber in hands: one that floats Blocks, and has no Riposte.
  await jedi.unsetFlag("holocron", "dueling");
  const jediSaber = jedi.items.find((i) => i.type === "weapon");
  await jediSaber.update({ "system.carry": "floating" });
  const afloat = await duelAttack("Lightsaber", 1);
  const ref = await answer(afloat.prompt, "react", 20);
  check("a Block with only a floating Lightsaber offers no Riposte", ref?.getFlag("holocron", "reaction")?.success && counterButton(await shown(ref)) === null, { success: ref?.getFlag("holocron", "reaction")?.success, button: counterButton(await shown(ref)) });
  await jediSaber.update({ "system.carry": "hands" });

  // An arrow is not a blaster bolt: deflected, but nothing to send back.
  await jedi.unsetFlag("holocron", "dueling");
  const k9 = await duelAttack("Bow", 1);
  const re9 = await answer(k9.prompt, "react", 20);
  check("a deflected arrow offers no Redirect Shot", re9?.getFlag("holocron", "reaction")?.success && counterButton(await shown(re9)) === null, { button: counterButton(await shown(re9)) });

  // Half damage on a miss (rulings.md, Combat): what misses can still be deflected, Grenades and Flamethrowers never, and Evasion takes none of it.
  const dealtTo = async (message) => {
    const posted = await press(await shown(message), 'button[data-hc="damage"]', "createChatMessage");
    return { row: rows(await shown(posted)).find((r) => r.text.includes("Cards Jedi")) ?? rows(await shown(posted))[0], total: posted.rolls[0].total };
  };
  await jedi.unsetFlag("holocron", "dueling");
  const letThrough = await duelAttack("Blaster Carbine", -1), letThroughText = promptText(letThrough.prompt);
  const letThroughCard = await answer(letThrough.prompt, "no"), letThroughDealt = await dealtTo(letThrough.message);
  const deflected = await duelAttack("Blaster Carbine", -1);
  const deflectCard = await answer(deflected.prompt, "react", 20), deflectDealt = await dealtTo(deflected.message);
  check("a Blaster Carbine that misses prompts Deflect, for it still deals half: half when let through, none when deflected",
    letThrough.message.getFlag("holocron", "attack").targets[0].outcome === "miss" && /It missed, and still deals half damage\./.test(letThroughText ?? "") && !letThroughCard
    && letThroughDealt.row?.n === String(Math.floor(letThroughDealt.total / 2)) && letThroughDealt.total > 1 && deflectCard?.getFlag("holocron", "reaction")?.success && deflectDealt.row?.n === "0" && deflectDealt.row.chips.includes("Dueling Stance: negated"),
    { text: letThroughText, letThroughDealt, deflectDealt });
  const pistolMiss = await duelAttack("Blaster Pistol", -1);
  check("a Blaster Pistol that misses deals nothing and prompts nothing", !pistolMiss.prompt, { prompted: Boolean(pistolMiss.prompt) });

  // A Repeating Cannon's burst is made at two targets or more: -5, and nothing to send back.
  await jedi.unsetFlag("holocron", "dueling");
  target(jedi, scout);
  const burstPrompt = waitHook("renderDialogV2", isPrompt, 3000);
  const burst = await attack("Repeating Cannon", jediReflex - (bonusOf("Repeating Cannon") - 5) + 1);
  const burstCard = await answer(await burstPrompt, "react", 20), burstFlag = burst.message.getFlag("holocron", "attack");
  check("a Repeating Cannon's burst can be deflected, and offers no Redirect Shot", burstFlag.square === true && burstFlag.targets[0].outcome === "hit" && burstCard?.getFlag("holocron", "reaction")?.success && counterButton(await shown(burstCard)) === null,
    { flag: { square: burstFlag.square, targets: burstFlag.targets.map((t) => t.outcome) }, reaction: burstCard?.getFlag("holocron", "reaction"), button: burstCard && counterButton(await shown(burstCard)) });

  const barred = {};
  for (const name of ["Grenade", "Flamethrower"]) for (const over of [1, -1]) {
    const thrown = await duelAttack(name, over);
    barred[`${name} ${over}`] = [thrown.message.getFlag("holocron", "attack").targets[0].outcome, Boolean(thrown.prompt)];
  }
  check("a Grenade and a Flamethrower prompt nothing, hit or miss", JSON.stringify(barred) === JSON.stringify({ "Grenade 1": ["hit", false], "Grenade -1": ["miss", false], "Flamethrower 1": ["hit", false], "Flamethrower -1": ["miss", false] }), barred);

  const [evasion] = await jedi.createEmbeddedDocuments("Item", [{ name: "Evasion", type: "talent", system: {} }]);
  const evaded = {};
  for (const name of ["Blaster Carbine", "Grenade", "Flamethrower"]) {
    const missed = await duelAttack(name, -1), { row } = await dealtTo(missed.message);
    evaded[name] = [Boolean(missed.prompt), row?.n, row?.chips];
  }
  const landed = {};
  for (const name of ["Blaster Carbine", "Repeating Cannon", "Grenade", "Flamethrower"]) {
    const hit = await duelAttack(name, 1);
    if (hit.prompt) await answer(hit.prompt, "no");
    const { row, total } = await dealtTo(hit.message), half = Math.floor(total / 2);
    landed[name] = [Boolean(hit.prompt), row?.n === String(total) ? "full" : row?.n === String(half) && row.chips.includes(`Evasion: half (${total} to ${half})`) ? "half" : row];
  }
  target(jedi, scout);
  const burstAsked = waitHook("renderDialogV2", isPrompt, 3000), second = await attack("Repeating Cannon", jediReflex - (bonusOf("Repeating Cannon") - 5) + 1);
  await answer(await burstAsked, "no");
  const spray = await press(await shown(second.message), 'button[data-hc="damage"]', "createChatMessage"), sprayRows = rows(await shown(spray)), sprayed = spray.rolls[0].total;
  await evasion.delete();
  check("with Evasion each deals nothing on a miss and prompts nothing",
    Object.values(evaded).every((e) => JSON.stringify(e) === JSON.stringify([false, "0", ["Evasion: no damage"]])), { evaded });
  check("with Evasion a Carbine's and a Repeating Cannon's shot that hit deal in full; a Grenade, a Flamethrower and a burst deal half, and the scout beside takes it all",
    JSON.stringify(landed) === JSON.stringify({ "Blaster Carbine": [true, "full"], "Repeating Cannon": [true, "full"], "Grenade": [false, "half"], "Flamethrower": [false, "half"] })
    && sprayRows[0]?.n === String(Math.floor(sprayed / 2)) && sprayRows[1]?.n === String(sprayed), { landed, sprayed, sprayRows });

  // 11c. First Aid from someone else ("Healed by someone", mockup 1): the scout's own sidebar card.
  const scoutSheet = scout.sheet;
  await scoutSheet.render({ force: true });
  const healText = () => scoutSheet.element.querySelector('[data-resource="firstAid"] .heals')?.textContent.trim();
  const flatHeal = Number(healText()?.split("+")[1] ?? 0);
  const maxHp = scout.system.hpMax.total;
  const firstAidOnce = async (over, face) => {
    const asked = waitHook("renderDialogV2", (app) => app.options.classes?.includes("hc-table"));
    const made = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "firstAid")));
    scoutSheet.element.querySelector('[data-action="firstAid"]')?.click();
    const app = await asked;
    const title = app?.element.querySelector(".window-title")?.textContent.trim();
    if (!app) return { title };
    app.element.querySelector('input[name="over"]').value = String(over);
    force(10, face);
    app.element.querySelector('button[data-action="heal"]').click();
    const message = await made;
    return { title, message, card: message ? await shown(message) : null };
  };
  await scout.update({ "system.hp.value": 10 });
  await scoutSheet.render();
  const fa1 = await firstAidOnce(3, 7);
  const fa1Expected = Math.min(maxHp, 10 + 7 + flatHeal + 3);
  check(`First Aid (DC 20, beaten by 3) heals 1d10 (7) + ${flatHeal} + 3: 10 to ${fa1Expected}, and the card says so`,
    fa1.title?.includes("DC 20") && fa1.message?.rolls[0].total === 7 + flatHeal + 3 && scout.system.hp.value === fa1Expected
    && fa1.card?.querySelector(".hc-extra .target")?.textContent.replace(/\s+/g, " ").trim() === `Hit points 10 to ${fa1Expected}Healed`,
    { title: fa1.title, heals: healText(), total: fa1.message?.rolls[0].total, hp: scout.system.hp.value, row: fa1.card?.querySelector(".hc-extra .target")?.textContent.replace(/\s+/g, " ").trim() });
  await scout.update({ "system.hp.value": -5 });
  await scoutSheet.render();
  const fa2 = await firstAidOnce(2, 4);
  check(`while Dying it is DC 30 and healing starts from 0: -5 to ${4 + flatHeal + 2}`,
    fa2.title?.includes("DC 30") && scout.system.hp.value === Math.min(maxHp, 4 + flatHeal + 2), { title: fa2.title, hp: scout.system.hp.value });
  await scout.update({ "system.hp.value": 25 });
  await scoutSheet.close();

  // 12. The sheet's settings gear (mockup 1): accent, portrait shape, dice at the table.
  const gear = sheet.element.querySelector('.window-header [data-action="sheetSettings"]');
  const dialogShown = waitHook("renderDialogV2");
  gear?.click();
  const settings = await dialogShown;
  const swatches = [...(settings?.element.querySelectorAll("[data-accent]") ?? [])].map((b) => b.getAttribute("aria-label"));
  const saving = () => waitHook("updateActor", (a) => a.id === attacker.id);
  let saved = saving();
  settings?.element.querySelector('[data-accent="#1fa39a"]')?.click();
  await saved;
  saved = saving();
  settings?.element.querySelector('[data-shape="square"]')?.click();
  await saved;
  saved = saving();
  const tableBox = settings?.element.querySelector('input[name="rollAtTable"]');
  if (tableBox) {
    tableBox.checked = true;
    tableBox.dispatchEvent(new Event("change", { bubbles: true }));
  }
  await saved;
  settings?.element.querySelector('button[data-action="done"]')?.click();
  await sheet.render();
  const rootStyle = getComputedStyle(sheet.element);
  const portrait = sheet.element.querySelector(".portrait");
  const settingParts = {
    gear: Boolean(gear),
    swatches: swatches.join() === "Purple,Teal,Crimson,Amber,Blue,Pale yellow",
    // The prepared value is a Color (ColorField); the stored one is the hex string.
    stored: attacker._source.system.appearance.accent === "#1fa39a",
    css: rootStyle.getPropertyValue("--hc-accent").trim() === "#1fa39a",
    on: rootStyle.getPropertyValue("--hc-on-accent").trim() === "#000000",
    shape: portrait?.dataset.shape === "square",
    radius: Boolean(portrait) && getComputedStyle(portrait).borderRadius === "6px",
    table: attacker.system.settings.rollAtTable === true,
  };
  check("the title bar's gear opens six accents; Teal becomes the sheet's accent with black text on it (6.8:1); Square shapes the portrait; the table switch is stored",
    Object.values(settingParts).every(Boolean), { ...settingParts, accent: attacker.system.appearance.accent, swatchList: swatches });

  // 13. Dice at the table. `fill` is a face, a total, "foundry", or null to close the entry.
  const tableEntry = async (trigger, fill) => {
    const asked = waitHook("renderDialogV2");
    const made = waitHook("createChatMessage", () => true, fill === null ? 3000 : 20000);
    trigger();
    const app = await asked;
    const what = app?.element.querySelector(".hc-table-entry")?.textContent.replace(/\s+/g, " ").trim();
    if (!app) return { message: await made, what };
    if (fill === null) await app.close();
    else if (fill === "foundry") app.element.querySelector('button[data-action="foundry"]').click();
    else {
      if (fill.face !== undefined) app.element.querySelector('input[name="face"]').value = String(fill.face);
      if (fill.total !== undefined) app.element.querySelector('input[name="total"]').value = String(fill.total);
      app.element.querySelector('button[data-action="enter"]').click();
    }
    return { message: await made, what };
  };
  const shiftClick = (selector) => () => sheet.element.querySelector(selector).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true }));
  const perception = shiftClick('.hc-sidebar [data-action="rollSkill"][data-skill="perception"]');
  const per = attacker.system.skillTotals.perception.total;
  const TABLE = "Rolled at the table";

  const t1 = await tableEntry(perception, { face: 17 });
  let tEl = t1.message ? await shown(t1.message) : null;
  check(`Perception at the table: face 17 gives ${17 + per} with a natural 17, tagged; the card's head takes the Teal accent`,
    t1.message?.rolls[0].total === 17 + per && t1.message.rolls[0].dice[0]?.total === 17 && tagsOf(tEl).includes(TABLE) && tEl.style.getPropertyValue("--speaker") === "#1fa39a",
    { total: t1.message?.rolls[0].total, natural: t1.message?.rolls[0].dice[0]?.total, tags: tEl && tagsOf(tEl), what: t1.what, speaker: tEl?.style.getPropertyValue("--speaker") });
  const t2 = await tableEntry(perception, { total: 23 });
  check("a finished total of 23 is the whole roll, with no die", t2.message?.rolls[0].total === 23 && t2.message.rolls[0].dice.length === 0, { total: t2.message?.rolls[0].total, formula: t2.message?.rolls[0].formula });
  force(20, 8);
  const t3 = await tableEntry(perception, "foundry");
  tEl = t3.message ? await shown(t3.message) : null;
  check(`Roll in Foundry rolls as usual (8 + ${per}), untagged`, t3.message?.rolls[0].total === 8 + per && !tagsOf(tEl).includes(TABLE), { total: t3.message?.rolls[0].total });
  const t4 = await tableEntry(perception, null);
  check("closing the entry posts nothing", t4.message === null, { posted: t4.message?.id });
  let asked = 0;
  const counting = Hooks.on("renderDialogV2", () => asked++);
  force(20, 11);
  const initiativeMade = waitHook("createChatMessage");
  shiftClick('.hc-sidebar [data-action="rollSkill"][data-skill="initiative"]')();
  const ini = await initiativeMade;
  Hooks.off("renderDialogV2", counting);
  check("Initiative never asks: it rolls in Foundry", ini && asked === 0 && ini.rolls[0].dice[0]?.total === 11, { asked, natural: ini?.rolls[0].dice[0]?.total });

  // An attack entered as a natural 20, then its critical damage entered as 12 for the 3d8.
  target(trooper);
  const t5 = await tableEntry(() => rollNow(weaponRow("Lightsaber").querySelector('[data-action="attack"]')), { face: 20 });
  tEl = t5.message ? await shown(t5.message) : null;
  const flatDamage = Number(weaponRow("Lightsaber").querySelectorAll(".meta b")[1].textContent.split("+")[1] ?? 0);
  const t6 = tEl ? await tableEntry(() => tEl.querySelector('button[data-hc="damage"]').click(), { face: 12 }) : {};
  check(`an attack entered as a natural 20 is a critical; its damage asks for "Total of your 3d8" and doubles 12 + ${flatDamage}`,
    rows(tEl)[0]?.result === "Critical" && tagsOf(tEl).includes(TABLE) && t6.what?.includes("Total of your 3d8") && t6.what.includes("critical")
    && t6.message?.rolls[0].total === (12 + flatDamage) * 2 && t6.message.rolls[0].formula.includes("12[3d8 rolled at the table]"),
    { attack: rows(tEl), what: t6.what, total: t6.message?.rolls[0].total, formula: t6.message?.rolls[0].formula });

  // A Force Point reroll at the table asks for the new face.
  await attacker.update({ "system.forcePoints.value": 1 });
  const t1Card = await shown(t1.message);
  entry = await menuEntry(t1Card);
  const rerollAsked = waitHook("renderDialogV2");
  entry?.click();
  const rerollApp = await rerollAsked;
  if (rerollApp) rerollApp.element.querySelector('input[name="face"]').value = "3";
  const rerolled = spent(t1.message);
  rerollApp?.element.querySelector('button[data-action="enter"]').click();
  await rerolled;
  const t1After = await shown(t1.message);
  check(`a Force Point reroll at the table takes the entered face: ${17 + per} to ${3 + per}, one table tag, the Force Point spent`,
    t1.message.rolls[0].total === 3 + per && tagsOf(t1After).filter((t) => t === TABLE).length === 1 && tagsOf(t1After).includes(`Rerolled, was ${17 + per}`) && fp() === 0,
    { total: t1.message.rolls[0].total, tags: tagsOf(t1After), fp: fp() });

  // Level up in Edit mode with a rolled hit die: the face is entered.
  // Waits for the control the last click should bring up: a render hook can be one queued earlier.
  const appears = async (selector) => {
    for (const end = Date.now() + 10000; Date.now() < end;) {
      const found = sheet.element.querySelector(selector);
      if (found) return found;
      await tick();
    }
    return null;
  };
  (await appears('[data-action="toggleMode"]'))?.click();
  (await appears('[data-action="levelUpStart"]'))?.click();
  (await appears('[data-action="levelClass"]'))?.click();
  await appears('[data-action="levelHp"][data-mode="roll"]');
  const levelled = waitHook("updateActor", (a) => a.id === attacker.id && a._source.system.progression.length === 2);
  const t7 = await tableEntry(() => sheet.element.querySelector('[data-action="levelHp"][data-mode="roll"]')?.click(), { face: 7 });
  await levelled;
  check("a rolled level-up hit die at the table takes the entered face: level 2 gets 7 hit points",
    t7.message?.flavor === "Level 2 hit points (Jedi)" && t7.message.rolls[0].total === 7 && attacker._source.system.progression[1]?.hitPoints === 7,
    { flavor: t7.message?.flavor, total: t7.message?.rolls[0].total, progression: attacker._source.system.progression });
} finally {
  CONFIG.Dice.randomUniform = realUniform;
  game.user.targets.forEach((t) => t.setTarget(false, { releaseOthers: false }));
}
check("every forced die was used", forced.length === 0, { left: forced.length });

// The privacy picked under the chat log reaches every card.
const mode = game.settings.get("core", "messageMode"), privacy = [];
try {
  await jedi.sheet.render({ force: true });
  const saber = jedi.items.find((i) => i.type === "weapon");
  const post = async (press) => {
    const made = waitHook("createChatMessage");
    press();
    const { whisper, blind } = await made;
    return { whisper: [...whisper], blind };
  };
  for (const to of ["gm", "blind", "self", "public"]) {
    await game.settings.set("core", "messageMode", to);
    const find = (selector) => jedi.sheet.element.querySelector(selector);
    const attack = await post(() => rollNow(find(`[data-action="attack"][data-item-id="${saber.id}"], [data-item-id="${saber.id}"] [data-action="attack"]`)));
    const button = () => document.querySelector(`.chat-message[data-message-id="${game.messages.contents.at(-1).id}"] [data-hc="damage"]`);
    for (const end = Date.now() + 5000; !button() && Date.now() < end;) await tick();
    privacy.push({ to, attack, damage: await post(() => button().click()), check: await post(() => rollNow(find('[data-action="rollSkill"][data-skill="stealth"]'))) });
  }
} finally {
  await game.settings.set("core", "messageMode", mode);
  await jedi.sheet.close();
}
const gms = game.users.filter((u) => u.isGM).map((u) => u.id);
const sent = { gm: { whisper: gms, blind: false }, blind: { whisper: gms, blind: true }, self: { whisper: [game.user.id], blind: false }, public: { whisper: [], blind: false } };
check("an attack, its damage and a skill check go to whom the chat's privacy mode says",
  privacy.length === 4 && privacy.every((p) => [p.attack, p.damage, p.check].every((m) => JSON.stringify(m) === JSON.stringify(sent[p.to]))), privacy);
await sheet.close();
return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
