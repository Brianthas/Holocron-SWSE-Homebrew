/* global game, canvas, ui, foundry, CONFIG, Actor, Scene, Combat, Hooks, MouseEvent, document, setTimeout, MessageChannel */
// Force power damage (rulings.md, The Force; config/power-damage.ts), evaluated inside the running
// client by tools/checks/run.ts. The powers are the converted compendium documents. Dice are forced
// through CONFIG.Dice.randomUniform (core maps u to the face ceil((1 - u) * faces), dice.mjs:366) and
// put back afterwards; every wait gives up after 20 seconds so a missing event fails its step.
//
// Refuses any world but holocron-testing. Documents it creates carry flags.holocron.powersFixture;
// the previous run's are listed and deleted by id before new ones are made.

(async () => {
/** Shift+click, which rolls a character's attack or damage without its popup (roll-popup.page.js has the popup). */
const rollNow = (el) => el?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true }));
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const realUniform = foundry.dice.MersenneTwister.random;
if (CONFIG.Dice.randomUniform !== realUniform) return JSON.stringify({ refused: "CONFIG.Dice.randomUniform is not core's; reload the client" });
const results = [];
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
const FLAG = { holocron: { powersFixture: true } };

const oldActors = game.actors.filter((a) => a.getFlag("holocron", "powersFixture")).map((a) => a.id);
const oldScenes = game.scenes.filter((s) => s.getFlag("holocron", "powersFixture")).map((s) => s.id);
if (oldActors.length) await Actor.deleteDocuments(oldActors);
// A run that failed mid-combat leaves its combat; it carries the same fixture flag.
const oldCombats = game.combats.filter((c) => c.getFlag("holocron", "powersFixture")).map((c) => c.id);
if (oldCombats.length) await Combat.deleteDocuments(oldCombats);
if (oldScenes.length) await Scene.deleteDocuments(oldScenes);
check("previous fixtures deleted", ![...oldActors.map((id) => game.actors.get(id)), ...oldScenes.map((id) => game.scenes.get(id))].some(Boolean), { actors: oldActors.length });

const POWERS = ["Force Blast", "Force Grip", "Ionize", "Hatred", "Force Storm (Force Unleashed)", "Battle Strike", "Force Lightning", "Rend", "Force Thrust", "Move Object", "Force Slam", "Ballistakinesis"];
const fromPack = async (collection, name) => {
  const p = game.packs.get(collection);
  const id = p.index.find((e) => e.name === name)?._id;
  return id ? (await p.getDocument(id)).toObject() : null;
};
const sources = [];
for (const name of POWERS) sources.push(await fromPack("holocron.force-powers", name));
// The adept's range technique and secrets (rulings.md, The Force), from their compendiums.
const adeptItems = [await fromPack("holocron.force-techniques", "Extended Force Grip"),
  ...await Promise.all(["Distant Power", "Enlarged Power", "Remote Power", "Shaped Power"].map((n) => fromPack("holocron.force-secrets", n)))];
check("the eleven powers, Extended Force Grip and four secrets load from the compendiums", [...sources, ...adeptItems].every(Boolean),
  { found: [...sources, ...adeptItems].map((s) => s?.name ?? null) });

const character = (name, { abilities = {}, items = [], system = {} } = {}) => {
  const classId = foundry.utils.randomID();
  return Actor.create({
    name, type: "character", flags: FLAG,
    system: { abilities: { str: { base: 10 }, dex: { base: 10 }, con: { base: 10 }, int: { base: 10 }, wis: { base: 10 }, cha: { base: 10 }, ...abilities }, progression: [{ class: classId }], ...system },
    items: [{ _id: classId, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30, weaponProficiencies: ["advancedMelee", "lightsabers", "pistols", "simple"] } }, ...items],
  });
};
const human = { name: "Human", type: "species", system: { size: "medium" } };
// WIS 14: the casting modifier is +2.
const caster = await character("Powers Caster", { abilities: { wis: { base: 14 } }, items: [human, ...sources], system: { skills: { useTheForce: { trained: true } }, forcePoints: { value: 3 } } });
const near = await character("Powers Near", { items: [human], system: { hp: { value: 40, temp: 0 } } });
// Far's Reflex and Will are both high: it dodges and, thrown by Move Object, resists.
const far = await character("Powers Far", { abilities: { dex: { base: 18 }, wis: { base: 18 } }, items: [human], system: { hp: { value: 40, temp: 0 }, defensePoints: { reflex: 2, will: 2 } } });
const big = await character("Powers Large", { items: [{ name: "Powers Large Kind", type: "species", system: { size: "large" } }], system: { hp: { value: 40, temp: 0 } } });
// The adept has Extended Force Grip and the range secrets; the caster, neither (the control).
// The rager casts Dark Rage and holds a melee and a ranged weapon, both from the compendium.
const held = async (name) => { const w = await fromPack("holocron.weapons", name); w.system.carry = "hands"; return w; };
const rager = await character("Powers Rager", { abilities: { wis: { base: 14 } },
  items: [human, await fromPack("holocron.force-powers", "Dark Rage"), await held("Electrostaff"), await held("Blaster Pistol")],
  system: { skills: { useTheForce: { trained: true } }, forcePoints: { value: 4 } } });
check("the rager's Dark Rage, Electrostaff and Blaster Pistol load from the compendiums",
  ["Dark Rage", "Electrostaff", "Blaster Pistol"].every((n) => rager.items.getName(n)), { items: rager.items.map((i) => i.name) });
const adept = await character("Powers Adept", { abilities: { wis: { base: 14 } }, items: [human, ...sources.filter((s) => ["Force Grip", "Hatred", "Force Slam"].includes(s.name)), ...adeptItems],
  system: { skills: { useTheForce: { trained: true } }, forcePoints: { value: 4 }, destiny: { value: 0 } } });
const droid = await character("Powers Droid", { items: [{ name: "Powers Droid Model", type: "species", system: { size: "medium", droid: true } }], system: { hp: { value: 40, temp: 0 } } });
const utf = caster.system.skillTotals.useTheForce.total;
const def = (a, d) => a.system.defenses[d].total;
check("fixtures: Far's Reflex is above Near's; the Large target's size is large; casting modifier +2",
  def(far, "reflex") > def(near, "reflex") + 3 && big.system.size === "large" && caster.system.scores.wis.mod === 2,
  { utf, near: def(near, "reflex"), far: def(far, "reflex"), bigFort: def(big, "fortitude"), size: big.system.size });

const scene = await Scene.create({ name: "Powers Range", width: 1400, height: 800, grid: { size: 100 }, flags: FLAG });
await scene.view();
const tokens = await scene.createEmbeddedDocuments("Token", await Promise.all([caster, near, far, big, droid].map(async (a, i) => ({ ...(await a.getTokenDocument({ x: 100 + i * 250, y: 300 })).toObject(), actorLink: true }))));
const tokenOf = (actor) => canvas.tokens.get(tokens.find((t) => t.actorId === actor.id).id);
const target = (...actors) => {
  game.user.targets.forEach((t) => t.setTarget(false, { releaseOthers: false }));
  actors.forEach((a, i) => tokenOf(a).setTarget(true, { releaseOthers: i === 0 }));
};

const forced = [];
const force = (die, ...faces) => forced.push(...faces.map((f) => 1 - (f - 0.5) / die));
CONFIG.Dice.randomUniform = () => (forced.length ? forced.shift() : realUniform());
// One yield to the page's event loop. A MessageChannel message, not setTimeout: the Foundry tab is
// usually hidden, where Chrome throttles timers so hard that one setTimeout(0) can outlast a ten-
// second poll (standing rule 20).
const tick = () => new Promise((resolve) => {
  const channel = new MessageChannel();
  channel.port1.onmessage = () => resolve();
  channel.port2.postMessage(0);
});
const waitHook = (name, test = () => true, ms = 20000) => new Promise((resolve) => {
  const id = Hooks.on(name, (doc, ...rest) => { if (!test(doc, ...rest)) return; Hooks.off(name, id); resolve(doc); });
  setTimeout(() => { Hooks.off(name, id); resolve(null); }, ms);
});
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
    n: r.querySelector(".dmg-final")?.textContent.trim(), chips: [...r.querySelectorAll(".dchip")].map((c) => c.textContent.trim()),
  }));
};
// A roll's formula with its dice added up: each set in it is labelled with what gives it.
const formulaOf = (message) => {
  const formula = message?.rolls[0].formula, sets = {};
  const rest = formula?.replace(/(^| \+ )(\d+)(d\d+)\[[^\]]*\]/g, (_all, _sign, n, die) => { sets[die] = (sets[die] ?? 0) + Number(n); return ""; });
  return formula && Object.entries(sets).map(([die, n]) => `${n}${die}`).join(" + ") + rest;
};
// Time for a change that should not come: half a second.
const settle = async () => { for (const end = Date.now() + 500; Date.now() < end;) await tick(); };
const until = async (test) => { for (const end = Date.now() + 5000; !test() && Date.now() < end;) await tick(); return test(); };
// A card's Force Point reroll entry, from its right-click menu. The click is sent again while no new
// menu shows: a card drawn again after the click loses it.
const REROLL = "Spend a Force Point: take a new roll";
const menuEntry = async (card) => {
  const id = card.dataset.messageId;
  for (const end = Date.now() + 5000; document.querySelector("#context-menu") && Date.now() < end; await tick()) {
    for (const animation of document.querySelector("#context-menu").getAnimations()) animation.finish();
  }
  const seen = new Set(document.querySelectorAll("#context-menu"));
  let clicked = null;
  let sent = 0;
  for (const end = Date.now() + 10000; Date.now() < end;) {
    const open = [...document.querySelectorAll("#context-menu")].some((m) => !seen.has(m));
    if (!clicked?.isConnected || (!open && Date.now() - sent > 1500)) {
      clicked = ui.chat.element.querySelector(`.message[data-message-id="${id}"]`);
      clicked?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }));
      sent = Date.now();
    }
    const menu = [...document.querySelectorAll("#context-menu")].find((m) => !seen.has(m));
    const item = [...(menu?.querySelectorAll(".context-item") ?? [])].find((li) => li.textContent.trim() === REROLL);
    if (item) return item;
    await tick();
  }
  return null;
};
const sheet = caster.sheet;
await sheet.render({ force: true });
/** Readies a power's copies when all are used, so a check can roll it as often as it needs. */
const ready = async (name, who) => {
  const power = who.items.getName(name);
  if (power.system.ready < 1) await power.update({ "system.ready": power.system.copies });
  return power;
};
const cast = async (name, face, who = caster) => {
  const power = await ready(name, who), copies = power.system.ready;
  force(20, face);
  const made = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "power")));
  if (!who.sheet.rendered) await who.sheet.render({ force: true });
  who.sheet.element.querySelector(`[data-action="rollPower"][data-item-id="${who.items.getName(name).id}"]`)
    ?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true }));
  const message = await made;
  if (message) await until(() => power.system.ready < copies);
  return { message, el: message ? await shown(message) : null };
};
// A power the sheet will not use: the notice it gives, and the cards made, once either has come.
const refused = async (name, who) => {
  await ready(name, who);
  const texts = [];
  const real = ui.notifications.warn;
  const before = game.messages.size;
  ui.notifications.warn = (text) => { texts.push(text); };
  try {
    who.sheet.element.querySelector(`[data-action="rollPower"][data-item-id="${who.items.getName(name).id}"]`)
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true }));
    await until(() => texts.length || game.messages.size > before);
  } finally { ui.notifications.warn = real; }
  for (let i = 0; i < 20; i += 1) await tick();
  return { texts, cards: game.messages.size - before };
};
const damageButton = (el) => el?.querySelector('button[data-hc="power-damage"]');
const rollDamage = async (el, die, ...faces) => {
  force(die, ...faces);
  const made = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "damage")));
  damageButton(el)?.click();
  const message = await made;
  return { message, el: message ? await shown(message) : null };
};

