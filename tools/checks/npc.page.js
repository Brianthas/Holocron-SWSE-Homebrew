/* global game, ui, fromUuid, document, foundry, User, Actor, Scene, CONST, CONFIG, Event, MouseEvent, DataTransfer, DragEvent, MessageChannel, ChatMessage, getComputedStyle, __ONCE__ */
// The NPC sheet (src/sheets/npc-sheet.ts), driven through its own controls: a boss with class levels, a
// beast and a squad of three. Numbers are worked out by hand from docs/rules/episode-vii.html (NPCs) and
// the core rulebook, pages 273 to 275:
//
//   Boss, Jedi 7 / Sith Apprentice 5, STR 10 DEX 20 CON 15 INT 12 WIS 18 CHA 11:
//     hit points 30+2, 6 and 5 later levels at 5+1+2 = 120, Toughness 5+12 = 137
//     Reflex 10+12+3 points+5+1 Improved Defenses = 31; Fortitude 10+12+3+2+1 = 28; Will 10+12+2+4+1 = 29
//     (Niman's +1 to both while wielding a Lightsaber is not automated, here or on a character.)
//     Lightsaber 12+5+1+1 = +19, 3d8 + 5+6+2+2 = 15; Use the Force 6+5+4+5 = +20
//   Nexu, beast 6, medium, STR 18 DEX 18 CON 17: 24+3 + 5 x (4+1+3) = 67; claw 4+4 = +8, 1d4 + 4+3 = 7
//   Stormtrooper, nonheroic 4, CON 11: 18 + 3 x (3+1) = 30; rifle 3+0+1 = +4, 3d8
//     as a companion, 46, 50 and 54 at 8, 9 and 10; as a beast of 6, 24 + 5 x (4+1) = 49
//
// Refuses any world but holocron-testing. Documents it creates carry flags.holocron.npcFixture; the
// previous run's are listed and deleted by id before new ones are made.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const results = [];
const once = __ONCE__;
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
const FLAG = { holocron: { npcFixture: true } };
const mine = (docs) => docs.filter((d) => d.getFlag("holocron", "npcFixture")).map((d) => d.id);
const old = { actors: mine(game.actors), scenes: mine(game.scenes) };
if (old.scenes.length) await Scene.deleteDocuments(old.scenes);
if (old.actors.length) await Actor.deleteDocuments(old.actors);
check("previous fixtures deleted", ![...old.actors.map((id) => game.actors.get(id)), ...old.scenes.map((id) => game.scenes.get(id))].some(Boolean), { actors: old.actors.length, scenes: old.scenes.length });

const tick = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => resolve(); c.port2.postMessage(0); });
const until = async (test, ms = 4000) => {
  for (const end = Date.now() + ms; !test() && Date.now() < end;) await tick();
  return Boolean(test());
};
const settle = () => until(() => false, 300);
const squash = (el) => el?.textContent.trim().replace(/\s+/g, " ") ?? null;
const lastMessages = new Set(game.messages.map((m) => m.id));
const newMessages = () => game.messages.filter((m) => !lastMessages.has(m.id));

/** What a roll adds to its die. */
const added = (roll) => roll.total - roll.dice[0].total;

/** The sheet's controls, by what a person would call them. */
const drive = (actor) => {
  const sheet = actor.sheet, el = () => sheet.element, q = (s) => el().querySelector(s), all = (s) => [...el().querySelectorAll(s)];
  const row = (name, list) => all(`[data-list="${list}"] [data-item-id]`).find((r) => r.matches(".npc-row, .atk") && (squash(r.querySelector(".open b, .name b")) ?? r.querySelector(".name input")?.value) === name);
  return {
    q, all, row, sheet,
    box: (key) => q(`[data-num="${key}"]`)?.value,
    back: (key) => squash(q(`[data-action="back"][data-path="system.npc.typed.${key}"]`)),
    hp: () => `${q("[data-now]").value}/${q('[data-num="hp"]').value}`,
    async click(target, done, init = {}) {
      const button = typeof target === "string" ? q(target) : target;
      if (!button) throw new Error(`no control ${target}`);
      button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
      await (done ? until(done) : settle());
    },
    /** Types into a box or picks from a select, as a change event reports it. */
    async set(target, value, done) {
      const input = typeof target === "string" ? q(target) : target;
      if (!input) throw new Error(`no control ${target}`);
      input.value = value;
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await (done ? until(done) : settle());
    },
    /** Drops a compendium item on the open tab, answering its choice when it asks for one. */
    async drop(pack, name, choice) {
      const index = game.packs.get(`holocron.${pack}`).index.getName(name);
      if (!index) throw new Error(`no ${name} in ${pack}`);
      const data = new DataTransfer();
      data.setData("text/plain", JSON.stringify({ type: "Item", uuid: index.uuid }));
      const asked = choice ? once("renderDialogV2") : null, before = actor.items.size;
      q("section.tab.active").dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true }));
      if (asked) {
        const dialog = await asked;
        dialog.element.querySelector('select[name="choice"]').value = choice;
        dialog.element.querySelector('[data-action="ok"]').click();
      }
      await until(() => actor.items.size > before, 1500);
      await settle();
    },
  };
};
const make = async (name, system = {}, extra = {}) => {
  const actor = await Actor.create({ name, type: "npc", flags: FLAG, system, ...extra });
  await actor.sheet.render({ force: true });
  return [actor, drive(actor)];
};
const scores = (str, dex, con, int, wis, cha) => Object.fromEntries(Object.entries({ str, dex, con, int, wis, cha }).map(([k, base]) => [k, { base }]));

