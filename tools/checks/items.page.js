/* global MouseEvent, game, foundry, ui, document, Actor, Item, Event, CONFIG, MessageChannel, fromUuid, getComputedStyle, HTMLInputElement, __PACK_DOCS__ */
// The weapon sheet (mockup 4), opened by a weapon's name and driven through its own controls.
// pack-docs: weapons/lightsaber, weapons/shotosaber, weapons/vibroblade, weapons/crystal-macuahuitl, weapons/blaster-pistol, talents/lightsaber-forms--ataru, equipment/comlink
//
//   Item Probe: Jedi 3, STR 14 (+2), DEX 18 (+4), CHA 16 (+3), INT 12 (+1). BAB 3, half level 1.
//   Lightsaber, one hand: DEX, the higher. Attack 3 + 4 = +7, damage 3d8 + 4 + 1.
//   Two hands: STR only, twice. Attack 3 + 2 = +5, damage 3d8 + 4 (STR x2) + 1.
//   Two hands with Ataru: DEX, twice. Attack +7, damage 3d8 + 8 (DEX x2) + 1. The Vibroblade stays STR.
//   Charisma for the attack: +6; damage 3d8 + 3 + 1 while it follows, 3d8 + 1 + 1 with Intelligence.
//   Crystal Macuahuitl: 2d8 in one hand, 2d10 in two.

(async () => {
/** Shift+click, which rolls a character's attack or damage without its popup (roll-popup.page.js has the popup). */
const rollNow = (el) => el?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true }));
if (game.world.id !== "holocron-testing" || game.system.id !== "holocron") {
  return JSON.stringify({ refused: `world ${game.world.id}, system ${game.system.id}` });
}
const DOCS = __PACK_DOCS__;
const results = [];
// The detail is copied now: it can hold live document data that later steps change.
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail: JSON.parse(JSON.stringify(detail ?? null)) });
// Core's own source; a patch another run left behind must not become the thing to put back.
const realUniform = foundry.dice.MersenneTwister.random;
if (CONFIG.Dice.randomUniform !== realUniform) return JSON.stringify({ refused: "CONFIG.Dice.randomUniform is not core's; reload the client" });

const old = game.actors.filter((a) => a.getFlag("holocron", "itemFixture")).map((a) => a.id);
if (old.length) await Actor.deleteDocuments(old);
check("previous fixtures deleted", old.every((id) => !game.actors.get(id)), { deleted: old.length });

const withoutKey = (doc) => Object.fromEntries(Object.entries(doc).filter(([key]) => key !== "_key"));
const embed = (path) => ({ ...withoutKey(DOCS[path]), effects: DOCS[path].effects.map(withoutKey) });
const jedi = foundry.utils.randomID();
const actor = await Actor.create({
  name: "Item Probe", type: "character", flags: { holocron: { itemFixture: true } },
  system: { abilities: { str: { base: 14 }, dex: { base: 18 }, int: { base: 12 }, cha: { base: 16 } }, progression: [{ class: jedi }, { class: jedi }, { class: jedi }] },
  items: [{ _id: jedi, name: "Jedi", type: "class", system: { heroic: true, hitDie: 10, hpFirstLevel: 30, weaponProficiencies: ["advancedMelee", "lightsabers", "pistols", "simple"] } },
    ...Object.keys(DOCS).filter((path) => !path.startsWith("talents/")).map(embed)],
});
const item = (name) => actor.items.getName(name);

// One yield to the page's event loop; a MessageChannel, not setTimeout, which a hidden tab throttles.
const tick = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => resolve(); c.port2.postMessage(0); });
/** Waits, at most three seconds, for a condition; the check after it reports what is shown either way. */
const until = async (test) => {
  for (const end = Date.now() + 3000; Date.now() < end; await tick()) if (test()) return true;
  return false;
};
const squash = (el) => el?.textContent.trim().replace(/\s+/g, " ") ?? null;
/** Every notification shown while `act` runs. */
const warned = async (act) => {
  const texts = [];
  const real = ui.notifications.warn;
  ui.notifications.warn = (text) => { texts.push(text); };
  try { await act(); } finally { ui.notifications.warn = real; }
  return texts;
};

