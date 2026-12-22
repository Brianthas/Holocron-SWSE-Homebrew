/* global game, canvas, document, foundry, Actor, MouseEvent, Scene, CONST, Event, MessageChannel */
// Token defaults, bars and size (src/tokens.ts), evaluated inside the running client by
// tools/checks/run.ts. Sizes are read back off the placed token and the prototype token; the size
// link is switched in core's own token config windows, through their checkbox and Save button.
//
// Refuses any world but holocron-testing. Documents it creates carry flags.holocron.tokensFixture;
// the previous run's are listed and deleted by id before new ones are made.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const results = [];
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
const FLAG = { holocron: { tokensFixture: true } };
const oldActors = game.actors.filter((a) => a.getFlag("holocron", "tokensFixture")).map((a) => a.id);
const oldScenes = game.scenes.filter((s) => s.getFlag("holocron", "tokensFixture")).map((s) => s.id);
if (oldActors.length) await Actor.deleteDocuments(oldActors);
if (oldScenes.length) await Scene.deleteDocuments(oldScenes);
check("previous fixtures deleted", ![...oldActors.map((id) => game.actors.get(id)), ...oldScenes.map((id) => game.scenes.get(id))].some(Boolean),
  { actors: oldActors.length, scenes: oldScenes.length });

// A MessageChannel yield, not setTimeout: Chrome throttles a hidden tab's timers.
const tick = () => new Promise((resolve) => {
  const channel = new MessageChannel();
  channel.port1.onmessage = () => resolve();
  channel.port2.postMessage(0);
});
const until = async (test, ms = 5000) => {
  for (const end = Date.now() + ms; !test() && Date.now() < end;) await tick();
  return Boolean(test());
};
// Long enough for a wrong write to arrive, when nothing should change.
const settle = () => until(() => false, 700);
const dims = (t) => [t.width, t.height, t.depth].join("x");
const species = (name, size) => ({ name, type: "species", system: { size } });