// A new NPC, and the boss built on its sheet from there.
const [boss, b] = await make("Probe Marauder", { abilities: scores(10, 20, 15, 12, 18, 11), npc: { level: 7 } });
const p = boss.prototypeToken;
check("a new NPC: nonheroic, unlinked, hostile, numbered, at full hit points",
  boss.system.npc.kind === "nonheroic" && !p.actorLink && p.disposition === CONST.TOKEN_DISPOSITIONS.HOSTILE && p.appendNumber && boss.system.hp.value === boss.system.hpMax.total && b.hp() === "56/56",
  { kind: boss.system.npc.kind, link: p.actorLink, disposition: p.disposition, numbered: p.appendNumber, hp: b.hp() });
check("without class levels there are no Force Points, Destiny, Second Wind or Rest", !b.q(".pools"));

await b.set("[data-kind]", "heroic", () => b.q("[data-class]"));
await until(() => b.q(".pools"));
await settle();
const classLine = () => b.all(".lvl").map((r) => `${squash(r.querySelector("option[selected]"))} ${squash(r.querySelector(".n"))}`).join(" / ");
check("Built as Class levels starts as a Soldier of the same level, with the feat it starts with", classLine() === "Soldier 7" && boss.items.getName("Armor Proficiency") && b.hp() === "80/80", { classes: classLine(), hp: b.hp(), feats: boss.items.filter((i) => i.type === "feat").map((i) => i.name) });
const uuidOf = (name) => game.packs.get("holocron.classes").index.getName(name).uuid;
const firstOptions = [...b.q("[data-class]").options].map((o) => o.textContent);
await b.set("[data-class]", uuidOf("Jedi"), () => classLine() === "Jedi 7");
await settle();
check("the first class is one of the four base classes; changing it to Jedi swaps the starting feat too",
  classLine() === "Jedi 7" && firstOptions.toSorted().join() === "Jedi,Noble,Smuggler,Soldier" && boss.items.getName("Force Sensitivity") && !boss.items.getName("Armor Proficiency") && boss.items.filter((i) => i.type === "class").length === 1,
  { classes: classLine(), firstOptions, items: boss.items.map((i) => i.name) });
await b.set("[data-add-class]", uuidOf("Sith Apprentice"), () => classLine() === "Jedi 7 / Sith Apprentice 1");
// Four clicks without waiting: every one of them counts.
const up = () => b.all('[data-action="classStep"][data-by="1"]')[1];
for (let i = 0; i < 4; i++) up().click();
await until(() => classLine() === "Jedi 7 / Sith Apprentice 5");
await settle();
check("+ Class adds Sith Apprentice, and four quick clicks make it 5: level 12, 120 hit points", classLine() === "Jedi 7 / Sith Apprentice 5" && b.hp() === "120/120" && squash(b.q(".lv")) === "Level 12", { classes: classLine(), hp: b.hp(), level: squash(b.q(".lv")) });

const index = (pack, start) => game.packs.get(`holocron.${pack}`).index.find((e) => e.name.startsWith(start))?.name;
await b.drop("weapons", "Lightsaber");
for (const k of ["useTheForce", "perception", "initiative", "acrobatics"]) {
  if (!b.q(`.dot[data-skill="${k}"]`)) await b.click('[data-action="allSkills"]', () => b.q(`.dot[data-skill="${k}"]`));
  await b.click(`.dot[data-skill="${k}"]`, () => boss.system.isTrained(k));
}
await b.click('[data-action="allSkills"]', () => b.all(".skill").length < 22);
check("Fewer shows the trained skills and Stealth", b.all(".skill").map((r) => r.dataset.skill).toSorted().join() === "acrobatics,initiative,perception,stealth,useTheForce", { shown: b.all(".skill").map((r) => r.dataset.skill) });
await b.drop("feats", "Toughness");
check("Toughness dropped on Play raises maximum and current hit points to 137, and says where it went", b.hp() === "137/137" && /Toughness added, on Talents & Feats/.test(squash(b.q(".npc-notice")) ?? ""), { hp: b.hp(), notice: squash(b.q(".npc-notice")) });
await b.click('.npc-notice [data-action="undo"]', () => !boss.items.getName("Toughness"));
await settle();
const undone = b.hp();
await b.drop("feats", "Toughness");
check("Undo takes it off again, hit points too", undone === "120/120" && b.hp() === "137/137", { undone, again: b.hp() });
await b.drop("feats", "Improved Defenses");
await b.drop("feats", "Weapon Focus", "lightsabers");
await b.drop("feats", "Skill Focus", "useTheForce");
b.sheet.changeTab("talents", "primary");
for (const start of ["Weapon Specialization (Lightsabers)", "Greater Weapon Focus (Lightsabers)", "Greater Weapon Specialization (Lightsabers)", "Niman", "Dueling Stance"]) {
  const name = index("talents", start) ?? index("talents", start.replace(" (Lightsabers)", ""));
  if (name) await b.drop("talents", name, game.packs.get("holocron.talents").index.getName(name) && !name.includes("(") && start.includes("(") ? "lightsabers" : undefined);
  else await b.drop("feats", start.replace(" (Lightsabers)", ""), "lightsabers");
}
b.sheet.changeTab("play", "primary");
const saber = boss.items.getName("Lightsaber");
const numbers = () => ({ hp: b.hp(), ref: b.box("reflex"), fort: b.box("fortitude"), will: b.box("will"), dt: b.box("dt"), attack: b.box(`attack_${saber.id}`), damage: b.q(`[data-damage="${saber.id}"]`)?.value, force: b.box("skill_useTheForce") });
const want = { hp: "137/137", ref: "31", fort: "28", will: "29", dt: "33", attack: "+19", damage: "3d8 + 15", force: "+20" };
check("the boss's worked-out numbers", JSON.stringify(numbers()) === JSON.stringify(want), { got: numbers(), want });
check("Force Points and Destiny at level 12 are 4, three and one for Force Sensitivity", boss.system.forcePointsPerDay.total === 4 && boss.system.destinyMax === 4 && /\/ 4.*\/ 4/.test(squash(b.q(".pools"))), { pools: squash(b.q(".pools")) });
const tabRows = b.all('[data-tab="talents"] .npc-row').map((r) => squash(r.querySelector("b")));
check("Talents & Feats counts and lists both; Play repeats only the one with an action",
  squash(b.q('nav [data-tab="talents"]')) === `Talents & Feats (${tabRows.length})` && b.all('[data-list="talents"] .npc-row').length === 5 && b.all('[data-list="play"] .npc-row').map((r) => squash(r.querySelector("b"))).join() === "Dueling Stance",
  { tab: squash(b.q('nav [data-tab="talents"]')), tabRows, play: b.all('[data-list="play"] .npc-row').map(squash) });