await actor.sheet.render({ force: true });
const playRow = (name) => [...actor.sheet.element.querySelectorAll('[data-tab="play"] .list-row')].find((r) => squash(r.querySelector(".nm")) === name);
const play = (name) => ({ attack: squash(playRow(name)?.querySelectorAll(".meta b")[0]), damage: squash(playRow(name)?.querySelectorAll(".meta b")[1]), type: squash(playRow(name)?.querySelector(".tag")) });
/** Opens a weapon by its name on the Play tab. */
const open = async (name) => {
  playRow(name).querySelector('button.nm[data-action="openItem"]').click();
  await until(() => item(name).sheet.rendered && item(name).sheet.element?.querySelector(".hc-item-body"));
  return item(name).sheet;
};
const cards = (sheet) => {
  const [attack, damage] = [...sheet.element?.querySelectorAll(".roll-card") ?? []];
  return { attack: squash(attack?.querySelector(".total")), attackTerms: squash(attack?.querySelector(".terms")), attackOf: squash(attack?.querySelector(".hint")), damage: squash(damage?.querySelector(".total")), damageTerms: squash(damage?.querySelector(".terms")), damageOf: squash(damage?.querySelector(".hint")) };
};
const press = (sheet, selector) => sheet.element.querySelector(selector).click();
/** Sets a control the way a person does: the value, then its change event. */
const enter = (sheet, selector, value) => {
  const input = sheet.element.querySelector(selector);
  if (input.type === "checkbox") input.checked = value; else input.value = value;
  input.dispatchEvent(new Event("change", { bubbles: true }));
};
/** Swaps a control for a copy that belongs to another window's document, as in a detached window. */
const foreign = (input) => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const copy = frame.contentDocument.importNode(input, true);
  input.replaceWith(copy);
  frame.remove();
  return copy;
};
const ATTACK_ABILITY = '[data-field="system.attackAbility"]';
const DAMAGE_ABILITY = '[data-field="system.damageAbility"]';
const chosen = (sheet, selector) => sheet.element.querySelector(selector).selectedOptions[0]?.textContent;

const saber = item("Lightsaber");
const sheet = await open("Lightsaber");
const one = cards(sheet);
check("the weapon's name opens its sheet: one hand takes DEX, the higher, once, and each term shows its value first",
  sheet.constructor.name === "WeaponSheet" && one.attack === "+7" && one.attackTerms === "+3 (Base attack bonus), +4 (DEX)" && one.damage === "3d8 + 5"
  && one.damageTerms === "+4 (DEX), +1 (Half heroic level)" && one.damageOf === "Damage, Energy" && chosen(sheet, ATTACK_ABILITY)?.startsWith("Automatic: Dexterity"), one);

press(sheet, '[data-action="setGrip"][data-value="two"]');
await until(() => cards(sheet).attack === "+5");
const two = cards(sheet);
const barred = sheet.element.querySelector(`${ATTACK_ABILITY} option[value="dex"]`);
check("two hands: STR twice, shown as +4 (STR x2 (2)); DEX is greyed out with the reason, and the character sheet agrees",
  two.attack === "+5" && two.damageTerms === "+4 (STR x2 (2)), +1 (Half heroic level)" && two.damage === "3d8 + 5" && barred?.disabled
  && squash(sheet.element).includes("Two-handed weapons cannot use Dexterity") && await until(() => play("Lightsaber").attack === "+5") && play("Lightsaber").damage === "3d8 + 4 + 1",
  { two, play: play("Lightsaber") });

const [ataru] = await actor.createEmbeddedDocuments("Item", [embed("talents/lightsaber-forms--ataru")]);
await until(() => cards(sheet).attack === "+7");
const withAtaru = cards(sheet);
check("Ataru, from the compendium: a Lightsaber in two hands takes DEX, twice, +8 (DEX x2 (4)), and DEX can be picked",
  withAtaru.attack === "+7" && withAtaru.damage === "3d8 + 9" && withAtaru.damageTerms === "+8 (DEX x2 (4)), +1 (Half heroic level)"
  && !sheet.element.querySelector(`${ATTACK_ABILITY} option[value="dex"]`).disabled, withAtaru);