try {
  // Force Blast at Near and Far: a total of 15 (DC 15 band, 2d6) meets Near's Reflex and misses Far's.
  target(near, far);
  const blast = await cast("Force Blast", 15 - utf);
  const b = rows(blast.el);
  check(`Force Blast at ${blast.message?.rolls[0].total}: Near Hit, Far Miss, the GM sees each margin, and Roll damage offers the DC 15 band's 2d6 + casting modifier`,
    blast.message?.rolls[0].total === 15 && b[0]?.result === "Hit" && b[0].text.includes(`vs Reflex ${def(near, "reflex")}, by ${15 - def(near, "reflex")}`)
    && b[1]?.result === "Miss" && b[1].text.includes(`missed by ${def(far, "reflex") - 15}`) && damageButton(blast.el)?.textContent.trim() === "Roll damage (2d6 + casting modifier)",
    { rows: b, button: damageButton(blast.el)?.textContent.trim() });
  const bd = await rollDamage(blast.el, 6, 4, 5);
  const bdRows = rows(bd.el);
  check("its damage is 2d6 (forced 9) + WIS 2 = 11, no half level; Near takes 11, Far's miss takes 0",
    bd.message?.rolls[0].total === 11 && formulaOf(bd.message) === "2d6 + 2[WIS]" && bdRows[0]?.n === "11" && bdRows[1]?.n === "0" && bdRows[1].chips.includes("Miss: no damage"),
    { formula: formulaOf(bd.message), total: bd.message?.rolls[0].total, rows: bdRows });

  // A Force Point reroll of the Blast to a natural 20 re-judges Far, and the damage card follows.
  const entry = await menuEntry(blast.el);
  if (entry) {
    force(20, 20);
    const both = Promise.all([waitHook("updateChatMessage", (m) => m.id === blast.message.id), waitHook("updateChatMessage", (m) => m.id === bd.message.id)]);
    entry.click();
    await both;
  }
  const after = rows(await shown(blast.message));
  const afterDamage = rows(await shown(bd.message));
  check("a Force Point reroll to a natural 20 turns Far to Hit on the power card, and the damage card's Far row follows (11)",
    entry && after[1]?.result === "Hit" && afterDamage[1]?.result === "Hit" && afterDamage[1].n === "11", { entry: Boolean(entry), power: after, damage: afterDamage });

  // Force Grip at the Large target: Fortitude gets +5 for Large, so 15 meets the bare Fortitude but misses; half damage.
  target(big);
  const bigFort = def(big, "fortitude");
  const grip = await cast("Force Grip", 15 - utf);
  const g = rows(grip.el);
  const gd = await rollDamage(grip.el, 6, 3, 3);
  const gdRows = rows(gd.el);
  check(`Force Grip at 15 against the Large target's Fortitude ${bigFort} + 5 for size: a Miss (it meets the bare ${bigFort}), and the miss takes half of 6 + 2`,
    15 >= bigFort && 15 < bigFort + 5 && g[0]?.result === "Miss" && g[0].text.includes(`vs Fortitude ${bigFort + 5} (size +5)`)
    && gd.message?.rolls[0].total === 8 && gdRows[0]?.n === "4" && gdRows[0].chips.includes("Miss: half (8 to 4)"),
    { fort: bigFort, power: g, damage: gdRows });

  // Ionize at Near (organic) and the droid: both hit at 20 (DC 20 band, 4d6 Ion); an organic takes no Ion damage.
  target(near, droid);
  const ion = await cast("Ionize", 20 - utf);
  const id = await rollDamage(ion.el, 6, 3, 3, 3, 3);
  const idRows = rows(id.el);
  check("Ionize: 4d6 (12) + 2 Ion; Near is immune as an organic, the droid takes 14",
    rows(ion.el).every((r) => r.result === "Hit") && id.message?.rolls[0].total === 14 && idRows[0]?.n === "0" && idRows[0].chips.includes("Organic: immune to Ion") && idRows[1]?.n === "14",
    { power: rows(ion.el), damage: idRows });

  // Hatred names no defense: its targets are listed, not judged, and take the damage in full.
  target(near);
  const hatred = await cast("Hatred", 15 - utf);
  const hd = await rollDamage(hatred.el, 6, 4);
  const hated = hatred.el.querySelector(".res .out")?.textContent.replace(/\s+/g, " ").trim();
  check("Hatred names no defense: the card has the DC reached and the target's name, not judged, and it takes 1d6 (4) + 2 in full",
    hated === "DC 15Powers Near" && rows(hd.el)[0]?.result === "Targeted" && hd.message?.rolls[0].total === 6 && rows(hd.el)[0]?.n === "6",
    { power: hated, damage: rows(hd.el) });

  // The Force Unleashed's Force Storm names no defense either, and its bands differ in rounds only.
  const storm = await cast("Force Storm (Force Unleashed)", 25 - utf);
  const sd = await rollDamage(storm.el, 6, 4, 4);
  const reached = storm.el.querySelector(".res .out")?.textContent.replace(/\s+/g, " ").trim();
  check("Force Storm (Force Unleashed) at 25: DC 25 reached, 4 rounds, and 2d6 (8) + 2 in full",
    reached === "DC 25Powers Near" && storm.el.textContent.includes("for 4 rounds") && sd.message?.rolls[0].total === 10 && rows(sd.el)[0]?.n === "10",
    { power: reached, damage: rows(sd.el) });

  // Battle Strike adds to the caster's next attack: its card offers no damage roll.
  const strike = await cast("Battle Strike", 20 - utf);
  check("Battle Strike's card offers no Roll damage", strike.message && !damageButton(strike.el), { button: damageButton(strike.el)?.textContent ?? null });

  // A check below every band offers no damage.
  target(near);
  const weak = await cast("Force Blast", 1);
  check("a Force Blast below DC 15 offers no Roll damage", weak.message && !damageButton(weak.el), { total: weak.message?.rolls[0].total });

  // Powers with no bands: the text's own dice at any result.
  // Force Lightning meets Near's Reflex exactly and misses Far's: 8d6 (24) + 2, half (13) for the miss.
  target(near, far);
  const lightning = await cast("Force Lightning", def(near, "reflex") - utf);
  const ld = await rollDamage(lightning.el, 6, 3, 3, 3, 3, 3, 3, 3, 3);
  const ldRows = rows(ld.el);
  check(`Force Lightning at ${def(near, "reflex")}: Near Hit takes 26, Far Miss takes half (13); the button names 8d6`,
    damageButton(lightning.el)?.textContent.trim() === "Roll damage (8d6 + casting modifier)" && rows(lightning.el)[0]?.result === "Hit" && rows(lightning.el)[1]?.result === "Miss"
    && ld.message?.rolls[0].total === 26 && ldRows[0]?.n === "26" && ldRows[1]?.n === "13" && ldRows[1].chips.includes("Miss: half (26 to 13)"),
    { power: rows(lightning.el), formula: formulaOf(ld.message), damage: ldRows });

  // Rend: a natural 20 doubles the whole result; a hit without one does not.
  target(near);
  const rend20 = await cast("Rend", 20);
  const r20 = await rollDamage(rend20.el, 6, 2, 2, 2);
  const rendLow = await cast("Rend", 15);
  const rLow = await rollDamage(rendLow.el, 6, 2, 2, 2);
  check("Rend on a natural 20 deals double, (3d6 + 2) x 2 = 16, tagged Critical damage; on a 15 it deals 8",
    r20.message?.rolls[0].total === 16 && [...r20.el.querySelectorAll(".card-title .tag")].some((t) => t.textContent.trim() === "Critical damage") && rLow.message?.rolls[0].total === 8,
    { crit: formulaOf(r20.message), critTotal: r20.message?.rolls[0].total, plain: rLow.message?.rolls[0].total });

  // Move Object at 22 lifts up to Large; the damage is the band of the size moved, asked for.
  target(big);
  const move = await cast("Move Object", 22 - utf);
  // Opens the size dialog on a Move Object card (found by id: a damage roll re-renders the card),
  // picks a size or keeps the preset, and rolls; `faces` empty cancels instead.
  const moveDialog = async (card, pick, die, ...faces) => {
    const asked = waitHook("renderDialogV2", (app) => app.options.classes?.includes("hc-table"));
    const made = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "damage")), faces.length ? 20000 : 3000);
    damageButton(await shown(card))?.click();
    const app = await asked;
    const select = app?.element.querySelector('select[name="size"]');
    const offered = [...(select?.options ?? [])].map((o) => o.textContent);
    const preset = select?.selectedOptions[0]?.textContent;
    const warning = app?.element.querySelector(".warn")?.textContent.trim() ?? null;
    if (pick && select) select.value = [...select.options].find((o) => o.textContent.startsWith(pick)).value;
    if (faces.length) {
      force(die, ...faces);
      app?.element.querySelector('button[data-action="roll"]').click();
    } else app?.element.querySelector('button[data-action="cancel"]').click();
    return { offered, preset, warning, message: await made };
  };
  const moveDamage = (pick, die, ...faces) => moveDialog(move.message, pick, die, ...faces);
  const m1 = await moveDamage(null, 6, 2, 2, 2, 2);
  const m2 = await moveDamage("Medium", 6, 3, 3);
  check("Move Object at 22: the dialog offers Medium and Large, presets the Large target's size; Large rolls 4d6 + 2 (10), Medium 2d6 + 2 (8); the card says how the two defenses work",
    damageButton(move.el)?.textContent.trim() === "Roll damage (by size moved)" && move.el.querySelector(".hc-body .hint")?.textContent.includes("Will Defense")
    && m1.offered.join() === "Medium (2d6),Large (4d6)" && m1.preset === "Large (4d6)" && formulaOf(m1.message) === "4d6 + 2[WIS]" && m1.message.rolls[0].total === 10
    && formulaOf(m2.message) === "2d6 + 2[WIS]" && m2.message.rolls[0].total === 8,
    { offered: m1.offered, preset: m1.preset, large: m1.message?.rolls[0].total, medium: m2.message?.rolls[0].total });

  // The house rule: "Move Object damage is capped to the size of the character or object being
  // moved" (episode-vii). A check of 27 lifts up to Huge, yet moving the same Large target is still 4d6.
  const moveHigh = await cast("Move Object", 27 - utf);
  const mh = await moveDialog(moveHigh.message, null, 6, 2, 2, 2, 2);
  check("a check of 27 lifts up to Huge, but moving the Large target still deals the Large band: 4d6 + 2 (10), not 6d6",
    mh.offered.join() === "Medium (2d6),Large (4d6),Huge (6d6)" && mh.preset === "Large (4d6)" && !mh.warning
    && formulaOf(mh.message) === "4d6 + 2[WIS]" && mh.message.rolls[0].total === 10,
    { offered: mh.offered, preset: mh.preset, formula: formulaOf(mh.message) });
  // A check of 17 lifts only Medium: the Large target cannot be moved, and the dialog says so.
  const moveLow = await cast("Move Object", 17 - utf);
  const ml = await moveDialog(moveLow.message, null, 6);
  check("a check of 17 lifts only Medium: the dialog offers Medium alone and warns the Large target cannot be lifted; cancelling rolls nothing",
    ml.offered.join() === "Medium (2d6)" && ml.warning === "Powers Large is large: this check cannot lift it." && ml.message === null,
    { offered: ml.offered, warning: ml.warning, posted: ml.message?.id ?? null });

  // Move Object thrown at a second target (rulings.md: one check; the thrown creature's Will, the
  // second target's Reflex; the thrown one takes the damage even when it misses).
  const throwAt = async (thrown, at, total, ...faces) => {
    target(thrown, at);
    const card = await cast("Move Object", total - utf);
    const d = await moveDialog(card.message, "Medium", 6, ...faces);
    return { card: rows(await shown(card.message)), damage: d.message ? rows(await shown(d.message)) : null, total: d.message?.rolls[0].total };
  };
  const t1 = await throwAt(near, far, 15, 3, 3);
  check(`Near thrown at Far at 15: Near is Moved (Will ${def(near, "will")}) and takes 8 though it misses Far (Reflex ${def(far, "reflex")}), who takes 0`,
    t1.card[0]?.result === "Moved" && t1.card[0].text.includes(`vs Will ${def(near, "will")}`) && t1.card[1]?.result === "Miss" && t1.card[1].text.includes(`vs Reflex ${def(far, "reflex")}`)
    && t1.total === 8 && t1.damage?.[0]?.n === "8" && t1.damage[1]?.n === "0",
    t1);
  const t2 = await throwAt(near, far, 20, 3, 3);
  check("at 20 it also hits Far: both take 8", t2.card[1]?.result === "Hit" && t2.damage?.[0]?.n === "8" && t2.damage[1]?.n === "8", t2);
  const t3 = await throwAt(far, near, 16, 3, 3);
  check(`Far thrown at Near at 16 resists (Will ${def(far, "will")}): nothing moves, so Near is missed too, and neither takes damage`,
    def(far, "will") > 16 && t3.card[0]?.result === "Resisted" && t3.card[1]?.result === "Miss" && t3.damage?.[0]?.n === "0" && t3.damage[1]?.n === "0",
    { ...t3, farWill: def(far, "will") });

  // A willing creature (Bryan, 2026-12-09): it does not resist. Only moved, it takes no damage;
  // hurled at a target, "Both would take damage". Toggling updates a damage card already rolled.
  const willingRun = async (...actors) => {
    target(...actors);
    const c = await cast("Move Object", 16 - utf);
    const d = await moveDialog(c.message, "Medium", 6, 3, 3);
    const toggle = async () => {
      const both = Promise.all([waitHook("updateChatMessage", (m) => m.id === c.message.id), waitHook("updateChatMessage", (m) => m.id === d.message.id)]);
      (await shown(c.message)).querySelector('button[data-hc="willing"]')?.click();
      await both;
      return { card: rows(await shown(c.message)), damage: rows(await shown(d.message)), flag: c.message.getFlag("holocron", "power")?.willing };
    };
    return { before: rows(await shown(d.message)), toggle };
  };
  const alone = await willingRun(far);
  const aloneMarked = await alone.toggle();
  check("Far moved alone at 16 resists (0); marked willing it reads Willing and its row becomes 0, Willing: no damage",
    alone.before[0]?.n === "0" && aloneMarked.flag === true && aloneMarked.card[0]?.result === "Willing"
    && aloneMarked.damage[0]?.n === "0" && aloneMarked.damage[0].chips.includes("Willing: no damage"), { before: alone.before, marked: aloneMarked });
  const thrown = await willingRun(far, near);
  const thrownMarked = await thrown.toggle();
  check("Far thrown at Near at 16 resists (both 0); marked willing it is thrown and Near is hit: both take 8",
    thrown.before[0]?.n === "0" && thrown.before[1]?.n === "0" && thrownMarked.card[0]?.result === "Willing" && thrownMarked.card[1]?.result === "Hit"
    && thrownMarked.damage[0]?.n === "8" && thrownMarked.damage[1]?.n === "8", { before: thrown.before, marked: thrownMarked });
  const thrownUnmarked = await thrown.toggle();
  check("marking it resisting again puts both back: Far Resisted, Near missed, both 0",
    thrownUnmarked.flag === false && thrownUnmarked.card[0]?.result === "Resisted" && thrownUnmarked.card[1]?.result === "Miss"
    && thrownUnmarked.damage[0]?.n === "0" && thrownUnmarked.damage[1]?.n === "0", thrownUnmarked);

  // Force Thrust: the 1d6 for a push into a larger object, unjudged, offered at any result.
  const thrust = await cast("Force Thrust", 2);
  const td = await rollDamage(thrust.el, 6, 5);
  check("Force Thrust offers 1d6 + casting modifier at any result, its target unjudged: 7",
    damageButton(thrust.el)?.textContent.trim() === "Roll damage (1d6 + casting modifier)" && rows(td.el)[0]?.result === "Targeted" && td.message?.rolls[0].total === 7 && rows(td.el)[0]?.n === "7",
    { power: rows(thrust.el), total: td.message?.rolls[0].total });

  // Ballistakinesis: 3d8 against Reflex, nothing on a miss (no Force Point spent).
  target(near, far);
  const ballista = await cast("Ballistakinesis", 15 - utf);
  const bk = rows(ballista.el);
  const bkd = await rollDamage(ballista.el, 8, 2, 3, 4);
  const bkdRows = rows(bkd.el);
  check("Ballistakinesis at 15: Near Hit, Far Miss; Roll damage offers 3d8 + casting modifier: 9 + 2 = 11 to Near, 0 to Far",
    bk[0]?.result === "Hit" && bk[1]?.result === "Miss" && damageButton(ballista.el)?.textContent.trim() === "Roll damage (3d8 + casting modifier)"
    && formulaOf(bkd.message) === "3d8 + 2[WIS]" && bkdRows[0]?.n === "11" && bkdRows[1]?.n === "0",
    { rows: bk, formula: formulaOf(bkd.message), damage: bkdRows });
  const [nimble] = await near.createEmbeddedDocuments("Item", [{ name: "Evasion", type: "talent", system: {} }]);
  const evaded = rows((await rollDamage(ballista.el, 8, 2, 3, 4)).el);
  await nimble.delete();
  check("an area power on one with Evasion: half of Ballistakinesis's 11 to Near", evaded[0]?.n === "5" && evaded[0].chips.includes("Evasion: half (11 to 5)"), { evaded });

  // Range (rulings.md, The Force): techniques always on; secrets spent from the card, no limit per round.
  // Its own block: the names below are reused from the steps above.
  {
  game.user.targets.forEach((t) => t.setTarget(false, { releaseOthers: false }));
  const line = (el) => el?.querySelector(".hc-target")?.textContent.trim();
  const offered = (el) => [...(el?.querySelectorAll('button[data-hc="secret"]') ?? [])].map((b) => b.textContent.trim());
  const pts = () => ({ fp: adept.system.forcePoints.value, dp: adept.system.destiny.value });
  // Clicks a secret button, found again by message id each time; waits for the card and the actor.
  const spend = async (message, label) => {
    const both = Promise.all([waitHook("updateChatMessage", (m) => m.id === message.id), waitHook("updateActor", (a) => a.id === adept.id)]);
    const button = [...(await shown(message)).querySelectorAll('button[data-hc="secret"]')].find((b) => b.textContent.trim() === label);
    button?.click();
    await both;
    return { clicked: Boolean(button), el: await shown(message) };
  };
  const warned = (text) => document.querySelector("#notifications")?.textContent.includes(text);
  const waitWarned = async (text) => { for (const end = Date.now() + 3000; !warned(text) && Date.now() < end;) await tick(); return warned(text); };

  const plainGrip = await cast("Force Grip", 10);
  check("without the technique Force Grip reads the errata's 12 squares, and no secret is offered",
    line(plainGrip.el) === "One target within 12 squares and within Line of Sight." && offered(plainGrip.el).length === 0,
    { line: line(plainGrip.el), offered: offered(plainGrip.el) });
  const grip = await cast("Force Grip", 10, adept);
  check("with Extended Force Grip it reads 18 squares and names the technique; only Distant Power is offered, for each point",
    line(grip.el) === "One target within 18 squares and within Line of Sight. (Extended Force Grip)"
    && JSON.stringify(offered(grip.el)) === JSON.stringify(["Distant Power: range ×10, Force Point", "Distant Power: anywhere in the star system, Destiny Point"]),
    { line: line(grip.el), offered: offered(grip.el) });
  const before = pts();
  const distant = await spend(grip.message, "Distant Power: range ×10, Force Point");
  check("Distant Power for a Force Point: 180 squares, named on the line, one Force Point spent, and not offered again",
    distant.clicked && line(distant.el) === "One target within 180 squares and within Line of Sight. (Extended Force Grip; Distant Power, Force Point)"
    && pts().fp === before.fp - 1 && offered(distant.el).length === 0 && grip.message.getFlag("holocron", "power")?.secrets?.[0]?.point === "force",
    { line: line(distant.el), before, after: pts(), offered: offered(distant.el) });

  // A reroll redraws the bands and keeps the line.
  const entry = await menuEntry(await shown(grip.message));
  force(20, 12);
  const rerolled = Promise.all([waitHook("updateChatMessage", (m) => m.id === grip.message.id), waitHook("updateActor", (a) => a.id === adept.id)]);
  entry?.click();
  await rerolled;
  const afterReroll = await shown(grip.message);
  check("a Force Point reroll keeps the line and its notes", entry && line(afterReroll) === line(distant.el) && afterReroll.querySelector(".tags")?.textContent.includes("Rerolled"),
    { line: line(afterReroll) });

  const hatred = await cast("Hatred", 10, adept);
  check("Hatred, a radius on the user: Enlarged and Remote Power are offered, not Distant",
    JSON.stringify(offered(hatred.el).map((o) => o.split(":")[0])) === JSON.stringify(["Enlarged Power", "Enlarged Power", "Remote Power", "Remote Power"]),
    { line: line(hatred.el), offered: offered(hatred.el) });
  const noDestiny = [...hatred.el.querySelectorAll('button[data-hc="secret"]')].find((b) => b.textContent.trim() === "Enlarged Power: area ×5, Destiny Point");
  const flagBefore = JSON.stringify(hatred.message.getFlag("holocron", "power"));
  noDestiny?.click();
  check("with no Destiny Points, Enlarged Power for one warns and changes nothing",
    noDestiny && await waitWarned("has no Destiny Points left") && JSON.stringify(hatred.message.getFlag("holocron", "power")) === flagBefore && pts().dp === 0,
    { line: line(await shown(hatred.message)), dp: pts().dp });

  const slam = await cast("Force Slam", 10, adept);
  const shaped = await spend(slam.message, "Shaped Power: cone to a line, Force Point");
  check("Force Slam, Shaped Power for a Force Point: a line 30 squares long; then Enlarged and Remote are offered, not Shaped again",
    shaped.clicked && line(shaped.el) === "All targets in a line 1 square wide and 30 squares long and within line of sight. (Shaped Power, Force Point)"
    && JSON.stringify([...new Set(offered(shaped.el).map((o) => o.split(":")[0]))]) === JSON.stringify(["Enlarged Power", "Remote Power"]),
    { line: line(shaped.el), offered: offered(shaped.el) });
  const enlarged = await spend(slam.message, "Enlarged Power: area ×2, Force Point");
  check("then Enlarged Power on the same use doubles the line to 60 squares; both secrets named, two more Force Points spent (no limit per round)",
    line(enlarged.el) === "All targets in a line 1 square wide and 60 squares long and within line of sight. (Shaped Power, Force Point; Enlarged Power, Force Point)" && pts().fp === 0,
    { line: line(enlarged.el), points: pts() });
  const remote = [...enlarged.el.querySelectorAll('button[data-hc="secret"]')].find((b) => b.textContent.trim() === "Remote Power: from a square within 6, Force Point");
  remote?.click();
  check("with no Force Points left, Remote Power warns and the line stays",
    remote && await waitWarned("has no Force Points left") && line(await shown(slam.message)) === line(enlarged.el) && pts().fp === 0, { points: pts() });

  // Dark Rage (rulings.md, The Force): a rage bonus on every melee attack and damage roll until the
  // end of the caster's turn, or the encounter for a Force Point. Both weapons deal 3d6 and the unarmed
  // attack 1d6, every die forced to 1.
  const rages =() => rager.effects.filter((e) => e.getFlag("holocron", "powerBuff")?.name === "Dark Rage");
  const rageNow = () => rages().map((e) => ({ name: e.name, expiry: e.duration.expiry, values: e.system.changes.map((c) => `${c.key} ${c.value} ${c.bonusType}`) }));
  await rager.sheet.render({ force: true });
  const row = (name) => rager.sheet.element.querySelector(`.list-row[data-item-id="${name === "Unarmed" ? "holocronUnarmed0" : rager.items.getName(name).id}"]`);
  const swing = async (name, dice = 3) => {
    force(20, 10);
    const made = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "attack")));
    rollNow(row(name).querySelector('[data-action="attack"]'));
    const a = await made;
    force(6, ...Array(dice).fill(1));
    const dealt = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "damage")));
    (await shown(a)).querySelector('button[data-hc="damage"]')?.click();
    const d = await dealt;
    return { attack: a?.getFlag("holocron", "attack")?.bonus, damage: d?.rolls[0].total };
  };
  game.user.targets.forEach((t) => t.setTarget(false, { releaseOthers: false }));
  const staff0 = await swing("Electrostaff");
  const pistol0 = await swing("Blaster Pistol");
  const fist0 = await swing("Unarmed", 1);
  const rage20 = await cast("Dark Rage", 20 - utf, rager);
  await until(() => rages().length === 1);
  const staff4 = await swing("Electrostaff");
  const pistol4 = await swing("Blaster Pistol");
  const fist4 = await swing("Unarmed", 1);
  check("Dark Rage at 20: one effect, a +4 rage bonus on melee attack and damage; the Electrostaff and the unarmed attack gain 4 on both, the Blaster Pistol nothing",
    JSON.stringify(rageNow()) === JSON.stringify([{ name: "Dark Rage +4", expiry: "turnEnd", values: ["attack.melee 4 rage", "damage.melee 4 rage"] }])
    && staff4.attack === staff0.attack + 4 && staff4.damage === staff0.damage + 4 && pistol4.attack === pistol0.attack && pistol4.damage === pistol0.damage
    && fist4.attack === fist0.attack + 4 && fist4.damage === fist0.damage + 4,
    { rage: rageNow(), staff0, staff4, pistol0, pistol4, fist0, fist4 });
  const rerollRage = async (message, face) => {
    const item = await menuEntry(await shown(message));
    force(20, face);
    const done = Promise.all([waitHook("updateChatMessage", (m) => m.id === message.id), waitHook("updateActor", (a) => a.id === rager.id)]);
    item?.click();
    await done;
    return Boolean(item);
  };
  const up = await rerollRage(rage20.message, 25 - utf);
  await until(() => rages()[0]?.name === "Dark Rage +6");
  check("a Force Point reroll to 25 changes the same effect to +6", up && JSON.stringify(rageNow().map((r) => r.name)) === '["Dark Rage +6"]', { rage: rageNow() });
  const down = await rerollRage(rage20.message, 10 - utf);
  await until(() => rages().length === 0);
  check("a reroll to 10, below the first band, ends it", down && rages().length === 0 && !rage20.message.getFlag("holocron", "power").reached.length, { rage: rageNow() });

  // In combat: the caster's turn end ends it; the Force Point extension lasts until the combat ends.
  const [ragerToken] = await scene.createEmbeddedDocuments("Token", [{ ...(await rager.getTokenDocument({ x: 100, y: 550 })).toObject(), actorLink: true }]);
  const nearToken = tokens.find((t) => t.actorId === near.id);
  const combat = await Combat.create({ scene: scene.id, active: true, flags: FLAG });
  await combat.createEmbeddedDocuments("Combatant", [
    { tokenId: ragerToken.id, sceneId: scene.id, actorId: rager.id, initiative: 20 },
    { tokenId: nearToken.id, sceneId: scene.id, actorId: near.id, initiative: 10 },
  ]);
  const turn = async (step) => { const changed = waitHook("combatTurnChange", () => true, 5000); await step(); return Boolean(await changed); };
  // Core's expiry action here is "update": an expired effect stays, switched off (expired, inactive).
  const ofCard = (message) => rages().find((e) => e.getFlag("holocron", "powerBuff")?.message === message.id);
  const state = (e) => (e ? { name: e.name, expiry: e.duration.expiry, active: e.active } : null);
  const started = await turn(() => combat.startCombat());
  const rage15 = await cast("Dark Rage", 15 - utf, rager);
  await until(() => ofCard(rage15.message)?.active);
  const onTurn = state(ofCard(rage15.message));
  const staffOn = await swing("Electrostaff");
  const ended = await turn(() => combat.nextTurn());
  await until(() => ofCard(rage15.message) && !ofCard(rage15.message).active);
  const staffOff = await swing("Electrostaff");
  check("in combat, Dark Rage at 15 (+2) on the caster's turn: the Electrostaff gains 2; the turn's end switches it off and the bonus goes",
    started && combat.round === 1 && JSON.stringify(onTurn) === '{"name":"Dark Rage +2","expiry":"turnEnd","active":true}' && staffOn.attack === staff0.attack + 2
    && ended && ofCard(rage15.message)?.active === false && staffOff.attack === staff0.attack && staffOff.damage === staff0.damage,
    { onTurn, after: state(ofCard(rage15.message)), staffOn, staffOff, round: combat.round, turn: combat.turn });
  const back = await turn(() => combat.nextTurn());
  const fpBefore = rager.system.forcePoints.value;
  const rageX = await cast("Dark Rage", 20 - utf, rager);
  await until(() => ofCard(rageX.message)?.active);
  const replaced = rages().length === 1;
  const extendLabel = (await shown(rageX.message)).querySelector('button[data-hc="extend"]')?.textContent.trim();
  const extended = Promise.all([waitHook("updateChatMessage", (m) => m.id === rageX.message.id), waitHook("updateActor", (a) => a.id === rager.id)]);
  (await shown(rageX.message)).querySelector('button[data-hc="extend"]')?.click();
  await extended;
  await until(() => ofCard(rageX.message)?.duration.expiry === "combatEnd");
  const afterExtend = { rage: state(ofCard(rageX.message)), fp: rager.system.forcePoints.value, button: (await shown(rageX.message)).querySelectorAll('button[data-hc="extend"]').length };
  const passed = await turn(() => combat.nextTurn());
  const survived = state(ofCard(rageX.message));
  await combat.delete();
  await until(() => !ofCard(rageX.message)?.active);
  check("a new cast replaces the expired effect; the extension, offered on the card, spends a Force Point, lasts past the caster's turn end, and ends with the combat",
    back && replaced && extendLabel === "Dark Rage: until the end of the encounter, Force Point" && afterExtend.fp === fpBefore - 1
    && afterExtend.rage?.expiry === "combatEnd" && afterExtend.button === 0 && passed && survived?.active === true && ofCard(rageX.message)?.active === false,
    { replaced, extendLabel, afterExtend, survived, after: state(ofCard(rageX.message)) });

  // "A Dying character ... cannot activate or sustain any abilities": off below 0 hit points, not at 0, and healing does not bring it back.
  const full = rager.system.hp.value;
  const rageD = await cast("Dark Rage", 20 - utf, rager);
  await until(() => ofCard(rageD.message)?.active);
  const held = [];
  for (const value of [0, -1, full]) {
    await rager.update({ "system.hp.value": value });
    if (value < 0) await until(() => !ofCard(rageD.message)?.active);
    await settle();
    held.push([value, ofCard(rageD.message)?.active, (rager.system.modifiers["attack.melee"] ?? []).some((m) => m.label.startsWith("Dark Rage"))]);
  }
  check("Dark Rage stays at 0 hit points, goes when its owner is Dying, and is still off once healed",
    JSON.stringify(held) === JSON.stringify([[0, true, true], [-1, false, false], [full, false, false]]), { held });
  }

  {
  // Lightsaber attacks from the power card (config/power-strikes.ts). The duelist holds a Lightsaber
  // (3d8) and an Electrostaff; the Shotosaber (3d6) starts carried, not in hands.
  const shotoSource = await fromPack("holocron.weapons", "Shotosaber");
  shotoSource.system.carry = "carried";
  const duelist = await character("Powers Duelist", { abilities: { wis: { base: 14 } },
    items: [human, ...await Promise.all(["Vornskr's Ferocity", "Twin Strike", "Saber Swarm", "Assured Strike", "Makashi Riposte"].map((n) => fromPack("holocron.force-powers", n))),
      await held("Lightsaber"), shotoSource, await held("Electrostaff")],
    system: { skills: { useTheForce: { trained: true } }, forcePoints: { value: 2 } } });
  check("the duelist's five powers, Lightsaber, Shotosaber and Electrostaff load from the compendiums",
    ["Vornskr's Ferocity", "Twin Strike", "Saber Swarm", "Assured Strike", "Makashi Riposte", "Lightsaber", "Shotosaber", "Electrostaff"].every((n) => duelist.items.getName(n)),
    { items: duelist.items.map((i) => i.name) });
  const dutf = duelist.system.skillTotals.useTheForce.total;
  const saber = duelist.items.getName("Lightsaber");
  const shoto = duelist.items.getName("Shotosaber");
  await duelist.sheet.render({ force: true });
  target(near);
  const strikeButtons = (el) => [...(el?.querySelectorAll('button[data-hc="strike"]') ?? [])];
  const labels = async (message) => strikeButtons(await shown(message)).map((b) => b.textContent.trim()).sort();
  const hints = async (message) => [...((await shown(message))?.querySelectorAll(".hc-live .hint") ?? [])].map((h) => h.textContent.trim());
  // The attack card's damage, every die forced to 1, so a damage total is its dice count plus its flat terms.
  const damageOf = async (attack, dice) => {
    force(8, ...Array(dice).fill(1));
    const dealt = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "damage")));
    (await shown(attack)).querySelector('button[data-hc="damage"]')?.click();
    const d = await dealt;
    return d ? { formula: formulaOf(d), total: d.rolls[0].total, flag: d.getFlag("holocron", "damage"), tags: [...(await shown(d)).querySelectorAll(".tags .tag")].map((t) => t.textContent.trim()) } : null;
  };
  const read = async (a, dice) => (a ? {
    title: (await shown(a)).querySelector(".card-title h4")?.textContent.trim(), bonus: a.getFlag("holocron", "attack").bonus, natural: a.getFlag("holocron", "attack").natural,
    formula: formulaOf(a), tags: [...(await shown(a)).querySelectorAll(".tags .tag")].map((t) => t.textContent.trim()), damage: await damageOf(a, dice), message: a,
  } : null);
  const swing = async (weapon, dice) => {
    force(20, 10);
    const made = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "attack")));
    rollNow(duelist.sheet.element.querySelector(`.list-row[data-item-id="${weapon.id}"] [data-action="attack"]`));
    return read(await made, dice);
  };
  const strike = async (power, weapon, d20s, dice) => {
    force(20, ...d20s);
    const made = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "attack")));
    const counted = waitHook("updateChatMessage", (m) => m.id === power.id);
    const button = strikeButtons(await shown(power)).find((b) => b.dataset.weapon === weapon.id);
    if (!button) { forced.length -= d20s.length; return null; }
    button.click();
    const a = await made;
    await counted;
    return read(a, dice);
  };

  const plain = await swing(saber, 3);
  const lone = await refused("Twin Strike", duelist);
  check("Twin Strike with one Lightsaber in hands is not used: a notice says it needs two, and no card is made",
    lone.cards === 0 && JSON.stringify(lone.texts) === '["Twin Strike needs two Lightsabers, or a double-bladed one, in hands."]', lone);
  const low = await cast("Vornskr's Ferocity", 15 - dutf, duelist);
  check("Vornskr's Ferocity at 15, below its first band (DC 20): no attack offered", (await labels(low.message)).length === 0, { labels: await labels(low.message) });
  const vornskr = await cast("Vornskr's Ferocity", 25 - dutf, duelist);
  const offeredV = await labels(vornskr.message);
  const v = await strike(vornskr.message, saber, [10], 5);
  check("Vornskr's Ferocity at 25: one button, for the Lightsaber in hands only; the attack is the plain swing's, its damage 2 dice more (5d8), and the button goes",
    JSON.stringify(offeredV) === '["Attack with Lightsaber"]' && v?.title === "Vornskr's Ferocity: Lightsaber" && v.bonus === plain?.bonus
    && v.damage?.formula.startsWith("5d8") && v.damage.total === plain.damage.total + 2 && v.damage.flag.weapon === "Vornskr's Ferocity: Lightsaber"
    && (await labels(vornskr.message)).length === 0 && vornskr.message.getFlag("holocron", "power").strikes === 1,
    { offeredV, v: v && { ...v, message: undefined }, plain: plain && { ...plain, message: undefined }, after: await labels(vornskr.message) });

  // The sheet's carry button, as a player: the Electrostaff (a Kit, both hands) to Stowed frees a hand
  // beside the Lightsaber, and the Shotosaber goes In hands.
  const carryButton = (item) => duelist.sheet.element.querySelector(`[data-action="cycleCarry"][data-item-id="${item.id}"]`);
  const staff = duelist.items.getName("Electrostaff");
  for (const item of [staff, shoto]) {
    const changed = waitHook("updateItem", (i) => i.id === item.id);
    carryButton(item)?.click();
    await changed;
  }
  await until(() => carryButton(shoto)?.textContent.trim() === "In hands");
  check("from the sheet, the Electrostaff goes to Stowed and the Shotosaber In hands beside the Lightsaber",
    staff.system.carry === "stowed" && shoto.system.carry === "hands" && saber.system.carry === "hands", { staff: staff.system.carry, shoto: shoto.system.carry });
  const plainShoto = await swing(shoto, 3);
  const twin = await cast("Twin Strike", 30 - dutf, duelist);
  const offeredT = await labels(twin.message);
  const t = await strike(twin.message, saber, [10], 6);
  check("Twin Strike at 30 with both in hands: a button per Lightsaber; +2 Force bonus on the attack; the Shotosaber's 3d6 added to the Lightsaber's 3d8",
    JSON.stringify(offeredT) === '["Attack with Lightsaber","Attack with Shotosaber"]' && t?.bonus === plain.bonus + 2 && t.formula.includes("2[Twin Strike]")
    && t.damage?.formula.startsWith("3d8 + 3d6") && t.damage.total === plain.damage.total + 3,
    { offeredT, t: t && { ...t, message: undefined } });

  const swarm = await cast("Saber Swarm", 25 - dutf, duelist);
  const first = await labels(swarm.message);
  const s1 = await strike(swarm.message, saber, [10], 3);
  const second = await labels(swarm.message);
  const s2 = await strike(swarm.message, shoto, [10], 3);
  check("Saber Swarm at 25: Attack 1 of 2, then 2 of 2, each at -2, then nothing more",
    JSON.stringify(first) === '["Attack 1 of 2 with Lightsaber","Attack 1 of 2 with Shotosaber"]' && JSON.stringify(second) === '["Attack 2 of 2 with Lightsaber","Attack 2 of 2 with Shotosaber"]'
    && s1?.bonus === plain.bonus - 2 && s2?.bonus === plainShoto.bonus - 2 && (await labels(swarm.message)).length === 0,
    { first, second, s1: s1?.bonus, s2: s2?.bonus, plain: plain.bonus, plainShoto: plainShoto?.bonus });

  const assured = await cast("Assured Strike", 20 - dutf, duelist);
  const as = await strike(assured.message, saber, [3, 17], 3);
  check("Assured Strike at 20: 2d20 keep the higher (3 and 17 read 17), tagged, and 2 less damage",
    as?.formula.startsWith("2d20kh") && as.natural === 17 && as.tags.includes("2d20, keep the higher") && as.damage?.total === plain.damage.total - 2,
    { as: as && { ...as, message: undefined } });
  const fpBefore = duelist.system.forcePoints.value;
  const entry = as ? await menuEntry(await shown(as.message)) : null;
  force(20, 15, 4);
  const rerolled = Promise.all([waitHook("updateChatMessage", (m) => m.id === as?.message.id), waitHook("updateActor", (a) => a.id === duelist.id)]);
  entry?.click();
  await rerolled;
  check("its Force Point reroll rolls 2d20 keep the higher again (15 and 4 read 15)",
    entry && as.message.getFlag("holocron", "attack").natural === 15 && formulaOf(as.message).startsWith("2d20kh") && duelist.system.forcePoints.value === fpBefore - 1,
    { natural: as?.message.getFlag("holocron", "attack").natural, fp: duelist.system.forcePoints.value });

  // At the table (the switch's own control is the cards check's): the attack and its reroll each ask
  // for the higher of 2d20.
  const assured2 = await cast("Assured Strike", 30 - dutf, duelist);
  await duelist.update({ "system.settings.rollAtTable": true });
  const tableEntry = async (trigger, face) => {
    const asked = waitHook("renderDialogV2");
    trigger();
    const app = await asked;
    const what = app?.element.querySelector(".hc-table-entry")?.textContent.replace(/\s+/g, " ").trim();
    if (app) {
      app.element.querySelector('input[name="face"]').value = String(face);
      app.element.querySelector('button[data-action="enter"]').click();
    }
    return what;
  };
  const madeAtTable = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "attack")));
  const button2 = strikeButtons(await shown(assured2.message)).find((b) => b.dataset.weapon === saber.id);
  const askedAttack = await tableEntry(() => button2?.click(), 18);
  const atTable = await madeAtTable;
  const firstNatural = atTable?.getFlag("holocron", "attack").natural;
  const entry2 = atTable ? await menuEntry(await shown(atTable)) : null;
  const rerolledAtTable = Promise.all([waitHook("updateChatMessage", (m) => m.id === atTable?.id), waitHook("updateActor", (a) => a.id === duelist.id)]);
  const askedReroll = await tableEntry(() => entry2?.click(), 6);
  await rerolledAtTable;
  await duelist.update({ "system.settings.rollAtTable": false });
  check("at the table, Assured Strike's attack and its Force Point reroll each ask for the higher of 2d20 (18, then 6)",
    askedAttack?.includes("2d20, keep the higher") && askedReroll?.includes("2d20, keep the higher") && firstNatural === 18
    && atTable.getFlag("holocron", "attack").natural === 6 && duelist.system.forcePoints.value === 0,
    { askedAttack, askedReroll, firstNatural, natural: atTable?.getFlag("holocron", "attack").natural, fp: duelist.system.forcePoints.value });

  const riposte = await cast("Makashi Riposte", 2, duelist);
  const offeredR = await labels(riposte.message);
  const r = await strike(riposte.message, saber, [10], 3);
  check(`Makashi Riposte, no bands, at ${riposte.message?.rolls[0].total}: offered; its damage card deals half damage on a miss`,
    offeredR.length === 2 && r?.damage?.flag.halfOnMiss === true && r.damage.tags.includes("Half damage on a miss"),
    { offeredR, damage: r?.damage });

  // No Lightsaber in hands, an Electrostaff (a double weapon, not a Lightsaber) there: no form power.
  await duelist.updateEmbeddedDocuments("Item", [{ _id: saber.id, "system.carry": "carried" }, { _id: shoto.id, "system.carry": "stowed" }, { _id: staff.id, "system.carry": "hands" }]);
  const bare = { ferocity: await refused("Vornskr's Ferocity", duelist), twin: await refused("Twin Strike", duelist) };
  check("with an Electrostaff in hands and the Lightsabers put away, neither Lightsaber Form power is used, and each notice says what it needs",
    JSON.stringify(bare) === JSON.stringify({ ferocity: { texts: ["Vornskr's Ferocity needs a Lightsaber in hands."], cards: 0 }, twin: { texts: ["Twin Strike needs two Lightsabers, or a double-bladed one, in hands."], cards: 0 } }), bare);

  // A double-bladed lightsaber counts as two for powers (rulings.md), under any name.
  const source = await held("Lightsaber Staff");
  source.name = "Powers Twinblade";
  await duelist.updateEmbeddedDocuments("Item", [{ _id: staff.id, "system.carry": "stowed" }]);
  await duelist.createEmbeddedDocuments("Item", [source, await fromPack("holocron.force-powers", "Rising Whirlwind")]);
  const blade = duelist.items.getName("Powers Twinblade");
  await until(() => duelist.sheet.element.querySelector(`[data-action="rollPower"][data-item-id="${duelist.items.getName("Rising Whirlwind").id}"]`));
  const both = await cast("Twin Strike", 30 - dutf, duelist);
  const offeredB = await labels(both.message);
  const b = await strike(both.message, blade, [10], 6);
  const whirl = await cast("Rising Whirlwind", 15 - dutf, duelist);
  const whirls = [await labels(whirl.message)];
  await strike(whirl.message, blade, [10], 3);
  whirls.push(await labels(whirl.message));
  const put = waitHook("updateItem", (i) => i.id === blade.id);
  await blade.update({ "system.carry": "carried" });
  await put;
  const away = { labels: await labels(whirl.message), hints: await hints(whirl.message) };
  check("a double-bladed lightsaber alone is two: Twin Strike rolls 6d6, its other blade's 3d6 included; Rising Whirlwind attacks twice with it; put away between the two, the card says what is missing",
    blade.system.double === true && JSON.stringify(offeredB) === '["Attack with Powers Twinblade"]' && b?.damage?.formula.startsWith("6d6")
    && JSON.stringify(whirls) === '[["Attack 1 of 2 with Powers Twinblade"],["Attack 2 of 2 with Powers Twinblade"]]'
    && away.labels.length === 0 && away.hints.includes("Rising Whirlwind needs two Lightsabers, or a double-bladed one, in hands."),
    { double: blade.system.double, offeredB, damage: b?.damage?.formula, whirls, away });
  await duelist.sheet.close();
  }

  {
  // Battle Strike, a next-attack buff (config/power-buffs.ts). The striker holds a Lightsaber (3d8)
  // and a Blaster Pistol (3d6); the entranced character also has Combat Trance.
  const kit = async () => [human, await fromPack("holocron.force-powers", "Battle Strike"), await held("Lightsaber"), await held("Blaster Pistol")];
  const striker = await character("Powers Striker", { abilities: { wis: { base: 14 } }, items: await kit(),
    system: { skills: { useTheForce: { trained: true } }, forcePoints: { value: 2 } } });
  const entranced = await character("Powers Entranced", { abilities: { wis: { base: 14 } }, items: [...await kit(), await fromPack("holocron.talents", "Combat Trance")],
    system: { skills: { useTheForce: { trained: true } } } });
  check("Battle Strike, Lightsaber, Blaster Pistol and Combat Trance load from the compendiums",
    ["Battle Strike", "Lightsaber", "Blaster Pistol"].every((n) => striker.items.getName(n)) && entranced.items.getName("Combat Trance")?.type === "talent",
    { striker: striker.items.map((i) => i.name), entranced: entranced.items.map((i) => i.name) });
  const sutf = striker.system.skillTotals.useTheForce.total;
  const strikes = (who) => who.effects.filter((e) => e.getFlag("holocron", "powerBuff")?.name === "Battle Strike");
  const bs = (who) => strikes(who).map((e) => ({ name: e.name, active: e.active, expiry: e.duration.expiry, value: e.duration.value ?? null, units: e.duration.units ?? null,
    keys: e.system.changes.map((c) => `${c.key} ${c.value} ${c.bonusType}`), flag: e.getFlag("holocron", "powerBuff") }));
  // A swing from the sheet: the d20 forced to 10, every damage die to 1.
  const swing = async (who, name, dice) => {
    if (!who.sheet.rendered) await who.sheet.render({ force: true });
    force(20, 10);
    const made = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "attack")));
    rollNow(who.sheet.element.querySelector(`.list-row[data-item-id="${who.items.getName(name).id}"] [data-action="attack"]`));
    const a = await made;
    if (!a) return null;
    force(8, ...Array(dice).fill(1));
    const dealt = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "damage")));
    (await shown(a)).querySelector('button[data-hc="damage"]')?.click();
    const d = await dealt;
    return { bonus: a.getFlag("holocron", "attack").bonus, tags: [...(await shown(a)).querySelectorAll(".tags .tag")].map((t) => t.textContent.trim()), formula: formulaOf(d), damage: d?.rolls[0].total };
  };
  target(near);
  const saber0 = await swing(striker, "Lightsaber", 3);
  const pistol0 = await swing(striker, "Blaster Pistol", 3);

  const cast20 = await cast("Battle Strike", 20 - sutf, striker);
  await until(() => strikes(striker).length === 1);
  const made20 = bs(striker);
  const option = (await shown(cast20.message)).querySelector('button[data-hc="extend"]');
  check("Battle Strike at 20: one effect, +1 Force on attack.all, 2d6, lasting one round to a turn end; the card offers +2d6 for a Force Point",
    JSON.stringify(made20.map((e) => [e.name, e.active, e.expiry, e.value, e.units, e.keys, e.flag.dice])) === '[["Battle Strike +1, 2d6",true,"turnEnd",1,"rounds",["attack.all 1 force"],"2d6"]]'
    && option?.textContent.trim() === "Battle Strike: +2d6 on your next attack, Force Point", { made20, option: option?.textContent.trim() });
  const boosted = Promise.all([waitHook("updateChatMessage", (m) => m.id === cast20.message.id), waitHook("updateActor", (a) => a.id === striker.id)]);
  option?.click();
  await boosted;
  await until(() => strikes(striker)[0]?.name === "Battle Strike +1, 4d6");
  check("its Force Point adds the 2d6: the effect reads +1, 4d6; a point is spent and the button goes",
    bs(striker)[0]?.name === "Battle Strike +1, 4d6" && bs(striker)[0].flag.dice === "4d6" && striker.system.forcePoints.value === 1
    && !(await shown(cast20.message)).querySelector('button[data-hc="extend"]'), { now: bs(striker), fp: striker.system.forcePoints.value });
  const pistolB = await swing(striker, "Blaster Pistol", 7);
  await until(() => strikes(striker)[0]?.active === false);
  const saberAfter = await swing(striker, "Lightsaber", 3);
  check("the next attack, a Blaster Pistol: +1, tagged, its 4d6 joins the 3d6 (7d6, 4 more with every die a 1); it uses the effect up, and the next attack is plain",
    pistolB?.bonus === pistol0.bonus + 1 && pistolB.tags.includes("Battle Strike") && pistolB.formula.startsWith("7d6") && pistolB.damage === pistol0.damage + 4
    && bs(striker)[0]?.active === false && bs(striker)[0].flag.used === true && saberAfter?.bonus === saber0.bonus && saberAfter.damage === saber0.damage && !saberAfter.tags.includes("Battle Strike"),
    { pistol0, pistolB, saber0, saberAfter, effect: bs(striker) });

  // At the table: one total for the Lightsaber's 3d8 and Battle Strike's 1d6.
  await cast("Battle Strike", 15 - sutf, striker);
  await until(() => strikes(striker)[0]?.name === "Battle Strike +1, 1d6" && strikes(striker)[0].active);
  await striker.update({ "system.settings.rollAtTable": true });
  const enter = async (trigger, face) => {
    const asked = waitHook("renderDialogV2");
    trigger();
    const app = await asked;
    const what = app?.element.querySelector(".hc-table-entry")?.textContent.replace(/\s+/g, " ").trim();
    if (app) {
      app.element.querySelector('input[name="face"]').value = String(face);
      app.element.querySelector('button[data-action="enter"]').click();
    }
    return what;
  };
  const attacked = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "attack")));
  await enter(() => rollNow(striker.sheet.element.querySelector(`.list-row[data-item-id="${striker.items.getName("Lightsaber").id}"] [data-action="attack"]`)), 10);
  const tableAttack = await attacked;
  const dealtAtTable = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "damage")));
  const askedDamage = tableAttack ? await enter(async () => (await shown(tableAttack)).querySelector('button[data-hc="damage"]')?.click(), 12) : null;
  const tableDamage = await dealtAtTable;
  await striker.update({ "system.settings.rollAtTable": false });
  check("at the table, the damage entry asks for one total of the 3d8 and the 1d6, and the card reads it so",
    askedDamage?.includes("Total of your 3d8 + 1d6") && formulaOf(tableDamage).startsWith("12[3d8 + 1d6 rolled at the table]") && tableDamage.rolls[0].total === saber0.damage - 3 + 12,
    { askedDamage, formula: formulaOf(tableDamage), total: tableDamage?.rolls[0].total });

  // In combat: cast on the striker's turn in round 1, unused, it outlasts that turn's end and ends at
  // the striker's turn end in round 2.
  // Paired by actorId: createEmbeddedDocuments has returned these in the other order.
  const made = await scene.createEmbeddedDocuments("Token", await Promise.all([striker, entranced].map(async (a, i) => ({ ...(await a.getTokenDocument({ x: 100 + i * 250, y: 650 })).toObject(), actorLink: true }))));
  const strikerToken = made.find((t) => t.actorId === striker.id);
  const entrancedToken = made.find((t) => t.actorId === entranced.id);
  const nearToken = tokens.find((t) => t.actorId === near.id);
  const turn = async (step) => { const changed = waitHook("combatTurnChange", () => true, 5000); await step(); return Boolean(await changed); };
  const combat = await Combat.create({ scene: scene.id, active: true, flags: FLAG });
  await combat.createEmbeddedDocuments("Combatant", [
    { tokenId: strikerToken.id, sceneId: scene.id, actorId: striker.id, initiative: 20 },
    { tokenId: nearToken.id, sceneId: scene.id, actorId: near.id, initiative: 10 },
  ]);
  await turn(() => combat.startCombat());
  const fight = await cast("Battle Strike", 15 - sutf, striker);
  const ofFight = () => strikes(striker).find((e) => e.getFlag("holocron", "powerBuff")?.message === fight.message?.id);
  await until(() => ofFight()?.active);
  await turn(() => combat.nextTurn());
  const afterOwnTurn = ofFight()?.active;
  await turn(() => combat.nextTurn());
  const round2 = { round: combat.round, active: ofFight()?.active };
  await turn(() => combat.nextTurn());
  await until(() => ofFight() && !ofFight().active);
  check("unused in combat: still on after the striker's turn end in round 1 and at round 2's start, off after the striker's turn end in round 2",
    afterOwnTurn === true && round2.round === 2 && round2.active === true && ofFight()?.active === false, { afterOwnTurn, round2, after: ofFight()?.active });
  await combat.delete();

  // Combat Trance out of combat: no encounter to last, so the power's own one-round duration.
  await cast("Battle Strike", 15 - sutf, entranced);
  await until(() => strikes(entranced)[0]?.active);
  const outside = bs(entranced)[0];
  check("Combat Trance out of combat: the plain next-attack duration, no trance",
    outside?.expiry === "turnEnd" && outside.value === 1 && outside.units === "rounds" && outside.flag.trance === undefined, { outside });

  // Combat Trance: the +1 comes back for the first melee attack of each round; the dice are used once;
  // a round with no attack ends it.
  const trance = await Combat.create({ scene: scene.id, active: true, flags: FLAG });
  await trance.createEmbeddedDocuments("Combatant", [
    { tokenId: entrancedToken.id, sceneId: scene.id, actorId: entranced.id, initiative: 20 },
    { tokenId: nearToken.id, sceneId: scene.id, actorId: near.id, initiative: 10 },
  ]);
  await turn(() => trance.startCombat());
  await cast("Battle Strike", 20 - sutf, entranced);
  // This cast replaces the one out of combat; wait for the trance effect itself.
  await until(() => strikes(entranced).length === 1 && strikes(entranced)[0].getFlag("holocron", "powerBuff")?.trance === true);
  const tranceMade = bs(entranced)[0];
  const t1 = await swing(entranced, "Lightsaber", 5);
  await until(() => strikes(entranced)[0]?.active === false);
  const t1b = await swing(entranced, "Lightsaber", 3);
  check("Combat Trance, round 1: the effect lasts the encounter; the first attack takes +1 and the 2d6, the second neither",
    tranceMade?.expiry === "combatEnd" && tranceMade.flag.trance === true && t1?.bonus === saber0.bonus + 1 && t1.damage === saber0.damage + 2
    && t1b?.bonus === saber0.bonus && t1b.damage === saber0.damage, { tranceMade, t1, t1b });
  await turn(() => trance.nextRound());
  await until(() => strikes(entranced)[0]?.active === true);
  const rearmed = bs(entranced)[0];
  const t2pistol = await swing(entranced, "Blaster Pistol", 3);
  const t2saber = await swing(entranced, "Lightsaber", 3);
  await until(() => strikes(entranced)[0]?.active === false);
  check("round 2: back on for melee only; the Blaster Pistol takes nothing and leaves it, the Lightsaber takes +1 with no dice and uses it",
    rearmed?.active === true && JSON.stringify(rearmed.keys) === '["attack.melee 1 force"]' && t2pistol?.bonus === pistol0.bonus && t2pistol.damage === pistol0.damage
    && t2saber?.bonus === saber0.bonus + 1 && t2saber.damage === saber0.damage && bs(entranced)[0]?.active === false, { rearmed, t2pistol, t2saber, after: bs(entranced) });
  await turn(() => trance.nextRound());
  await until(() => strikes(entranced)[0]?.active === true);
  const r3 = bs(entranced)[0]?.active;
  await turn(() => trance.nextRound());
  await until(() => strikes(entranced)[0]?.getFlag("holocron", "powerBuff")?.ended === true);
  check("round 3 with no attack: back on at its start, then ended when round 4 starts",
    r3 === true && bs(entranced)[0]?.active === false && bs(entranced)[0].flag.ended === true, { r3, after: bs(entranced) });

  // Dropped after the round's attack used it, and healed: the next round does not bring it back.
  await cast("Battle Strike", 20 - sutf, entranced);
  await until(() => strikes(entranced).length === 1 && strikes(entranced)[0].active);
  await swing(entranced, "Lightsaber", 5);
  await until(() => strikes(entranced)[0]?.active === false);
  const usedUp = bs(entranced)[0].flag.ended ?? false;
  const health = entranced.system.hp.value;
  await entranced.update({ "system.hp.value": -1 });
  await until(() => strikes(entranced)[0]?.getFlag("holocron", "powerBuff")?.ended === true);
  await entranced.update({ "system.hp.value": health });
  await turn(() => trance.nextRound());
  await settle();
  check("Combat Trance used this round, then Dying and healed: it does not come back when the next round starts",
    usedUp === false && bs(entranced)[0]?.active === false && bs(entranced)[0].flag.ended === true, { usedUp, after: bs(entranced) });
  await trance.delete();
  await striker.sheet.close();
  await entranced.sheet.close();
  }

  {
  // Unarmed attacks (rules/unarmed.ts, dice/unarmed.ts): the sheet's Unarmed row, Martial Arts dice,
  // worn gloves and Teräs Käsi. Every damage die is forced to 1, so a total is its dice count plus its
  // flat terms. Gloves are worn with the inventory's Worn button, as a player does.
  const UNARMED = "holocronUnarmed0";
  const brawler = await character("Powers Brawler", { abilities: { str: { base: 14 } }, items: [human] });
  await brawler.sheet.render({ force: true });
  const rowOf = (who) => who.sheet.element?.querySelector(`.list-row[data-item-id="${UNARMED}"]`);
  const shownRow = (who) => { const r = rowOf(who); return r ? { name: r.querySelector(".nm")?.textContent.trim(), type: r.querySelector(".tag")?.textContent.trim(), damage: r.querySelectorAll(".meta b")[1]?.textContent.trim() } : null; };
  const punch = async (dice, click = () => rollNow(rowOf(brawler)?.querySelector('[data-action="attack"]'))) => {
    force(20, 10);
    const made = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "attack")));
    click();
    const a = await made;
    if (!a) return null;
    force(6, ...Array(dice).fill(1));
    const dealt = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "damage")));
    (await shown(a)).querySelector('button[data-hc="damage"]')?.click();
    const d = await dealt;
    return { title: (await shown(a)).querySelector(".card-title h4")?.textContent.trim(), weaponId: a.getFlag("holocron", "attack").weaponId, bonus: a.getFlag("holocron", "attack").bonus,
      formula: formulaOf(d), total: d?.rolls[0].total, weapon: d?.getFlag("holocron", "damage").weapon, tags: d ? [...(await shown(d)).querySelectorAll(".tags .tag")].map((t) => t.textContent.trim()) : [] };
  };
  const wear = async (name) => {
    const id = brawler.items.getName(name).id;
    const before = brawler.items.get(id).system.worn;
    brawler.sheet.element.querySelector(`[data-action="toggleWorn"][data-item-id="${id}"]`)?.click();
    await until(() => brawler.items.get(id).system.worn !== before);
    await until(() => brawler.sheet.element.querySelector(`[data-action="toggleWorn"][data-item-id="${id}"]`)?.getAttribute("aria-pressed") === String(!before));
  };
  const problems = () => [...(brawler.sheet.element.querySelectorAll(".hc-problems li") ?? [])].map((li) => li.textContent.trim());
  target(near);

  const row0 = shownRow(brawler);
  const p0 = await punch(1);
  check("a Medium character's Unarmed row: 1d6 Physical; its attack card and damage card come from the sheet's buttons",
    row0?.name === "Unarmed" && row0.type === "Physical" && row0.damage?.startsWith("1d6") && p0?.weaponId === UNARMED && p0.formula?.startsWith("1d6") && p0.weapon === "Unarmed",
    { row0, p0 });

  await brawler.createEmbeddedDocuments("Item", [await fromPack("holocron.feats", "Martial Arts I"), await fromPack("holocron.feats", "Martial Arts II")]);
  await until(() => shownRow(brawler)?.damage?.startsWith("3d6"));
  const p2 = await punch(3);
  check("Martial Arts I and II from the compendium: a die each, 3d6 (2 more with every die a 1)",
    shownRow(brawler)?.damage?.startsWith("3d6") && p2?.formula?.startsWith("3d6") && p2.total === p0.total + 2 && p2.bonus === p0.bonus, { row: shownRow(brawler), p2 });

  await brawler.createEmbeddedDocuments("Item", [await fromPack("holocron.equipment", "Combat Gloves"), await fromPack("holocron.equipment", "Shock Gloves")]);
  await until(() => brawler.items.getName("Shock Gloves") && brawler.sheet.element.querySelectorAll('[data-action="toggleWorn"]').length === 2);
  const unworn = shownRow(brawler);
  await wear("Combat Gloves");
  await until(() => shownRow(brawler)?.name === "Unarmed (Combat Gloves)");
  const gloved = shownRow(brawler);
  const p3 = await punch(4);
  const combatGloves = brawler.items.getName("Combat Gloves");
  check("carried gloves add nothing; Combat Gloves worn from the inventory: the row names them, one more die (4d6), Physical, and they stay Carried, not In hands",
    unworn?.name === "Unarmed" && unworn.damage?.startsWith("3d6") && gloved?.damage?.startsWith("4d6") && gloved.type === "Physical"
    && p3?.formula?.startsWith("4d6") && p3.total === p0.total + 3 && p3.title === "Unarmed (Combat Gloves)" && p3.weapon === "Unarmed (Combat Gloves)" && combatGloves.system.worn === true && combatGloves.system.carry === "carried",
    { unworn, gloved, p3, carry: combatGloves.system.carry });

  await wear("Shock Gloves");
  await until(() => shownRow(brawler)?.name === "Unarmed (Shock Gloves)");
  const shock = { row: shownRow(brawler), combatWorn: combatGloves.system.worn, problems: problems() };
  const p4 = await punch(4);
  check("putting on the Shock Gloves takes the Combat Gloves off: Stun, 4d6, no problem",
    shock.row?.type === "Stun" && shock.row.damage?.startsWith("4d6") && shock.combatWorn === false && !shock.problems.some((p) => p.includes("gloves")) && p4?.formula?.startsWith("4d6"),
    { shock, p4 });
  // A pair can still arrive worn (dropped from another actor): written directly, the way such a drop lands.
  await combatGloves.update({ "system.worn": true });
  await until(() => problems().some((p) => p.includes("one pair of gloves counts")));
  const both = problems().find((p) => p.includes("one pair of gloves counts"));
  const bothRow = shownRow(brawler)?.name;
  const counted = /counts \((.+)\)\.$/.exec(both ?? "")?.[1];
  await wear("Combat Gloves");
  await until(() => !problems().some((p) => p.includes("gloves")));
  check("two arriving worn: the sheet names both, and the pair it says counts is the row's; taking the Combat Gloves off clears it",
    both?.includes("Combat Gloves") && both.includes("Shock Gloves") && bothRow === `Unarmed (${counted})` && !problems().some((p) => p.includes("gloves"))
    && shownRow(brawler)?.name === "Unarmed (Shock Gloves)", { both, bothRow, row: shownRow(brawler) });

  rowOf(brawler)?.querySelector('[data-action="togglePin"]')?.click();
  await until(() => brawler.sheet.element.querySelector(`.pin-chip[data-pin-id="${UNARMED}"]`));
  const chip = brawler.sheet.element.querySelector(`.pin-chip[data-pin-id="${UNARMED}"]`)?.textContent.trim();
  const pinned = await punch(4, () => rollNow(brawler.sheet.element.querySelector(`.pin-chip[data-pin-id="${UNARMED}"]`)));
  check("the Unarmed row pins under the row's name; its chip makes the same attack", chip === "Unarmed (Shock Gloves)" && pinned?.weaponId === UNARMED && pinned.title === "Unarmed (Shock Gloves)"
    && pinned.formula?.startsWith("4d6"), { chip, pinned });

  // Every pair of gloves switches on and off (rulings.md, Equipment): the row's type tag, as a player clicks it.
  const shockGloves = brawler.items.getName("Shock Gloves");
  const flip = async (gloves) => {
    const changed = waitHook("updateItem", (i) => i.id === gloves.id);
    rowOf(brawler)?.querySelector('[data-action="cycleDamageType"]')?.click();
    await changed;
  };
  const chipText = () => brawler.sheet.element.querySelector(`.pin-chip[data-pin-id="${UNARMED}"]`)?.textContent.trim();
  const switchable = Boolean(rowOf(brawler)?.querySelector('[data-action="cycleDamageType"]'));
  await flip(shockGloves);
  await until(() => shownRow(brawler)?.type === "Physical");
  const off = { row: shownRow(brawler), chip: chipText(), stored: shockGloves.system.switchedOff };
  const pOff = await punch(3);
  await flip(shockGloves);
  await until(() => shownRow(brawler)?.type === "Stun");
  const on = { row: shownRow(brawler), stored: shockGloves.system.switchedOff };
  const pOn = await punch(4);
  check("Shock Gloves switch from the row's type tag: off, Physical, no glove die (3d6), and the row and pin say off; on again, Stun and 4d6",
    switchable && off.row?.type === "Physical" && off.row.damage?.startsWith("3d6") && off.stored === true && pOff?.formula?.startsWith("3d6") && pOff.tags.includes("Physical")
    && off.row.name === "Unarmed (Shock Gloves, off)" && off.chip === "Unarmed (Shock Gloves, off)" && pOff.title === "Unarmed (Shock Gloves, off)"
    && on.row?.type === "Stun" && on.row.damage?.startsWith("4d6") && on.stored === false && on.row.name === "Unarmed (Shock Gloves)" && pOn?.formula?.startsWith("4d6") && pOn.tags.includes("Stun"),
    { switchable, off, pOff, on, pOn });

  // Combat Gloves are Physical on and off, so only the name and the dice show the switch.
  await wear("Combat Gloves");
  await until(() => shownRow(brawler)?.name === "Unarmed (Combat Gloves)");
  const combatTag = rowOf(brawler)?.querySelector('[data-action="cycleDamageType"]');
  const combatTip = combatTag?.dataset.tooltip;
  await flip(combatGloves);
  await until(() => shownRow(brawler)?.name === "Unarmed (Combat Gloves, off)");
  const cOff = { row: shownRow(brawler), stored: combatGloves.system.switchedOff };
  const pcOff = await punch(3);
  await flip(combatGloves);
  await until(() => shownRow(brawler)?.name === "Unarmed (Combat Gloves)");
  const cOn = { row: shownRow(brawler), stored: combatGloves.system.switchedOff };
  check("Combat Gloves switch from the same tag: off, 3d6 Physical and named off; on again, 4d6",
    Boolean(combatTag) && combatTip === "Gloves: click to switch them on or off" && cOff.row?.type === "Physical" && cOff.row.damage?.startsWith("3d6") && cOff.stored === true
    && pcOff?.formula?.startsWith("3d6") && cOn.row?.type === "Physical" && cOn.row.damage?.startsWith("4d6") && cOn.stored === false,
    { combatTip, cOff, pcOff, cOn });

  const fighter = await character("Powers Teras Kasi", { items: [human, await fromPack("holocron.talents", "Teräs Käsi Basics")] });
  await fighter.sheet.render({ force: true });
  await until(() => shownRow(fighter));
  const basics = shownRow(fighter);
  await fighter.createEmbeddedDocuments("Item", [await fromPack("holocron.feats", "Teräs Käsi Training")]);
  await until(() => shownRow(fighter)?.damage?.startsWith("2d8"));
  const trained = shownRow(fighter);
  const small = await character("Powers Small", { items: [{ name: "Powers Small Kind", type: "species", system: { size: "small" } }] });
  await small.sheet.render({ force: true });
  await until(() => shownRow(small));
  const smallRow = shownRow(small);
  check("Teräs Käsi Basics adds a die (2d6); with Teräs Käsi Training the die is a size larger (2d8); a Small character's is 1d4",
    basics?.damage?.startsWith("2d6") && trained?.damage?.startsWith("2d8") && smallRow?.damage?.startsWith("1d4"), { basics, trained, smallRow });
  await brawler.sheet.close();
  await fighter.sheet.close();
  await small.sheet.close();

  // Convection (config/power-buffs.ts): +Nd6 fire on every unarmed attack, gloved or not (Bryan,
  // 2026-12-10), until the start of the caster's next turn. The pyro holds an Electrostaff (3d6), the
  // control; its Combat Gloves start carried.
  const pyro = await character("Powers Pyro", { abilities: { wis: { base: 14 } },
    items: [human, await fromPack("holocron.force-powers", "Convection"), await held("Electrostaff"), await fromPack("holocron.equipment", "Combat Gloves")],
    system: { skills: { useTheForce: { trained: true } } } });
  check("Convection, the Electrostaff and Combat Gloves load from the compendiums", ["Convection", "Electrostaff", "Combat Gloves"].every((n) => pyro.items.getName(n)), { items: pyro.items.map((i) => i.name) });
  await pyro.sheet.render({ force: true });
  const putil = pyro.system.skillTotals.useTheForce.total;
  const convections = () => pyro.effects.filter((e) => e.getFlag("holocron", "powerBuff")?.name === "Convection");
  const conv = () => convections().map((e) => ({ name: e.name, active: e.active, expiry: e.duration.expiry, changes: e.system.changes.length, dice: e.getFlag("holocron", "powerBuff").dice }));
  const pyroPunch = (dice) => punch(dice, () => rollNow(rowOf(pyro)?.querySelector('[data-action="attack"]')));
  const staffSwing = (dice) => punch(dice, () => rollNow(pyro.sheet.element.querySelector(`.list-row[data-item-id="${pyro.items.getName("Electrostaff").id}"] [data-action="attack"]`)));
  const fist0 = await pyroPunch(1);
  const staff0 = await staffSwing(3);
  // punch returns the damage card's tags; the attack card's are read here.
  const attackTags = (m) => [...(m?.querySelectorAll(".tags .tag") ?? [])].map((t) => t.textContent.trim());
  const lastAttack = () => game.messages.contents.filter((m) => m.getFlag("holocron", "attack")).at(-1);

  await cast("Convection", 20 - putil, pyro);
  await until(() => convections().length === 1);
  const made = conv();
  const fist1 = await pyroPunch(3);
  const fist1Tags = attackTags(await shown(lastAttack()));
  const fist2 = await pyroPunch(3);
  const staff1 = await staffSwing(3);
  const staff1Tags = attackTags(await shown(lastAttack()));
  check("Convection at 20: one effect, 'Convection, 2d6 fire', no bonus, ending at the start of the next turn; each unarmed attack, twice, deals 2d6 more (3d6), tagged; the Electrostaff nothing",
    JSON.stringify(made) === '[{"name":"Convection, 2d6 fire","active":true,"expiry":"turnStart","changes":0,"dice":"2d6"}]'
    && fist1?.formula?.startsWith("3d6") && fist1.total === fist0.total + 2 && fist1.bonus === fist0.bonus && fist1Tags.includes("Convection")
    && fist2?.formula?.startsWith("3d6") && fist2.total === fist0.total + 2 && staff1?.formula?.startsWith("3d6") && staff1.total === staff0.total && !staff1Tags.includes("Convection"),
    { made, fist0, fist1, fist1Tags, fist2, staff0, staff1, staff1Tags });

  const gloveId = pyro.items.getName("Combat Gloves").id;
  const gloveOn = waitHook("updateItem", (i) => i.id === gloveId);
  pyro.sheet.element.querySelector(`[data-action="toggleWorn"][data-item-id="${gloveId}"]`)?.click();
  await gloveOn;
  await until(() => shownRow(pyro)?.name === "Unarmed (Combat Gloves)");
  const gloveFire = await pyroPunch(4);
  // The Damage button with no attack card.
  force(6, 1, 1, 1, 1);
  const dealt = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "damage")));
  rollNow(rowOf(pyro)?.querySelector('[data-action="damage"]'));
  const direct = await dealt;
  check("with Combat Gloves worn, the unarmed attack still takes it (2d6 gloved + 2d6 fire = 4d6); so does the Damage button with no attack card",
    gloveFire?.formula?.startsWith("4d6") && gloveFire.total === fist0.total + 3 && formulaOf(direct).startsWith("4d6") && direct.rolls[0].total === fist0.total + 3,
    { gloveFire, direct: formulaOf(direct) });

  // In combat: cast on the pyro's turn, still on through the next combatant's turn, off at the pyro's next turn.
  const [pyroToken] = await scene.createEmbeddedDocuments("Token", [{ ...(await pyro.getTokenDocument({ x: 600, y: 650 })).toObject(), actorLink: true }]);
  const turnOf = async (step) => { const changed = waitHook("combatTurnChange", () => true, 5000); await step(); return Boolean(await changed); };
  const fight = await Combat.create({ scene: scene.id, active: true, flags: FLAG });
  await fight.createEmbeddedDocuments("Combatant", [
    { tokenId: pyroToken.id, sceneId: scene.id, actorId: pyro.id, initiative: 20 },
    { tokenId: tokens.find((t) => t.actorId === near.id).id, sceneId: scene.id, actorId: near.id, initiative: 10 },
  ]);
  await turnOf(() => fight.startCombat());
  const inFight = await cast("Convection", 15 - putil, pyro);
  const ofCast = () => convections().find((e) => e.getFlag("holocron", "powerBuff")?.message === inFight.message?.id);
  await until(() => ofCast()?.active);
  const onCast = ofCast()?.name;
  await turnOf(() => fight.nextTurn());
  const othersTurn = ofCast()?.active;
  await turnOf(() => fight.nextTurn());
  await until(() => !ofCast() || !ofCast().active);
  const atNextTurn = { round: fight.round, effect: ofCast() ? ofCast().active : "gone" };
  const afterwards = await pyroPunch(2);
  check("in combat, Convection at 15 (1d6): on through the other combatant's turn, off when the pyro's turn starts in round 2, and the next gloved punch is plain (2d6)",
    onCast === "Convection, 1d6 fire" && othersTurn === true && atNextTurn.round === 2 && atNextTurn.effect !== true
    && afterwards?.formula?.startsWith("2d6") && afterwards.total === fist0.total + 1, { onCast, othersTurn, atNextTurn, afterwards });
  await fight.delete();
  await pyro.sheet.close();
  }

  {
  // Attacks of Opportunity (rules/opportunity.ts, dice/opportunity.ts): the switch in the Attacks
  // heading, clicked as a player does, and the count it shows. The sentry has DEX 14 and second
  // initiative, so a new round starts on the other combatant's turn. Damage dice are forced to 1.
  const sentry = await character("Powers Sentry", { abilities: { dex: { base: 14 }, wis: { base: 14 } },
    items: [human, await held("Lightsaber"), await fromPack("holocron.weapons", "Blaster Rifle"), await fromPack("holocron.weapons", "Blaster Pistol"),
      await fromPack("holocron.feats", "Opportunistic Shooter"), await fromPack("holocron.talents", "Opportunity Fire"), await fromPack("holocron.talents", "Advantageous Strike"),
      await fromPack("holocron.force-powers", "High Ground Defense"), await fromPack("holocron.force-powers", "Contentious Opportunity")],
    system: { skills: { useTheForce: { trained: true } } } });
  await sentry.sheet.render({ force: true });
  const sat = sentry.system.skillTotals.useTheForce.total;
  const root = () => sentry.sheet.element;
  const button = () => root()?.querySelector('[data-action="toggleOpportunity"]');
  const lever = () => ({ on: button()?.getAttribute("aria-pressed") === "true", count: button()?.querySelector(".count")?.textContent.trim() ?? null });
  const isLever = (on, count) => lever().on === on && lever().count === count;
  const flick = async () => { const was = lever().on; button()?.click(); await until(() => lever().on !== was); };
  const row = (name) => root()?.querySelector(`.list-row[data-item-id="${name === "Unarmed" ? "holocronUnarmed0" : sentry.items.getName(name).id}"]`);
  const bonusOf = (name) => Number(row(name)?.querySelector(".meta b")?.textContent.trim());
  const bonuses = () => Object.fromEntries(["Lightsaber", "Blaster Rifle", "Blaster Pistol", "Unarmed"].map((n) => [n, bonusOf(n)]));
  // Attacks from the row, then rolls the card's damage.
  const hit = async (name, dice) => {
    force(20, 10);
    const made = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "attack")));
    rollNow(row(name)?.querySelector('[data-action="attack"]'));
    const a = await made;
    if (!a) return null;
    force(a.getFlag("holocron", "attack").weapon === "Lightsaber" ? 8 : 6, ...Array(dice).fill(1));
    const dealt = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "damage")));
    (await shown(a)).querySelector('button[data-hc="damage"]')?.click();
    const d = await dealt;
    return { bonus: a.getFlag("holocron", "attack").bonus, tagged: [...(await shown(a)).querySelectorAll(".tags .tag")].some((t) => t.textContent.trim() === "Attack of Opportunity"), formula: formulaOf(d) };
  };
  target(near);

  const plain = bonuses();
  const start = lever();
  await flick();
  const boosted = bonuses();
  const o1 = await hit("Lightsaber", 3);
  await until(() => !lever().on);
  const o2 = await hit("Lightsaber", 3);
  check("out of combat the switch is off with no count; clicked on, the rows gain +5 melee and unarmed, +4 rifle, +2 pistol; one attack is tagged and turns it off, the next is plain",
    !start.on && start.count === null && boosted.Lightsaber === plain.Lightsaber + 5 && boosted.Unarmed === plain.Unarmed + 5 && boosted["Blaster Rifle"] === plain["Blaster Rifle"] + 4
    && boosted["Blaster Pistol"] === plain["Blaster Pistol"] + 2 && o1?.bonus === plain.Lightsaber + 5 && o1.tagged && o2?.bonus === plain.Lightsaber && !o2.tagged && sentry.getFlag("holocron", "opportunities") === undefined,
    { start, plain, boosted, o1, o2 });

  const [sentryToken] = await scene.createEmbeddedDocuments("Token", [{ ...(await sentry.getTokenDocument({ x: 700, y: 650 })).toObject(), actorLink: true }]);
  const step = async (go) => { const changed = waitHook("combatTurnChange", () => true, 5000); await go(); return Boolean(await changed); };
  const bout = await Combat.create({ scene: scene.id, active: true, flags: FLAG });
  await bout.createEmbeddedDocuments("Combatant", [
    { tokenId: tokens.find((t) => t.actorId === near.id).id, sceneId: scene.id, actorId: near.id, initiative: 20 },
    { tokenId: sentryToken.id, sceneId: scene.id, actorId: sentry.id, initiative: 10 },
  ]);
  await step(() => bout.startCombat());
  await until(() => isLever(true, "1 of 1 left"));
  const theirs = lever();
  // A readied attack: clicked off for one attack, which counts nothing.
  await flick();
  const readied = await hit("Lightsaber", 3);
  await until(() => lever().on);
  const back = lever();
  const o3 = await hit("Lightsaber", 3);
  await until(() => isLever(false, "0 of 1 left"));
  const spent = lever();
  const o4 = await hit("Lightsaber", 3);
  check("another's turn turns it on, 1 of 1 left; clicked off, one attack is plain and it comes back; the Attack of Opportunity leaves 0 and turns it off, and the next is plain",
    theirs.on && theirs.count === "1 of 1 left" && readied?.bonus === plain.Lightsaber && !readied.tagged && back.count === "1 of 1 left"
    && o3?.bonus === plain.Lightsaber + 5 && o3.tagged && !spent.on && spent.count === "0 of 1 left" && o4?.bonus === plain.Lightsaber && !o4.tagged, { theirs, readied, back, o3, spent, o4 });

  await step(() => bout.nextTurn());
  await until(() => isLever(false, "1 of 1 left"));
  const mine = lever();
  await flick();
  const o5 = await hit("Lightsaber", 3);
  await until(() => isLever(false, "0 of 1 left"));
  await step(() => bout.nextTurn());
  await until(() => bout.round === 2);
  await sentry.sheet.render({ parts: ["play"] });
  const newRound = { ...lever(), round: bout.round };
  await step(() => bout.nextTurn());
  await until(() => isLever(false, "1 of 1 left"));
  const again = { ...lever(), round: bout.round };
  check("the sentry's own turn gives it back, switch off; one spent on that turn is still spent when round 2 starts, and comes back at the sentry's turn in round 2",
    !mine.on && mine.count === "1 of 1 left" && o5?.tagged && newRound.round === 2 && !newRound.on && newRound.count === "0 of 1 left" && again.round === 2 && again.count === "1 of 1 left",
    { mine, o5, newRound, again });

  await step(() => bout.nextTurn());
  await until(() => isLever(true, "1 of 1 left"));
  await flick();
  const clickedOff = lever();
  await step(() => bout.nextTurn());
  await step(() => bout.nextTurn());
  await until(() => lever().on);
  const lapsed = lever();
  await step(() => bout.nextTurn());
  await until(() => isLever(false, "1 of 1 left"));
  check("a click with no attack lapses with its turn: clicked off on another's turn, it is on again at their next one", !clickedOff.on && lapsed.on, { clickedOff, lapsed });

  await sentry.createEmbeddedDocuments("Item", [await fromPack("holocron.feats", "Combat Reflexes")]);
  await until(() => isLever(false, "3 of 3 left"));
  const reflexes = lever();
  // Cast on the sentry's turn at 25: +2 Force on Attacks of Opportunity, through the others' turns.
  const grounds = () => sentry.effects.filter((e) => e.getFlag("holocron", "powerBuff")?.name === "High Ground Defense");
  await cast("High Ground Defense", 25 - sat, sentry);
  await until(() => grounds()[0]?.active);
  const ground = grounds().map((e) => ({ name: e.name, expiry: e.duration.expiry, keys: e.system.changes.map((c) => c.key) }));
  const offTurnOnly = bonusOf("Lightsaber");
  await step(() => bout.nextTurn());
  await until(() => isLever(true, "3 of 3 left"));
  const o6 = await hit("Lightsaber", 3);
  await until(() => isLever(true, "2 of 3 left"));
  const o7 = await hit("Lightsaber", 3);
  await until(() => isLever(true, "1 of 3 left"));
  // Contentious Opportunity's own attack counts, with no click on the switch.
  const seize = await cast("Contentious Opportunity", 20 - sat, sentry);
  force(20, 10);
  const struck = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "attack")));
  (await shown(seize.message)).querySelector('button[data-hc="strike"]')?.click();
  const seized = (await struck)?.getFlag("holocron", "attack");
  await until(() => isLever(false, "0 of 3 left"));
  const none = lever();
  check("Combat Reflexes with DEX 14 allows 3; High Ground Defense at 25 adds +2 Force to each and nothing to other attacks; Contentious Opportunity's attack is one and takes the last",
    reflexes.count === "3 of 3 left" && JSON.stringify(ground) === '[{"name":"High Ground Defense +2","expiry":"turnStart","keys":["attack.opportunity.all"]}]' && offTurnOnly === plain.Lightsaber
    && o6?.bonus === plain.Lightsaber + 7 && o6.formula?.startsWith("3d8") && o7?.bonus === plain.Lightsaber + 7 && seized?.opportunity === true && seized.bonus === plain.Lightsaber + 7 && !none.on && none.count === "0 of 3 left",
    { reflexes, ground, offTurnOnly, o6, o7, seized: seized && { bonus: seized.bonus, opportunity: seized.opportunity }, none });

  await step(() => bout.nextTurn());
  await until(() => !grounds().some((e) => e.active) && isLever(false, "3 of 3 left"));
  const over = { active: grounds().some((e) => e.active), ...lever() };
  await sentry.createEmbeddedDocuments("Item", [await fromPack("holocron.talents", "Sokan")]);
  await cast("High Ground Defense", 15 - sat, sentry);
  await until(() => grounds().some((e) => e.active));
  const sokan = grounds().filter((e) => e.active).map((e) => e.name);
  await flick();
  const o8 = await hit("Lightsaber", 4);
  await until(() => isLever(false, "2 of 3 left"));
  const o9 = await hit("Lightsaber", 3);
  await bout.delete();
  await until(() => lever().count === null && sentry.getFlag("holocron", "opportunities") === undefined);
  const ended = { ...lever(), flag: sentry.getFlag("holocron", "opportunities") ?? null };
  check("High Ground Defense ends at the sentry's next turn; at 15 with Sokan it is one die on Attacks of Opportunity only (4d8, then 3d8) and no bonus; ending the combat clears the count",
    !over.active && over.count === "3 of 3 left" && JSON.stringify(sokan) === '["High Ground Defense, +1 die"]' && o8?.bonus === plain.Lightsaber + 5 && o8.formula?.startsWith("4d8")
    && o9?.bonus === plain.Lightsaber && o9.formula?.startsWith("3d8") && !ended.on && ended.count === null && ended.flag === null, { over, sokan, o8, o9, ended });
  await sentry.sheet.close();
  }

  {
  // Contentious Opportunity with Makashi: +2 Force on Attacks of Opportunity, the one it is used with
  // included, to the end of the duelist's next turn, always used on another creature's turn. The
  // duelist is second of three, so the turn after a use is this round's before it and next round's
  // after it. Advantageous Strike: +5 only with a melee weapon the duelist is proficient with.
  const club = { name: "Powers Strange Club", type: "weapon", system: { category: "melee", group: "advancedMelee", damage: "1d6", carry: "hands" } };
  const duelist = await character("Powers Duelist", { abilities: { wis: { base: 14 } },
    items: [human, await held("Lightsaber"), club, await fromPack("holocron.force-powers", "Contentious Opportunity")],
    system: { skills: { useTheForce: { trained: true } } } });
  const edge = duelist.system.skillTotals.useTheForce.total;
  await duelist.sheet.render({ force: true });
  const saber = () => duelist.items.getName("Lightsaber").system;
  const reactive = (weapon = saber()) => duelist.system.attackFor(weapon, [], true).total;
  const normal = (weapon = saber()) => duelist.system.attackFor(weapon).total;
  const seizing = () => duelist.effects.filter((e) => e.getFlag("holocron", "powerBuff")?.name === "Contentious Opportunity" && e.active);
  const base = { reactive: reactive(), normal: normal() };
  const refill = () => duelist.items.getName("Contentious Opportunity").update({ "system.ready": 1 });
  target(near);

  const [duelToken] = await scene.createEmbeddedDocuments("Token", [{ ...(await duelist.getTokenDocument({ x: 700, y: 650 })).toObject(), actorLink: true }]);
  const step = async (go) => { const changed = waitHook("combatTurnChange", () => true, 5000); await go(); return Boolean(await changed); };
  const duel = await Combat.create({ scene: scene.id, active: true, flags: FLAG });
  await duel.createEmbeddedDocuments("Combatant", [
    { tokenId: tokens.find((t) => t.actorId === near.id).id, sceneId: scene.id, actorId: near.id, initiative: 20 },
    { tokenId: duelToken.id, sceneId: scene.id, actorId: duelist.id, initiative: 10 },
    { tokenId: tokens.find((t) => t.actorId === far.id).id, sceneId: scene.id, actorId: far.id, initiative: 5 },
  ]);
  await step(() => duel.startCombat());

  // Without the talent, then with it and a check below the first DC: no bonus either way.
  await cast("Contentious Opportunity", 20 - edge, duelist);
  const untrained = seizing().length;
  await duelist.createEmbeddedDocuments("Item", [await fromPack("holocron.talents", "Makashi")]);
  await refill();
  await cast("Contentious Opportunity", 19 - edge, duelist);
  const short = seizing().length;

  await refill();
  const seize = await cast("Contentious Opportunity", 20 - edge, duelist);
  await until(() => seizing().length === 1);
  const gained = { name: seizing()[0]?.name, reactive: reactive() - base.reactive, normal: normal() - base.normal };
  force(20, 10);
  const struck = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "attack")));
  (await shown(seize.message)).querySelector('button[data-hc="strike"]')?.click();
  const first = (await struck)?.getFlag("holocron", "attack")?.bonus;
  check("Contentious Opportunity with Makashi puts +2 on Attacks of Opportunity, the one it is used with included, and on nothing else; without the talent or below DC 20, nothing",
    untrained === 0 && short === 0 && JSON.stringify(gained) === '{"name":"Contentious Opportunity +2","reactive":2,"normal":0}' && first === base.reactive + 2, { untrained, short, gained, first, base });

  // Used on the first creature's turn, before the duelist's: it ends with the duelist's turn this round.
  const seen = [];
  const look = () => seen.push([duel.round, duel.combatant.name.replace("Powers ", ""), seizing().length, reactive() - base.reactive]);
  await step(() => duel.nextTurn());
  await tick(); look();
  await step(() => duel.nextTurn());
  await until(() => seizing().length === 0); look();
  // Used on the last creature's turn, after the duelist's: it lasts through the duelist's turn next round.
  await refill();
  await cast("Contentious Opportunity", 20 - edge, duelist);
  await until(() => seizing().length === 1); look();
  await step(() => duel.nextTurn());
  await tick(); look();
  await step(() => duel.nextTurn());
  await tick(); look();
  await step(() => duel.nextTurn());
  await until(() => seizing().length === 0); look();
  check("used before the duelist's turn it ends with that turn; used after it, with the next round's; never with the turn it was used on",
    JSON.stringify(seen) === JSON.stringify([[1, "Duelist", 1, 2], [1, "Far", 0, 0], [1, "Far", 1, 2], [2, "Near", 1, 2], [2, "Duelist", 1, 2], [2, "Far", 0, 0]]), { seen });
  await duel.delete();

  await duelist.createEmbeddedDocuments("Item", [await fromPack("holocron.talents", "Advantageous Strike")]);
  const swing = () => duelist.items.getName("Powers Strange Club").system;
  const gain = () => reactive(swing()) - normal(swing());
  const known = gain();
  const cls = duelist.items.find((i) => i.type === "class");
  await cls.update({ "system.weaponProficiencies": ["lightsabers"] });
  const strange = gain();
  const bare = { category: "melee", group: "", unarmed: true, damage: "1d4" };
  check("Advantageous Strike gives +5 with a melee weapon the character is proficient with, nothing with one it is not, and +5 unarmed",
    known === 5 && strange === 0 && reactive() - normal() === 5 && reactive(bare) - normal(bare) === 5, { known, strange, saber: reactive() - normal(), bare: reactive(bare) - normal(bare) });
  await duelist.sheet.close();
  }

  {
  // Bonuses against one creature, and a denied Dexterity bonus (dice/against.ts). The seer has
  // Prescience, Mind Trick, Technometry and a Lightsaber (its damage is not rolled here). Far has DEX 18
  // (+4), the droid gets DEX 16 (+3), Near has none. Each attack's total is set to the edge it tests.
  const seer = await character("Powers Seer", { abilities: { wis: { base: 14 } },
    items: [human, await held("Lightsaber"), ...await Promise.all(["Prescience", "Mind Trick", "Technometry"].map((n) => fromPack("holocron.force-powers", n)))],
    system: { skills: { useTheForce: { trained: true } }, forcePoints: { value: 5 } } });
  await droid.update({ "system.abilities.dex.base": 16 });
  const [seerToken] = await scene.createEmbeddedDocuments("Token", [{ ...(await seer.getTokenDocument({ x: 1000, y: 650 })).toObject(), actorLink: true }]);
  tokens.push(seerToken);
  await until(() => canvas.tokens.get(seerToken.id));
  const cat = seer.system.skillTotals.useTheForce.total;
  const saber = seer.items.getName("Lightsaber").id;
  const fp = () => seer.system.forcePoints.value;
  // Attacks from the row at a chosen total; returns what the card shows for each target.
  const swing = async (who, itemId, total) => {
    if (!who.sheet.rendered) await who.sheet.render({ force: true });
    const el = () => who.sheet.element.querySelector(`.list-row[data-item-id="${itemId}"]`);
    const bonus = Number(el()?.querySelector(".meta b")?.textContent.trim());
    force(20, total - bonus);
    const made = waitHook("createChatMessage", (m) => Boolean(m.getFlag("holocron", "attack")));
    rollNow(el()?.querySelector('[data-action="attack"]'));
    const message = await made;
    const card = message ? await shown(message) : null;
    return { message, card, total: message?.rolls[0].total, rows: rows(card), tags: [...(card?.querySelectorAll(".tags .tag") ?? [])].map((t) => t.textContent.trim()) };
  };
  const press = async (message, what) => {
    const changed = waitHook("updateChatMessage", (m) => m.id === message.id, 5000);
    (await shown(message)).querySelector(`button[data-hc="${what}"]`)?.click();
    return Boolean(await changed);
  };
  const label = async (message, what) => (await shown(message)).querySelector(`button[data-hc="${what}"]`)?.textContent.trim() ?? null;
  const sights = () => seer.effects.filter((e) => e.getFlag("holocron", "powerBuff")?.name === "Prescience");
  const farRef = def(far, "reflex");

  target(far);
  const sight = await cast("Prescience", 20 - cat, seer);
  await until(() => sights().length === 1);
  const made = sights().map((e) => ({ name: e.name, value: e.duration.value, units: e.duration.units, expiry: e.duration.expiry, changes: e.system.changes.map((c) => `${c.key} ${c.value} ${c.bonusType} ${c.condition}`) }));
  target(near, far);
  const edge = await swing(seer, saber, farRef - 2);
  check(`Prescience at 20 on Far: +2 insight against Far only, to the end of the next turn; an attack of ${farRef - 2} at Near and Far, whose Reflex is ${farRef}, hits Far at ${farRef} and adds nothing against Near`,
    JSON.stringify(made) === JSON.stringify([{ name: "Prescience +2", value: 1, units: "rounds", expiry: "turnEnd", changes: ["attack.all", "defense.reflex", "defense.fortitude", "defense.will"].map((k) => `${k} 2 insight against Powers Far`) }])
    && edge.total === farRef - 2 && edge.rows[1]?.result === "Hit" && edge.rows[1].text.includes(`Prescience +2: ${farRef}`) && edge.rows[1].text.includes(`vs Reflex ${farRef}, by 0`)
    && !edge.rows[0]?.text.includes("Prescience") && edge.rows[0]?.text.includes(`by ${farRef - 2 - def(near, "reflex")}`), { made, total: edge.total, rows: edge.rows });

  // One lower misses; a Force Point reroll back to the edge hits again with the same bonus.
  target(far);
  const under = await swing(seer, saber, farRef - 3);
  const entry = await menuEntry(under.card);
  if (entry) {
    force(20, under.message.rolls[0].dice[0].total + 1);
    const changed = waitHook("updateChatMessage", (m) => m.id === under.message.id);
    entry.click();
    await changed;
  }
  const rerolled = rows(await shown(under.message));
  check("one lower misses Far; a Force Point reroll to the edge hits with the bonus kept", under.rows[0]?.result === "Miss" && entry && rerolled[0]?.result === "Hit" && rerolled[0].text.includes(`Prescience +2: ${farRef}`),
    { under: under.rows, rerolled });

  // The card's second creature: with the same one targeted it asks for another, then costs a point.
  await until(() => fp() === 4);
  const offer = await label(sight.message, "extend");
  (await shown(sight.message)).querySelector('button[data-hc="extend"]')?.click();
  await until(() => [...document.querySelectorAll("#notifications .notification")].some((n) => n.textContent.includes("Target the creature to use Prescience on")));
  const refused = { fp: fp(), against: sight.message.getFlag("holocron", "power").against.length };
  target(near);
  await press(sight.message, "extend");
  // The point is spent first, then the effect takes the second creature.
  await until(() => fp() === 3 && sights().some((e) => e.system.changes.some((c) => c.condition.includes("Near"))));
  const two = { fp: fp(), conditions: [...new Set(sights().flatMap((e) => e.system.changes.map((c) => c.condition)))], button: await label(sight.message, "extend"), line: (await shown(sight.message)).querySelector(".hc-live")?.textContent.includes("Against Powers Far and Powers Near.") };
  check("the card offers one more target for a Force Point: refused with only Far targeted, then Near joins for a point and the button goes",
    offer === "Prescience: one more target, Force Point" && refused.fp === 4 && refused.against === 1 && two.fp === 3 && JSON.stringify(two.conditions) === '["against Powers Far and Powers Near"]' && two.button === null && two.line,
    { offer, refused, two });

  // The Defense half: Far's attack meets the seer's Reflex + 2, the Large target's the bare Reflex.
  const seerRef = def(seer, "reflex");
  target(seer);
  const fromFar = await swing(far, "holocronUnarmed0", seerRef + 1);
  const fromBig = await swing(big, "holocronUnarmed0", seerRef + 1);
  await far.sheet.close();
  await big.sheet.close();
  // A second cast, on another creature, lasts beside the first; that creature's Force Blast meets Reflex + 1.
  target(caster);
  await cast("Prescience", 15 - cat, seer);
  await until(() => sights().filter((e) => e.active).length === 2);
  target(seer);
  const blasted = await cast("Force Blast", 15 - utf);
  check(`an attack of ${seerRef + 1} on the seer (Reflex ${seerRef}): Far's misses against ${seerRef + 2}, the Large target's hits; cast at 15 on the caster too, both last, and its Force Blast is judged against ${seerRef + 1}`,
    fromFar.rows[0]?.result === "Miss" && fromFar.rows[0].text.includes(`vs Reflex ${seerRef + 2}, missed by 1 (Prescience +2)`) && fromBig.rows[0]?.result === "Hit" && fromBig.rows[0].text.includes(`vs Reflex ${seerRef}, by 1`)
    && sights().filter((e) => e.active).length === 2 && rows(blasted.el)[0]?.text.includes(`vs Reflex ${seerRef + 1} (Prescience +1)`),
    { far: fromFar.rows, big: fromBig.rows, sights: sights().map((e) => e.name), blast: rows(blasted.el) });

  // Cast with nothing targeted: no effect until the card is given a creature, which is free.
  target();
  await seer.deleteEmbeddedDocuments("ActiveEffect", sights().map((e) => e.id));
  const blank = await cast("Prescience", 25 - cat, seer);
  const none = { effects: sights().length, button: await label(blank.message, "extend") };
  target(droid);
  await press(blank.message, "extend");
  await until(() => sights().length === 1);
  check("cast at 25 with no target it makes no effect and offers one free; used on the droid it is +3, no point spent",
    none.effects === 0 && none.button === "Prescience: use it on your target" && sights()[0]?.name === "Prescience +3" && sights()[0].system.changes[0].condition === "against Powers Droid" && fp() === 3,
    { none, now: sights().map((e) => [e.name, e.system.changes[0].condition]), fp: fp() });
  await seer.deleteEmbeddedDocuments("ActiveEffect", sights().map((e) => e.id));

  // Mind Trick's feint on Far (DEX +4): only an attack on Far uses it.
  const denials = () => seer.effects.filter((e) => e.getFlag("holocron", "denial"));
  const farWill = def(far, "will");
  target(far);
  const short = await cast("Mind Trick", farWill - 1 - cat, seer);
  const failed = { rows: rows(short.el), button: await label(short.message, "deny") };
  const trick = await cast("Mind Trick", farWill - cat, seer);
  const tricked = { rows: rows(trick.el), button: await label(trick.message, "deny") };
  await press(trick.message, "deny");
  await until(() => denials().length === 1);
  target(near);
  const aside = await swing(seer, saber, farRef - 4);
  const kept = denials()[0]?.active;
  target(far);
  const feinted = await swing(seer, saber, farRef - 4);
  await until(() => denials()[0]?.active === false);
  const spent = denials()[0]?.active;
  const plain = await swing(seer, saber, farRef - 4);
  check(`Mind Trick against Will ${farWill}: one lower Resisted with no button, met Affected; the feint waits through an attack on Near, takes Far's +4 DEX off the next one at Far (${farRef - 4} hits), and is gone`,
    failed.rows[0]?.result === "Resisted" && failed.button === null && tricked.rows[0]?.result === "Affected" && tricked.rows[0].text.includes(`vs Will ${farWill}, by 0`)
    && tricked.button === "Powers Far: no Dexterity bonus against your next attack" && kept === true && !aside.tags.includes("Mind Trick")
    && feinted.rows[0]?.result === "Hit" && feinted.rows[0].text.includes(`vs Reflex ${farRef - 4}, by 0 (Dexterity bonus denied)`) && feinted.tags.includes("Mind Trick") && spent === false && plain.rows[0]?.result === "Miss",
    { failed, tricked, kept, aside: aside.tags, feinted: feinted.rows, tags: feinted.tags, spent, plain: plain.rows });

  // Technometry: only the droid can be denied its Dexterity; a point adds a round; any attack uses it.
  target(near, droid);
  const read = await cast("Technometry", 19 - cat, seer);
  const reads = { rows: rows(read.el).map((r) => r.result), buttons: [...read.el.querySelectorAll('button[data-hc="deny"]')].map((b) => b.textContent.trim()) };
  await press(read.message, "deny");
  await until(() => denials().some((e) => e.active));
  const jam = () => denials().find((e) => e.getFlag("holocron", "denial").name === "Technometry");
  const more = await label(read.message, "extend-denial");
  await press(read.message, "extend-denial");
  await until(() => fp() === 2);
  const longer = { value: jam()?.duration.value, button: await label(read.message, "extend-denial"), fp: fp() };
  target(near);
  const other = await swing(seer, saber, 15);
  await until(() => jam()?.active === false);
  check("Technometry affects Near and the droid but offers only the droid; a Force Point makes it two rounds; an attack on Near uses it up",
    reads.rows.every((r) => r === "Affected") && JSON.stringify(reads.buttons) === '["Powers Droid: no Dexterity bonus against your next attack"]' && more === "Technometry: one more round, Force Point"
    && longer.value === 2 && longer.button === null && longer.fp === 2 && other.tags.includes("Technometry") && jam()?.active === false, { reads, more, longer, tags: other.tags, active: jam()?.active });

  // On the droid (DEX +3), and a reroll that no longer meets its Will takes the unused effect away.
  target(droid);
  const droidRef = def(droid, "reflex");
  const again = await cast("Technometry", 19 - cat, seer);
  await press(again.message, "deny");
  await until(() => denials().some((e) => e.active));
  const jammed = await swing(seer, saber, droidRef - 3);
  const third = await cast("Technometry", 19 - cat, seer);
  await press(third.message, "deny");
  await until(() => denials().some((e) => e.active));
  const undo = await menuEntry(await shown(third.message));
  if (undo) {
    force(20, 1);
    undo.click();
    await until(() => !denials().some((e) => e.active) && third.message.getFlag("holocron", "power").denied === null);
  }
  const lost = { active: denials().some((e) => e.active), row: rows(await shown(third.message))[0]?.result, button: await label(third.message, "deny") };
  check(`on the droid, ${droidRef - 3} hits its Reflex of ${droidRef}; a reroll that misses its Will removes the unused effect`,
    jammed.rows[0]?.result === "Hit" && jammed.rows[0].text.includes(`vs Reflex ${droidRef - 3}, by 0`) && undo && !lost.active && lost.row === "Resisted" && lost.button === null, { jammed: jammed.rows, lost });

  // Dueling Stance answers the total against its owner, the bonus included.
  await far.createEmbeddedDocuments("Item", [await fromPack("holocron.talents", "Dueling Stance"), await held("Lightsaber")]);
  target(far);
  await cast("Prescience", 20 - cat, seer);
  await until(() => sights().length === 1);
  const asked = waitHook("renderDialogV2", (app) => app.element.classList.contains("hc-reaction-prompt"));
  await swing(seer, saber, farRef);
  const prompt = await asked;
  const words = prompt?.element.querySelector(".hc-reaction")?.textContent.replace(/\s+/g, " ") ?? "";
  prompt?.element.querySelector('button[data-action="no"]')?.click();
  check(`Dueling Stance against an attack of ${farRef} with Prescience +2 asks for DC ${farRef + 2}`, words.includes(`attack ${farRef + 2} against`) && words.includes(`against DC ${farRef + 2}`), { words });
  await seer.sheet.close();
  }
} finally {
  CONFIG.Dice.randomUniform = realUniform;
  game.user.targets.forEach((t) => t.setTarget(false, { releaseOthers: false }));
}
check("every forced die was used", forced.length === 0, { left: forced.length });
await sheet.close();
await adept.sheet.close();
await rager.sheet.close();
return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
