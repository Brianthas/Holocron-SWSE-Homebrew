import { accentOf, applyAccent } from "../appearance.ts";
import { ABILITIES, ABILITY_LABELS, type AbilityKey } from "../config/abilities.ts";
import { actionTag } from "../config/actions.ts";
import { SIZES, type SizeKey } from "../config/sizes.ts";
import { SKILLS, SKILL_KEYS, type SkillKey } from "../config/skills.ts";
import type { CharacterModel, WeaponData } from "../data/actor/character.ts";
import { attackKey, type NpcModel } from "../data/actor/npc.ts";
import { damageRowsFor, damageTypeOf, rollAttack } from "../dice/attack.ts";
import { checkDialog, rollCheck, useSecondWind } from "../dice/check.ts";
import { dyingContext, rollDying, setDying } from "../dice/dying.ts";
import { clickFlanking, flankingSwitch, flankingTerms, flankingUsed } from "../dice/flanking.ts";
import { rollPower } from "../dice/force.ts";
import { useAbility } from "../dice/item-card.ts";
import { clickOpportunity, opportunitySwitch } from "../dice/opportunity.ts";
import { sabersMissing } from "../dice/strike.ts";
import { unarmedName, weaponOf } from "../dice/unarmed.ts";
import { pickFullAttack, toggleFullAttack } from "../effects/full-attack.ts";
import { isHpState } from "../effects/hp-state.ts";
import { useKinetic } from "../kinetic/power.ts";
import { longRest } from "../rest.ts";
import { DEFENSES, DEFENSE_LABELS } from "../rules/defenses.ts";
import { KINETIC_COMBAT } from "../rules/kinetic-combat.ts";
import type { Breakdown } from "../rules/modifiers.ts";
import { pointBuySpent } from "../rules/build.ts";
import { damageEntry, maxLevel, NATURAL_WEAPONS, NPC_KINDS, npcPointBuy, numberEntry, stepClass, type NpcKind } from "../rules/npc.ts";
import { UNARMED_ID } from "../rules/unarmed.ts";
import { cannotWind } from "../rules/conditions.ts";
import { addItem, grantStartingFeat } from "./add-item.ts";
import { armorInfo } from "./armor-info.ts";
import { attackButton, damageButton, redrawAttacks } from "./attack-buttons.ts";
import { breakdownHtml, signed } from "./breakdown.ts";
import { choiceListOf, nameWithChoice } from "./choice.ts";
import { equipmentInfo } from "./equipment-info.ts";
import { capital, featInfo } from "./feat-info.ts";
import { fullAttackContext } from "./full-attack-row.ts";
import { inTurn } from "./in-turn.ts";
import { HolocronItemSheet, ITEM_TEMPLATES } from "./item-sheet.ts";
import { powerInfo, type PowerFields } from "./power-info.ts";
import { recordInfo } from "./record-info.ts";
import { wear, worn } from "./wear.ts";

/**
 * The NPC sheet: one for beasts, nonheroic people, droids and bosses with class levels. Play has
 * everything a turn needs, and Talents & Feats the whole of both lists. There is no edit mode. Every
 * number is a box: typing in it stands over the worked-out number (data/actor/npc.ts) until it is put back.
 */

const { HandlebarsApplicationMixin } = foundry.applications.api;
const TEMPLATES = "systems/holocron/templates/npc";
const CLASS_PACK = "holocron.classes";
const ALWAYS_SHOWN: SkillKey[] = ["initiative", "perception", "stealth"];
const UNDO_MS = 6000;

type Item_ = Item.Implementation;
interface Copies { copies: number; ready: number }
const copiesOf = (item: Item_) => item.system as unknown as Copies;
const naturalOf = (item: Item_) => item.system as unknown as { natural: string; count: number };
const byName = (a: { name: string | null }, b: { name: string | null }) => (a.name ?? "").localeCompare(b.name ?? "");
/** "3d8 + 15", from the dice and what is added to them. */
const damageText = (d: { dice: string; flat: Breakdown }) => (d.flat.total ? `${d.dice} ${d.flat.total < 0 ? "-" : "+"} ${Math.abs(d.flat.total)}` : d.dice);

export class NpcSheet extends HandlebarsApplicationMixin(foundry.applications.sheets.ActorSheetV2) {
  static override DEFAULT_OPTIONS = {
    classes: ["holocron", "hc-npc"],
    position: { width: 760, height: 780 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      level: NpcSheet.#level, classStep: NpcSheet.#classStep, back: NpcSheet.#back, backAll: NpcSheet.#backAll, trained: NpcSheet.#trained, allSkills: NpcSheet.#allSkills,
      rollSkill: NpcSheet.#rollSkill, attack: NpcSheet.#attack, damage: NpcSheet.#damage, everything: NpcSheet.#everything, addAttack: NpcSheet.#addAttack, count: NpcSheet.#count,
      damageType: NpcSheet.#damageType, opportunity: NpcSheet.#opportunity, flanking: NpcSheet.#flanking, toggleFullAttack: NpcSheet.#fullAttack,
      powerPip: NpcSheet.#powerPip, power: NpcSheet.#power, moreCopies: NpcSheet.#moreCopies, fewerCopies: NpcSheet.#fewerCopies,
      secondWind: NpcSheet.#secondWind, rollDying: NpcSheet.#rollDying, treatDying: NpcSheet.#treatDying, setDying: NpcSheet.#setDying, rest: NpcSheet.#rest, addTrait: NpcSheet.#addTrait, useItem: NpcSheet.#useItem, openItem: NpcSheet.#openItem, expand: NpcSheet.#expand,
      remove: NpcSheet.#remove, inUse: NpcSheet.#inUse, drAll: NpcSheet.#drAll, endEffect: NpcSheet.#endEffect, undo: NpcSheet.#undo,
    },
  };