const blade = await open("Vibroblade");
press(blade, '[data-action="setGrip"][data-value="two"]');
await until(() => cards(blade).attack === "+5");
check("Ataru does nothing for a Vibroblade in two hands", cards(blade).attack === "+5" && cards(blade).damageTerms.startsWith("+4 (STR x2 (2))"), cards(blade));
await blade.close();
await ataru.delete();
await until(() => cards(sheet).attack === "+5");
check("without Ataru again, the open sheet goes back to STR", cards(sheet).attack === "+5" && cards(sheet).damageTerms.startsWith("+4 (STR x2 (2))"), cards(sheet));
press(sheet, '[data-action="setGrip"][data-value="one"]');
await until(() => cards(sheet).attack === "+7");

enter(sheet, ATTACK_ABILITY, "cha");
await until(() => cards(sheet).attack === "+6");
const cha = cards(sheet);
enter(sheet, DAMAGE_ABILITY, "int");
await until(() => cards(sheet).damage === "3d8 + 2");
const int = cards(sheet);
check("Charisma for the attack carries the damage with it; Intelligence for the damage leaves the attack; Constitution is not offered",
  cha.attack === "+6" && cha.damageTerms.startsWith("+3 (CHA)") && int.attack === "+6" && int.damage === "3d8 + 2" && int.damageTerms.startsWith("+1 (INT)")
  && !sheet.element.querySelector(`${ATTACK_ABILITY} option[value="con"]`), { cha, int });
enter(sheet, DAMAGE_ABILITY, "");
await until(() => saber.system.damageAbility === "");

// "This effect only works on weapons wielded single handed": two sabers, one in each hand, both count.
const fencing = await (async () => { const p = game.packs.get("holocron.talents"); return (await p.getDocument(p.index.getName("Noble Fencing Style")._id)).toObject(); })();
const [style, second] = [(await actor.createEmbeddedDocuments("Item", [fencing]))[0], (await actor.createEmbeddedDocuments("Item", [{ ...embed("weapons/lightsaber"), name: "Second Saber" }]))[0]];
const were = saber.system.carry;
await actor.updateEmbeddedDocuments("Item", [{ _id: saber.id, "system.carry": "hands" }, { _id: second.id, "system.carry": "hands" }]);
await until(() => playRow("Second Saber"));
const other = await open("Second Saber");
enter(other, ATTACK_ABILITY, "cha");
await until(() => cards(other).attack === "+6" && cards(sheet).attack === "+6");
const pair = [cards(sheet), cards(other)];
await other.close();
await second.delete();
press(sheet, '[data-action="setGrip"][data-value="two"]');
await until(() => cards(sheet).attack === "+5");
const twoHanded = { ...cards(sheet), barred: sheet.element.querySelector(`${ATTACK_ABILITY} option[value="cha"]`).disabled, hint: squash(sheet.element).includes("Noble Fencing Style is for a weapon in one hand"), kept: saber.system.attackAbility };
press(sheet, '[data-action="setGrip"][data-value="one"]');
await until(() => cards(sheet).attack === "+6");
const inOne = cards(sheet);
check("Noble Fencing Style: Charisma for attack and damage with a saber in each hand, not with one saber in two hands, and again back in one",
  pair.every((p) => p.attack === "+6" && p.damageTerms.startsWith("+3 (CHA)")) && twoHanded.attack === "+5" && twoHanded.damageTerms.startsWith("+4 (STR x2 (2))") && twoHanded.barred && twoHanded.hint && twoHanded.kept === "cha" && inOne.attack === "+6",
  { pair, twoHanded, inOne });
await style.delete();
await saber.update({ "system.carry": were });
enter(sheet, ATTACK_ABILITY, "");
await until(() => cards(sheet).attack === "+7");
await actor.update({ "system.abilities.str.base": 20 });
await until(() => cards(sheet).attack === "+8");
check("automatic follows the character: STR raised to 20 makes it STR on the open sheet", cards(sheet).attackTerms === "+3 (Base attack bonus), +5 (STR)" && chosen(sheet, ATTACK_ABILITY).startsWith("Automatic: Strength"), cards(sheet));
await actor.update({ "system.abilities.str.base": 14 });
await until(() => cards(sheet).attack === "+7");