// Typing over numbers.
await b.set('[data-num="reflex"]', "35", () => boss.system.defenses.reflex.total === 35);
const typed = { value: b.box("reflex"), back: b.back("reflex"), amber: b.q('.def[data-key="reflex"]').classList.contains("typed"), bar: squash(b.q(".reset")) };
await b.set('[data-num="reflex"]', "-4", () => boss.system.defenses.reflex.total === 31);
const moved = { stored: boss.system.npc.typed.reflex, back: b.back("reflex") };
check("35 typed over Reflex holds, shows amber and offers 31 back; -4 from there is the worked-out 31, so nothing stays typed",
  typed.value === "35" && typed.back.includes("31") && typed.amber && /^1 typed number/.test(typed.bar) && moved.stored === null && moved.back === null, { typed, moved });
await b.set('[data-num="hp"]', "+20", () => boss.system.hp.value === 157);
await settle();
check("+20 on maximum hit points moves current ones with it", b.hp() === "157/157", { hp: b.hp() });
await b.set("[data-now]", "-40", () => boss.system.hp.value === 117);
await b.set(`[data-num="attack_${saber.id}"]`, "+22", () => boss.system.npc.typed[`attack_${saber.id}`] === 22);
await b.set(`[data-damage="${saber.id}"]`, "4d8+20", () => boss.system.npc.typedDamage[saber.id]);
await b.set('[data-num="skill_useTheForce"]', "25", () => boss.system.skillTotals.useTheForce.total === 25);
await b.set('[data-num="dr"]', "5", () => boss.system.damageReduction.dr === 5);
check("a typed attack, damage, skill and Damage Reduction hold; the Damage Reduction is its own and not counted",
  b.box(`attack_${saber.id}`) === "+22" && b.q(`[data-damage="${saber.id}"]`).value === "4d8 + 20" && b.box("skill_useTheForce") === "+25" && b.box("dr") === "5" && /^4 typed numbers/.test(squash(b.q(".reset"))),
  { bar: squash(b.q(".reset")), dr: b.box("dr"), damage: b.q(`[data-damage="${saber.id}"]`).value });
await b.set('[data-num="will"]', "lots");
await b.set(`[data-damage="${saber.id}"]`, "heaps");
check("what is not a number, or not dice, puts back what was there", b.box("will") === "29" && b.q(`[data-damage="${saber.id}"]`).value === "4d8 + 20" && boss.system.npc.typed.will == null, { will: b.box("will"), damage: b.q(`[data-damage="${saber.id}"]`).value });
up().click();
await until(() => boss.system.level === 13);
await settle();
check("a level taken: typed numbers stay, Will goes to 30", b.box("skill_useTheForce") === "+25" && b.box("will") === "30" && b.hp() === "117/157", { will: b.box("will"), force: b.box("skill_useTheForce"), hp: b.hp() });
b.all('[data-action="classStep"][data-by="-1"]')[1].click();
await until(() => boss.system.level === 12);
await settle();
await boss.toggleStatusEffect("prone", { active: true });
await settle();
const prone = { box: b.box(`attack_${saber.id}`), now: squash(b.row("Lightsaber", "attacks").querySelector(".now-is")), chips: b.all(".chip").map(squash) };
check("Prone: the typed attack stays in its box, and Now shows it with the condition's penalty", prone.box === "+22" && prone.now === "Now +17" && prone.chips.length === 1, prone);
await b.click('[data-action="endEffect"]', () => !boss.statuses.has("prone"));
await b.click('[data-action="backAll"]', () => !b.q(".reset"));
await settle();
check("Put them all back: every number is the worked-out one, its own Damage Reduction stays, current hit points follow", JSON.stringify(numbers()) === JSON.stringify({ ...want, hp: "97/137" }) && b.box("dr") === "5", { got: numbers(), dr: b.box("dr") });
await b.click('.npc-notice [data-action="undo"]', () => b.q(".reset"));
await settle();
const redone = numbers();
await b.click('[data-action="backAll"]', () => !b.q(".reset"));
check("Undo brings the typed ones back", redone.attack === "+22" && redone.damage === "4d8 + 20" && redone.hp === "117/157", { redone });

