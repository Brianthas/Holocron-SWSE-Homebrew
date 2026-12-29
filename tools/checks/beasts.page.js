/* global game, Actor, CONST, CONFIG, MessageChannel, console, __BEASTS__ */
// The Beasts compendium in the running client. Every beast is brought into the world as a drag from the
// compendium does, its sheet is opened, and what the sheet shows is compared with the converter's own hit
// points, Reflex, attacks and feats. Three are compared with numbers worked out by hand:
//
//   Nexu, medium 6, STR 18 CON 17: 24+3 + 5 x (5+3) = 67; Reflex 10+4+4 = 18; bite and claw 4+4 = +8, 1d6 and 1d4 + 4+3
//   Womp Rat Pack: twice the 48 of a Womp Rat = 96; Damage Threshold 10 over Fortitude 10+2+6 and its Large size's 5 = 33
//   Silooth: its acid spray rolls the printed 1d8 + 6
//
// The actors carry flags.holocron.beastFixture and are deleted at the end, and at the start if a run stopped early.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const BEASTS = __BEASTS__;
const results = [];
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
const clear = async () => {
  const ids = game.actors.filter((a) => a.getFlag("holocron", "beastFixture")).map((a) => a.id);
  if (ids.length) await Actor.deleteDocuments(ids);
  return ids;
};
const old = await clear();
check("previous fixtures deleted", old.every((id) => !game.actors.get(id)), { deleted: old.length });
const tick = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => resolve(); c.port2.postMessage(0); });
const until = async (test, ms = 4000) => {
  for (const end = Date.now() + ms; !test() && Date.now() < end;) await tick();
  return Boolean(test());
};

const errors = [];
const original = console.error;
const recorder = (...args) => { errors.push(String(args[0]).slice(0, 200)); return original.apply(console, args); };
console.error = recorder;
try {
  const pack = game.packs.get("holocron.beasts");
  const docs = await pack.getDocuments();
  const nexuInPack = docs.find((d) => d.name === "Nexu");
  await nexuInPack.sheet.render({ force: true });
  const hpInPack = nexuInPack.sheet.element.querySelector('[data-num="hp"]')?.value ?? nexuInPack.sheet.element.textContent.match(/\b67\b/)?.[0];
  check("a beast opens from the compendium itself", hpInPack === "67", { hpInPack });
  await nexuInPack.sheet.close({ animate: false });

  await Actor.createDocuments(docs.map((d) => {
    const data = game.actors.fromCompendium(d);
    data.flags = { ...data.flags, holocron: { ...data.flags.holocron, beastFixture: true } };
    return data;
  }));
  const actors = game.actors.filter((a) => a.getFlag("holocron", "beastFixture"));
  check("every beast comes into the world", actors.length === Object.keys(BEASTS).length && actors.every((a) => BEASTS[a.name]), { actors: actors.length, expected: Object.keys(BEASTS).length });

  const wrong = {}, shown = {};
  for (const a of actors) {
    const want = BEASTS[a.name], t = a.prototypeToken;
    await a.sheet.render({ force: true });
    await until(() => a.sheet.element?.querySelector('[data-num="hp"]'));
    const q = (s) => a.sheet.element.querySelector(s), all = (s) => [...a.sheet.element.querySelectorAll(s)];
    const weapons = a.items.filter((i) => i.type === "weapon");
    const got = {
      hp: `${q("[data-now]")?.value}/${q('[data-num="hp"]')?.value}`, reflex: q('[data-num="reflex"]')?.value,
      items: a.items.size, invalid: a.items.invalidDocumentIds.size, attacks: all(".atk").length, squares: t.width,
      problems: a.system.problems.length,
    };
    const expected = { hp: `${want.hp}/${want.hp}`, reflex: String(want.reflex), items: want.items, invalid: 0, attacks: want.weapons, squares: want.squares, problems: 0 };
    const rolls = weapons.map((w) => [w.name, q(`[data-num="attack_${w.id}"]`)?.value, q(`[data-damage="${w.id}"]`)?.value]);
    const badRoll = rolls.some(([, attack, damage]) => !/^[+-]\d+$/.test(attack ?? "") || !/^(\d+d\d+|\d+)( [+-] \d+)?$/.test(damage ?? ""));
    const token = !t.actorLink && t.appendNumber && t.disposition === CONST.TOKEN_DISPOSITIONS.HOSTILE && t.displayName === CONST.TOKEN_DISPLAY_MODES.OWNER && t.displayBars === CONST.TOKEN_DISPLAY_MODES.OWNER;
    if (JSON.stringify(got) !== JSON.stringify(expected) || badRoll || !token) wrong[a.name] = { got, expected, token, rolls, problems: a.system.problems };
    shown[a.name] = { rolls, dt: q('[data-num="dt"]')?.value };
    // A closing animation can wait on a hidden tab, once for each of them.
    await a.sheet.close({ animate: false });
  }
  check("each sheet shows the converter's hit points, Reflex and attacks, with a hostile unlinked token of its size", actors.length > 0 && !Object.keys(wrong).length,
    { sheets: Object.keys(shown).length, wrong: Object.keys(wrong).length, first: Object.fromEntries(Object.entries(wrong).slice(0, 5)) });
  check("a Nexu bites for 1d6 + 7 and claws for 1d4 + 7, both at +8", JSON.stringify(shown.Nexu?.rolls) === JSON.stringify([["Bite", "+8", "1d6 + 7"], ["Claw", "+8", "1d4 + 7"]]), shown.Nexu);
  check("a Womp Rat Pack has a Damage Threshold of 33, 10 of it for being a pack", shown["Womp Rat Pack"]?.dt === "33", shown["Womp Rat Pack"]);
  check("a Silooth's acid spray rolls what the book prints", shown.Silooth?.rolls.some(([name, , damage]) => name === "Acid Spray" && damage === "1d8 + 6"), shown.Silooth);
} finally {
  if (console.error === recorder) console.error = original;
}
check("no console errors", !errors.length, { errors: errors.slice(0, 10), count: errors.length });
const cleared = await clear();
check("the beasts are taken out again", cleared.length > 0 && !game.actors.some((a) => a.getFlag("holocron", "beastFixture")), { deleted: cleared.length });
return JSON.stringify({ world: game.world.id, build: CONFIG.HOLOCRON?.buildId, results });
})();