// Damage type: a variant the weapon does not list, then back by the Play tab's tag.
enter(sheet, '[data-field="system.damageType"]', "Ion");
await until(() => play("Lightsaber").type === "Ion");
const ion = { of: cards(sheet).damageOf, play: play("Lightsaber").type, groups: [...sheet.element.querySelectorAll('[data-field="system.damageType"] optgroup')].map((g) => `${g.label}: ${[...g.children].map((o) => o.value).join(" ")}`) };
playRow("Lightsaber").querySelector('[data-action="cycleDamageType"]')?.click();
await until(() => play("Lightsaber").type === "Energy");
check("a damage type the weapon does not list, Ion, shows on both sheets; the Play tab's tag returns it to Energy",
  ion.of === "Damage, Ion" && ion.play === "Ion" && ion.groups.join("; ") === "This weapon: Energy; Variants: Ion Stun; Other: Burn Physical Sonic" && play("Lightsaber").type === "Energy", ion);

// Rolls, with the dice forced: d20 on 10, then 3d8 on 8 each.
const newest = () => game.messages.contents.at(-1);
let opportunity;
try {
  enter(sheet, '[data-field="system.damageType"]', "Ion");
  await until(() => saber.system.damageType === "Ion");
  const forced = [];
  CONFIG.Dice.randomUniform = () => (forced.length ? forced.shift() : realUniform());
  forced.push(0.52);
  let last = newest()?.id;
  rollNow(sheet.element.querySelector('[data-action="attack"]'));
  await until(() => newest()?.id !== last && newest()?.getFlag("holocron", "attack"));
  const attack = newest().getFlag("holocron", "attack");
  last = newest().id;
  forced.push(0.001, 0.001, 0.001);
  rollNow(sheet.element.querySelector('[data-action="damage"]'));
  await until(() => newest()?.id !== last && newest()?.getFlag("holocron", "damage"));
  const damage = newest().getFlag("holocron", "damage");
  check("its buttons roll: d20 + 7 on an attack card, and 3d8 + 5 Ion on a damage card", attack?.bonus === 7 && attack.total === attack.natural + 7 && damage?.type === "Ion" && damage.total === newest().rolls[0].dice[0].total + 5
    && newest().rolls[0].dice[0].number === 3 && newest().rolls[0].dice[0].faces === 8, { attack: [attack?.bonus, attack?.natural, attack?.total], damage: [damage?.type, damage?.total, newest().rolls[0].formula] });
  const count = game.messages.size;
  actor.sheet.element.querySelector('[data-action="toggleOpportunity"]').click();
  await until(() => cards(sheet).attackOf === "Attack, Attack of Opportunity");
  opportunity = { shown: cards(sheet).attackOf, before: actor.sheet.element.querySelector('[data-action="toggleOpportunity"]').getAttribute("aria-pressed") };
  rollNow(sheet.element.querySelector('[data-action="attack"]'));
  await until(() => game.messages.size > count);
  await until(() => cards(sheet).attackOf === "Attack" && actor.sheet.element.querySelector('[data-action="toggleOpportunity"]').getAttribute("aria-pressed") === "false");
  Object.assign(opportunity, { flag: newest().getFlag("holocron", "attack")?.opportunity, after: actor.sheet.element.querySelector('[data-action="toggleOpportunity"]').getAttribute("aria-pressed"), shownAfter: cards(sheet).attackOf });
} finally {
  CONFIG.Dice.randomUniform = realUniform;
}
check("the character sheet's Attack of Opportunity switch counts for this sheet's Attack, which clears it on both",
  opportunity?.before === "true" && opportunity.flag === true && opportunity.after === "false" && opportunity.shownAfter === "Attack", opportunity);