// Force powers.
await b.drop("force-powers", "Battle Strike");
await b.drop("force-powers", "Force Grip");
const strike = boss.items.getName("Battle Strike"), copies = () => `${strike.system.ready}/${strike.system.copies}`;
const lit = () => b.row("Battle Strike", "powers").querySelectorAll(".pip.on").length;
await b.click(b.row("Battle Strike", "powers").querySelector('[data-action="moreCopies"]'), () => copies() === "2/2");
await b.drop("force-powers", "Battle Strike");
check("+ adds a ready copy, and so does dropping it again", copies() === "3/3" && lit() === 3 && boss.items.filter((i) => i.name === "Battle Strike").length === 1, { copies: copies(), lit: lit() });
await b.click(b.row("Battle Strike", "powers").querySelector('[data-action="fewerCopies"]'), () => copies() === "2/2");
const before = newMessages().length;
await b.click(b.row("Battle Strike", "powers").querySelector('[data-action="power"]'), () => copies() === "1/2" && newMessages().length > before);
await settle();
const used = { copies: copies(), lit: lit(), message: squash(document.createRange().createContextualFragment(newMessages().at(-1)?.content ?? "").firstElementChild)?.slice(0, 120) };
check("Use rolls Use the Force and puts out one dot", used.copies === "1/2" && used.lit === 1 && newMessages().length > before, used);
await b.click(b.row("Battle Strike", "powers").querySelectorAll(".pip")[0], () => copies() === "0/2");
const useOff = () => b.row("Battle Strike", "powers").querySelector('[data-action="power"]').disabled; // drawn after the copies change
const spent = await until(useOff);
await b.click(b.row("Battle Strike", "powers").querySelectorAll(".pip")[1], () => copies() === "1/2");
check("a lit dot spends its copy and an empty one readies it; with none ready Use is off", spent && copies() === "1/2", { spent, copies: copies() });
const grip = b.row("Force Grip", "powers").querySelector('[data-action="fewerCopies"]');
const gripId = boss.items.getName("Force Grip").id;
await b.click(grip, () => !boss.items.get(gripId));
await settle();
const gone = !b.row("Force Grip", "powers");
await b.click('.npc-notice [data-action="undo"]', () => boss.items.get(gripId));
check("- on the last copy takes the power off, and Undo puts the same one back", gone && boss.items.get(gripId)?.name === "Force Grip", { gone });
await b.set('[data-pool="forcePoints"]', "1", () => boss.system.forcePoints.value === 1);
await b.click('[data-action="secondWind"]', () => boss.system.secondWind.value === 0);
await settle();
const wind = { hp: b.hp(), label: squash(b.q('[data-action="secondWind"]')) };
await b.click('[data-action="rest"]', () => boss.system.secondWind.value === 1 && b.hp() === "137/137");
await settle();
check("Second Wind heals and is used; Rest brings hit points, Force Points, powers and Second Wind back",
  wind.label === "Wind used" && b.hp() === "137/137" && boss.system.forcePoints.value === 4 && strike.system.ready === 2, { wind, hp: b.hp(), points: boss.system.forcePoints.value, strike: copies() });

// Built as, away and back: the level stays, and the classes return.
await b.set("[data-kind]", "nonheroic", () => boss.system.npc.kind === "nonheroic" && !b.q("[data-class]"));
await settle();
const plain = { level: boss.system.level, pools: Boolean(b.q(".pools")), bab: boss.system.bab };
await b.set("[data-kind]", "heroic", () => b.q("[data-class]"));
await settle();
check("Built as Nonheroic keeps level 12 with base attack 9 and no pools; back to Class levels has the same classes", plain.level === 12 && !plain.pools && plain.bab === 9 && classLine() === "Jedi 7 / Sith Apprentice 5" && b.hp() === "137/137", { plain, classes: classLine(), hp: b.hp() });
const down = () => b.all('[data-action="classStep"][data-by="-1"]')[1];
for (let i = 5; i > 0; i--) { down().click(); await until(() => boss.system.progression.length === 6 + i); await settle(); }
check("the last level of a class takes the class off, and the first class cannot go under 1", classLine() === "Jedi 7" && boss.items.filter((i) => i.type === "class").length === 1 && !b.all('[data-action="classStep"][data-by="-1"]')[0].disabled, { classes: classLine() });
await b.sheet.close();

