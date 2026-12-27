/* global game, foundry, Actor, ChatMessage, CONFIG, Event, __ONCE__ */
// Abilities and skills that stand in for others (rules/swaps.ts): compendium items on characters, read off the model,
// the character sheet, the check dialog and the chat cards it posts, and the item window's editor.
//
//   Everyone: Jedi 1 (heroic level 1, half level 0), size medium, no Defense points.
//   Swap Probe: STR 14, DEX 12, CON 10, INT 16, WIS 10, CHA 18. Without its feats, as the control reads:
//     Reflex 10 + 1 + DEX 1 = 12, Fortitude 11, Will 11, DT+5 16, Use the Force 0 + trained 5 = 5, Stealth DEX 1.
//   With them: Will 11 + CHA 4 = 15 (Force of Personality), Reflex 11 + INT 3 = 14 (Predictive Defense), Fortitude
//     11 + STR 2 = 13 (Resilient Strength), DT+5 Will 15 + 5 = 20 (Fight Through Pain), Use the Force CHA 4 + 5 = 9
//     (Charismatic Force), Stealth 9 (Force Stealth); Perception stays WIS 0 and its dialog offers 9 (Force Perception).
//   Flat-footed, INT goes: 11. Danger (WIS 18, DEX 12, Intuit Danger): Reflex 11 + 4 = 15, flat-footed 11.
//   In Battle Armor Force Stealth takes Stealth's armor check penalty: 9 - 2 = 7.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const once = __ONCE__;
const results = [];
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
const FLAG = { holocron: { swapsFixture: true } };
const old = game.actors.filter((a) => a.getFlag("holocron", "swapsFixture")).map((a) => a.id);
if (old.length) await Actor.deleteDocuments(old);
const messagesBefore = new Set(game.messages.map((m) => m.id));