// Blade colour, and the character's own. The pictures follow it: the file each place shows, once loaded.
const file = (img) => (img?.complete && img.naturalWidth === 256 ? img.getAttribute("src").split("/").at(-1) : `not loaded: ${img?.getAttribute("src")}`);
const pictures = (name) => ({
  play: file(playRow(name).querySelector(".item-img")),
  inventory: file(actor.sheet.element.querySelector(`[data-list="weapons"] [data-item-id="${item(name).id}"] .item-img`)),
});
const shows = async (name, wanted) => {
  await until(() => Object.values(pictures(name)).every((f) => f === wanted));
  return pictures(name);
};
const all = (shown, wanted) => Object.values(shown).every((f) => f === wanted);
const stock = { ...await shows("Lightsaber", "lightsaber-blue.webp"), shoto: (await shows("Shotosaber", "shotosaber-green.webp")).play };
press(sheet, '[data-action="setValue"][data-value="#ff3b30"]');
await until(() => saber.system.fx.color);
await until(() => sheet.element.querySelector('.swatch[aria-pressed="true"]'));
const red = { stored: String(saber.system.fx.color), shown: sheet.element.querySelector(".blade").style.getPropertyValue("--blade") };
const redPictures = { ...await shows("Lightsaber", "lightsaber-red.webp"), window: (await until(() => file(sheet.element.querySelector(".hc-item-band img")) === "lightsaber-red.webp"), file(sheet.element.querySelector(".hc-item-band img"))) };
const redShoto = pictures("Shotosaber").play;
press(sheet, "button.same");
await until(() => saber.system.fx.color === null);
await actor.update({ "system.fx.saberColor": "#35d04f" });
await until(() => sheet.element.querySelector(".blade").style.getPropertyValue("--blade") === "#35d04f");
check("a blade colour of its own is stored, and The character's goes back to following the character", red.stored === "#ff3b30" && red.shown === "#ff3b30" && saber.system.fx.color === null
  && sheet.element.querySelector(".blade").style.getPropertyValue("--blade") === "#35d04f" && sheet.element.querySelector("button.same").getAttribute("aria-pressed") === "true", red);

const green = { saber: await shows("Lightsaber", "lightsaber-green.webp"), shoto: await shows("Shotosaber", "shotosaber-green.webp"), stored: saber._source.img, vibroblade: pictures("Vibroblade").play };
await actor.update({ "system.fx.saberColor": "#cc33ff" });
const custom = await shows("Lightsaber", "lightsaber-purple.webp");
await item("Shotosaber").update({ img: "icons/svg/sword.svg" });
await until(() => playRow("Shotosaber").querySelector(".item-img").getAttribute("src") === "icons/svg/sword.svg");
const picked = playRow("Shotosaber").querySelector(".item-img").getAttribute("src");
await actor.update({ "system.fx.saberColor": null });
const back = await shows("Lightsaber", "lightsaber-blue.webp");
await actor.update({ "system.fx.saberColor": "#35d04f" });
check("a lightsaber's picture has its own colour, else the character's, else the one it came with; a picture the player picked, and other weapons', stay",
  all({ play: stock.play, inventory: stock.inventory }, "lightsaber-blue.webp") && stock.shoto === "shotosaber-green.webp"
    && all(redPictures, "lightsaber-red.webp") && redShoto === "shotosaber-green.webp"
    && all(green.saber, "lightsaber-green.webp") && all(green.shoto, "shotosaber-green.webp") && green.stored.endsWith("/lightsaber-blue.webp") && green.vibroblade === "vibroblade.webp"
    && all(custom, "lightsaber-purple.webp") && picked === "icons/svg/sword.svg" && all(back, "lightsaber-blue.webp"),
  { stock, redPictures, redShoto, green, custom, picked, back });