// The beast.
const [nexu, n] = await make("Probe Nexu", { abilities: scores(18, 18, 17, 2, 14, 12), npc: { kind: "beast", level: 5 } });
await n.click('[data-action="level"][data-by="1"]', () => nexu.system.level === 6);
await settle();
check("a level 6 beast has 67 hit points, and current ones followed the last level", n.hp() === "67/67", { hp: n.hp() });
check("a beast's INT of 2 costs nothing in the point buy", squash(n.q(".pb-count")) === "Point buy 54. Usual: 15, 20, or 25.", { count: squash(n.q(".pb-count")) });
await n.set("[data-add-natural]", "claw", () => n.row("Claw", "attacks"));
await n.set("[data-add-natural]", "bite", () => n.row("Bite", "attacks"));
await n.click(n.row("Claw", "attacks").querySelector('[data-action="count"][data-by="1"]'), () => nexu.items.getName("Claw").system.count === 2);
await settle();
const claw = nexu.items.getName("Claw"), bite = nexu.items.getName("Bite");
const clawNow = () => [n.box(`attack_${claw.id}`), n.q(`[data-damage="${claw.id}"]`).value].join(" ");
check("+ Attack gives it a claw and a bite with a medium beast's dice; two claws; no unarmed row", clawNow() === "+8 1d4 + 7" && n.q(`[data-damage="${bite.id}"]`).value === "1d6 + 7" && squash(n.row("Claw", "attacks")).includes("×2") && n.all(".atk").length === 2, { claw: clawNow(), bite: n.q(`[data-damage="${bite.id}"]`).value, rows: n.all(".atk").length });
const mark = newMessages().length;
await n.click('[data-action="everything"]', () => newMessages().length >= mark + 3);
await settle();
const rolls = newMessages().slice(mark).map((m) => added(m.rolls[0]));
check("Attack with everything rolls the bite once and each claw once, all at +8", rolls.length === 3 && rolls.every((r) => r === 8), { rolls });
await n.set("[data-size]", "huge", () => nexu.prototypeToken.width === 3);
await settle();
check("Huge: its claw is 1d8, Reflex 2 lower, Hit Die d12, and its token 3 squares", clawNow() === "+8 1d8 + 7" && n.box("reflex") === "16" && n.hp() === "77/77" && nexu.prototypeToken.width === 3, { claw: clawNow(), reflex: n.box("reflex"), hp: n.hp(), token: nexu.prototypeToken.width });
await n.set('[data-num="dr"]', "20", () => nexu.system.damageReduction.dr === 20);
const bypass = [nexu.system.damageReduction.bypass];
await n.click('[data-action="drAll"]', () => nexu.system.npc.drAll);
bypass.push(nexu.system.damageReduction.bypass, squash(n.q('[data-action="drAll"]')));
check("its own Damage Reduction: Lightsabers ignore it until it is switched to /-", bypass.join() === "lightsabers,,/-", { bypass });
// Its attack window: dice by size, and a type of its own.
await n.click(n.row("Bite", "attacks").querySelector('[data-action="openItem"]'), () => bite.sheet.rendered && bite.sheet.element.querySelector(".hc-item-body"));
if (!bite.sheet.element.querySelector('[data-field="system.natural"]')) bite.sheet.element.querySelector('[data-action="toggleMode"]')?.click();
await until(() => bite.sheet.element.querySelector('[data-field="system.natural"]'));
const w = (s) => bite.sheet.element.querySelector(s);
const shown = { natural: w('[data-field="system.natural"]')?.value, damage: w('[data-field="system.damage"]') === null, piercing: w('[data-damage-type="Piercing"]')?.checked };
w('[data-damage-type="Energy"]').checked = true;
w('[data-damage-type="Energy"]').dispatchEvent(new Event("change", { bubbles: true }));
await until(() => bite.system.damageTypes.length === 2);
check("a bite's window has no dice to type, and ticking Energy keeps its Piercing", shown.natural === "bite" && shown.damage && shown.piercing && bite.system.damageTypes.toSorted().join() === "Energy,Piercing", { shown, types: bite.system.damageTypes });
w('[data-field="system.natural"]').value = "other";
w('[data-field="system.natural"]').dispatchEvent(new Event("change", { bubbles: true }));
await until(() => w('[data-field="system.damage"]'));
w('[data-field="system.damage"]').value = "1";
w('[data-field="system.damage"]').dispatchEvent(new Event("change", { bubbles: true }));
await until(() => bite.system.damage === "1");
await settle();
check("an Other natural weapon has its own dice, a flat 1 too", bite.system.damage === "1" && n.q(`[data-damage="${bite.id}"]`).value === "1 + 7", { damage: bite.system.damage, box: n.q(`[data-damage="${bite.id}"]`).value });
await bite.sheet.close();
await n.click(n.row("Bite", "attacks").querySelector('[data-action="count"][data-by="-1"]'), () => !nexu.items.get(bite.id));
check("- on the only one takes it off", !nexu.items.get(bite.id));
await n.sheet.close();

// The squad.
const [trooper, t] = await make("Probe Stormtrooper", { abilities: scores(12, 11, 11, 10, 10, 10), npc: { level: 4 } });
{
  const warned = [], { warn } = ui.notifications;
  ui.notifications.warn = (text) => warned.push(text);
  try { await t.drop("feats", "Skill Focus"); } finally { ui.notifications.warn = warn; }
  check("Skill Focus with no skill trained is refused, saying where to train one", warned.join() === "Skill Focus: Probe Stormtrooper has nothing to choose: no trained skill is left. Click the dot beside one on Play to train it." && !trooper.items.size, { warned });
}
for (const k of ["endurance", "perception"]) {
  if (!t.q(`.dot[data-skill="${k}"]`)) await t.click('[data-action="allSkills"]', () => t.q(`.dot[data-skill="${k}"]`));
  await t.click(`.dot[data-skill="${k}"]`, () => trooper.system.isTrained(k));
}
await t.click('[data-action="allSkills"]', () => t.all(".skill").length < 22);
await t.drop("weapons", "Blaster Rifle");
await t.drop("feats", "Weapon Focus", "rifles");
await t.drop("armor", "Battle Armor");
const rifle = trooper.items.getName("Blaster Rifle");
const armorRow = () => squash(t.row("Battle Armor", "play"));
const bare = { dr: t.box("dr"), tag: armorRow() };
await t.drop("feats", "Armor Proficiency");
await until(() => t.box("dr") === "2");
check("a Stormtrooper: 30 hit points, rifle +4 for 3d8; Battle Armor is worn at once and helps once it has Armor Proficiency",
  t.hp() === "30/30" && t.box(`attack_${rifle.id}`) === "+4" && t.q(`[data-damage="${rifle.id}"]`).value === "3d8" && bare.dr === "0" && /Needs Armor Proficiency/.test(bare.tag) && t.box("dr") === "2" && !/Needs/.test(armorRow()) && /Worn/.test(armorRow()),
  { hp: t.hp(), attack: t.box(`attack_${rifle.id}`), damage: t.q(`[data-damage="${rifle.id}"]`).value, bare, armor: armorRow() });