const take = async (pack, name) => {
  const p = game.packs.get(`holocron.${pack}`);
  const entry = p.index.getName(name);
  if (!entry) throw new Error(`no ${name} in ${pack}`);
  return (await p.getDocument(entry._id)).toObject();
};
const character = (name, scores, items, system = {}) => {
  const jedi = foundry.utils.randomID();
  return Actor.create({
    name, type: "character", flags: FLAG,
    system: { abilities: Object.fromEntries(Object.entries(scores).map(([k, base]) => [k, { base }])), progression: [{ class: jedi }], skills: { useTheForce: { trained: true } }, ...system },
    items: [{ _id: jedi, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30, weaponProficiencies: ["lightsabers", "simple"] } }, ...items],
  });
};
const SCORES = { str: 14, dex: 12, con: 10, int: 16, wis: 10, cha: 18 };
const feats = await Promise.all(["Force of Personality", "Predictive Defense", "Resilient Strength", "Fight Through Pain", "Charismatic Force"].map((n) => take("feats", n)));
const talents = await Promise.all(["Force Stealth", "Force Perception"].map((n) => take("talents", n)));
const probe = await character("Swap Probe", SCORES, [...feats, ...talents, await take("force-powers", "Force Blast")]);
const control = await character("Swap Control", SCORES, []);
const danger = await character("Swap Danger", { ...SCORES, wis: 18, int: 10 }, [await take("talents", "Intuit Danger")]);
const read = (a) => {
  const s = a.system;
  return { reflex: s.defenses.reflex.total, fortitude: s.defenses.fortitude.total, will: s.defenses.will.total, dt: s.maneuver.total, utf: s.skillTotals.useTheForce.total, stealth: s.skillTotals.stealth.total, perception: s.skillTotals.perception.total };
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
check("control: no swaps", same(read(control), { reflex: 12, fortitude: 11, will: 11, dt: 16, utf: 5, stealth: 1, perception: 0 }), read(control));
check("each swap raises its own statistic", same(read(probe), { reflex: 14, fortitude: 13, will: 15, dt: 20, utf: 9, stealth: 9, perception: 0 }), read(probe));

// The sheet shows them, and the tooltip names what stands in.
const sheet = probe.sheet;
await sheet.render({ force: true });
const text = (selector) => sheet.element.querySelector(selector);
const will = text('[data-defense="will"] .total') ?? text('[data-defense="will"]');
check("the sheet's Will tooltip names CHA and Force of Personality", will?.outerHTML.includes("CHA (Force of Personality)") && will.textContent.includes("15"), { html: will?.outerHTML.slice(0, 600) });
const stealth = text('.skill[data-skill="stealth"]');
check("the sheet's Stealth reads +9 from Use the Force (Force Stealth)", stealth?.textContent.includes("+9") && stealth.outerHTML.includes("Use the Force (Force Stealth)"), { text: stealth?.textContent.replace(/\s+/g, " ") });

// Flat-footed: a Dexterity bonus is lost, and so is what stands in for it.
const before = { probe: read(probe).reflex, danger: read(danger).reflex, control: read(control).reflex, risk: [probe, danger, control].map((a) => a.system.reflexDexterity) };
for (const a of [probe, danger, control]) await a.toggleStatusEffect("flatFooted", { active: true });
const flat = { probe: read(probe).reflex, danger: read(danger).reflex, control: read(control).reflex };
check("flat-footed: INT goes (14 to 11), Intuit Danger's WIS goes (15 to 11), DEX goes (12 to 11), and each loses what an attacker's denial would take",
  same(before, { probe: 14, danger: 15, control: 12, risk: [3, 4, 1] }) && same(flat, { probe: 11, danger: 11, control: 11 }), { before, flat, statuses: [...probe.statuses] });
for (const a of [probe, danger, control]) await a.toggleStatusEffect("flatFooted", { active: false });

// The check dialog: Perception offers Use the Force, picked; Stealth has nothing to ask.
const rollFrom = async (skill, act) => {
  const shown = once("renderDialogV2");
  text(`.skill[data-skill="${skill}"] [data-action="rollSkill"]`).click();
  const dialog = await shown;
  const options = [...dialog.element.querySelectorAll('input[name="using"]')].map((i) => ({ text: i.closest("label").textContent.replace(/\s+/g, " ").trim(), checked: i.checked }));
  act?.(dialog.element);
  const made = once("createChatMessage");
  dialog.element.querySelector('[data-action="roll"]').click();
  const message = await made;
  return { options, formula: message.rolls[0].formula, flavor: message.flavor };
};
const forced = await rollFrom("perception");
check("Perception's dialog offers its own +0 and Use the Force +9 with its scope, starting on the higher", forced.options.length === 2 && forced.options[0].text === "Perception +0" && !forced.options[0].checked
  && forced.options[1].text.startsWith("Use the Force +9 Force Perception: ") && forced.options[1].checked, forced);
check("rolled with it, the card's formula is 1d20 + 9[Use the Force (Force Perception)]", forced.formula === "1d20 + 9[Use the Force (Force Perception)]" && forced.flavor === "Perception check", forced);
const own = await rollFrom("perception", (el) => { el.querySelector('input[name="using"][value="-1"]').checked = true; });
check("rolled with Perception's own, nothing of Use the Force is in it", !own.formula.includes("Use the Force"), own);
const plain = await rollFrom("stealth");
check("Stealth asks nothing and rolls its total", plain.options.length === 0 && plain.formula === "1d20 + 9[Use the Force (Force Stealth)]", plain);

// Force power damage uses the ability Use the Force does.
const d20 = CONFIG.Dice.randomUniform;
try {
  CONFIG.Dice.randomUniform = () => 0.0001; // Foundry reads 1 - this: every die lands on its highest face
  const shown = once("renderDialogV2");
  await sheet.changeTab?.("force", "primary");
  const power = probe.items.getName("Force Blast");
  sheet.element.querySelector(`[data-action="rollPower"][data-item-id="${power.id}"]`).click();
  const dialog = await shown;
  const made = once("createChatMessage");
  dialog.element.querySelector('[data-action="roll"]').click();
  const card = await made;
  const html = await card.renderHTML();
  const damaged = once("createChatMessage");
  html.querySelector('button[data-hc="power-damage"]').click();
  const damage = await damaged;
  check("Force Blast's damage adds CHA 4, not WIS 0", damage.rolls[0].formula.endsWith("+ 4[CHA]"), { formula: damage.rolls[0].formula, check: card.rolls[0].formula });
} finally {
  CONFIG.Dice.randomUniform = d20;
}
check("the highest Dark Side Score stays on Wisdom: half of 10", probe.system.darkSideMax === 5, { max: probe.system.darkSideMax });

// Battle Armor: its 4 stands in the Dexterity term, and the higher of it and INT 3 counts.
await probe.createEmbeddedDocuments("Item", [await take("feats", "Armor Proficiency"), { ...(await take("armor", "Battle Armor")), system: { ...(await take("armor", "Battle Armor")).system, worn: true } }]);
const armored = { normal: read(probe).reflex, term: probe.system.defenses.reflex.applied[2] };
const hidden = { total: read(probe).stealth, terms: probe.system.skillTotals.stealth.applied.map((m) => [m.label, m.value]) };
check("in Battle Armor Force Stealth's +9 takes Stealth's armor check penalty: 7", same(hidden, { total: 7, terms: [["Use the Force (Force Stealth)", 9], ["Battle Armor check penalty", -2]] }), hidden);
await probe.toggleStatusEffect("flatFooted", { active: true });
const armoredFlat = { reflex: read(probe).reflex, terms: probe.system.defenses.reflex.applied };
check("in Battle Armor Reflex is 15 on its 4; flat-footed that goes and INT does not stand in, 11", armored.normal === 15 && armored.term.label === "Battle Armor" && armoredFlat.reflex === 11, { armored, armoredFlat });
await probe.toggleStatusEffect("flatFooted", { active: false });

// The species that swap a skill's ability: Kerkoiden always, Houk only to Intimidate.
const kerkoiden = await character("Swap Kerkoiden", { ...SCORES, wis: 20 }, [await take("species", "Kerkoiden")]);
const houk = await character("Swap Houk", { ...SCORES, str: 20, cha: 10 }, [await take("species", "Houk")]);
const k = kerkoiden.system, h = houk.system;
check("Kerkoiden: Deception and Persuasion on WIS", k.skillAbilities.persuasion === "wis" && k.skillAbilities.deception === "wis" && k.skillTotals.persuasion.total === k.scores.wis.mod, { total: k.skillTotals.persuasion.total, wis: k.scores.wis.mod });
check("Houk: Persuasion stays on CHA, and offers STR to Intimidate", h.skillAbilities.persuasion === "cha" && h.skillSwaps.persuasion.length === 1
  && h.skillSwaps.persuasion[0].scope === "to Intimidate" && h.skillSwaps.persuasion[0].skill.total === h.scores.str.mod, { swaps: h.skillSwaps.persuasion, str: h.scores.str.mod });

// The item window's editor: Charismatic Force's swap is a row whose target and stand-in can be changed.
const feat = probe.items.getName("Charismatic Force");
await feat.sheet.render({ force: true });
const win = () => feat.sheet.element;
if (!win().querySelector("[data-change]")) {
  const again = once("renderApplicationV2");
  win().querySelector('[data-action="toggleMode"]').click();
  await again;
}
const field = (part) => win().querySelector(`[data-change] [data-part="${part}"]`);
const stored = () => feat.effects.contents[0].toObject().system.changes[0];
const enter = async (part, value) => {
  const saved = once("updateActiveEffect");
  const input = field(part);
  input.value = value;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await saved;
};
if (field("target")) {
  const shown = { kind: field("kind").value, target: field("target").value, with: field("with").value };
  await enter("target", "swap.dt");
  const threshold = stored();
  check("the window's editor shows the swap, and moving it to the Damage Threshold makes it Will Defense's", same(shown, { kind: "swap", target: "swap.skill.useTheForce", with: "cha" })
    && threshold.key === "swap.dt" && threshold.value === "will", { shown, threshold });
} else check("the window's editor shows the swap", false, { html: win().innerHTML.slice(0, 1500) });
await feat.sheet.close();
await sheet.close();

const problems = game.actors.filter((a) => a.getFlag("holocron", "swapsFixture")).flatMap((a) => a.system.problems.filter((p) => !/species \+2|size/i.test(p)));
check("no problems reported", problems.length === 0, problems);
await ChatMessage.deleteDocuments(game.messages.filter((m) => !messagesBefore.has(m.id)).map((m) => m.id));
return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