// Hands: what else is held stops a second hand, and a third thing.
press(sheet, '[data-action="setCarry"][data-value="hands"]');
await until(() => saber.system.carry === "hands");
await item("Shotosaber").update({ "system.carry": "hands" });
const noGrip = await warned(async () => { press(sheet, '[data-action="setGrip"][data-value="two"]'); await tick(); await tick(); });
const pistol = await open("Blaster Pistol");
const noCarry = await warned(async () => { press(pistol, '[data-action="setCarry"][data-value="hands"]'); await tick(); await tick(); });
const refused = { grip: saber.system.grip, pistol: item("Blaster Pistol").system.carry, noGrip, noCarry };
await item("Shotosaber").update({ "system.carry": "stowed" });
press(sheet, '[data-action="setGrip"][data-value="two"]');
await until(() => saber.system.grip === "two");
const full = await warned(async () => { press(pistol, '[data-action="setCarry"][data-value="hands"]'); await tick(); await tick(); });
check("with a Shotosaber in the other hand, two hands are refused, and so is a third weapon, each naming what is held; with it stowed the Lightsaber takes both hands",
  refused.grip === "one" && refused.pistol === "carried" && noGrip[0]?.includes("needs both hands") && noGrip[0].includes("Shotosaber") && noCarry[0]?.includes("needs a free hand") && noCarry[0].includes("Lightsaber and Shotosaber")
  && saber.system.grip === "two" && full[0]?.includes("holding Lightsaber") && item("Blaster Pistol").system.carry === "carried", { ...refused, full });
await pistol.close();

// Dice that change with the hands.
const club = await open("Crystal Macuahuitl");
const clubOne = cards(club);
press(club, '[data-action="setGrip"][data-value="two"]');
await until(() => cards(club).damage.startsWith("2d10"));
check("the Crystal Macuahuitl rolls 2d8 in one hand and 2d10 in two", clubOne.damage === "2d8 + 5" && cards(club).damage === "2d10 + 5", { one: clubOne.damage, two: cards(club).damage });

// The edit view, on the Macuahuitl.
const weapon = item("Crystal Macuahuitl");
press(club, '[data-action="toggleMode"]');
await until(() => club.element.querySelector('[data-field="system.damage"]'));
const badDice = await warned(async () => { enter(club, '[data-field="system.damage"]', "lots"); await until(() => club.element.querySelector('[data-field="system.damage"]').value === "2d8"); });
const kept = { stored: weapon.system.damage, shown: club.element.querySelector('[data-field="system.damage"]').value };
enter(club, '[data-field="system.damage"]', "4d8");
await until(() => weapon.system.damage === "4d8");
press(club, '[data-action="setValue"][data-field="system.hands"][data-value="two"]');
await until(() => weapon.system.hands === "two");
enter(club, '[data-damage-type="Sonic"]', true);
await until(() => weapon.system.damageTypes.includes("Sonic"));
enter(club, '[data-field="system.thrown"]', true);
await until(() => weapon.system.thrown);
const strangers = ['[data-field="system.area"]', '[data-damage-type="Burn"]'].map((selector) => foreign(club.element.querySelector(selector)) instanceof HTMLInputElement);
enter(club, '[data-field="system.area"]', true);
await until(() => weapon.system.area);
enter(club, '[data-field="system.double"]', true);
await until(() => weapon.system.double);
foreign(club.element.querySelector('[data-damage-type="Burn"]'));
enter(club, '[data-damage-type="Burn"]', true);
await until(() => weapon.system.damageTypes.includes("Burn"));
check("Double weapon, ticked, saves and shows in the window's tags", weapon.system.double === true && club.element.textContent.includes("Double weapon"), { double: weapon.system.double });
check("checkboxes that belong to another window, as in a detached sheet, save: Area and Burn", !strangers.includes(true) && weapon.system.area === true && weapon.system.damageTypes.includes("Burn"), { strangers, area: weapon.system.area, types: weapon.system.damageTypes });
enter(club, '[data-damage-type="Burn"]', false);
await until(() => !weapon.system.damageTypes.includes("Burn"));
enter(club, '[data-field="system.group"]', "advancedMelee");
await until(() => weapon.system.group === "advancedMelee");
enter(club, 'input[name="name"]', "Club Probe");
await until(() => weapon.name === "Club Probe");
const edited = { ...weapon.toObject().system, description: undefined, name: weapon.name };
press(club, '[data-action="toggleMode"]');
await until(() => club.element.querySelector(".roll-card"));
check("edit view: damage that is not dice is put back with a warning; damage, hands, types, thrown, group and name are saved, and the two-handed weapon rolls its own 4d8",
  badDice[0]?.includes("lots") && kept.stored === "2d8" && kept.shown === "2d8" && edited.damage === "4d8" && edited.hands === "two" && edited.damageTypes.join() === "Physical,Sonic" && edited.thrown && edited.group === "advancedMelee"
  && edited.name === "Club Probe" && cards(club).damage === "4d8 + 5" && squash(club.element.querySelector("h2.item-name")) === "Club Probe", { badDice, kept, edited, shown: cards(club).damage });