const inArmor = [trooper.system.damageReduction.name, Boolean(t.q('[data-action="drAll"]'))];
await t.set('[data-num="dr"]', "5", () => trooper.system.damageReduction.dr === 5);
await t.click('[data-action="drAll"]', () => trooper.system.npc.drAll);
await settle();
inArmor.push(trooper.system.damageReduction.name, trooper.system.damageReduction.bypass, squash(t.q('[data-action="drAll"]')));
await t.click('[data-action="drAll"]', () => !trooper.system.npc.drAll);
await t.set('[data-num="dr"]', "2", () => trooper.system.npc.typed.dr == null);
await settle();
check("Damage Reduction typed over worn armor's is its own: it can be switched to /-, and 2 gives the armor's back",
  inArmor.join() === "Battle Armor,false,Probe Stormtrooper,,/-" && trooper.system.damageReduction.name === "Battle Armor" && !t.q('[data-action="drAll"]'), { inArmor, now: trooper.system.damageReduction });

// The rest of its controls, on the trooper.
const attacks = () => t.row("Blaster Rifle", "attacks"), message = async (press) => {
  const count = newMessages().length;
  await press();
  await until(() => newMessages().length > count);
  await settle();
  return newMessages().length > count ? newMessages().at(-1) : null;
};
await t.click(attacks().querySelector('[data-action="damageType"]'), () => rifle.system.damageType === "Stun");
await settle();
const stun = squash(attacks().querySelector('[data-action="damageType"]'));
await t.click(attacks().querySelector('[data-action="damageType"]'), () => rifle.system.damageType === "Energy");
check("the damage type switches to Stun and back", stun === "Stun" && rifle.system.damageType === "Energy", { stun, now: rifle.system.damageType });
const pressed = (action) => t.q(`[data-action="${action}"]`).getAttribute("aria-pressed");
const flips = [];
for (const action of ["opportunity", "flanking"]) {
  const was = pressed(action);
  await t.click(`[data-action="${action}"]`, () => pressed(action) !== was);
  flips.push(was, pressed(action));
  await t.click(`[data-action="${action}"]`, () => pressed(action) === was);
  flips.push(pressed(action));
}
check("Attack of Opportunity and Flanking switch on and off", flips.join() === "false,true,false,false,true,false", { flips });
await t.set('[data-ability="dex"]', "15", () => trooper.system.abilities.dex.base === 15);
await until(() => t.box(`attack_${rifle.id}`) === "+6");
// 15, 14, 10 and 10 with 12 and 11: read off the count, then past the budget, then past what can be bought.
const count = () => { const e = t.q(".pb-count"); return e ? { text: squash(e), over: e.classList.contains("over"), color: getComputedStyle(e).color } : null; };
const bought = count();
await t.set('[data-ability="str"]', "18", () => trooper.system.abilities.str.base === 18);
const beyond = count();
await t.set('[data-ability="str"]', "19", () => trooper.system.abilities.str.base === 19);
const unbuyable = count();
await t.set('[data-ability="str"]', "12", () => trooper.system.abilities.str.base === 12);
check("the point buy is counted beside a nonheroic NPC's 15, in red past it, and left out with a 19", bought?.text === "Point buy 10. Usual: 15." && !bought.over
  && beyond?.text === "Point buy 25. Usual: 15." && beyond.over && beyond.color !== bought.color && unbuyable === null, { bought, beyond, unbuyable });
