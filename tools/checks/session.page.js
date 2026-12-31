/* global game, Actor, User, Scene, ui, foundry, MouseEvent, Event, CONFIG, fromUuid, setTimeout */
// What a table does with a character between and during fights, driven through the sheet's own controls: Rest and
// New Day, a power used, double clicks, a level added and removed, pins, and Add in the compendium browser.
//
//   Fixture: a Human Jedi 2 with Force Sensitivity (2 Force Points per day, so 2 Destiny Points at most). Taken at
//   level 1: Move Object. At level 2: Move Object again, Surge, Quick Draw, Dueling Stance. Not from a level:
//   Lightsaber Defense, and a Commlink with no slot.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const results = [];
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
const FLAG = { holocron: { sessionFixture: true } };
const mine = (docs) => docs.filter((d) => d.getFlag("holocron", "sessionFixture")).map((d) => d.id);
const cleanUp = async () => {
  await Actor.deleteDocuments(mine(game.actors));
  await Scene.deleteDocuments(mine(game.scenes));
  await User.deleteDocuments(mine(game.users));
};
await cleanUp();

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** Waits for `test`, at most `ms`; what it last gave. */
const until = async (test, ms = 4000) => {
  for (const end = Date.now() + ms; !test() && Date.now() < end; await pause(30));
  return test();
};
/** Long enough for a second write, card or window that should not come. */
const settle = () => pause(500);
const squash = (node) => node?.textContent.trim().replace(/\s+/g, " ") ?? "";
const doc = async (pack, name, more = {}) => foundry.utils.mergeObject((await fromUuid(game.packs.get(`holocron.${pack}`).index.getName(name).uuid)).toObject(), more);
const at = (level, kind, more) => ({ flags: { holocron: { slot: { level, kind, ...(more && { more }) } } } });
const dialogs = () => [...foundry.applications.instances.values()].filter((a) => a instanceof foundry.applications.api.DialogV2);
const dialog = () => dialogs().at(-1)?.element;
const answer = async (action) => {
  dialog()?.querySelector(`[data-action="${action}"]`)?.click();
  await until(() => !dialogs().length);
};
const random = CONFIG.Dice.randomUniform;
let browser = null;