await club.close();

// The body is the scroller, and holds more than a short window shows.
sheet.setPosition({ height: 320 });
const body = sheet.element.querySelector(".hc-item-body");
body.scrollTop = 60;
check("a short window scrolls its body", getComputedStyle(body).overflowY === "auto" && body.scrollHeight > body.clientHeight + 60 && body.scrollTop === 60, { scroll: body.scrollHeight, client: body.clientHeight, top: body.scrollTop });
await sheet.close();

// From the browser: a locked compendium's weapon is read-only, and its button still gives a copy.
const inventory = actor.sheet.element;
inventory.querySelector('[data-tab="inventory"] [data-action="browse"][data-target="weapons"]').click();
const browser = () => foundry.applications.instances.get("holocron-browser")?.element;
await until(() => browser()?.querySelector(".rname[data-sheet]"));
const uuid = [...browser().querySelectorAll(".rname")].find((b) => squash(b) === "Vibroaxe").dataset.uuid;
browser().querySelector(`.rname[data-uuid="${uuid}"]`).click();
// The window first: reading a document no one has loaded while the click loads it makes a second object, with no window.
await until(() => document.querySelector(".hc-item-body")?.closest(".application")?.querySelector('[data-action="give"]'));
const axe = await fromUuid(uuid);
const packed = { text: squash(axe.sheet.element.querySelector(".hc-item-body")), lock: Boolean(axe.sheet.element.querySelector(".lock")), give: squash(axe.sheet.element.querySelector('[data-action="give"]')), off: axe.sheet.element.querySelector('[data-action="give"]')?.disabled };
press(axe.sheet, '[data-action="give"]');
await until(() => item("Vibroaxe"));
check("a weapon's name in the browser opens its compendium sheet: what it is, no padlock, and Add to Item Probe adds it",
  packed.text.includes("Damage3d10 Physical") && packed.text.includes("HandsTwo") && !packed.lock && packed.give === "Add to Item Probe" && packed.off === false && item("Vibroaxe")?.system.hands === "two", { ...packed, added: item("Vibroaxe")?.name });
await axe.sheet.close();
await foundry.applications.instances.get("holocron-browser")?.close();

// Someone who may only look: core turns off every control on a sheet it says cannot be edited. This
// client is the GM's, so the two sheets are told so.
const locked = { get: () => false, configurable: true };
Object.defineProperty(actor.sheet, "isEditable", locked);
Object.defineProperty(saber.sheet, "isEditable", locked);
await actor.sheet.render();
const seen = { rollOff: playRow("Lightsaber").querySelector('[data-action="attack"]').disabled, nameOff: playRow("Lightsaber").querySelector("button.nm").disabled };
await open("Lightsaber");
seen.attack = cards(sheet).attack;
seen.live = [...sheet.element?.querySelectorAll(".hc-item-body button, .hc-item-body select, .hc-item-body input") ?? []].filter((c) => !c.disabled).length;
seen.lock = Boolean(sheet.element?.querySelector(".lock"));
await sheet.close();
delete actor.sheet.isEditable;
delete saber.sheet.isEditable;
await actor.sheet.render();
check("someone who may only look can open a weapon from the character sheet: its numbers show, and every control on it is off",
  seen.rollOff && !seen.nameOff && seen.attack === "+5" && seen.live === 0 && !seen.lock, seen);

// Data from v0.0.1, which had a two-handed switch.
const before = (twoHanded) => new Item.implementation({ name: "Old", type: "weapon", system: { category: "melee", damage: "3d8", twoHanded } }).system.hands;
check("a v0.0.1 weapon's two-handed switch becomes its hands", before(true) === "two" && before(false) === "one", { on: before(true), off: before(false) });
await actor.sheet.close();

return JSON.stringify({ world: game.world.id, build: globalThis.CONFIG?.HOLOCRON?.buildId, results });
})();