const quick = { attack: t.box(`attack_${rifle.id}`), mod: squash(t.q('[data-ability="dex"]').closest(".abil").querySelector("b")) };
await t.set('[data-ability="dex"]', "11", () => trooper.system.abilities.dex.base === 11);
await t.set("[data-temp]", "8", () => trooper.system.hp.temp === 8);
await t.set("[data-temp]", "0", () => trooper.system.hp.temp === 0);
check("a Dexterity of 15 typed in raises the rifle to +6; temporary hit points are typed in too", quick.attack === "+6" && quick.mod === "+2", quick);
const roll = await message(() => t.q('[data-action="rollSkill"][data-skill="perception"]').click());
check("a skill's die rolls at once with the box's bonus: Perception 2+5 = +7", roll && added(roll.rolls[0]) === 7 && t.box("skill_perception") === "+7", { formula: roll?.rolls[0].formula, box: t.box("skill_perception") });
await t.click(t.row("Battle Armor", "play").querySelector('[data-action="inUse"]'), () => t.box("dr") === "0");
const off = { dr: t.box("dr"), label: squash(t.row("Battle Armor", "play").querySelector('[data-action="inUse"]')) };
await t.click(t.row("Battle Armor", "play").querySelector('[data-action="inUse"]'), () => t.box("dr") === "2");
check("Worn takes the armor off and puts it on again", off.dr === "0" && off.label === "Not worn" && t.box("dr") === "2", off);
await t.drop("weapons", "Blaster Pistol");
await until(() => t.q(".full-attack"));
const pistol = trooper.items.getName("Blaster Pistol"), pick = t.q('[data-full-attack="first"]');
await t.set('[data-full-attack="first"]', pistol.id, () => t.q('[data-full-attack="first"]')?.value === pistol.id);
await t.click('[data-action="toggleFullAttack"]', () => pressed("toggleFullAttack") === "true");
const full = { offered: pick ? [...pick.options].map((o) => o.textContent.trim()) : null, first: t.q('[data-full-attack="first"]')?.value === pistol.id, on: pressed("toggleFullAttack"), now: squash(attacks().querySelector(".now-is")) };
await t.click('[data-action="toggleFullAttack"]', () => pressed("toggleFullAttack") === "false");
check("with a second weapon, a full attack is offered: its weapon is picked, it starts with its penalty shown beside the attack, and it ends", full.first && full.on === "true" && /^Now [+-]/.test(full.now ?? "") && pressed("toggleFullAttack") === "false", full);
await t.click(t.row("Blaster Pistol", "attacks").querySelector('[data-action="remove"]'), () => !trooper.items.get(pistol.id));
await t.set(`[data-weapon-name="${rifle.id}"]`, "E-11", () => rifle.name === "E-11");
await settle();
const renamed = t.row("E-11", "attacks") !== undefined;
await t.set(`[data-weapon-name="${rifle.id}"]`, "Blaster Rifle", () => rifle.name === "Blaster Rifle");
await t.set('[name="name"]', "Probe TK-421", () => trooper.name === "Probe TK-421");
await t.set('[name="system.npc.speed"]', "25 ft", () => trooper.system.npc.speed === "25 ft");
check("an attack and the NPC are renamed in place, and Speed is typed in", renamed && trooper.name === "Probe TK-421" && trooper.system.npc.speed === "25 ft", { renamed, name: trooper.name, speed: trooper.system.npc.speed });
await t.set('[name="name"]', "Probe Stormtrooper", () => trooper.name === "Probe Stormtrooper");
// A choice changed in its opened row, on Talents & Feats.
await t.drop("feats", "Skill Focus", "perception");
const focus = trooper.items.getName("Skill Focus");
t.sheet.changeTab("talents", "primary");
const focusRow = () => t.q(`[data-list="feats"] [data-item-id="${focus.id}"].npc-row`);
await t.click(focusRow().querySelector('[data-action="expand"]'), () => focusRow().querySelector('[data-field="system.choice"]'));
const shownNow = t.box("skill_perception");
await t.set(focusRow().querySelector('[data-field="system.choice"]'), "endurance", () => focus.system.choice === "endurance");
await until(() => t.box("skill_perception") === "+7");
check("Skill Focus gives Perception 5 more; changed to Endurance in its row, it moves", shownNow === "+12" && t.box("skill_perception") === "+7" && squash(focusRow().querySelector("b")) === "Skill Focus (Endurance)", { shownNow, after: t.box("skill_perception"), row: squash(focusRow().querySelector("b")) });
await t.drop("talents", "Dueling Stance");
t.sheet.changeTab("play", "primary");
const before_ = new Set(foundry.applications.instances.keys());
await t.click('[data-action="addTrait"]', () => trooper.items.getName("New trait"));
await settle();
const opened = [...foundry.applications.instances.values()].filter((a) => !before_.has(a.id));
check("+ Trait makes one and opens its window", trooper.items.getName("New trait") && opened.some((a) => a.document === trooper.items.getName("New trait")), { opened: opened.map((a) => a.title) });
for (const app of opened) await app.close();
const usedAbility = await message(() => t.row("Dueling Stance", "play").querySelector('[data-action="useItem"]').click());
check("Use on a talent posts it to chat", /Dueling Stance/.test(usedAbility?.content ?? ""), { found: Boolean(usedAbility) });
await trooper.deleteEmbeddedDocuments("Item", ["New trait", "Dueling Stance", "Skill Focus"].map((name) => trooper.items.getName(name).id));
await t.sheet.close();

