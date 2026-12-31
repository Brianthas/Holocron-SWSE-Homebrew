/* global CONFIG, game, foundry, Actor, Hooks, MessageChannel */
// The class abilities of the Agent, Engineer and Operative (packs/_source/talents, the "<Class> Abilities" trees):
// the free one's slot at the class's first level, the others from a talent slot, and what they add to a roll,
// counted from the levels in that class alone.
//
// Refuses any world but holocron-testing. Its documents carry flags.holocron.abilitiesFixture.

(async () => {
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const results = [];
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
await Actor.deleteDocuments(game.actors.filter((a) => a.getFlag("holocron", "abilitiesFixture")).map((a) => a.id));
const tick = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => resolve(); c.port2.postMessage(0); });
const until = async (test, ms = 6000) => { for (const end = Date.now() + ms; !test() && Date.now() < end;) await tick(); return Boolean(test()); };
const pack = async (name, what) => (await game.packs.get(`holocron.${name}`).getDocuments()).find((d) => what === d.name || what === `${d.system.tree}/${d.name}`).toObject();
const clean = (e) => e?.textContent.replace(/\s+/g, " ").trim() ?? "";

const [soldier, operative] = [foundry.utils.randomID(), foundry.utils.randomID()];
const actor = await Actor.create({
  name: "Abilities Probe", type: "character", flags: { holocron: { abilitiesFixture: true } },
  items: [{ ...await pack("classes", "Soldier"), _id: soldier }, { ...await pack("classes", "Operative"), _id: operative }],
  system: { progression: [...Array(7).fill({ class: soldier, hitPoints: 5 }), ...Array(6).fill({ class: operative, hitPoints: 5 })], hp: { value: 50 } },
}, { keepId: true });
let browser = null;
const watch = Hooks.on("renderCompendiumBrowser", (app) => { browser = app; });
try {
  const sheet = actor.sheet;
  await sheet.render({ force: true });
  await until(() => sheet.element?.querySelector('[data-action="toggleMode"]'));
  sheet.element.querySelector('[data-action="toggleMode"]').click();
  sheet.changeTab("build", "primary");
  const slots = (level) => [...sheet.element.querySelectorAll(`.level-row[data-level="${level}"] [data-action="fillSlot"]`)].map((b) => b.dataset.kind);
  await until(() => slots(8).length);
  check("Operative 1, at level 8, has one class ability slot beside its talent; Soldier 7 and Operative 2 have none", slots(8).join() === "talent,ability" && slots(7).join() === "feat,talent" && slots(9).join() === "feat,talent", { 7: slots(7), 8: slots(8), 9: slots(9) });

  const open = async (level, kind) => {
    browser = null;
    sheet.element.querySelector(`.level-row[data-level="${level}"] [data-action="fillSlot"][data-kind="${kind}"]`).click();
    await until(() => browser?.element?.querySelector(".cb-count"));
  };
  const names = () => [...browser.element.querySelectorAll(".result-row .rname")].map(clean).sort();
  await open(8, "ability");
  const offered = names();
  check("the slot's browser lists the Operative's four abilities alone", offered.join() === "Lead Infiltrator,Mark,Surprise Attack,Unarmed Stun", { offered });
  [...browser.element.querySelectorAll(".result-row")].find((r) => clean(r.querySelector(".rname")) === "Mark").querySelector('[data-action="add"]').click();
  await until(() => actor.items.getName("Mark") && slots(8).join() === "talent");
  await open(8, "talent");
  const badge = browser.element.querySelector('.group-head[data-group="Operative Abilities"] .badge')?.textContent;
  const other = browser.element.querySelector('.group-head[data-group="Agent Abilities"] .badge')?.textContent;
  await browser.close({ animate: false });
  check("Mark fills it; from the Operative's talent slot its abilities are marked Yours and the Agent's are not", actor.items.getName("Mark")?.flags.holocron.slot.kind === "ability" && badge === "Yours" && other === "Not an Operative tree", { slot: actor.items.getName("Mark")?.flags.holocron.slot, badge, other });
  await sheet.close({ animate: false });

  // Six Operative levels of thirteen: half is 3, and Unarmed Stun is +2 dice.
  await actor.createEmbeddedDocuments("Item", [await pack("talents", "Operative Abilities/Unarmed Stun"), await pack("talents", "Agent Abilities/Targeted Suspect"), await pack("talents", "Engineer Abilities/Field-Created Weapon")]);
  const s = actor.system;
  const value = (list, label) => (list ?? []).filter((m) => m.label === label).map((m) => m.value);
  const got = { mark: value(s.modifiers["damage.all"], "Mark"), stun: value(s.dice["damage.unarmed"], "Unarmed Stun"), agent: value(s.modifiers["attack.all"], "Targeted Suspect"), engineer: value(s.modifiers["attack.all"], "Field-Created Weapon"), levels: Object.fromEntries(Object.entries(s.levelIn).filter(([, n]) => n)) };
  check("at character level 13 with Operative 6: Mark is +3, Unarmed Stun 2 dice, and the Agent's and Engineer's count their own levels, 0", JSON.stringify(got) === '{"mark":[3],"stun":[2],"agent":[0],"engineer":[0],"levels":{"operative":6}}', got);
  await actor.update({ "system.progression": actor._source.system.progression.slice(0, 8) });
  check("with one Operative level Unarmed Stun has no dice yet and Mark is +0", !value(actor.system.dice["damage.unarmed"], "Unarmed Stun").length && value(actor.system.modifiers["damage.all"], "Mark").join() === "0", { dice: actor.system.dice["damage.unarmed"] ?? null });

  // Targeted Suspect and Field-Created Weapon count no level of theirs here. The attack's tooltip lists what a level gives.
  const fists = async () => {
    const tips = [...sheet.element.querySelectorAll('[data-tooltip-html*="Damage "], [data-tooltip-html*="Attack "]')].map((e) => e.dataset.tooltipHtml).filter((t) => t.includes("holocron-breakdown"));
    return { tips: tips.length, zero: tips.filter((t) => /class="situational"[^]*?>\+0</.test(t)).length, mark: tips.filter((t) => t.includes("Mark")).length };
  };
  await sheet.render({ force: true });
  sheet.changeTab("play", "primary");
  await until(() => sheet.element?.querySelector('[data-tooltip-html*="Damage "]'));
  const first = await fists();
  await actor.update({ "system.progression": [...actor._source.system.progression, { class: operative, hitPoints: 5 }] });
  await until(() => actor.system.levelIn.operative === 2 && sheet.element.querySelector('[data-tooltip-html*="Mark"]'));
  const second = await fists();
  await sheet.close({ animate: false });
  check("a conditional +0 is not in a tooltip: Mark appears there at Operative 2 and not at 1", first.tips > 0 && first.zero === 0 && first.mark === 0 && second.zero === 0 && second.mark > 0, { first, second });

  // "Your Class Level" with no class named: the levels in every class with the talent's tree (rulings.md, Classes).
  const [agent, hunter, adept] = [foundry.utils.randomID(), foundry.utils.randomID(), foundry.utils.randomID()];
  await actor.createEmbeddedDocuments("Item", [{ ...await pack("classes", "Agent"), _id: agent }, { ...await pack("classes", "Bounty Hunter"), _id: hunter }, { ...await pack("classes", "Force Adept"), _id: adept }], { keepId: true });
  await actor.update({ "system.progression": [soldier, ...Array(3).fill(agent), ...Array(4).fill(operative), ...Array(2).fill(hunter), ...Array(3).fill(adept)].map((id) => ({ class: id, hitPoints: 5 })) });
  const will = actor.system.defenses.will.total;
  await actor.createEmbeddedDocuments("Item", [await pack("talents", "Assassin/Sniping Assassin"), await pack("talents", "Telepath/Psychic Citadel"), await pack("talents", "Force Hunter/Strong-Willed")]);
  const counted = { level: actor.system.level, sniping: value(actor.system.modifiers["damage.ranged"], "Sniping Assassin"), citadel: value(actor.system.modifiers["defense.will"], "Psychic Citadel"), strong: value(actor.system.modifiers["defense.will"], "Strong-Willed"), will: actor.system.defenses.will.total - will };
  check("at level 13 with Agent 3 and Operative 4 Sniping Assassin is +3; Force Adept 3 gives Psychic Citadel +3 Will, and Strong-Willed's +2 for Bounty Hunter 2 is not in the total", JSON.stringify(counted) === '{"level":13,"sniping":[3],"citadel":[3],"strong":[2],"will":3}', counted);

  const trees = (await game.packs.get("holocron.classes").getIndex({ fields: ["system.talentTrees"] })).filter((e) => e.system.talentTrees.some((t) => t.endsWith(" Abilities"))).map((e) => `${e.name}: ${e.system.talentTrees.filter((t) => t.endsWith(" Abilities")).join()}`).sort();
  check("the Agent, Engineer and Operative in the compendium grant their own abilities, and no other class does", trees.join("; ") === "Agent: Agent Abilities; Engineer: Engineer Abilities; Operative: Operative Abilities", { trees });
} catch (error) {
  check("the run finished", false, String(error.stack ?? error));
} finally {
  Hooks.off("renderCompendiumBrowser", watch);
}
return JSON.stringify({ world: game.world.id, build: CONFIG.HOLOCRON.buildId, results });
})()