try {
  const player = await User.create({ name: "Session Check Player", role: 1, flags: FLAG });
  const jedi = await doc("classes", "Jedi");
  const system = { abilities: { con: { base: 12 } }, skills: { stealth: { trained: true }, useTheForce: { trained: true } }, hp: { value: 5 } };
  // Foundry does not always give them back in the order asked for.
  const made = await Actor.createDocuments([
    {
      name: "Session Probe", type: "character", flags: FLAG, ownership: { [player.id]: 3 },
      system: { ...system, progression: [{ class: jedi._id }, { class: jedi._id, hitPoints: 6 }] },
      items: [
        await doc("species", "Human"), jedi, await doc("feats", "Force Sensitivity"), await doc("talents", "Lightsaber Defense"),
        await doc("force-powers", "Move Object", { system: { copies: 2, ready: 2 }, ...at(1, "power", [2]) }),
        await doc("force-powers", "Surge", { system: { copies: 1, ready: 1 }, ...at(2, "power") }),
        await doc("feats", "Quick Draw", at(2, "classFeat")), await doc("talents", "Dueling Stance", at(2, "talent")),
      ],
    },
    { name: "Session Probe Dead", type: "character", flags: FLAG, ownership: { [player.id]: 3 }, system: { ...system, hp: { value: -500 }, progression: [{ class: jedi._id }] }, items: [jedi] },
  ], { keepId: false, keepEmbeddedIds: true });
  const [probe, dead] = ["Session Probe", "Session Probe Dead"].map((name) => made.find((a) => a.name === name));
  const s = () => probe._source.system;
  const named = (name) => probe.items.find((i) => i.name === name);
  const sheet = probe.sheet;
  await sheet.render({ force: true });
  const q = (selector) => sheet.element.querySelector(selector);
  const press = (selector, shiftKey = false) => q(selector)?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey }));
  const mode = async (want) => {
    if (sheet.element.dataset.mode !== want) press('[data-action="toggleMode"]');
    await until(() => sheet.element.dataset.mode === want);
  };
  await mode("play");
  /** The cards made while `use` runs and for a moment after. */
  const cards = async (use) => {
    const before = new Set(game.messages.map((m) => m.id));
    await use();
    await until(() => game.messages.some((m) => !before.has(m.id)), 1500);
    await settle();
    return game.messages.filter((m) => !before.has(m.id));
  };

  // Rest: asks, does nothing when cancelled, and restores everything.
  {
    await probe.update({ system: { hp: { value: 5, temp: 7 }, forcePoints: { value: 0 }, secondWind: { value: 0 } } });
    await named("Move Object").update({ "system.ready": 0 });
    await sheet.render();
    const now = () => ({ hp: s().hp.value, temp: s().hp.temp, force: s().forcePoints.value, wind: s().secondWind.value, move: named("Move Object").system.ready });
    press('[data-action="rest"]');
    const asked = squash(await until(dialog, 1500));
    await answer("no");
    await settle();
    const cancelled = now();
    press('[data-action="rest"]');
    await until(dialog, 1500);
    await answer("yes");
    await until(() => now().move === 2, 2000);
    const rested = now();
    check("Rest on the sheet asks first; cancelled it changes nothing, and confirmed it restores hit points, Force Points, Second Wind and powers and ends temporary hit points",
      asked.includes("Session Probe takes a long rest") && Object.values(cancelled).join() === "5,7,0,0,0" && rested.hp === probe.system.hpMax.total && rested.temp === 0 && rested.force === 2 && rested.wind === 1 && rested.move === 2, { asked, cancelled, rested });
    await dead.sheet.render({ force: true });
    check("a dead character has no Rest button", Boolean(q('[data-action="rest"]')) && !dead.sheet.element.querySelector('[data-action="rest"]') && dead.system.hpState === "dead", { state: dead.system.hpState });
    await dead.sheet.close();
  }

  // New Day: the GM's, on the Actors sidebar. Cancelled here: it would rest every player's character in the world.
  {
    const buttons = ui.actors.element.querySelectorAll(".holocron-new-day");
    buttons[0]?.click();
    const asked = squash(await until(dialog, 1500));
    await answer("no");
    check("New Day is on the Actors sidebar once, and names who rests: the living character, not the dead one", buttons.length === 1 && asked.includes("Session Probe") && !asked.includes("Session Probe Dead"), { buttons: buttons.length, asked });
  }

  // Double clicks on what is spent once.
  {
    await probe.update({ system: { hp: { value: 5 }, secondWind: { value: 1 } } });
    await sheet.render();
    const made = await cards(() => { const b = q('[data-action="secondWind"]'); b.click(); b.click(); });
    check("Second Wind clicked twice at once heals once", made.length === 1 && s().secondWind.value === 0 && s().hp.value === made[0].getFlag("holocron", "secondWind").after, { cards: made.length, hp: s().hp.value, healed: made.map((m) => m.getFlag("holocron", "secondWind")) });
    CONFIG.Dice.randomUniform = () => 0.5;
    await probe.update({ system: { hp: { value: -5 } } });
    await sheet.render();
    const dying = await cards(() => { const b = q('[data-action="rollDying"]'); b.click(); b.click(); });
    check("the Dying roll clicked twice at once is one roll and one round", dying.length === 1 && s().dying.rounds === 1, { cards: dying.length, rounds: s().dying.rounds });
    await probe.update({ system: { hp: { value: 20 } } });
    await sheet.render();
  }

  // A power's roll uses a ready copy; with none ready it says so.
  {
    const roll = `[data-action="rollPower"][data-item-id="${named("Move Object").id}"]`, ready = () => named("Move Object").system.ready;
    const start = ready();
    const twice = await cards(() => { press(roll, true); press(roll, true); });
    const one = { cards: twice.length, ready: ready(), lit: sheet.element.querySelectorAll(`[data-list="powers"] [data-item-id="${named("Move Object").id}"] .pip.on`).length };
    await cards(() => press(roll, true));
    const told = [], warn = ui.notifications.warn;
    ui.notifications.warn = (text) => { told.push(text); };
    let refused;
    try { refused = await cards(() => press(roll, true)); } finally { ui.notifications.warn = warn; }
    check("Move Object, 2 ready: a double click rolls once and leaves 1; the next leaves 0; then a notice and no card", start === 2 && one.cards === 1 && one.ready === 1 && one.lit === 1 && ready() === 0 && !refused.length && told.length === 1 && told[0].startsWith("Move Object is used."), { start, one, ready: ready(), refused: refused.length, told });
    // Closing the check dialog uses nothing.
    await named("Move Object").update({ "system.ready": 1 });
    await sheet.render();
    press(roll);
    await until(dialog, 1500);
    await answer("cancel");
    await settle();
    check("the check dialog cancelled leaves the copy ready", ready() === 1, { ready: ready() });
  }

  // Pins: a skill by right-click. Talents: Use for one that does something, Send to chat for the rest.
  {
    q('.skill[data-skill="stealth"] span').dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    const chip = () => q('[data-list="pins"] [data-pin-id="skill.stealth"]');
    await until(chip, 1500);
    const name = squash(chip());
    const made = chip() ? await cards(() => press('[data-list="pins"] [data-pin-id="skill.stealth"]', true)) : [];
    check("a right-click pins Stealth, and its chip rolls it", name === "Stealth" && made.length === 1 && made[0].flavor.startsWith("Stealth"), { name, flavor: made.map((m) => m.flavor) });
    const label = (item) => squash(q(`[data-list="usable"] [data-action="useItem"][data-item-id="${named(item).id}"]`));
    check("Dueling Stance reads Send to chat and Lightsaber Defense Use", label("Dueling Stance") === "Send to chat" && label("Lightsaber Defense") === "Use", { stance: label("Dueling Stance"), defense: label("Lightsaber Defense") });
  }

  // The hit point box shows a dead character's whole number.
  {
    const box = q("input.hp-input");
    box.value = "-206";
    check("-206 fits in the hit point box", box.scrollWidth <= box.clientWidth, { needs: box.scrollWidth, has: box.clientWidth });
    box.value = String(s().hp.value);
  }

  // Sheet Configuration offers the character sheet and not the development one, which its flag still opens.
  {
    const offered = Object.values(foundry.applications.apps.DocumentSheetConfig.getSheetClassesForSubType("Actor", "character").sheetClasses);
    check("Sheet Configuration does not offer the debug sheet", offered.includes("Holocron character sheet") && !offered.some((l) => l.includes("debug")), { offered });
  }

  // A token named after its actor follows a new name; one with a name of its own keeps it.
  {
    const scene = await Scene.create({ name: "Session Scene", width: 1000, height: 800, grid: { size: 100 }, flags: FLAG });
    await scene.createEmbeddedDocuments("Token", [{ name: probe.name, actorId: probe.id, actorLink: true, x: 100, y: 100 }, { name: "In disguise", actorId: probe.id, actorLink: true, x: 300, y: 100 }]);
    await mode("edit");
    const box = q('input[name="name"]');
    box.value = "Session Probe Renamed";
    box.dispatchEvent(new Event("change", { bubbles: true }));
    const names = () => [probe.prototypeToken.name, ...scene.tokens.map((t) => t.name)].sort().join();
    const want = "In disguise,Session Probe Renamed,Session Probe Renamed";
    await until(() => names() === want, 2000);
    check("renaming the character renames its token and the one placed, and not a token named otherwise", probe.name === "Session Probe Renamed" && names() === want, { names: names() });
  }

  // Pinned with the button, and Force Points: the day's first, then a pooled one.
  {
    await mode("play");
    const button = () => q('.pin-toggle[data-pin-id="skill.perception"]');
    const start = button()?.getAttribute("aria-pressed");
    button()?.click();
    await until(() => q('.pin-chip[data-pin-id="skill.perception"]'));
    const pinned = squash(q('.pin-chip[data-pin-id="skill.perception"]')), pressed = button()?.getAttribute("aria-pressed");
    button()?.click();
    await until(() => !q('.pin-chip[data-pin-id="skill.perception"]'));
    check("a skill's pin button pins it, and unpins it", start === "false" && pinned === "Perception" && pressed === "true" && !q('.pin-chip[data-pin-id="skill.perception"]'), { start, pinned, pressed });

    const spend = async (day, pooled) => {
      await probe.update({ system: { forcePoints: { value: day }, pooledForce: { value: pooled } } });
      await sheet.render();
      const [made] = await cards(async () => {
        press('.skill [data-action="rollSkill"][data-skill="stealth"]');
        await until(dialog);
        const box = dialog().querySelector('input[name="mode"][value="advantage"]');
        box.checked = !box.disabled;
        await answer("roll");
      });
      return [made?.rolls[0].formula.slice(0, 6), s().forcePoints.value, s().pooledForce.value].join();
    };
    const spent = [await spend(1, 1), await spend(0, 1), await spend(0, 0)];
    check("a Force Point comes off the day's first, then off the pooled ones, and with neither there is none to spend", spent[0] === "2d20kh,0,1" && spent[1] === "2d20kh,0,0" && !spent[2].startsWith("2d20"), { spent });

    // A Destiny Point into three pooled Force Points: twice clicked it takes one, and it is off with none or a full pool.
    const pool = async (destiny, pooled, clicks) => {
      await probe.update({ system: { destiny: { value: destiny }, pooledForce: { value: pooled } } });
      await sheet.render();
      const off = q('[data-action="poolDestiny"]').disabled;
      for (let n = 0; n < clicks; n++) press('[data-action="poolDestiny"]');
      await settle();
      return [off, s().destiny.value, s().pooledForce.value].join();
    };
    const pooled = [await pool(2, 0, 2), await pool(1, 2, 1), await pool(1, 3, 1), await pool(0, 0, 1)];
    check("1 Destiny Point becomes 3 pooled Force Points, never more than 3, and once for a double click; with none left or 3 pooled the button is off",
      pooled.join(" ") === "false,1,3 false,0,3 true,1,3 true,0,0", { pooled });
    await probe.update({ system: { pooledForce: { value: 0 } } });
  }

  // A level gives a Destiny Point, and takes it back when removed.
  {
    await mode("edit");
    await probe.update({ system: { destiny: { value: 0 } } });
    const levelUp = async () => {
      const levels = s().progression.length;
      press('[data-action="levelUpStart"]');
      await until(() => q("[data-action=levelClass][data-class-id]"));
      press("[data-action=levelClass][data-class-id]");
      await until(() => q('[data-action="levelHp"][data-mode="average"]'));
      press('[data-action="levelHp"][data-mode="average"]');
      await until(() => s().progression.length === levels + 1);
      await settle();
      await sheet.render();
    };
    const seen = [];
    await levelUp();
    seen.push(s().destiny.value);
    await probe.update({ system: { destiny: { value: 2 } } });
    await levelUp();
    seen.push(s().destiny.value);
    press('[data-action="removeLevel"][data-level="4"]');
    await until(() => s().progression.length === 3);
    await settle();
    seen.push(s().destiny.value);
    await sheet.render();
    press('[data-action="removeLevel"][data-level="3"]');
    await until(() => s().progression.length === 2);
    await settle();
    seen.push(s().destiny.value);
    await sheet.render();
    check("level 3 gives a Destiny Point, level 4 none past the maximum of 2; level 4 removed takes none and level 3 its own; a level with no picks asks nothing", seen.join() === "1,2,2,1" && s().progression.length === 2 && !dialogs().length, { seen, levels: s().progression.length, asked: dialogs().length });

    // A level is taken on a rest: full hit points, with what its picks add once the sheet is locked. A dead character's stays dead.
    {
      // Two levels at CON 12: 30 + 1, 6 + 1. A third at the average, 6 + 1: 45. At CON 14 three levels have 48 and two have 40.
      const hp = () => [s().hp.value, probe.system.hpMax.total].join(" of ");
      const lock = async () => { await mode("play"); await settle(); return hp(); };
      await named("Move Object").update({ "system.ready": 0 });
      await probe.update({ system: { hp: { value: 3, temp: 4 }, forcePoints: { value: 0 } } });
      await levelUp();
      const taken = { hp: hp(), temp: s().hp.temp, force: s().forcePoints.value, ready: named("Move Object").system.ready };
      await probe.update({ system: { abilities: { con: { base: 14 } } } });
      const picked = hp(), locked = await lock();
      await probe.update({ system: { hp: { value: 9 } } });
      await mode("edit");
      const hurt = await lock();
      await mode("edit");
      await probe.update({ system: { hp: { value: probe.system.hpMax.total } } });
      const remove = async () => {
        const levels = s().progression.length;
        await sheet.render();
        press(`[data-action="removeLevel"][data-level="${levels}"]`);
        await until(() => s().progression.length === levels - 1);
        await settle();
        return hp();
      };
      const removed = await remove();
      await probe.update({ system: { hp: { value: 5 } } });
      await levelUp();
      await probe.update({ system: { hp: { value: 6 } } });
      const before = hp(), hurtFirst = await lock();
      await mode("edit");
      await probe.update({ system: { hp: { value: -500 } } });
      await levelUp();
      const dead = [s().hp.value, probe.system.hpState].join();
      await remove();
      await remove();
      await probe.update({ system: { abilities: { con: { base: 12 } }, hp: { value: 10 } } });
      await sheet.render();
      check("a level taken gives full hit points, Force Points and powers and ends temporary hit points; a pick that raises the maximum counts when the sheet is locked",
        taken.hp === "45 of 45" && taken.temp === 0 && taken.force === 2 && taken.ready === 2 && picked === "45 of 48" && locked === "48 of 48", { taken, picked, locked });
      check("damage taken after a level is not healed by locking the sheet, a level removed takes the hit points past the maximum, and a dead character's new level leaves it dead",
        hurt === "9 of 48" && removed === "40 of 40" && before === hurtFirst && hurtFirst.startsWith("6 of ") && dead === "-500,dead", { hurt, removed, before, hurtFirst, dead });
    }

    // Removing a level lists what was taken at it.
    const items = () => ["Move Object", "Surge", "Quick Draw", "Dueling Stance", "Lightsaber Defense", "Force Sensitivity"].filter(named).join();
    const all = items();
    const remove = async (button) => {
      press('[data-action="removeLevel"][data-level="2"]');
      const text = [...(await until(dialog, 1500))?.querySelectorAll("li") ?? []].map(squash).join();
      await answer(button);
      await settle();
      await sheet.render();
      return { text, levels: s().progression.length, items: items() };
    };
    const cancelled = await remove("cancel");
    const kept = await remove("keep");
    await levelUp();
    const row = () => [...sheet.element.querySelectorAll('[data-level="2"]')].map(squash).join(" ");
    const again = { levels: s().progression.length, slot: named("Quick Draw")?.getFlag("holocron", "slot"), row: row().includes("Quick Draw") };
    const removed = await remove("remove");
    const move = named("Move Object");
    check("Remove level 2 lists what was taken at it; Cancel leaves the level, and Keep them leaves the picks, which fill level 2 again",
      cancelled.text === "Dueling Stance,Move Object (a copy),Quick Draw,Surge" && cancelled.levels === 2 && kept.levels === 1 && kept.items === all && again.levels === 2 && again.slot.level === 2 && again.row, { cancelled, kept, again });
    check("Remove them takes level 2's feat, talent and power, leaves one Move Object from level 1, and nothing else goes",
      removed.levels === 1 && removed.items === "Move Object,Lightsaber Defense,Force Sensitivity" && move?.system.copies === 1 && move.system.ready <= 1 && JSON.stringify(move.getFlag("holocron", "slot")) === '{"level":1,"kind":"power","more":[]}', { removed, copies: move?.system.copies, slot: move?.getFlag("holocron", "slot") });
  }

  // The browser: Add follows the type switched to, a double click adds one, and a cancelled choice leaves it open.
  {
    const open = () => foundry.applications.instances.get("holocron-browser");
    const b = (selector) => open()?.element?.querySelector(selector);
    browser = open;
    const banner = () => squash(b(".cb-banner, [data-banner], .banner"));
    press('[data-action="browse"][data-target="weapons"]');
    await until(() => b('[data-action="add"]'));
    b('[data-action="seg"][data-key="equipSub"][data-value="equipment"]').click();
    await settle();
    const gear = { adds: Boolean(b('[data-action="add"]')), banner: banner() };
    const before = probe.items.size, button = b('[data-action="add"]');
    button?.click(); button?.click();
    await settle();
    const added = probe.items.size - before;
    await open()?.close();
    check("Browse weapons switched to Equipment still adds to the inventory, one item for a double click", gear.adds && added === 1, { ...gear, added });

    press('[data-action="browse"][data-target="powers"]');
    await until(() => b('[data-action="add"]'));
    b('[data-action="seg"][data-key="forceSub"][data-value="techniques"]').click();
    await settle();
    check("Browse powers switched to Techniques still adds", Boolean(b('[data-action="add"]')), { banner: banner() });
    await open()?.close();

    await mode("edit");
    press('[data-action="fillSlot"][data-kind="feat"][data-level="1"]');
    await until(() => b('[data-action="add"]'));
    const search = b('input[name="q"]');
    search.value = "Skill Focus";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    const uuid = game.packs.get("holocron.feats").index.getName("Skill Focus").uuid;
    await until(() => b(`[data-action="add"][data-uuid="${uuid}"]`));
    b(`[data-action="add"][data-uuid="${uuid}"]`)?.click();
    await until(dialog, 2000);
    const offered = [...dialog()?.querySelectorAll('select[name="choice"] option') ?? []].map((o) => o.textContent);
    await answer("cancel");
    await settle();
    const still = Boolean(open()?.rendered), none = !named("Skill Focus");
    check("a level's feat whose choice is cancelled leaves the browser open to pick another, and adds nothing", offered.length > 0 && still && none, { offered, still, none });
    check("Skill Focus says what Use the Force needs", offered.includes("Use the Force (needs level 10 and a justification)") && offered.includes("Stealth"), { offered });
  }
} catch (error) {
  check("the check ran to its end", false, { error: String(error?.stack ?? error).slice(0, 600) });
} finally {
  CONFIG.Dice.randomUniform = random;
  for (const app of dialogs()) await app.close();
  await browser?.()?.close();
  await cleanUp();
}
return JSON.stringify({ world: game.world.id, build: CONFIG.HOLOCRON?.buildId, results });
})();