const viewed = game.scenes.viewed?.id;
try {
  const scene = await Scene.create({ name: "Probe Deck", width: 2000, height: 1400, grid: { size: 100 }, flags: FLAG });
  await scene.view();
  const squad = [];
  for (let i = 0; i < 3; i++) squad.push((await scene.createEmbeddedDocuments("Token", [(await trooper.getTokenDocument({ x: 300 + i * 200, y: 500 })).toObject()]))[0]);
  const first = squad[0].actor;
  check("three placed from one sheet are each their own, numbered", squad.every((k) => !k.actorLink) && new Set(squad.map((k) => k.name)).size === 3 && squad.every((k) => /\(\d+\)$/.test(k.name)), { names: squad.map((k) => k.name) });
  await first.sheet.render({ force: true });
  const f = drive(first);
  await f.set("[data-now]", "-12", () => first.system.hp.value === 18);
  await f.set(`[data-num="attack_${rifle.id}"]`, "+9", () => first.system.npc.typed[`attack_${rifle.id}`] === 9);
  await until(() => f.box(`attack_${rifle.id}`) === "+9");
  check("damage and a typed number on one token's sheet stay on that token, and its title says so",
    f.hp() === "18/30" && /this token only/.test(first.sheet.title) && squad.slice(1).every((k) => k.actor.system.hp.value === 30 && k.actor.system.npc.typed[`attack_${rifle.id}`] == null) && trooper.system.hp.value === 30,
    { title: first.sheet.title, hp: squad.map((k) => k.actor.system.hp.value), base: trooper.system.hp.value });
  await f.click(f.row("Blaster Rifle", "attacks").querySelector('[data-action="attack"]'), () => newMessages().at(-1)?.speaker.token === squad[0].id);
  const shot = newMessages().at(-1);
  check("its attack rolls at the typed +9, spoken by that token", shot?.speaker.token === squad[0].id && added(shot.rolls[0]) === 9, { formula: shot?.rolls[0]?.formula, speaker: shot?.speaker });
  await first.sheet.close();

  // A companion.
  const player = game.users.getName("Rest Check Player") ?? await User.create({ name: "Rest Check Player", role: CONST.USER_ROLES.PLAYER });
  const jedi = (await fromUuid(uuidOf("Jedi"))).toObject(), levelsOf = (n) => Array.from({ length: n }, () => ({ class: jedi._id, hitPoints: 0, increases: [] }));
  const owner = await Actor.create({ name: "Probe Owner", type: "character", flags: FLAG, items: [jedi], system: { progression: levelsOf(8) }, ownership: { default: 0, [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
  await trooper.sheet.render({ force: true });
  await t.set("[data-companion]", owner.id, () => trooper.prototypeToken.actorLink);
  const linked = { link: trooper.prototypeToken.actorLink, disposition: trooper.prototypeToken.disposition, numbered: trooper.prototypeToken.appendNumber };
  // Its level by its owner's (rulings.md): CON 11 and a d6 give 18 and 4 a level after the first.
  const given = () => squash(t.q(".npc-band .given")), says = () => `${squash(t.q(".npc-band .lvl b, .npc-band .lv"))}, ${t.hp()}`;
  await until(() => says() === "Level 8, 46/46");
  const at8 = says();
  await owner.update({ "system.progression": levelsOf(9) });
  await until(() => says() === "Level 9, 50/50");
  check("a nonheroic companion takes its level 8 owner's level, and the 9th when the owner takes it, hit points too, on the open sheet", at8 === "Level 8, 46/46" && says() === "Level 9, 50/50" && trooper._source.system.hp.value === 50 && !given(), { at8, at9: says(), given: given() });
  for (let i = 0; i < 2; i++) t.q('[data-action="level"][data-by="-1"]').click();
  await until(() => says() === "Level 7, 42/42");
  const over = { says: says(), given: given(), typed: trooper.system.npc.typed.level };
  await owner.update({ "system.progression": levelsOf(10) });
  await until(() => /10/.test(given() ?? ""));
  over.stays = says();
  over.now = given();
  await owner.update({ "system.progression": levelsOf(9) });
  await until(() => /9/.test(given() ?? ""));
  await t.click('.npc-band [data-action="back"]', () => says() === "Level 9, 50/50");
  check("two quick clicks on - set level 7 over it, which stays while its owner levels; the link puts the owner's back",
    over.says === "Level 7, 42/42" && /9$/.test(over.given ?? "") && over.typed === 7 && over.stays === "Level 7, 42/42" && /10$/.test(over.now ?? "") && says() === "Level 9, 50/50" && trooper.system.npc.typed.level === null, { over, after: says() });
  await t.set("[data-kind]", "beast", () => trooper.system.npc.kind === "beast");
  await until(() => says() === "Level 6, 49/49");
  const asBeast = says();
  await t.set("[data-kind]", "heroic", () => t.q("[data-class]"));
  await until(() => given());
  const asHero = { says: squash(t.q(".npc-band .lv")), given: given() };
  await t.set("[data-kind]", "nonheroic", () => says() === "Level 9, 50/50");
  check("of a level 9 owner a beast is level 6, and one with class levels says it should be level 5", asBeast === "Level 6, 49/49" && asHero.says === "Level 6" && asHero.given === "Should be level 5" && says() === "Level 9, 50/50", { asBeast, asHero, after: says() });
  await trooper.update({ "system.hp.value": 1 });
  await nexu.update({ "system.hp.value": 1 });
  await game.holocron.newDay();
  check("New Day rests a player's companion and no other NPC", trooper.system.hp.value === 50 && nexu.system.hp.value === 1, { companion: trooper.system.hp.value, other: nexu.system.hp.value });
  await t.set("[data-companion]", "", () => !trooper.prototypeToken.actorLink);
  check("Companion of links its token, friendly and without a number; No one unlinks it", linked.link && !linked.numbered && linked.disposition === CONST.TOKEN_DISPOSITIONS.FRIENDLY && !trooper.prototypeToken.actorLink && trooper.prototypeToken.appendNumber, { linked, after: trooper.prototypeToken.actorLink });

  await until(() => says() === "Level 9, 50/50");
  const free = { says: says(), stored: trooper._source.system.npc.level };
  await t.set("[data-companion]", owner.id, () => trooper.prototypeToken.actorLink);
  await owner.update({ "system.progression": levelsOf(10) });
  await until(() => says() === "Level 10, 54/54");
  await settle();
  await owner.delete();
  await until(() => trooper._source.system.npc.level === 10);
  await settle();
  check("let go, or with its owner deleted, a companion keeps the level it had", free.says === "Level 9, 50/50" && free.stored === 9 && says() === "Level 10, 54/54" && trooper._source.system.npc.level === 10, { free, after: says(), stored: trooper._source.system.npc.level });
  await t.set("[data-companion]", "");

  // The body scrolls.
  trooper.sheet.setPosition({ width: 560, height: 360 });
  await settle();
  const body = t.q("section.tab.active");
  body.scrollTop = 200;
  check("the tab scrolls in a short window, and one column holds everything in a narrow one", body.scrollHeight > body.clientHeight + 100 && body.scrollTop === 200 && body.scrollWidth <= body.clientWidth && getComputedStyle(t.q(".cols")).gridTemplateColumns.split(" ").length === 1,
    { scroll: body.scrollHeight, client: body.clientHeight, top: body.scrollTop, columns: getComputedStyle(t.q(".cols")).gridTemplateColumns });
  await trooper.sheet.close();
} finally {
  if (viewed) await game.scenes.get(viewed)?.view();
}
const sent = newMessages().map((m) => m.id);
if (sent.length) await ChatMessage.deleteDocuments(sent);
return JSON.stringify({ world: game.world.id, build: CONFIG.HOLOCRON?.buildId, results });
})()