const before = game.scenes.viewed?.id;
const settingsBefore = [["smallTokenArt", game.settings.get("holocron", "smallTokenArt")]];
try {
  const jediId = foundry.utils.randomID();
  const system = { abilities: { con: { base: 10 } }, progression: [{ class: jediId }], hp: { value: 12 }, forcePoints: { value: 1 } };
  const jedi = { _id: jediId, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30, weaponProficiencies: ["advancedMelee", "lightsabers", "pistols", "simple"] } };
  const actor = await Actor.create({ name: "Tokens Large", type: "character", flags: FLAG, system, items: [jedi, species("Tokens Big", "large")] });
  await until(() => actor.prototypeToken.width === 2);
  const p = actor.prototypeToken;
  check("a new Large character: its token is 2x2x2, linked, friendly and sighted, with name and bars for its owners",
    dims(p) === "2x2x2" && p.actorLink && p.disposition === CONST.TOKEN_DISPOSITIONS.FRIENDLY && p.sight.enabled
    && p.displayName === CONST.TOKEN_DISPLAY_MODES.OWNER && p.displayBars === CONST.TOKEN_DISPLAY_MODES.OWNER,
    { dims: dims(p), link: p.actorLink, disposition: p.disposition, sight: p.sight.enabled, name: p.displayName, bars: p.displayBars });

  const given = await Actor.create({ name: "Tokens Given", type: "character", flags: FLAG, items: [species("Human", "medium")],
    prototypeToken: { actorLink: false, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE } });
  await settle();
  const g = given.prototypeToken;
  check("a character created with its own token settings keeps them, and takes the defaults for the rest",
    !g.actorLink && g.disposition === CONST.TOKEN_DISPOSITIONS.HOSTILE && g.sight.enabled && g.displayBars === CONST.TOKEN_DISPLAY_MODES.OWNER && dims(g) === "1x1x1",
    { link: g.actorLink, disposition: g.disposition, sight: g.sight.enabled, bars: g.displayBars, dims: dims(g) });

  const scene = await Scene.create({ name: "Tokens Range", width: 2400, height: 1600, grid: { size: 100 }, flags: FLAG });
  await scene.view();
  const place = async (a, x, y, extra = {}) => (await scene.createEmbeddedDocuments("Token", [{ ...(await a.getTokenDocument({ x, y })).toObject(), ...extra }]))[0];
  const token = await place(actor, 600, 600);
  await until(() => canvas.tokens.get(token.id)?.bars?.children.length);
  const bars = ["bar1", "bar2"].map((b) => token.getBarAttribute(b));
  check("the placed token is 2x2x2 and its bars are hit points 12 / 30 and Force Points 1 / 1",
    dims(token) === "2x2x2" && bars[0]?.type === "bar" && bars[0].attribute === "hp" && bars[0].value === 12 && bars[0].max === actor.system.hpMax.total && bars[0].max === 30
    && bars[1]?.type === "bar" && bars[1].attribute === "forcePoints" && bars[1].value === 1 && bars[1].max === actor.system.forcePointsPerDay.total,
    { dims: dims(token), bars, drawn: canvas.tokens.get(token.id)?.bars?.visible });

  await actor.modifyTokenAttribute("hp", -20, true, true);
  const below = actor.system.hp.value;
  await actor.modifyTokenAttribute("hp", 99, true, true);
  const capped = actor.system.hp.value;
  await actor.modifyTokenAttribute("hp", 7, false, true);
  check("the token's hit point bar: -20 from 12 is -8, +99 stops at the maximum of 30, and 7 sets 7", below === -8 && capped === 30 && actor.system.hp.value === 7,
    { below, capped, set: actor.system.hp.value });

  // Every size, by changing the species' size.
  const want = { fine: 0.5, diminutive: 0.5, tiny: 0.5, small: 1, medium: 1, large: 2, huge: 3, gargantuan: 4, colossal: 6 };
  const got = {};
  const centre = () => ({ ...token.getCenterPoint(token._source) });
  const atLarge = centre();
  const breed = actor.items.getName("Tokens Big");
  for (const [size, squares] of Object.entries(want)) {
    await breed.update({ "system.size": size });
    const arrived = await until(() => token.width === squares && actor.prototypeToken.width === squares);
    got[size] = [dims(token), dims(actor.prototypeToken)];
    // One size that never arrives fails the check; waiting out the rest would pass the run's time limit.
    if (!arrived) break;
  }
  check("each size gives the token and the prototype its squares: 0.5 up to Tiny, 1, 1, 2, 3, 4, and 6 for Colossal",
    Object.entries(want).every(([size, n]) => got[size]?.every((d) => d === [n, n, n].join("x"))), got);
  await breed.delete();
  await actor.createEmbeddedDocuments("Item", [species("Tokens Small", "small")]);
  await until(() => token.width === 1 && actor.prototypeToken.width === 1);
  const atSmall = centre();
  check("a new species in place of the old resizes the token around its centre", dims(token) === "1x1x1" && Math.abs(atSmall.x - atLarge.x) <= 1 && Math.abs(atSmall.y - atLarge.y) <= 1,
    { dims: dims(token), atLarge, atSmall });

  // The size link in core's windows. Its checkbox locks the size fields; Save is core's own button.
  const open = async (app) => {
    await app.render({ force: true });
    await until(() => app.element?.querySelector(".hc-token-size input"));
    return app.element;
  };
  const parts = (el) => ({ link: el.querySelector(".hc-token-size input"), width: el.querySelector('input[name="width"]'), height: el.querySelector('input[name="height"]'), depth: el.querySelector('input[name="depth"]') });
  const set = (input, value) => {
    if (input.type === "checkbox") input.checked = value;
    else input.value = value;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const save = async (app, done) => {
    app.element.querySelector('footer button[type="submit"], button[type="submit"]').click();
    await until(done);
    await until(() => !app.rendered);
  };

  const proto = new foundry.applications.sheets.PrototypeTokenConfig({ prototype: actor.prototypeToken });
  let el = await open(proto);
  await proto.render({ parts: ["appearance"] });
  await proto.render();
  await until(() => proto.element.querySelector(".hc-token-size input"));
  el = proto.element;
  let f = parts(el);
  const linked = { rows: el.querySelectorAll(".hc-token-size").length, on: f.link.checked, locked: [f.width, f.height, f.depth].map((i) => i.disabled), text: el.querySelector(".hc-token-size .hint").textContent };
  set(f.link, false);
  const freed = [f.width, f.height, f.depth].map((i) => i.disabled);
  for (const i of [f.width, f.height, f.depth]) set(i, "3");
  await save(proto, () => actor.prototypeToken.width === 3);
  await actor.items.getName("Tokens Small").update({ "system.size": "large" });
  await until(() => token.width === 2);
  await settle();
  check("prototype token config: one size row after redraws, on with X, Y and Z locked; off, 3 is saved and a size change leaves it, while the linked placed token goes to 2",
    linked.rows === 1 && linked.on && linked.locked.every(Boolean) && linked.text.startsWith("Tokens Large is small: 1 by 1.") && freed.every((d) => !d) && dims(actor.prototypeToken) === "3x3x3" && dims(token) === "2x2x2",
    { linked, freed, proto: dims(actor.prototypeToken), token: dims(token) });
  const again = new foundry.applications.sheets.PrototypeTokenConfig({ prototype: actor.prototypeToken });
  f = parts(await open(again));
  const wasOff = !f.link.checked && !f.width.disabled;
  set(f.link, true);
  await save(again, () => actor.prototypeToken.width === 2);
  check("linked again, it goes back to the actor's 2", wasOff && dims(actor.prototypeToken) === "2x2x2", { wasOff, proto: dims(actor.prototypeToken) });

  const config = token.sheet;
  f = parts(await open(config));
  const tokenLinked = f.link.checked && f.width.disabled;
  set(f.link, false);
  set(f.width, "4");
  set(f.height, "4");
  await save(config, () => token.width === 4);
  await actor.update({ "system.hp.value": 9 });
  await settle();
  const byHand = dims(token);
  f = parts(await open(token.sheet));
  set(f.link, true);
  await save(token.sheet, () => token.width === 2);
  check("a placed token's own config: off, 4 by 4 stays after the actor changes; on again, it returns to 2x2x2", tokenLinked && byHand === "4x4x2" && dims(token) === "2x2x2", { tokenLinked, byHand, after: dims(token) });

  // Unlinked tokens each have their own actor, so one changes size alone.
  const one = await place(given, 1200, 600);
  const two = await place(given, 1500, 600);
  await one.actor.items.getName("Human").update({ "system.size": "huge" });
  await until(() => one.width === 3);
  await settle();
  const alone = { one: dims(one), two: dims(two), proto: dims(given.prototypeToken) };
  // The base character's change reaches the token that still follows it, not the one with its own size.
  await given.items.getName("Human").update({ "system.size": "large" });
  await until(() => two.width === 2);
  await settle();
  const base = { one: dims(one), two: dims(two), proto: dims(given.prototypeToken) };
  check("an unlinked token whose own species becomes Huge is 3x3x3 alone; the base character's Large then resizes its prototype and the other token, and leaves the Huge one",
    alone.one === "3x3x3" && alone.two === "1x1x1" && alone.proto === "1x1x1" && base.one === "3x3x3" && base.two === "2x2x2" && base.proto === "2x2x2", { alone, base });

  // A duplicate carries its token in its creation data, so the defaults leave it alone.
  await actor.update({ prototypeToken: { actorLink: false, disposition: CONST.TOKEN_DISPOSITIONS.NEUTRAL, displayBars: CONST.TOKEN_DISPLAY_MODES.NONE } });
  const copy = await actor.clone({ name: "Tokens Copy" }, { save: true });
  await settle();
  const c = copy.prototypeToken;
  check("a duplicate keeps the token settings of the character it was made from", !c.actorLink && c.disposition === CONST.TOKEN_DISPOSITIONS.NEUTRAL && c.displayBars === CONST.TOKEN_DISPLAY_MODES.NONE && dims(c) === "2x2x2",
    { link: c.actorLink, disposition: c.disposition, bars: c.displayBars, dims: dims(c) });

  // Blade and bolt colours, in the settings dialog behind the sheet's gear.
  const settingsOf = async () => {
    actor.sheet.element.querySelector('.window-header [data-action="sheetSettings"]').click();
    let dialog;
    await until(() => (dialog = [...foundry.applications.instances.values()].find((a) => a.element?.querySelector(".hc-settings-body"))));
    return dialog;
  };
  const pressed = (dialog, key) => [...dialog.element.querySelectorAll(`[data-fx="${key}"] [aria-pressed="true"]`)].map((b) => b.getAttribute("aria-label")).join();
  const stored = () => actor._source.system.fx;
  await actor.sheet.render({ force: true });
  let dialog = await settingsOf();
  const fresh = { saber: pressed(dialog, "saberColor"), bolt: pressed(dialog, "boltColor"), ...stored() };
  dialog.element.querySelector('[data-fx="saberColor"] [aria-label="Green"]').click();
  await until(() => stored().saberColor);
  const custom = dialog.element.querySelector('[data-fx="boltColor"] input');
  custom.value = "#123456";
  custom.dispatchEvent(new Event("change", { bubbles: true }));
  await until(() => stored().boltColor);
  const picked = { saber: pressed(dialog, "saberColor"), bolt: pressed(dialog, "boltColor"), ...stored() };
  await dialog.close();
  dialog = await settingsOf();
  const reopened = { saber: pressed(dialog, "saberColor"), bolt: pressed(dialog, "boltColor"), input: dialog.element.querySelector('[data-fx="boltColor"] input').value };
  dialog.element.querySelector('[data-fx="saberColor"] [aria-label="Default"]').click();
  await until(() => stored().saberColor === null);
  const reset = { saber: pressed(dialog, "saberColor"), ...stored() };
  await dialog.close();
  await actor.sheet.close();
  check("blade and bolt colours start at Default; Green and a custom colour are stored and shown when the dialog is opened again; Default clears the blade's alone",
    fresh.saber === "Default" && fresh.bolt === "Default" && fresh.saberColor === null && fresh.boltColor === null
    && picked.saber === "Green" && picked.bolt === "" && picked.saberColor === "#35d04f" && picked.boltColor === "#123456"
    && reopened.saber === "Green" && reopened.bolt === "" && reopened.input === "#123456"
    && reset.saber === "Default" && reset.saberColor === null && reset.boltColor === "#123456", { fresh, picked, reopened, reset });

  // Small art, read off what is drawn. A hidden window draws no frames of its own.
  const drawn = (test) => until(() => {
    if (document.hidden) canvas.app.ticker.update();
    return test();
  });
  const near = (a, b) => Math.abs(a - b) < 0.5;
  const nib = await Actor.create({ name: "Tokens Nib", type: "character", flags: FLAG, items: [species("Tokens Little", "small")] });
  const kin = await Actor.create({ name: "Tokens Kin", type: "character", flags: FLAG, items: [species("Human", "medium")] });
  const small = await place(nib, 600, 1200);
  const medium = await place(kin, 900, 1200);
  const art = (t) => t.object?.mesh?.width;
  const widths = {};
  // Each step is what is drawn once it arrives, or what it stayed at when it never does.
  const width = async (key, t, wanted) => {
    await drawn(() => near(art(t), wanted));
    widths[key] = [art(t), wanted];
  };
  await width("medium", medium, 100);
  await width("small", small, 80);
  const little = nib.items.getName("Tokens Little");
  await little.update({ "system.size": "medium" });
  await width("grown to Medium", small, 100);
  await little.update({ "system.size": "small" });
  await width("Small again", small, 80);
  await small.update({ "texture.scaleX": -1.5, "texture.scaleY": 1.5 });
  await width("own scale 1.5, mirrored", small, 120);
  const mirrored = small.object.mesh.scale.x < 0 && small.object.mesh.scale.y > 0;
  await small.update({ "texture.scaleX": 1, "texture.scaleY": 1 });
  await game.settings.set("holocron", "smallTokenArt", 60);
  await width("setting 60", small, 60);
  await width("Medium at 60", medium, 100);
  await game.settings.set("holocron", "smallTokenArt", 100);
  await width("setting 100", small, 100);
  await game.settings.set("holocron", "smallTokenArt", 80);
  await width("setting 80", small, 80);
  await small.update({ "flags.holocron.linkToActorSize": false });
  await width("size by hand", small, 100);
  await small.update({ "flags.holocron.linkToActorSize": true });
  await width("linked again", small, 80);
  check("a Small character's art is drawn at 80% of a Medium one's, on top of the token's own scale; it follows the species, the world setting and the size link, and is not stored",
    Object.values(widths).every(([got, wanted]) => near(got, wanted)) && mirrored && small._source.texture.scaleX === 1 && small.width === 1, { widths, mirrored, stored: small._source.texture.scaleX });

  // The character image and the token image are two pictures, and changing one leaves the other.
  const people = "icons/environment/people/";
  const [face, map, newFace] = ["commoner.webp", "archer.webp", "infantry.webp"].map((f) => people + f);
  await nib.update({ img: face, "prototypeToken.texture.src": map });
  await small.update({ "texture.src": map });
  await nib.update({ img: newFace });
  await drawn(() => small.object?.texture?.baseTexture?.resource?.src?.endsWith(map) || small.object?.mesh?.texture?.baseTexture?.cacheId?.endsWith(map));
  await nib.sheet.render({ force: true });
  const count = game.messages.size;
  nib.sheet.element.querySelector('[data-action="rollSkill"][data-skill="perception"]').dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true }));
  await until(() => game.messages.size > count);
  const said = game.messages.contents.at(-1);
  const images = {
    sheet: nib.sheet.element.querySelector("img.portrait").getAttribute("src"),
    chat: (await said.renderHTML()).querySelector(".hc-token")?.getAttribute("src"),
    onMap: small.object.mesh.texture.baseTexture.cacheId ?? small.object.mesh.texture.baseTexture.resource?.src,
    newToken: (await nib.getTokenDocument()).texture.src,
  };
  await said.delete();
  await nib.sheet.close();
  check("the sheet shows the character image, and the map, a skill card and a new token the token image; a new character image leaves the token's alone",
    images.sheet === newFace && images.chat === map && images.onMap?.endsWith(map) && images.newToken === map, images);

  const old = [...game.actors.map((a) => a.prototypeToken), ...game.scenes.contents.flatMap((s) => s.tokens.contents)].filter((t) => t.bar2.attribute === "resources.forcePoints").length;
  check("no token in the world keeps v0.0.1's Force Point bar path", old === 0 && game.settings.get("holocron", "migrationVersion") >= 1, { old, version: game.settings.get("holocron", "migrationVersion") });
} catch (error) {
  check("the run finished", false, String(error.stack ?? error));
} finally {
  for (const [key, value] of settingsBefore) if (String(game.settings.get("holocron", key)) !== String(value)) await game.settings.set("holocron", key, value);
  for (const app of foundry.applications.instances.values()) if (app.element?.querySelector(".hc-token-size")) await app.close();
  if (before && game.scenes.get(before)) await game.scenes.get(before).view();
}
return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG.HOLOCRON?.buildId, results });
})()