  static override PARTS = {
    band: { template: `${TEMPLATES}/band.hbs` },
    tabs: { template: `${TEMPLATES}/tabs.hbs` },
    play: { template: `${TEMPLATES}/play.hbs`, templates: [`${TEMPLATES}/row.hbs`, "systems/holocron/templates/sheet/dying.hbs", `${ITEM_TEMPLATES}/feat-info.hbs`, `${ITEM_TEMPLATES}/power-info.hbs`, `${ITEM_TEMPLATES}/gear-info.hbs`], scrollable: [""] },
    talents: { template: `${TEMPLATES}/talents.hbs`, templates: [`${TEMPLATES}/row.hbs`, `${ITEM_TEMPLATES}/feat-info.hbs`], scrollable: [""] },
  };

  static override TABS = { primary: { tabs: [{ id: "play" }, { id: "talents" }], initial: "play", labelPrefix: "HOLOCRON.Sheet.Tab" } };

  /** Rows shown open, by item id. */
  #expanded = new Set<string>();
  #allSkillsShown = false;
  /** The last removal or addition, which its notice at the foot of the window can undo. */
  #notice: { element: HTMLElement; undo: (() => Promise<unknown>) | null; timer: ReturnType<typeof setTimeout> } | null = null;

  get #actor(): Actor.Implementation {
    return this.actor as Actor.Implementation;
  }

  get #npc(): NpcModel {
    return this.actor.system as unknown as NpcModel;
  }

  /** A token's own sheet says so: what is changed on it stays on that token. */
  override get title(): string {
    return this.token ? `${this.token.name}: this token only` : `NPC: ${this.actor.name}`;
  }

  redrawAttacks(): void {
    void this.render({ parts: ["play"] });
  }

  override async _prepareContext(options: foundry.applications.sheets.ActorSheetV2.RenderOptions) {
    const context = await super._prepareContext(options);
    const actor = this.#actor, s = this.#npc, { npc } = s;
    const items = (actor.items.contents as Item_[]).toSorted(byName);
    const rows = await Promise.all(items.filter((i) => !["weapon", "class", "forcePower", "species"].includes(i.type)).map((i) => this.#row(i)));
    const of = (type: string) => rows.filter((r) => r.type === type);
    const max = s.hpMax.total, owner = s.owner, given = s.companionLevel;
    const spent = pointBuySpent(ABILITIES.map((a) => s.abilities[a].base)), budget = npcPointBuy(npc.kind, Boolean(owner));
    return Object.assign(context, {
      img: actor.img, name: actor.name, cl: npc.cl, speed: npc.speed, editable: this.isEditable,
      level: s.level, canLower: s.level > 1, canRaise: s.level < maxLevel(npc.kind),
      given: owner && given !== null && given !== s.level ? { level: given, tooltip: `${owner.name} is level ${(owner.system as CharacterModel).progression.length}: a companion like this is level ${given}` } : null,
      classes: s.hasClassLevels ? await this.#classes() : null,
      sizes: SIZES.map((value) => ({ value, label: capital(value), selected: value === npc.size })),
      kinds: Object.entries(NPC_KINDS).map(([value, label]) => ({ value, label, selected: value === npc.kind })),
      bab: signed(s.bab),
      count: of("talent").length + of("feat").length,
      problems: s.problems,
      typedCount: s.putBack.count, oneTyped: s.putBack.count === 1,
      hp: {
        max: this.#box("hp", "Maximum hit points", s.hpMax), value: s.hp.value, temp: s.hp.temp, state: s.hpState, stateLabel: capital(s.hpState),
        percent: max > 0 ? Math.max(0, Math.min(100, Math.round((s.hp.value / max) * 100))) : 0,
      },
      defenses: [
        ...DEFENSES.map((d) => this.#box(d, DEFENSE_LABELS[d], s.defenses[d])),
        this.#box("dt", "DT+5", s.maneuver),
        { ...this.#box("dr", "DR", null), typed: s.isTyped("dr"), bypass: s.damageReduction.dr ? { all: !s.damageReduction.bypass, own: s.damageReduction.own } : null },
      ],
      pools: s.hasClassLevels ? {
        points: s.forcePoints.value, pointsMax: s.forcePointsPerDay.total, destiny: s.destiny.value, destinyMax: s.destinyMax,
        wind: s.secondWind.value > 0 && s.hpState !== "dying" && s.hpState !== "dead" && !cannotWind(s.conditions), windLabel: s.secondWind.value > 0 ? "Second Wind" : "Wind used",
        dying: dyingContext(actor),
      } : null,
      effects: (actor.effects.contents as ActiveEffect.Implementation[]).filter((e) => !isHpState(e) && !e.disabled).map((e) => ({ id: e.id, name: e.name })),
      abilities: ABILITIES.map((a) => ({
        key: a, label: ABILITY_LABELS[a], base: s.abilities[a].base, mod: signed(s.scores[a].mod), now: s.scores[a].value === s.abilities[a].base ? "" : s.scores[a].value,
        tooltip: breakdownHtml(ABILITY_LABELS[a], s.scores[a].breakdown),
      })),
      // Nothing to count once a score is past 18, which cannot be bought.
      pointBuy: spent === null ? null : { spent, budget: new Intl.ListFormat("en", { type: "disjunction" }).format(budget.map(String)), over: spent > Math.max(...budget) },
      attacks: this.#attacks(items), beast: npc.kind === "beast", natural: items.some((i) => i.type === "weapon" && naturalOf(i).natural),
      naturalKinds: Object.entries(NATURAL_WEAPONS).map(([value, { label }]) => ({ value, label })),
      opportunity: opportunitySwitch(actor).on, flanking: { used: flankingUsed(), on: flankingSwitch(actor) },
      fullAttack: this.#fullAttackShown() ? fullAttackContext(actor) : null,
      powers: await Promise.all(items.filter((i) => i.type === "forcePower").map(async (p) => {
        const { copies, ready } = copiesOf(p), { action } = p.system as unknown as PowerFields;
        return {
          id: p.id, name: p.name, action: actionTag(action), actionTitle: action, ready, last: copies === 1, info: this.#expanded.has(p.id ?? "") ? await powerInfo(p, actor) : null,
          pips: Array.from({ length: copies }, (_, i) => ({ index: i, number: i + 1, on: i < ready })),
        };
      })),
      useTheForce: signed(s.skillTotals.useTheForce.total),
      // Play has what costs something to use, and everything that is neither a talent nor a feat.
      playRows: rows.filter((r) => !["talent", "feat"].includes(r.type) || r.action),
      talents: of("talent"), feats: of("feat"),
      skills: SKILL_KEYS.filter((k) => this.#allSkillsShown || s.isTrained(k) || s.isTyped(`skill_${k}`) || ALWAYS_SHOWN.includes(k)).map((k) => ({
        ...this.#box(`skill_${k}`, SKILLS[k].label, s.skillTotals[k], true), skill: k, trained: s.isTrained(k), free: s.isTrained(k) && !s.skills[k].trained,
      })),
      allSkills: this.#allSkillsShown, skillCount: SKILL_KEYS.length,
      companions: game.user.isGM ? (game.actors.filter((a) => a.type === "character") as Actor.Implementation[]).toSorted(byName).map((a) => ({ id: a.id, name: a.name, selected: a.id === npc.companionOf })) : null,
      biography: { source: s.details.biography ?? "", enriched: await foundry.applications.ux.TextEditor.implementation.enrichHTML(s.details.biography ?? "", { relativeTo: actor }) },
    });
  }

  /**
   * A number's box: what stands with nothing temporary, typed or worked out, the number to go back to, and
   * `now` when a condition or an effect has it at something else.
   */
  #box(key: string, label: string, now: Breakdown | null, sign = false) {
    const s = this.#npc, show = (n: number) => (sign ? signed(n) : String(n));
    const standing = s.standing[key]!, typed = s.typedNumber(key), shown = typed ?? standing.total;
    return {
      key, label, sign, value: show(shown), typed: typed !== null, back: show(standing.total),
      now: now && now.total !== shown ? show(now.total) : "", tooltip: breakdownHtml(label, now && now.total !== shown ? now : standing),
    };
  }

  #attacks(items: Item_[]) {
    const s = this.#npc, actor = this.#actor, opportunity = opportunitySwitch(actor).on;
    const list = items.filter((i) => i.type === "weapon").map((i) => ({ id: i.id ?? "", name: i.name, data: i.system as unknown as WeaponData & { damageTypes?: string[]; damageType?: string } }));
    return [...list, ...(s.unarmed ? [{ id: UNARMED_ID, name: unarmedName(s.unarmed), data: s.unarmed }] : [])].map(({ id, name, data }) => {
      const attack = s.attackFor(data, flankingTerms(actor, data.category), opportunity), damage = s.damageFor(data, { opportunity });
      const typed = s.npc.typedDamage[id] ?? null, back = damageText(s.standingDamage[id] ?? damage), shown = typed ?? back, types = data.damageTypes ?? [];
      const own = id === UNARMED_ID ? null : naturalOf(actor.items.get(id) as Item_);
      return {
        id, name, unarmed: id === UNARMED_ID, count: own?.natural ? own.count : 0, last: own?.count === 1, floating: (data as WeaponData).carry === "floating", type: damageTypeOf(data), switchable: id !== UNARMED_ID && types.length > 1,
        unproficient: s.proficiencyPenalty(data)[0]?.value ?? 0,
        attack: s.standing[attackKey(id)] ? this.#box(attackKey(id), `${name} attack bonus`, attack, true) : null,
        damage: { id, value: shown, typed: typed !== null, back, now: damageText(damage) === shown ? "" : damageText(damage) },
        tooltip: breakdownHtml("Attack", attack) + breakdownHtml(`Damage ${damage.dice} and`, damage.flat, damageRowsFor(actor, s, data, name, { opportunity }).dice),
      };
    });
  }

  /** A full attack is offered to one that can make more of it than a weapon and a fist: two weapons, a double one, or Double Attack. */
  #fullAttackShown(): boolean {
    const { usable, extraAllowed } = this.#npc.fullAttackPlan;
    const held = usable.filter((w) => !w.unarmed && !naturalOf(this.actor.items.get(w.id) as Item_).natural);
    return this.#npc.npc.kind !== "beast" && (extraAllowed > 0 || held.length > 1 || held.some((w) => w.double));
  }

  /** A talent, feat, trait or piece of gear as a row that opens to its text. */
  async #row(item: Item_) {
    const actor = this.#actor, open = this.#expanded.has(item.id ?? "");
    const { tree = "", action = "", quantity, category, installed } = item.system as { tree?: string; action?: string; quantity?: number; category?: string; installed?: boolean };
    const use = item.type === "droidSystem" ? { on: installed === true, label: installed ? "Installed" : "Removed" } : worn(item) === null ? null : { on: worn(item) === true, label: worn(item) ? "Worn" : "Not worn" };
    const kinds: Record<string, string> = { talent: tree, feat: "", armor: "Armor", equipment: quantity && quantity > 1 ? `Gear x ${quantity}` : "Gear", droidSystem: "System", feature: category === "beastQuality" ? "Quality" : "Trait" };
    return {
      id: item.id, type: item.type, name: nameWithChoice(item), action: actionTag(action), kind: kinds[item.type] ?? "", use, feat: item.type === "talent" || item.type === "feat",
      unproficient: item.type === "armor" && !this.#npc.armorProficient, unset: Boolean(choiceListOf(item)) && !(item.system as { choice?: string }).choice,
      info: !open ? null : item.type === "talent" || item.type === "feat" ? await featInfo(item, actor) : item.type === "armor" ? await armorInfo(item, actor) : item.type === "equipment" ? await equipmentInfo(item, actor) : await recordInfo(item, actor),
    };
  }

  /** The classes taken, in the order they were, each with the compendium's as what it could be instead; and those to add. */
  async #classes() {
    const s = this.#npc, pack = game.packs?.get(CLASS_PACK);
    const index = [...(pack ? await pack.getIndex({ fields: ["system.category"] }) : [])]
      .map((e) => ({ uuid: e.uuid, name: e.name ?? "", base: (e as { system?: { category?: string } }).system?.category === "base" })).sort(byName);
    const ids = [...new Set(s.progression.map((entry) => entry.class))];
    const names = new Set(ids.map((id) => this.actor.items.get(id)?.name));
    const free = index.filter((c) => !names.has(c.name));
    return {
      rows: ids.map((id, i) => {
        const name = this.actor.items.get(id)?.name ?? "Missing class", levels = s.progression.filter((entry) => entry.class === id).length;
        // Level 1 is taken in a base class (rules/npc.ts, stepClass).
        return { id, name, levels, canLower: i > 0 || levels > 1, options: free.filter((c) => i > 0 || c.base) };
      }),
      add: free,
    };
  }

  override async _preparePartContext(partId: string, context: object, options: object) {
    const prepared = await super._preparePartContext(partId, context as never, options as never);
    return Object.assign(prepared, { tab: (prepared as { tabs?: Record<string, unknown> }).tabs?.[partId] });
  }

  override async _onFirstRender(context: object, options: object): Promise<void> {
    await super._onFirstRender(context as never, options as never);
    // Clicking or tabbing into a number selects it, so typing replaces it.
    this.element.addEventListener("focusin", (event) => {
      const box = event.target as HTMLInputElement;
      if (box.classList.contains("box")) box.select();
    });
    this.element.addEventListener("focusout", (event) => {
      const box = event.target as HTMLInputElement;
      if (box.dataset["restored"] && box.isConnected && box.value !== box.defaultValue) void this.#typedIn(box);
    });
    // Enter saves the box and leaves it; the form has nothing to submit.
    this.element.addEventListener("keydown", (event) => {
      const box = event.target as HTMLInputElement;
      if (event.key !== "Enter" || box.tagName !== "INPUT") return;
      event.preventDefault();
      box.blur();
    });
  }

  override async _onRender(context: object, options: foundry.applications.sheets.ActorSheetV2.RenderOptions): Promise<void> {
    await super._onRender(context as never, options);
    applyAccent(this.element, accentOf(this.#actor));
    // Foundry disables every control on a sheet the user cannot edit; opening a row only shows something.
    for (const button of this.element.querySelectorAll<HTMLButtonElement>('[data-action="expand"], [data-action="allSkills"]')) button.disabled = false;
  }

  override _onClose(options: object): void {
    super._onClose(options as never);
    this.#dismiss();
  }

  /**
   * A redraw keeps what is being typed. The browser reports no change for text a script put in a box, so a
   * box that got its text back is saved when it is left (focusout, above).
   */
  override _syncPartState(partId: string, newElement: HTMLElement, priorElement: HTMLElement, state: object): void {
    const before = priorElement.querySelector<HTMLInputElement>("input.box:focus");
    const typing = before && before.value !== before.defaultValue && !before.dataset["saving"] ? { value: before.value, id: before.id } : null;
    super._syncPartState(partId, newElement as never, priorElement as never, state as never);
    const box = typing ? newElement.querySelector<HTMLInputElement>(`#${CSS.escape(typing.id)}`) : null;
    if (!box || !typing) return;
    box.value = typing.value;
    box.dataset["restored"] = "true";
    box.setSelectionRange(typing.value.length, typing.value.length);
  }

  /** Boxes and selects of this sheet save what they name; the name, CL, speed and notes go through Foundry's form. */
  override _onChangeForm(config: foundry.applications.api.ApplicationV2.FormConfiguration, event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.name || input.closest("[name]")) return void super._onChangeForm(config, event);
    if (this.isEditable) void this.#typedIn(input);
  }

  async #typedIn(input: HTMLInputElement): Promise<void> {
    input.dataset["saving"] = "true";
    const saved = await this.#save(input);
    // Not a number, or no change: the box shows what it was.
    if (!saved && input.isConnected) input.value = input.defaultValue;
    delete input.dataset["saving"];
  }

  /** Saves a control by what its data says it is. False when nothing was. */
  async #save(input: HTMLInputElement): Promise<boolean> {
    const { value, dataset: d } = input, s = () => this.#npc, actor = this.#actor;
    const numbered = async (from: () => number, change: (n: number) => Promise<unknown>, signs = false): Promise<boolean> => {
      if (numberEntry(value, 0, signs) === null) return false;
      await this.#change(() => change(numberEntry(value, from(), signs)!));
      return true;
    };
    if (d["num"]) {
      const key = d["num"], standing = () => s().standing[key]?.total ?? 0, path = `system.npc.typed.${key}`;
      if (!value.trim()) return this.#update({ [path]: null });
      const own = key === "dr" && standing() === 0;
      return numbered(() => s().typedNumber(key) ?? standing(), (n) => actor.update({ [path]: n === standing() && !own ? null : key === "dr" ? Math.max(0, n) : n } as never), key.startsWith("skill_") || key.startsWith("attack_"));
    }
    if (d["damage"]) {
      const id = d["damage"], text = damageEntry(value), standing = s().standingDamage[id];
      if (value.trim() && !text) {
        ui.notifications?.warn(`Damage is dice and a number, like 3d8 + 15; "${value}" is not.`);
        return false;
      }
      return this.#update({ [`system.npc.typedDamage.${id}`]: text && !(standing && damageText(standing) === text) ? text : null });
    }
    if (d["now"]) return numbered(() => s().hp.value, (n) => actor.update({ "system.hp.value": Math.min(n, s().hpMax.total) } as never));
    if (d["temp"]) return numbered(() => s().hp.temp, (n) => actor.update({ "system.hp.temp": Math.max(0, n) } as never));
    if (d["pool"]) {
      const pool = d["pool"] as "forcePoints" | "destiny";
      return numbered(() => s()[pool].value, (n) => actor.update({ [`system.${pool}.value`]: Math.max(0, Math.min(pool === "destiny" ? s().destinyMax : s().forcePointsPerDay.total, n)) } as never));
    }
    if (d["ability"]) {
      const a = d["ability"] as AbilityKey;
      return numbered(() => s().abilities[a].base, (n) => actor.update({ [`system.abilities.${a}.base`]: Math.max(1, n) } as never));
    }
    if (d["weaponName"]) {
      if (!value.trim()) return false;
      await actor.items.get(d["weaponName"])?.update({ name: value.trim() });
      return true;
    }
    if (d["fullAttack"]) {
      await pickFullAttack(actor, { [d["fullAttack"]]: d["fullAttack"] === "extra" ? Number(value) : value });
      return true;
    }
    if (d["field"] === "system.choice") {
      const item = actor.items.get(input.closest<HTMLElement>("[data-item-id]")?.dataset["itemId"] ?? "");
      await this.#change(async () => item?.update({ "system.choice": value } as never));
      return true;
    }
    if (d["size"]) return this.#update({ "system.npc.size": value as SizeKey });
    if (d["kind"]) return this.#setKind(value as NpcKind);
    if (d["class"]) return this.#replaceClass(d["class"], value);
    if (d["addClass"]) return Boolean(value) && this.#addClass(await fromUuid(value) as Item_ | null);
    if (d["addNatural"]) return Boolean(value) && this.#addNatural(value);
    // Its owner gives it its level; let go, it keeps the one it had.
    if (d["companion"]) return this.#update({ "system.npc.companionOf": value, "system.npc.level": Math.max(1, s().level), "system.npc.typed.level": null });
    return false;
  }

  async #update(data: Record<string, unknown>): Promise<boolean> {
    await this.#change(() => this.#actor.update(data as never));
    return true;
  }

  /** Makes a change in its turn; current hit points then move by as much as the maximum did. */
  #change(change: () => Promise<unknown>): Promise<void> {
    return inTurn(this.actor, async () => {
      const before = this.#npc.hpMax.total;
      await change();
      const moved = this.#npc.hpMax.total - before;
      if (moved) await this.#actor.update({ "system.hp.value": this.#npc.hp.value + moved } as never);
    });
  }

  /** A line at the foot of the window about what was done, with Undo where it can be. */
  #say(text: string, undo: (() => Promise<unknown>) | null = null): void {
    this.#dismiss();
    if (!this.element) return;
    const element = this.element.ownerDocument.createElement("div");
    element.className = "npc-notice";
    element.setAttribute("role", "status");
    element.innerHTML = `<span>${foundry.utils.escapeHTML(text)}</span>${undo ? '<button type="button" data-action="undo">Undo</button>' : ""}`;
    this.element.append(element);
    this.#notice = { element, undo, timer: setTimeout(() => this.#dismiss(), UNDO_MS) };
  }

  #dismiss(): void {
    if (!this.#notice) return;
    clearTimeout(this.#notice.timer);
    this.#notice.element.remove();
    this.#notice = null;
  }

  static async #undo(this: NpcSheet): Promise<void> {
    const undo = this.#notice?.undo;
    this.#dismiss();
    if (undo) await this.#change(undo);
  }

  /* Level and classes */

  static async #level(this: NpcSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    await this.#change(async () => {
      const s = this.#npc, next = s.level + Number(target.dataset["by"]), given = s.companionLevel;
      if (next < 1 || next > maxLevel(s.npc.kind)) return;
      // A companion's is worked out: another one stands typed over it.
      await this.#actor.update((given === null ? { "system.npc.level": next } : { "system.npc.typed.level": next === given ? null : next }) as never);
    });
  }

  static async #classStep(this: NpcSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const id = target.dataset["classId"] ?? "", by = target.dataset["by"] === "1" ? 1 : -1;
    await this.#change(async () => {
      const levels = stepClass(this.#npc.toObject().progression, id, by, (cls) => ({ class: cls, hitPoints: 0, increases: [] }));
      if (levels) await this.#setLevels(levels);
    });
  }

  /** Stores the levels, and takes off a class with none left and the feat it started with. */
  async #setLevels(levels: { class: string }[]): Promise<void> {
    await this.#actor.update({ "system.progression": levels } as never);
    const gone = this.actor.items.filter((i) => i.type === "class" && !levels.some((l) => l.class === i.id)).map((i) => i.id ?? "");
    const feats = this.actor.items.filter((i) => gone.includes(i.getFlag("holocron", "fromClass") ?? "")).map((i) => i.id ?? "");
    if (gone.length) await this.actor.deleteEmbeddedDocuments("Item", [...gone, ...feats]);
  }

  /** Puts a class on, and the feat a base class starts with. Its id. */
  async #createClass(source: Item_): Promise<string> {
    const [created] = await this.actor.createEmbeddedDocuments("Item", [source.toObject() as never]);
    const id = created?.id ?? "";
    await grantStartingFeat(this.#actor, id, true);
    return id;
  }

  async #addClass(source: Item_ | null): Promise<boolean> {
    if (!source) return false;
    const owned = this.actor.items.find((i) => i.type === "class" && i.name === source.name);
    await this.#change(async () => {
      const levels = this.#npc.toObject().progression;
      if (levels.length >= maxLevel("heroic")) return this.#say(`${this.actor.name} is level ${levels.length}, the highest with class levels.`);
      const id = owned?.id ?? await this.#createClass(source);
      await this.#setLevels([...levels, { class: id, hitPoints: 0, increases: [] }]);
    });
    return true;
  }

  async #replaceClass(id: string, uuid: string): Promise<boolean> {
    const source = await fromUuid(uuid) as Item_ | null;
    if (!source) return false;
    await this.#change(async () => {
      const next = await this.#createClass(source);
      await this.#setLevels(this.#npc.toObject().progression.map((entry) => (entry.class === id ? { ...entry, class: next } : entry)));
    });
    return true;
  }

  /**
   * "Built as". Class levels start as a Soldier of the same level, or as the classes it had before; the pools
   * that come with them start full. Without them the level stays what it was.
   */
  async #setKind(kind: NpcKind): Promise<boolean> {
    const pack = game.packs?.get(CLASS_PACK), entry = pack?.index.getName("Soldier");
    const soldier = kind === "heroic" && !this.#npc.progression.length && entry ? await fromUuid(entry.uuid) as Item_ | null : null;
    await this.#change(async () => {
      const { level, hasClassLevels } = this.#npc;
      if (kind !== "heroic") return this.#actor.update({ system: { npc: { kind, ...(hasClassLevels ? { level } : {}) }, forcePoints: { value: 0 }, destiny: { value: 0 }, secondWind: { value: 0 } } } as never);
      if (soldier) {
        const id = await this.#createClass(soldier);
        await this.#actor.update({ "system.progression": Array.from({ length: Math.min(level, maxLevel("heroic")) }, () => ({ class: id, hitPoints: 0, increases: [] })) } as never);
      }
      await this.#actor.update({ "system.npc.kind": kind } as never);
      const s = this.#npc;
      await this.#actor.update({ system: { forcePoints: { value: s.forcePointsPerDay.total }, destiny: { value: s.destinyMax }, secondWind: { value: s.secondWindMax.total } } } as never);
    });
    return true;
  }

  /* Numbers */

  static async #back(this: NpcSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    await this.#update({ [target.dataset["path"] ?? ""]: null });
  }

  static async #backAll(this: NpcSheet): Promise<void> {
    const { typed, typedDamage } = (this.#npc.toObject() as unknown as NpcModel).npc;
    await this.#update(this.#npc.putBack.update);
    this.#say("Every number is worked out again.", () => this.#actor.update({ system: { npc: { typed, typedDamage } } } as never));
  }

  static async #drAll(this: NpcSheet): Promise<void> {
    await this.#update({ "system.npc.drAll": !this.#npc.npc.drAll });
  }

  static async #trained(this: NpcSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const k = target.dataset["skill"] as SkillKey;
    if (SKILL_KEYS.includes(k)) await inTurn(this.actor, () => this.#actor.update({ [`system.skills.${k}.trained`]: !this.#npc.skills[k].trained } as never));
  }

  static async #allSkills(this: NpcSheet): Promise<void> {
    this.#allSkillsShown = !this.#allSkillsShown;
    await this.render({ parts: ["play"] });
  }

  /** Rolls at once; Shift opens the dialog, for a Force Point or another modifier. */
  static async #rollSkill(this: NpcSheet, event: PointerEvent, target: HTMLElement): Promise<void> {
    const key = target.dataset["skill"] as SkillKey;
    const choice = event.shiftKey ? await checkDialog(this.#actor, key) : { advantage: false, other: 0 };
    if (choice) await rollCheck(this.#actor, key, choice);
  }

  static async #secondWind(this: NpcSheet): Promise<void> {
    await useSecondWind(this.#actor);
  }

  static async #rollDying(this: NpcSheet): Promise<void> {
    await rollDying(this.#actor);
  }

  static async #treatDying(this: NpcSheet): Promise<void> {
    await rollDying(this.#actor, true);
  }

  static async #setDying(this: NpcSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    await setDying(this.#actor, target.dataset["part"] ?? "");
  }

  static async #rest(this: NpcSheet): Promise<void> {
    await longRest(this.#actor, { chat: false });
    this.#say("Rested: hit points, Force Points, powers and Second Wind are back.");
  }

  /** An effect on the creature: a condition or a Force power's. */
  static async #endEffect(this: NpcSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const effect = this.actor.effects.get(target.dataset["effectId"] ?? "");
    if (!effect) return;
    const data = effect.toObject();
    await this.#change(() => effect.delete());
    this.#say(`${effect.name} ended.`, () => this.actor.createEmbeddedDocuments("ActiveEffect", [data as never], { keepId: true }));
  }

  /* Attacks */

  static async #attack(this: NpcSheet, event: PointerEvent, target: HTMLElement): Promise<void> {
    const weapon = weaponOf(this.#actor, target.dataset["itemId"] ?? "");
    if (weapon) await attackButton(this.#actor, weapon, event.shiftKey);
  }

  static async #damage(this: NpcSheet, event: PointerEvent, target: HTMLElement): Promise<void> {
    const weapon = weaponOf(this.#actor, target.dataset["itemId"] ?? "");
    if (weapon) await damageButton(this.#actor, weapon, event.shiftKey);
  }

  /** Every natural weapon once, each of several, with no penalty (core rulebook, page 274). */
  static async #everything(this: NpcSheet): Promise<void> {
    for (const weapon of (this.actor.items.contents as Item_[]).filter((i) => i.type === "weapon" && naturalOf(i).natural).toSorted(byName)) {
      for (let i = 0; i < naturalOf(weapon).count; i++) await rollAttack(this.#actor, weapon);
    }
  }

  static async #opportunity(this: NpcSheet): Promise<void> {
    clickOpportunity(this.#actor);
    redrawAttacks();
  }

  static async #flanking(this: NpcSheet): Promise<void> {
    clickFlanking(this.#actor);
    redrawAttacks();
  }

  static async #fullAttack(this: NpcSheet): Promise<void> {
    await toggleFullAttack(this.#actor);
  }

  static async #addAttack(this: NpcSheet): Promise<void> {
    const [created] = await this.actor.createEmbeddedDocuments("Item", [{ name: "New attack", type: "weapon", system: { category: "melee", group: "simple", damage: "1d6", damageTypes: ["Physical"], carry: "hands" } } as never]);
    if (created) await HolocronItemSheet.open(created as Item_);
  }

  /** A natural weapon, or one more of one it has. */
  async #addNatural(key: string): Promise<boolean> {
    const known = NATURAL_WEAPONS[key as keyof typeof NATURAL_WEAPONS] as { label: string; type: string } | undefined;
    const owned = known && (this.actor.items.contents as Item_[]).find((i) => i.type === "weapon" && naturalOf(i).natural === key);
    if (owned) await this.#step(owned, 1);
    else {
      const [created] = await this.actor.createEmbeddedDocuments("Item", [{
        name: known?.label ?? "Natural weapon", type: "weapon", system: { natural: key, category: "melee", group: "simple", damage: "1d6", damageTypes: [known?.type ?? "Physical"], carry: "hands" },
      } as never]);
      if (created && !known) await HolocronItemSheet.open(created as Item_);
    }
    return true;
  }

  static async #count(this: NpcSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const item = this.#item(target);
    if (item) await this.#step(item, Number(target.dataset["by"]));
  }

  /** One more or one fewer of a natural weapon; with none left it goes. */
  async #step(item: Item_, by: number): Promise<void> {
    if (naturalOf(item).count + by < 1) return this.#removeItem(item);
    await inTurn(item, () => item.update({ "system.count": Math.max(1, naturalOf(item).count + by) } as never));
  }

  static async #damageType(this: NpcSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const item = this.#item(target), data = item?.system as { damageTypes?: string[]; damageType?: string } | undefined, types = data?.damageTypes ?? [];
    const next = types[(types.indexOf(damageTypeOf(data ?? {})) + 1) % types.length];
    if (item && next) await item.update({ "system.damageType": next } as never);
  }

  /* Force powers */

  /** A lit dot spends a copy, and an empty one readies it. */
  static async #powerPip(this: NpcSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const item = this.#item(target);
    if (item) await this.#copies(item, ({ copies, ready }) => ({ copies, ready: ready + (Number(target.dataset["index"]) < ready ? -1 : 1) }));
  }

  /** Rolls the power and spends a copy once it is rolled. Shift opens the check dialog first. */
  static async #power(this: NpcSheet, event: PointerEvent, target: HTMLElement): Promise<void> {
    const power = this.#item(target), actor = this.#actor;
    if (!power || copiesOf(power).ready < 1) return;
    const missing = (power.system as unknown as PowerFields).descriptors.includes("lightsaberForm") ? sabersMissing(actor, power.name) : null;
    if (missing) return void ui.notifications?.warn(missing);
    let rolled: boolean;
    if (power.name === KINETIC_COMBAT) rolled = await useKinetic(actor, power);
    else {
      const choice = event.shiftKey ? await checkDialog(actor, "useTheForce") : { advantage: false, other: 0 };
      rolled = choice !== null && await rollPower(actor, power, choice) !== null;
    }
    if (rolled) await this.#copies(power, ({ copies, ready }) => ({ copies, ready: ready - 1 }));
  }

  static async #moreCopies(this: NpcSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const item = this.#item(target);
    if (item) await this.#copies(item, ({ copies, ready }) => ({ copies: copies + 1, ready: ready + 1 }));
  }

  /** One copy fewer; the last takes the power off. */
  static async #fewerCopies(this: NpcSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const item = this.#item(target);
    if (!item) return;
    if (copiesOf(item).copies <= 1) return this.#removeItem(item);
    const { ready } = copiesOf(item);
    await this.#copies(item, (c) => ({ copies: c.copies - 1, ready: c.ready }));
    this.#say(`One ${item.name} removed.`, () => this.#copies(item, (c) => ({ copies: c.copies + 1, ready })));
  }

  #copies(item: Item_, change: (now: Copies) => Copies): Promise<void> {
    return inTurn(item, async () => {
      const { copies, ready } = change(copiesOf(item));
      if (copies > 0) await item.update({ "system.copies": copies, "system.ready": Math.max(0, Math.min(copies, ready)) } as never);
    });
  }

  /* Talents, feats, traits and gear */

  #item(target: HTMLElement): Item_ | undefined {
    return this.actor.items.get(target.dataset["itemId"] ?? "") as Item_ | undefined;
  }

  static async #expand(this: NpcSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const id = target.dataset["itemId"] ?? "";
    if (!this.#expanded.delete(id)) this.#expanded.add(id);
    await this.render({ parts: ["play", "talents"] });
  }

  static async #openItem(this: NpcSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const item = this.#item(target);
    if (item) await HolocronItemSheet.open(item);
  }

  static async #useItem(this: NpcSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const item = this.#item(target);
    if (item) await useAbility(this.#actor, item);
  }

  static async #addTrait(this: NpcSheet): Promise<void> {
    const [created] = await this.actor.createEmbeddedDocuments("Item", [{ name: "New trait", type: "feature", system: { category: this.#npc.npc.kind === "beast" ? "beastQuality" : "speciesTrait" } } as never]);
    if (created) await HolocronItemSheet.open(created as Item_);
  }

  /** Armor or gloves on or off, a droid system in or out. */
  static async #inUse(this: NpcSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const item = this.#item(target);
    if (!item) return;
    await this.#change(async () => (item.type === "droidSystem" ? item.update({ "system.installed": !(item.system as { installed?: boolean }).installed } as never) : wear(this.#actor, item, !worn(item))));
  }

  static async #remove(this: NpcSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const item = this.#item(target);
    if (item) await this.#removeItem(item);
  }

  /** Takes an item off, with its bonuses; Undo puts the same one back, typed numbers and all. */
  async #removeItem(item: Item_): Promise<void> {
    const data = item.toObject(), name = nameWithChoice(item);
    await this.#change(() => item.delete());
    this.#say(`${name} removed.`, () => this.actor.createEmbeddedDocuments("Item", [data as never], { keepId: true }));
  }

  /**
   * What is dropped on it is ready to use: a weapon in hands, armor worn, a droid system installed. No
   * prerequisite or slot is checked. A choice is asked for as on the character sheet.
   */
  override async _onDropItem(event: DragEvent, item: Item_): Promise<Item_ | null> {
    if (item.parent?.uuid === this.actor.uuid) return super._onDropItem(event, item as never) as Promise<Item_ | null>;
    if (!this.isEditable) return null;
    const actor = this.#actor, { name } = item;
    if (item.type === "species") return this.#refuse(`${actor.name} has no species: set its size, and add the traits it has.`);
    if (item.type === "class") {
      if (!this.#npc.hasClassLevels) return this.#refuse(`Set "Built as" to Class levels first, then add ${name}.`);
      await this.#addClass(item);
      return item;
    }
    const again = item.type === "forcePower" && actor.items.some((i) => i.type === "forcePower" && i.name === name);
    const repeatable = Boolean(choiceListOf(item)) || (item.system as { repeatable?: boolean }).repeatable === true;
    if (["talent", "feat"].includes(item.type) && !repeatable && actor.items.some((i) => i.type === item.type && i.name === name)) return this.#refuse(`${actor.name} already has ${name}.`);
    const ready: Record<string, object> = { weapon: { "system.carry": "hands" }, droidSystem: { "system.installed": true } };
    let added: Item_ | null = null;
    await this.#change(async () => {
      added = await addItem(actor, item.clone((ready[item.type] ?? {}) as never) as Item_);
      if (added && worn(added) !== null) await wear(actor, added, true);
    });
    const got = added as Item_ | null;
    if (!got) return null;
    if (again) this.#say(`Another ${name}: ${copiesOf(got).copies} now.`, () => this.#copies(got, (c) => ({ copies: c.copies - 1, ready: Math.min(c.ready, c.copies - 1) })));
    else {
      const elsewhere = this.tabGroups["primary"] === "play" && ["talent", "feat"].includes(got.type) && !(got.system as { action?: string }).action ? ", on Talents & Feats" : "";
      this.#say(`${nameWithChoice(got)} added${elsewhere}.`, () => got.delete());
    }
    return got;
  }

  #refuse(why: string): null {
    this.#say(why);
    return null;
  }
}
