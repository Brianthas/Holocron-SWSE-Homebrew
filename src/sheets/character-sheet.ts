import { ABILITIES, ABILITY_LABELS, type AbilityKey } from "../config/abilities.ts";
import { fixedAdjustments } from "../config/sizes.ts";
import { BASE_CLASS_LINES } from "../config/classes.ts";
import { DROID_DEGREES } from "../config/droids.ts";
import { WEAPON_GROUPS, type WeaponGroupKey } from "../config/weapons.ts";
import { SKILLS, SKILL_KEYS, type SkillKey } from "../config/skills.ts";
import type { CharacterModel, WeaponData } from "../data/actor/character.ts";
import { damageRowsFor, damageTypeOf } from "../dice/attack.ts";
import { askRest, longRest } from "../rest.ts";
import { canPool, poolDestiny } from "../dice/points.ts";
import { checkDialog, firstAid, rollCheck, useSecondWind } from "../dice/check.ts";
import { dyingContext, rollDying, setDying } from "../dice/dying.ts";
import { endOfCombat } from "../dice/force.ts";
import { openTextOnClick } from "./biography.ts";
import { keyTabs, markTabs } from "./tabs.ts";
import { giveTyping, holdTyping, reportTyping } from "./typing.ts";
import { actionTag } from "../config/actions.ts";
import { idleMark } from "../config/automated.ts";
import { hasUse, postItem, useAbility } from "../dice/item-card.ts";
import { abilitiesOf, abilityOf, abilityRow, clickMark, marksOf, usesOf } from "../uses.ts";
import { clickFlanking, flankingSwitch, flankingTerms, flankingUsed } from "../dice/flanking.ts";
import { clickOpportunity, opportunitySwitch } from "../dice/opportunity.ts";
import { UNARMED_PICTURE, unarmedName, weaponOf } from "../dice/unarmed.ts";
import { crystalType } from "../rules/crystals.ts";
import { UNARMED_ID } from "../rules/unarmed.ts";
import { cannotWind } from "../rules/conditions.ts";
import { pickFullAttack, toggleFullAttack } from "../effects/full-attack.ts";
import { usePower } from "../dice/use-power.ts";
import { dialogWindow } from "../apps/window.ts";
import { addItem, grantStartingFeat, picksFrom, powerLevels, removeClasses, removePicks } from "./add-item.ts";
import { fullAttackContext } from "./full-attack-row.ts";
import { wear, worn } from "./wear.ts";
import { armorInfo } from "./armor-info.ts";
import { equipmentInfo, stepQuantity } from "./equipment-info.ts";
import { recordInfo } from "./record-info.ts";
import { featInfo } from "./feat-info.ts";
import { featureInfo, powerInfo, type PowerFields } from "./power-info.ts";
import { attackButton, damageButton, redrawAttacks } from "./attack-buttons.ts";
import { HolocronItemSheet, ITEM_TEMPLATES, ownPicture } from "./item-sheet.ts";
import { choiceListOf, nameWithChoice } from "./choice.ts";
import { CompendiumBrowser, type BrowseTarget } from "../apps/browser.ts";
import { FORCE_DESCRIPTORS } from "../config/force.ts";
import { featureSlots, forcePowersKnown } from "../rules/force.ts";
import { accessGroups, accessibleTrees } from "../rules/talent-access.ts";
import { levelLabel, levelsTaken, progressionSlots, type Pick, type SlotKind } from "../rules/slots.ts";
import { BANNED_TREES, classAbilityTree, TRADITIONS } from "../config/talents.ts";
import { describeChange, type ChangeLike } from "../effects/describe.ts";
import { isHpState } from "../effects/hp-state.ts";
import { fillChoice } from "../effects/selectors.ts";
import { CONDITIONS, STANCE } from "../config/conditions.ts";
import { isCondition } from "../effects/conditions.ts";
import {
  ABILITY_INCREASE_LEVELS, defensePointLimits, POINT_BUY_BUDGET, POINT_BUY_MAX, pointBuyCost, pointBuySpent, speciesChoiceAllowed,
} from "../rules/build.ts";
import { DEFENSES, DEFENSE_LABELS, type DefenseKey } from "../rules/defenses.ts";
import { openSabers } from "../kinetic/sabers-window.ts";
import { saberOf, sabersOf } from "../kinetic/sabers.ts";
import { CARRY_LABELS, handsFor, handsFree, nextCarry, nextSize, SLOT_LABELS, type Carry, type CarriedItem, type SlotSize } from "../rules/inventory.ts";
import { averageHitDie, firstAidDc, hitDieEntry, hpEntry, onlyBinary, speciesLanguage, spokenLanguages, speciesLanguages, TRADE_LANGUAGES, tradeLanguage, type SpeciesSpeech } from "../rules/resources.ts";
import { breakdownHtml, signed } from "./breakdown.ts";
import { inTurn } from "./in-turn.ts";
import { openSheetSettings } from "./settings.ts";
import { pickTrainedSkills } from "./skill-picker.ts";
import { askTable, enteredDice, rollsAtTable } from "../dice/table.ts";
import { accentOf, applyAccent } from "../appearance.ts";

/**
 * The character sheet signed off as mockup 1, built in slices: the sidebar (hit points, Second
 * Wind, Defenses, Force Points, Destiny, pooled Force, quick rolls), the header band, and the Play,
 * Force, Build, Inventory and Notes tabs. Tabs that are not built yet are left out rather than shown empty.
 */

const { HandlebarsApplicationMixin } = foundry.applications.api;
const TEMPLATES = "systems/holocron/templates/sheet";
/** The sidebar's three pip resources: their stored value and how their maximum is derived. */
const PIP_RESOURCES = {
  forcePoints: { label: "Force Points", max: (s: CharacterModel) => s.forcePointsPerDay.total },
  destiny: { label: "Destiny Points", max: (s: CharacterModel) => s.destinyMax },
  pooledForce: { label: "Pooled FP", max: (s: CharacterModel) => s.pooledForceMax },
} as const;
type PipResource = keyof typeof PIP_RESOURCES;
const QUICK_ROLLS: SkillKey[] = ["perception", "useTheForce", "initiative"];
const CLASS_PACK = "holocron.classes";
/** What can be pinned, and what its chip does (mockup 1: "Pin anything from Play or Force"). */
const PIN_HINTS = { weapon: "Attack", forcePower: "Roll Use the Force", talent: "Send to chat", feat: "Send to chat", feature: "Send to chat" } as const;
/** A pin's hint for what has a Use: how many of its limited uses are left, if it has any. */
const useHint = (uses: { left: number; total: number }[]) => (uses.length ? `Use (${uses.reduce((n, u) => n + u.left, 0)} of ${uses.reduce((n, u) => n + u.total, 0)} left)` : "Use");
/** A pinned skill's id is "skill." and its key. */
const pinnedSkill = (id: string) => SKILL_KEYS.find((k) => id === `skill.${k}`);
/** The class a new level goes to: one the character has (item id) or one from the Classes compendium (uuid). */
interface ClassRef { name: string; die: number; itemId?: string; uuid?: string }
const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export class CharacterSheet extends HandlebarsApplicationMixin(foundry.applications.sheets.ActorSheetV2) {
  static override DEFAULT_OPTIONS = {
    classes: ["holocron", "hc-sheet"],
    position: { width: 900, height: 760 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      toggleOpportunity: CharacterSheet.#toggleOpportunity, toggleFlanking: CharacterSheet.#toggleFlanking, attack: CharacterSheet.#attack, damage: CharacterSheet.#damage, openItem: CharacterSheet.#openItem, cycleDamageType: CharacterSheet.#cycleDamageType, pip: CharacterSheet.#pip, poolDestiny: CharacterSheet.#poolDestiny,
      toggleMode: CharacterSheet.#toggleMode, abilityStep: CharacterSheet.#abilityStep, abilityEntry: CharacterSheet.#abilityEntry,
      speciesPick: CharacterSheet.#speciesPick, defenseStep: CharacterSheet.#defenseStep, toggleTrained: CharacterSheet.#toggleTrained,
      levelUpStart: CharacterSheet.#levelUpStart, levelUpCancel: CharacterSheet.#levelUpCancel, levelClass: CharacterSheet.#levelClass,
      pickSize: CharacterSheet.#pickSize, pickSkills: CharacterSheet.#pickSkills, goTo: CharacterSheet.#goTo, languageList: CharacterSheet.#languageList,
      levelHp: CharacterSheet.#levelHp, removeLevel: CharacterSheet.#removeLevel, increasePick: CharacterSheet.#increasePick,
      increaseSave: CharacterSheet.#increaseSave, cycleCarry: CharacterSheet.#cycleCarry, toggleWorn: CharacterSheet.#toggleWorn,
      toggleInstalled: CharacterSheet.#toggleInstalled, toggleHidden: CharacterSheet.#toggleHidden, deleteItem: CharacterSheet.#deleteItem, cycleSize: CharacterSheet.#cycleSize,
      rollSkill: CharacterSheet.#rollSkill, rest: CharacterSheet.#rest, secondWind: CharacterSheet.#secondWind, rollDying: CharacterSheet.#rollDying, treatDying: CharacterSheet.#treatDying, setDying: CharacterSheet.#setDying, firstAid: CharacterSheet.#firstAid,
      darkSide: CharacterSheet.#darkSide, removeFallen: CharacterSheet.#removeFallen, powerPip: CharacterSheet.#powerPip, readyPowers: CharacterSheet.#readyPowers,
      removeCopy: CharacterSheet.#removeCopy, rollPower: CharacterSheet.#rollPower, expand: CharacterSheet.#expand, browse: CharacterSheet.#browse,
      toggleCondition: CharacterSheet.#toggleCondition, toggleFullAttack: CharacterSheet.#toggleFullAttack, deleteEffect: CharacterSheet.#deleteEffect,
      togglePin: CharacterSheet.#togglePin, usePin: CharacterSheet.#usePin, useItem: CharacterSheet.#useItem, sendItem: CharacterSheet.#sendItem, useMark: CharacterSheet.#useMark,
      toggleTree: CharacterSheet.#toggleTree, unaddTree: CharacterSheet.#unaddTree, addTree: CharacterSheet.#addTree,
      fillSlot: CharacterSheet.#fillSlot, setLevelHp: CharacterSheet.#setLevelHp, stepQuantity: CharacterSheet.#stepQuantity, pickLanguage: CharacterSheet.#pickLanguage, sheetSettings: CharacterSheet.#sheetSettings,
    },
  };

  static override PARTS = {
    sidebar: { template: `${TEMPLATES}/sidebar.hbs`, templates: [`${TEMPLATES}/dying.hbs`], scrollable: [""] },
    band: { template: `${TEMPLATES}/band.hbs` },
    tabs: { template: `${TEMPLATES}/tabs.hbs` },
    play: { template: `${TEMPLATES}/play.hbs`, templates: [`${ITEM_TEMPLATES}/feat-info.hbs`, `${TEMPLATES}/uses.hbs`], scrollable: [""] },
    force: { template: `${TEMPLATES}/force.hbs`, templates: [`${ITEM_TEMPLATES}/power-info.hbs`], scrollable: [""] },
    talents: { template: `${TEMPLATES}/talents.hbs`, templates: [`${ITEM_TEMPLATES}/feat-info.hbs`, `${TEMPLATES}/uses.hbs`], scrollable: [""] },
    build: { template: `${TEMPLATES}/build.hbs`, scrollable: [""] },
    inventory: { template: `${TEMPLATES}/inventory.hbs`, templates: [`${ITEM_TEMPLATES}/gear-info.hbs`], scrollable: [""] },
    effects: { template: `${TEMPLATES}/effects.hbs`, scrollable: [""] },
    notes: { template: `${TEMPLATES}/notes.hbs`, scrollable: [""] },
  };

  static override TABS = {
    primary: { tabs: [{ id: "play" }, { id: "force" }, { id: "talents" }, { id: "build" }, { id: "inventory" }, { id: "effects" }, { id: "notes" }], initial: "play", labelPrefix: "HOLOCRON.Sheet.Tab" },
  };

  /** Play or Edit (mockup 1's padlock). Edit unlocks build data; Play keeps the numbers that change in play editable. */
  #editMode = false;
  /** The character is being made: opened with no class, until the sheet first goes to Play with one. */
  #making = false;
  /** The hit points it got with the level last taken on this sheet. While it still has them, going to Play fills them to what the build came to. */
  #startingHp: number | null = null;
  /** A level is being added, so a second click adds nothing. */
  #taking = false;
  /** A level being taken: choosing its class, then (after level 1) its hit points. */
  #levelUp: null | { step: "class" } | { step: "hp"; ref: ClassRef } = null;
  /** Abilities picked so far for a level's +1 and +1, by level. */
  #increasePicks = new Map<number, AbilityKey[]>();
  /** Force powers, techniques, secrets, talents, feats, armor, equipment and droid systems shown open, by item id. */
  #expanded = new Set<string>();
  /** Play mode: the pickers for languages still to be chosen are open, until none is left. */
  #pickingLanguage = false;
  /** Languages being typed, after "Another language" in their picker. */
  #typingLanguage = new Set<string>();

  redrawAttacks(): void {
    void this.render({ parts: ["play"] });
  }

  /** A character with no class opens on Build, unlocked. */
  override _configureRenderOptions(options: foundry.applications.sheets.ActorSheetV2.RenderOptions & { isFirstRender: boolean }): void {
    super._configureRenderOptions(options);
    if (!options.isFirstRender || !this.isEditable) return;
    if ((this.actor.system as CharacterModel).progression.length) {
      // Someone else made it since this sheet was last open.
      if (this.#making && this.#startingHp === null) this.#making = this.#editMode = false;
      return;
    }
    this.#making = this.#editMode = true;
    this.tabGroups["primary"] = "build";
  }

  override async _prepareContext(options: foundry.applications.sheets.ActorSheetV2.RenderOptions) {
    const context = await super._prepareContext(options);
    const actor = this.actor as Actor.Implementation;
    const s = actor.system as CharacterModel;
    const max = s.hpMax.total;
    const species = actor.items.find((i) => i.type === "species");
    const droid = (species?.system as { droid?: boolean } | undefined)?.droid === true;
    const editMode = this.#editMode && this.isEditable;
    const speech = species ? { name: species.name, ...(species.system as { language: string; droid: boolean }), vocabulator: s.hasSystem("Vocabulator") ? s.languages.vocabulator : null } satisfies SpeciesSpeech : null;
    const trade = tradeLanguage(speech, s.languageTier.speakingInt, s.languages.alsoSpeaks);
    const linguist = actor.items.some((i) => i.type === "feat" && i.name === "Linguist");
    // Languages of any kind, each asked for until it is set.
    const typed = ([
      ["vocabulator", s.hasSystem("Vocabulator"), "Vocabulator language"],
      ["linguist", linguist && !onlyBinary(speech), "Linguist language"],
      ["translator", s.hasSystem("Vocabulator") && s.hasSystem("Translator Unit"), "Translator Unit language"],
    ] as const).filter(([, has]) => has).map(([key, , label]) => ({ key, label, value: s.languages[key].trim(), unset: Boolean(species) && !s.languages[key].trim(), typing: this.#typingLanguage.has(key) }));
    const speciesIndex = typed.length ? await game.packs?.get("holocron.species")?.getIndex({ fields: ["system.language", "system.droid"] } as never) ?? [] : [];
    const others = speciesLanguages([...speciesIndex].map((e) => ({ name: e.name ?? "", ...(e as unknown as { system: { language: string; droid: boolean } }).system })));
    const languageOptions = (value: string) => ({
      custom: value && ![...TRADE_LANGUAGES, ...others].includes(value) ? value : "",
      groups: [["Trade languages", TRADE_LANGUAGES], ["Species languages", others]].map(([label, list]) => ({ label, options: (list as string[]).map((l) => ({ value: l, selected: l === value })) })),
    });
    const languageUnset = trade.unset || typed.some((l) => l.unset);
    if (!languageUnset) this.#pickingLanguage = false;
    const buy = s.abilityEntry === "buy";
    const spent = pointBuySpent(ABILITIES.map((a) => s.abilities[a].base));
    const increases = s.progression.flatMap((entry) => entry.increases);
    const limits = defensePointLimits(s.level);
    const pointsSpent = DEFENSES.reduce((n, d) => n + s.defensePoints[d], 0);
    // marked: trained by hand, which Edit mode toggles; trained also counts skills an effect grants.
    const pins = new Set(s.pins);
    // A choice feat or talent added before the picker existed, or by a GM, has no choice yet.
    const needsChoice = (i: { type: string; system: unknown }) => Boolean(choiceListOf(i)) && !(i.system as { choice?: string }).choice;
    const abilities = (await Promise.all(actor.items.filter((i) => i.type === "talent" || i.type === "feat").map(async (i) => {
      const { tree = "", action = "" } = i.system as { tree?: string; action?: string };
      const info = this.#expanded.has(i.id ?? "") ? await featInfo(i as Item.Implementation, actor) : null;
      return { id: i.id, type: i.type, name: nameWithChoice(i), idle: idleMark(i.type, i.name), img: ownPicture(i.img), tree, action: actionTag(action), pinned: pins.has(i.id ?? ""), does: hasUse(actor, i as Item.Implementation), uses: marksOf(actor, i as Item.Implementation), needsChoice: needsChoice(i), info };
    }))).sort((a, b) => a.name.localeCompare(b.name));
    const limited = await Promise.all(abilitiesOf(actor).map(async (a) => ({ ...await abilityRow(actor, a, this.#expanded.has(a.id)), pinned: pins.has(a.id) })));
    // Build's slots are the record of when each thing was taken; the other tabs read it from them.
    const levelSlots = this.#levelSlotsContext(editMode);
    const taken = levelsTaken(levelSlots);
    const byLevel = (type: string) => abilities.filter((a) => a.type === type).map((a) => ({ ...a, taken: taken.get(a.id ?? "") }))
      .sort((a, b) => (a.taken?.[0] ?? Infinity) - (b.taken?.[0] ?? Infinity) || a.name.localeCompare(b.name))
      .map((a) => ({ ...a, level: levelLabel(a.taken) }));
    const opportunity = opportunitySwitch(actor);
    const skill = (k: SkillKey) => ({ key: k, label: SKILLS[k].label, trained: s.isTrained(k), marked: s.skills[k].trained, free: s.skills[k].trained ? "" : s.trainedBy(k).join(", "), pinned: pins.has(`skill.${k}`), total: signed(s.skillTotals[k].total), tooltip: breakdownHtml(SKILLS[k].label, s.skillTotals[k]) });
    return Object.assign(context, {
      img: actor.img,
      portraitShape: s.appearance.portrait,
      name: actor.name,
      speciesName: species?.name ?? "No species", speciesImg: ownPicture(species?.img),
      sizeLabel: capitalise(s.size),
      // A species of several sizes (a droid, the Killik): the one this character is.
      sizeOptions: ((species?.system as { sizeChoices?: string[] } | undefined)?.sizeChoices ?? []).map((value) => ({ value, label: capitalise(value), selected: value === s.speciesSize })),
      sizeChosen: s.speciesSize !== "",
      classLine: Object.entries(s.classLevels).map(([id, n]) => `${actor.items.get(id)?.name ?? "Missing class"} ${n}`).join(" / "),
      level: s.level,
      bab: signed(s.bab),
      speeds: s.speeds.map(({ name, breakdown }) => ({ name: s.speeds.length > 1 ? name : "", feet: breakdown.total, tooltip: breakdownHtml(name ? `Speed, ${name}` : "Speed", breakdown) })),
      hp: {
        value: s.hp.value, max, temp: s.hp.temp, rests: max > 0 && s.hpState !== "dead", state: s.hpState, stateLabel: capitalise(s.hpState),
        percent: max > 0 ? Math.max(0, Math.min(100, Math.round((s.hp.value / max) * 100))) : 0,
        tooltip: breakdownHtml("Hit points", s.hpMax),
      },
      secondWind: {
        value: s.secondWind.value, max: s.secondWindMax.total, tooltip: breakdownHtml("Second Wind per day", s.secondWindMax),
        heals: s.healing.die ? `1d${s.healing.die} ${signed(s.healing.flat.total).replace(/^([+-])/, "$1 ")}` : "",
        healsTooltip: breakdownHtml(`Heals 1d${s.healing.die} +`, s.healing.flat),
        hidden: s.hpState === "dying" || s.hpState === "dead",
        dying: dyingContext(actor as Actor.Implementation),
        canUse: s.secondWind.value > 0 && s.healing.die > 0 && !cannotWind(s.conditions) && this.isEditable,
      },
      // First Aid from someone else (episode-vii, Healing): DC 20, or 30 while Dying. Not once Dead.
      firstAid: {
        heals: s.healing.die && s.hpState !== "dead" ? `1d${s.healing.die} ${signed(s.healing.flat.total).replace(/^([+-])/, "$1 ")}` : "",
        dc: firstAidDc(s.hpState === "dying"),
        canUse: this.isEditable,
      },
      defenses: [
        ...DEFENSES.map((d) => ({ key: d, label: DEFENSE_LABELS[d], total: s.defenses[d].total, tooltip: breakdownHtml(DEFENSE_LABELS[d], s.defenses[d]) })),
        { key: "maneuver", label: "DT+5", total: s.maneuver.total, tooltip: breakdownHtml("DT+5", s.maneuver) },
      ],
      // The one that helps most counts, which depends on the weapon, so the hover lists them all.
      damageReduction: s.damageReductions[0] ? {
        total: s.damageReductions[0].dr,
        tooltip: s.damageReductions.map((r) => `${r.name} ${r.dr}${r.bypass ? `, not against ${WEAPON_GROUPS[r.bypass as WeaponGroupKey] ?? r.bypass}` : ""}`).join("; ") + (s.damageReductions.length > 1 ? ". The one that helps most counts." : ""),
      } : null,
      pips: (Object.keys(PIP_RESOURCES) as PipResource[]).map((key) => {
        const value = s[key].value;
        const cap = PIP_RESOURCES[key].max(s);
        return { key, label: PIP_RESOURCES[key].label, value, max: cap, pips: Array.from({ length: Math.max(cap, value) }, (_, i) => ({ index: i, on: i < value })), pool: key === "destiny" ? { off: !canPool(s) || !this.isEditable } : null };
      }),
      forcePointsTooltip: breakdownHtml("Force Points per day", s.forcePointsPerDay),
      quickRolls: QUICK_ROLLS.map(skill),
      skills: SKILL_KEYS.map(skill),
      opportunity: {
        on: opportunity.on, count: opportunity.moment ? `${opportunity.left} of ${opportunity.limit} left` : "",
        tooltip: breakdownHtml("Attacks of Opportunity a round", s.opportunities),
      },
      flanking: { used: flankingUsed(), on: flankingSwitch(actor) },
      // Weapons, then the unarmed attack (dice/unarmed.ts), which every character has.
      attacks: [
        ...actor.items.filter((i) => i.type === "weapon").map((w) => ({ id: w.id ?? "", name: w.name, img: w.img, data: w.system as WeaponData & { damageTypes?: string[]; damageType?: string } })),
        ...(s.unarmed ? [{ id: UNARMED_ID, name: unarmedName(s.unarmed), img: UNARMED_PICTURE, data: s.unarmed }] : []),
      ].map(({ id, name, img, data }) => {
        const attack = s.attackFor(data, flankingTerms(actor, data.category), opportunity.on);
        const damage = s.damageFor(data, { opportunity: opportunity.on });
        const type = damageTypeOf(data);
        const types = data.damageTypes ?? [];
        // Worn gloves switch on and off from the Unarmed row's tag, Combat Gloves too, which are Physical either way.
        const gloves = id === UNARMED_ID && Boolean(s.unarmed?.gloveId);
        return {
          id, name, img, unproficient: s.proficiencyPenalty(data)[0]?.value ?? 0, attack: signed(attack.total), attackTooltip: breakdownHtml("Attack", attack), damage: damage.formula, damageTooltip: breakdownHtml("Damage", damage.flat, damageRowsFor(actor, s, data, name, { opportunity: opportunity.on }).dice),
          type, typeClass: type.toLowerCase(), opens: id !== UNARMED_ID, switchable: gloves || (crystalType(data) === null && (types.length > 1 || (types.length === 1 && !types.includes(type)))), pinned: pins.has(id),
          switchTooltip: gloves ? "Gloves: click to switch them on or off" : `Damage type: click to switch (${types.join(", ")})`,
        };
      }),
      editMode,
      abilityBuy: buy,
      pointBuy: { spent: spent ?? "-", budget: POINT_BUY_BUDGET, over: spent === null || spent > POINT_BUY_BUDGET, percent: spent === null ? 100 : Math.max(0, Math.min(100, (spent / POINT_BUY_BUDGET) * 100)) },
      abilities: ABILITIES.map((a) => {
        const base = s.abilities[a].base;
        const fixed = fixedAdjustments(s.speciesName, s.size)[a] ?? 0;
        const chosen = s.speciesChoice === a;
        const nextCost = base >= POINT_BUY_MAX ? null : (pointBuyCost(base + 1) ?? 0) - (pointBuyCost(base) ?? 0);
        const ups = increases.filter((x) => x === a).length;
        return {
          key: a, label: ABILITY_LABELS[a], base, value: s.scores[a].value, mod: signed(s.scores[a].mod), tooltip: breakdownHtml(ABILITY_LABELS[a], s.scores[a].breakdown),
          fixed: fixed ? signed(fixed) : "", chosen, speciesShown: fixed + (chosen ? 2 : 0) ? signed(fixed + (chosen ? 2 : 0)) : "",
          pickAllowed: speciesChoiceAllowed(a, s.size, droid), levelUps: ups ? signed(ups) : "",
          canRaise: nextCost !== null, canLower: base > 1, nextCostHint: nextCost === null ? `${POINT_BUY_MAX} is the most point buy allows` : `Next point costs ${nextCost}`,
        };
      }),
      speciesUnplaced: s.speciesChoice === "",
      defensePoints: {
        spent: pointsSpent, total: limits.total, each: limits.each,
        rows: DEFENSES.map((d) => ({
          key: d, label: DEFENSE_LABELS[d], points: s.defensePoints[d], total: s.defenses[d].total,
          canRaise: s.defensePoints[d] < limits.each && pointsSpent < limits.total, canLower: s.defensePoints[d] > 0,
        })),
      },
      trained: { marked: s.trainedSkillsMarked, allowed: s.trainedSkillsAllowed.total, over: s.trainedSkillsMarked > s.trainedSkillsAllowed.total, tooltip: breakdownHtml("Trained skills", s.trainedSkillsAllowed) },
      languages: {
        spoken: spokenLanguages(speech, trade.chosen, typed.filter((l) => l.key !== "vocabulator").map((l) => l.value), s.languages.other).join(", "),
        open: new Intl.ListFormat("en", { type: "disjunction" }).format(trade.options), other: s.languages.other, ownTrade: trade.own, unset: trade.unset, chosen: trade.chosen, linguist,
        ask: !editMode && !this.#pickingLanguage && languageUnset,
        binary: onlyBinary(speech), noneYet: Boolean(speech) && !speciesLanguage(speech), typed: typed.filter((l) => editMode || (this.#pickingLanguage && l.unset)).map((l) => ({ ...l, ...languageOptions(l.value) })),
        picker: trade.options.length > 0 && (editMode || (this.#pickingLanguage && trade.unset)),
        options: trade.options.map((l) => ({ value: l, selected: trade.chosen === l })),
      },
      understands: { shown: s.languageTier.understands, tooltip: breakdownHtml("INT for languages", s.languageTier.effectiveInt) },
      progression: s.progression.map((entry, i) => {
        const cls = actor.items.get(entry.class);
        const level = i + 1;
        const picks = this.#increasePicks.get(level) ?? [];
        const due = ABILITY_INCREASE_LEVELS.includes(level) && entry.increases.length < 2;
        const die = (cls?.system as { hitDie?: number } | undefined)?.hitDie ?? 0;
        return {
          level,
          className: cls?.name ?? "Missing class",
          img: ownPicture(cls?.img),
          classLevel: s.progression.slice(0, level).filter((e) => e.class === entry.class).length,
          hitPoints: i === 0 ? `${(cls?.system as { hpFirstLevel?: number } | undefined)?.hpFirstLevel ?? 0} (level 1)` : entry.hitPoints ? `${entry.hitPoints} (1d${die || "?"})` : "",
          hpEdit: editMode && i > 0 && die ? { die, average: averageHitDie(die), value: entry.hitPoints || "" } : null,
          increases: entry.increases.map((a) => ABILITY_LABELS[a as AbilityKey] ?? a).join(", "),
          increaseDue: due,
          increaseOptions: due ? ABILITIES.map((a) => ({ key: a, label: ABILITY_LABELS[a], picked: picks.includes(a) })) : [],
          increaseReady: picks.length === 2,
          isLast: i === s.progression.length - 1,
          slots: levelSlots[i] ?? [],
        };
      }),
      ...this.#topContext(editMode, levelSlots, species as Item.Implementation | undefined, [...typed.filter((l) => l.unset).map((l) => l.label), ...(trade.unset ? ["Trade language"] : [])]),
      levelUp: await this.#levelUpContext(),
      inventory: await this.#inventoryContext(droid),
      force: await this.#forceContext(taken),
      treeAccess: await this.#treeAccessContext(),
      effects: this.#effectsContext(),
      pins: this.#pinsContext(),
      stancePinned: pins.has("stance"),
      fullAttack: { ...fullAttackContext(actor), pinned: pins.has("fullAttack") },
      // Play lists what costs something to use or has limited uses, species traits and class abilities with them; the Talents & Feats tab lists every talent and feat.
      usable: [...abilities.filter((a) => a.action || a.uses.length), ...limited].sort((a, b) => a.name.localeCompare(b.name)),
      abilityLists: [
        { key: "talents", label: "Talents", rows: byLevel("talent"), empty: "No talents. Take one from a level on Build, or drag one from the Talents compendium." },
        { key: "feats", label: "Feats", rows: byLevel("feat"), empty: "No feats. Take one from a level on Build, or drag one from the Feats compendium." },
      ],
      problems: s.problems,
      biography: {
        source: s.details.biography ?? "",
        enriched: await foundry.applications.ux.TextEditor.implementation.enrichHTML(s.details.biography ?? "", { relativeTo: actor }),
      },
      editable: this.isEditable,
    });
  }

  /** Each tab part gets its own tab entry, whose cssClass carries "active". */
  override async _preparePartContext(partId: string, context: object, options: object) {
    const prepared = await super._preparePartContext(partId, context as never, options as never);
    const tabs = (prepared as { tabs?: Record<string, unknown> }).tabs;
    return Object.assign(prepared, { tab: tabs?.[partId] });
  }

  /** The sheet's settings gear in the title bar (mockup 1), for those who can edit the character. */
  override _getFrameButtons(options: never) {
    const buttons = super._getFrameButtons(options);
    if (this.isEditable) buttons.push({ icon: "fa-solid fa-gear", label: "Sheet settings", action: "sheetSettings" });
    return buttons;
  }

  static async #sheetSettings(this: CharacterSheet): Promise<void> {
    await openSheetSettings(this.actor as Actor.Implementation);
  }

  /** A redraw keeps what is being typed (typing.ts). */
  override _preSyncPartState(partId: string, newElement: HTMLElement, priorElement: HTMLElement, state: object): void {
    super._preSyncPartState(partId, newElement as never, priorElement as never, state as never);
    holdTyping(priorElement, state);
  }

  override _syncPartState(partId: string, newElement: HTMLElement, priorElement: HTMLElement, state: object): void {
    super._syncPartState(partId, newElement as never, priorElement as never, state as never);
    giveTyping(newElement, state);
  }

  override changeTab(...args: Parameters<foundry.applications.sheets.ActorSheetV2["changeTab"]>): void {
    super.changeTab(...args);
    markTabs(this.element);
  }

  /** The hit point box takes a total, -n or +n (hpEntry); anything else puts the value back. */
  override async _onRender(context: object, options: foundry.applications.sheets.ActorSheetV2.RenderOptions): Promise<void> {
    await super._onRender(context as never, options);
    this.element.dataset["mode"] = this.#editMode && this.isEditable ? "edit" : "play";
    // Foundry disables every control on a sheet the user cannot edit; these two only show something.
    for (const button of this.element.querySelectorAll<HTMLButtonElement>('[data-action="openItem"], [data-action="expand"]')) button.disabled = false;
    applyAccent(this.element, accentOf(this.actor as Actor.Implementation));
    // Right-click on a pinnable row pins or unpins it. The window element outlives renders, so the
    // listener is added once.
    if ((options as { isFirstRender?: boolean }).isFirstRender) {
      reportTyping(this.element);
      keyTabs(this.element);
      openTextOnClick(this.element);
      this.element.addEventListener("contextmenu", (event) => {
        const row = (event.target as HTMLElement).closest<HTMLElement>("[data-pin-id]");
        if (!row || row.classList.contains("pin-chip")) return;
        event.preventDefault();
        void this.#pin(row.dataset["pinId"] ?? "");
      });
      // "Another language" swaps the picker for a box. The form would save the option's empty value over the language set, so
      // the change is stopped on its way down, before the form hears it.
      this.element.addEventListener("change", (event) => {
        const input = event.target as HTMLSelectElement;
        const language = input.dataset["language"];
        if (!language || input.tagName !== "SELECT" || input.selectedOptions[0]?.dataset["another"] !== "true") return;
        event.stopPropagation();
        this.#typingLanguage.add(language);
        void this.render({ parts: ["build"] });
      }, { capture: true });
      // What an opened talent or feat was taken for: the one field a row saves on its item. And the full attack's picks.
      this.element.addEventListener("change", (event) => {
        const input = event.target as HTMLSelectElement;
        const pick = input.dataset["fullAttack"];
        const language = input.dataset["language"];
        // The form saves the value itself; a language typed swaps the box back for the picker.
        if (language) return void this.#typingLanguage.delete(language);
        if (pick && this.isEditable) return void pickFullAttack(this.actor as Actor.Implementation, { [pick]: pick === "extra" ? Number(input.value) : input.value });
        const item = this.actor.items.get(input.closest<HTMLElement>(".feat-info")?.closest<HTMLElement>("[data-item-id]")?.dataset["itemId"] ?? "");
        if (item && this.isEditable) void item.update({ "system.choice": input.value } as never);
      });
    }
    // A class from the compendium is chosen from a select, which reports a change rather than a click.
    const classSelect = this.element.querySelector<HTMLSelectElement>("select.level-class");
    classSelect?.addEventListener("change", async () => {
      const option = classSelect.selectedOptions[0];
      if (!option?.value) return;
      await this.#chooseClass({ name: option.text, die: Number(option.dataset["die"]) || 0, uuid: option.value });
    });
    for (const box of this.element.querySelectorAll<HTMLInputElement>("input[data-level-hp]")) box.addEventListener("change", async () => {
      const level = Number(box.dataset["levelHp"]);
      const die = Number(box.dataset["die"]);
      const next = hitDieEntry(box.value, die);
      if (next !== null) return this.#saveLevelHp(level, next);
      ui.notifications?.warn(`Level ${level}'s hit points are a whole number from 1 to ${die}, before Constitution.`);
      await this.render({ parts: ["build"] });
    });
    const input = this.element.querySelector<HTMLInputElement>("input.hp-input");
    input?.addEventListener("change", async () => {
      const actor = this.actor as Actor.Implementation;
      const current = (actor.system as CharacterModel).hp.value;
      const next = hpEntry(input.value, current);
      if (next === null || next === current) input.value = String(current);
      else await actor.update({ system: { hp: { value: next } } });
    });
  }

  static async #toggleFlanking(this: CharacterSheet): Promise<void> {
    clickFlanking(this.actor as Actor.Implementation);
    redrawAttacks();
  }

  static async #toggleOpportunity(this: CharacterSheet): Promise<void> {
    clickOpportunity(this.actor as Actor.Implementation);
    redrawAttacks();
  }

  /** A weapon's name opens its window, and in Edit mode the pencil on anything else does. */
  static async #openItem(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const item = this.actor.items.get(target.dataset["itemId"] ?? "");
    if (item) await HolocronItemSheet.open(item as Item.Implementation);
  }

  static async #attack(this: CharacterSheet, event: PointerEvent, target: HTMLElement): Promise<void> {
    const weapon = weaponOf(this.actor as Actor.Implementation, target.dataset["itemId"] ?? "");
    if (weapon) await attackButton(this.actor as Actor.Implementation, weapon, event.shiftKey);
  }

  static async #damage(this: CharacterSheet, event: PointerEvent, target: HTMLElement): Promise<void> {
    const weapon = weaponOf(this.actor as Actor.Implementation, target.dataset["itemId"] ?? "");
    if (weapon) await damageButton(this.actor as Actor.Implementation, weapon, event.shiftKey);
  }

  /** The Play tab's damage-type tag steps through the weapon's own types (mockup 1: the blaster's Energy / Stun), and back to them from another. */
  static async #cycleDamageType(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    // The unarmed attack's tag is its worn gloves' switch (rules/unarmed.ts).
    if (target.dataset["itemId"] === UNARMED_ID) {
      const glove = this.actor.items.get((this.actor.system as CharacterModel).unarmed?.gloveId ?? "");
      if (glove) await glove.update({ "system.switchedOff": !(glove.system as { switchedOff?: boolean }).switchedOff } as never);
      return;
    }
    const weapon = this.actor.items.get(target.dataset["itemId"] ?? "");
    const data = weapon?.system as { damageTypes?: string[]; damageType?: string } | undefined;
    const types = data?.damageTypes ?? [];
    const next = types[(types.indexOf(damageTypeOf(data ?? {})) + 1) % types.length];
    if (!weapon || !next) return;
    await weapon.update({ system: { damageType: next } } as never);
  }

  /** Capacity, and the gear lists by type. Droid systems show only for a droid species (mockup 1). */
  async #inventoryContext(droid: boolean) {
    const s = this.actor.system as CharacterModel;
    const bar = (used: number, b: { total: number }, label: string) => ({
      used, total: b.total, over: used > b.total, percent: b.total > 0 ? Math.min(100, Math.round((used / b.total) * 100)) : used ? 100 : 0, tooltip: breakdownHtml(label, b as never),
    });
    const of = (type: string) => this.actor.items.filter((i) => i.type === type).sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
    const carried = (i: Item.Implementation) => {
      const sys = i.system as { slot?: SlotSize; carry?: Carry; quantity?: number; integrated?: boolean; unarmed?: string; worn?: boolean };
      return { id: i.id, name: i.name, idle: idleMark(i.type, i.name), gloves: Boolean(sys.unarmed), worn: sys.worn === true, size: SLOT_LABELS[sys.slot ?? "light"], quantity: sys.quantity, integrated: sys.integrated === true, carry: sys.carry ?? "carried", carryLabel: CARRY_LABELS[sys.carry ?? "carried"] };
    };
    return {
      light: bar(s.slotsUsed.light, s.slots.light, "Light slots"),
      kit: bar(s.slotsUsed.kit, s.slots.kit, "Kit slots"),
      weapons: of("weapon").map((i) => ({ ...carried(i as Item.Implementation), img: i.img })),
      equipment: await Promise.all(of("equipment").map(async (i) => ({
        ...carried(i as Item.Implementation), img: ownPicture(i.img), info: this.#expanded.has(i.id ?? "") ? await equipmentInfo(i as Item.Implementation, this.actor as Actor.Implementation) : null,
      }))),
      armor: await Promise.all(of("armor").map(async (i) => ({
        id: i.id, name: i.name, img: i.img, worn: (i.system as { worn?: boolean }).worn === true, unproficient: !s.armorProficient,
        info: this.#expanded.has(i.id ?? "") ? await armorInfo(i as Item.Implementation, this.actor as Actor.Implementation) : null,
      }))),
      droidSystems: droid ? await Promise.all(of("droidSystem").map(async (i) => ({
        id: i.id, name: i.name, idle: idleMark(i.type, i.name), img: ownPicture(i.img), installed: (i.system as { installed?: boolean }).installed === true,
        size: SLOT_LABELS[(i.system as { slot?: SlotSize }).slot ?? "light"], hidden: (i.system as { hidden?: boolean }).hidden === true,
        info: this.#expanded.has(i.id ?? "") ? await recordInfo(i as Item.Implementation, this.actor as Actor.Implementation) : null,
      }))) : null,
      credits: s.credits,
    };
  }

  /** The top card: the species, a droid's job with it, the classes, and what is still to choose. */
  #topContext(editMode: boolean, levelSlots: { level: number; kind: string; label: string; cls: string; canFill: boolean }[][], species: Item.Implementation | undefined, languages: string[]) {
    const s = this.actor.system as CharacterModel;
    const systems = this.actor.items.filter((i) => i.type === "droidSystem"), installed = systems.filter((i) => (i.system as { installed?: boolean }).installed);
    const degree = species ? DROID_DEGREES[species.name ?? ""] : undefined;
    const buys = s.abilityEntry === "buy", spent = pointBuySpent(ABILITIES.map((a) => s.abilities[a].base)), unbought = buys && spent === null;
    const budget = buys ? POINT_BUY_BUDGET - (spent ?? POINT_BUY_BUDGET) : 0;
    const affordable = ABILITIES.some((a) => { const base = s.abilities[a].base; return base < POINT_BUY_MAX && (pointBuyCost(base + 1) ?? 0) - (pointBuyCost(base) ?? 0) <= budget; });
    const points = defensePointLimits(s.level).total - DEFENSES.reduce((n, d) => n + s.defensePoints[d], 0);
    const skills = s.trainedSkillsAllowed.total - s.trainedSkillsMarked;
    const due = s.progression.flatMap((entry, i) => (ABILITY_INCREASE_LEVELS.includes(i + 1) && entry.increases.length < 2 ? [i + 1] : []));
    const open = levelSlots.flat().filter((slot) => slot.canFill);
    const unsized = Boolean((species?.system as { sizeChoices?: string[] } | undefined)?.sizeChoices?.length) && s.speciesSize === "";
    const left = [
      ...(species ? [] : [{ to: "identity", label: "Species", text: "not chosen" }]),
      ...(unsized ? [{ to: "identity", label: "Size", text: "not chosen" }] : []),
      ...(species && s.speciesChoice === "" ? [{ to: "abilities", label: "Species", text: "+2 to one ability" }] : []),
      ...(unbought ? [{ to: "abilities", label: "Point buy", text: `a score above ${POINT_BUY_MAX}` }] : budget < 0 ? [{ to: "abilities", label: "Point buy", text: `${-budget} over` }]
        : affordable ? [{ to: "abilities", label: "Point buy", text: `${budget} left` }] : []),
      ...(points ? [{ to: "defense-points", label: "Defense points", text: points > 0 ? `${points} left` : `${-points} over` }] : []),
      ...due.map((level) => ({ to: "progression", label: `Level ${level} abilities`, text: "+1 and +1" })),
      ...languages.map((label) => ({ to: "languages", label, text: "not chosen" })),
    ];
    return {
      hasSpecies: Boolean(species), job: degree?.job ?? "", jobLine: degree?.line ?? "",
      classes: Object.entries(s.classLevels).map(([id, levels]) => {
        const item = this.actor.items.get(id);
        const hitPoints = s.progression.length === 1 && s.progression[0]?.class === id ? (item?.system as { hpFirstLevel?: number } | undefined)?.hpFirstLevel ?? 0 : 0;
        return { name: item?.name ?? "Missing class", img: ownPicture(item?.img), levels, hitPoints };
      }),
      choices: { open: open.map((slot) => ({ ...slot, label: `Level ${slot.level} ${slot.label.toLowerCase()}` })), left, any: open.length > 0 || left.length > 0 || skills > 0, skills: skills > 0 },
      systems: s.droid ? {
        text: [...(installed.length ? [`${installed.length} installed`] : []), ...(systems.length > installed.length ? [`${systems.length - installed.length} removed`] : [])].join(", ") || "Add",
        names: installed.map((i) => i.name).join(", "),
      } : null,
      making: this.#making && editMode, levelling: this.#levelUp !== null && editMode && s.progression.length > 0, onlyLevel: s.progression.length === 1,
    };
  }

  /** The class choice before level 1, the level-up row's classes, or the hit point choice for the chosen class. */
  async #levelUpContext() {
    const state = this.#levelUp;
    const s = this.actor.system as CharacterModel;
    if (!this.isEditable) return null;
    if (!s.progression.length) {
      const index = await game.packs?.get(CLASS_PACK)?.getIndex({ fields: ["system.category", "system.hitDie", "system.hpFirstLevel", "system.trainedSkills"] });
      const first = [...(index ?? [])].map((e) => ({ uuid: e.uuid, name: e.name ?? "", ...(e as unknown as { img: string; system: { category: string; hitDie: number; hpFirstLevel: number; trainedSkills: number } }) }))
        .filter((c) => c.system.category === "base").sort((a, b) => a.name.localeCompare(b.name))
        .map((c) => ({ uuid: c.uuid, name: c.name, img: ownPicture(c.img), ...c.system, line: BASE_CLASS_LINES[c.name] ?? "" }));
      return { step: "first", level: 1, first, packMissing: !index };
    }
    if (!state) return null;
    const next = s.level + 1;
    if (state.step === "hp") {
      const average = averageHitDie(state.ref.die);
      return { step: "hp", level: next, name: state.ref.name, die: state.ref.die, average, conMod: signed(s.scores.con.mod) };
    }
    const taken = Object.keys(s.classLevels).map((id) => {
      const item = this.actor.items.get(id);
      return { id, name: item?.name ?? id, nextLevel: (s.classLevels[id] ?? 0) + 1 };
    });
    const takenNames = new Set(taken.map((t) => t.name));
    const pack = game.packs?.get(CLASS_PACK);
    const index = pack ? await pack.getIndex({ fields: ["system.category", "system.hitDie"] }) : [];
    const others = [...index].filter((e) => !takenNames.has(e.name ?? ""))
      .map((e) => {
        const system = (e as { system?: { category?: string; hitDie?: number } }).system;
        return { uuid: e.uuid, name: e.name ?? "", die: system?.hitDie ?? 0, base: system?.category === "base" };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    return { step: "class", level: next, taken, base: others.filter((o) => o.base), prestige: others.filter((o) => !o.base), packMissing: !pack };
  }

  /**
   * The Force tab: Use the Force, the Dark Side track (set by hand; Fallen from the maximum on), powers
   * with their ready copies, and techniques and secrets against the slots the class levels give.
   */
  async #forceContext(taken: Map<string, number[]>) {
    const actor = this.actor as Actor.Implementation;
    const s = actor.system as CharacterModel;
    const byName = (a: Item.Implementation, b: Item.Implementation) => (a.name ?? "").localeCompare(b.name ?? "");
    const items = (type: string) => (actor.items.filter((i) => i.type === type) as Item.Implementation[]).sort(byName);

    const trainings = actor.items.filter((i) => i.type === "feat" && i.name === "Force Training").length;
    const perTraining = forcePowersKnown(1, s.scores.int.mod);
    const powers = await Promise.all(items("forcePower").map(async (p) => {
      const d = p.system as unknown as PowerFields;
      return {
        id: p.id, name: p.name, idle: idleMark(p.type, p.name), img: ownPicture(p.img), level: levelLabel(taken.get(p.id ?? "")), copies: d.copies, pinned: s.pins.includes(p.id ?? ""),
        pips: Array.from({ length: d.copies }, (_, i) => ({ index: i, number: i + 1, on: i < d.ready })),
        tags: d.descriptors.map((k) => FORCE_DESCRIPTORS[k]), action: actionTag(d.action), actionTitle: d.action,
        info: this.#expanded.has(p.id ?? "") ? await powerInfo(p, actor) : null,
      };
    }));
    const copies = powers.reduce((n, p) => n + p.copies, 0);
    const known = forcePowersKnown(trainings, s.scores.int.mod);

    // Technique and secret slots: each class's slot levels reached by the levels taken in it.
    const classes = Object.entries(s.classLevels).map(([id, levels]) => ({ levels, system: actor.items.get(id)?.system as { techniqueLevels?: number[]; secretLevels?: number[] } | undefined }));
    const feature = async (key: "techniques" | "secrets", category: string, slotKey: "techniqueLevels" | "secretLevels", label: string, plural: string, empty: string) => {
      const list = items("feature").filter((f) => (f.system as { category?: string }).category === category);
      const slots = featureSlots(classes.map((c) => ({ levels: c.levels, slotLevels: c.system?.[slotKey] ?? [] })));
      return {
        key, label, plural, empty, slots, count: list.length, over: list.length > slots,
        items: await Promise.all(list.map(async (f) => ({
          id: f.id, name: f.name, idle: idleMark(f.type, f.name), img: ownPicture(f.img), level: levelLabel(taken.get(f.id ?? "")), power: (f.system as { power?: string }).power ?? "", pinned: s.pins.includes(f.id ?? ""),
          info: this.#expanded.has(f.id ?? "") ? await featureInfo(f) : null,
        }))),
      };
    };
    const features = [
      await feature("techniques", "forceTechnique", "techniqueLevels", "Force Techniques", "techniques", "None yet. Force Adept, Jedi Knight, Sith Apprentice and Imperial Legionnaire earn one at each even class level."),
      await feature("secrets", "forceSecret", "secretLevels", "Force Secrets", "secrets", "None yet. Force Disciple, Jedi Master and Sith Lord earn one at each of class levels 2 to 5."),
    ];

    // One line naming what is still to choose, opening the browser on the first of them.
    const waiting = [
      { n: known - copies, noun: "Force power", target: "powers" },
      ...features.map((f) => ({ n: f.slots - f.count, noun: f.key === "techniques" ? "Force technique" : "Force secret", target: f.key })),
    ].filter((w) => w.n > 0);
    const pending = waiting.length ? { target: waiting[0]?.target, text: `${waiting.map((w) => `${w.n} ${w.noun}${w.n === 1 ? "" : "s"}`).join(" and ")} to choose` } : null;

    const max = s.darkSideMax;
    const value = Math.min(s.darkSide.value, max);
    return {
      utf: { total: signed(s.skillTotals.useTheForce.total), tooltip: breakdownHtml("Use the Force", s.skillTotals.useTheForce) },
      darkSide: {
        value, max, fallen: s.fallen, gm: game.user.isGM,
        tooltip: `<div class="tip-title">Dark Side maximum ${max}</div><div class="tip-foot">Half of WIS ${s.scores.wis.value}, rounded up.</div>`,
        // Shade per pip from its position on the track (Bryan's fork design, mockup 1).
        pips: Array.from({ length: max + 1 }, (_, i) => {
          const t = max > 0 ? i / max : 0;
          const curve = 1 - (1 - t) ** 2;
          const depth = (curve + t) / 2;
          return { value: i, on: i <= value, current: i === value, shade: `hsl(0 ${Math.round(curve * 100)}% ${Math.round(100 - depth * 72)}%)` };
        }),
      },
      known: {
        copies, max: known, over: copies > known,
        tooltip: `<div class="tip-title">Force powers known ${known}</div><table><tr><td>Force Training &times; ${trainings}</td><td></td></tr><tr><td>1 + INT mod each (at least 1)</td><td>${trainings} &times; ${perTraining}</td></tr></table>`,
      },
      powers, features, pending,
    };
  }

  /**
   * The Talent tree access card: the Jedi tradition, each group's trees (removable in Edit mode),
   * trees added by hand, and the banned list. The trees to add are every tree in the Talents
   * compendium the character cannot already use.
   */
  async #treeAccessContext() {
    const s = this.actor.system as CharacterModel;
    const input = s.accessInput;
    const effective = accessibleTrees(input);
    const tradition = TRADITIONS[input.tradition];
    const index = await game.packs?.get("holocron.talents")?.getIndex({ fields: ["system.tree"] } as never);
    const allTrees = [...new Set([...(index ?? [])].map((e) => (e as { system?: { tree?: string } }).system?.tree ?? "").filter(Boolean))].sort();
    return {
      total: effective.size,
      jedi: input.classes.some((c) => c.name === "Jedi"),
      traditions: Object.entries(TRADITIONS).map(([value, t]) => ({ value, label: t.species ? `${t.label} (${t.species} only)` : t.label, selected: value === input.tradition })),
      traditionLabel: tradition?.label ?? "",
      picks: tradition?.pick?.map((value) => ({ value, selected: value === input.traditionTree })) ?? null,
      pickChosen: Boolean(tradition?.pick?.includes(input.traditionTree)),
      species: tradition?.species ?? "",
      groups: accessGroups(input).map((g) => ({ label: g.label, trees: g.trees.map((name) => ({ name, removed: input.removed.includes(name), own: name === input.degree })) })),
      added: input.added,
      banned: [...BANNED_TREES].join(", "),
      addable: allTrees.filter((t) => !effective.has(t)),
    };
  }

  /**
   * Pinned chips, in pin order. Only ids that still name an item (or a skill, "stance", "fullAttack") become chips, so a
   * deleted item drops out; each chip says what clicking it does, which is what its row's main button does.
   */
  #pinsContext() {
    const s = this.actor.system as CharacterModel;
    return s.pins.flatMap((id) => {
      if (id === "stance") return [{ id, name: "Defensive Stance", hint: "Enter or leave the stance" }];
      if (id === "fullAttack") return [{ id, name: "Full Attack", hint: "Start or end a full attack" }];
      const skill = pinnedSkill(id);
      if (skill) return [{ id, name: SKILLS[skill].label, hint: "Roll (Shift: no dialog)" }];
      const actor = this.actor as Actor.Implementation, item = weaponOf(actor, id);
      const ability = item ? undefined : abilityOf(actor, id);
      if (ability) return [{ id, name: ability.use.name, hint: useHint([ability.use]) }];
      if (!item || !(item.type in PIN_HINTS)) return [];
      return [{ id, name: item.name, idle: idleMark(item.type, item.name), hint: hasUse(actor, item) ? useHint(usesOf(actor, item)) : PIN_HINTS[item.type as keyof typeof PIN_HINTS] }];
    });
  }

  /**
   * The Effects tab: the conditions with their switches, effects on the character itself with their time left, and the
   * effects its items carry. Each effect's text is written from its changes (effects/describe.ts).
   */
  #effectsContext() {
    const actor = this.actor as Actor.Implementation;
    // A choice feat's "{choice}" is shown filled with the item's choice, as the effect applies it.
    const text = (e: ActiveEffect.Implementation) => {
      const choice = ((e.parent as { system?: { choice?: string } } | null)?.system?.choice) ?? "";
      return ((e.system as unknown as { changes?: ChangeLike[] }).changes ?? []).map((c) => describeChange({ ...c, key: fillChoice(c.key, choice) ?? c.key })).join("; ");
    };
    const own = actor.effects.contents as ActiveEffect.Implementation[];
    const conditions = CONDITIONS.map(({ id, name, text }) => ({ id, name, text, on: actor.statuses.has(id) }));
    const remaining = (e: ActiveEffect.Implementation) => {
      const d = e.duration as unknown as { remaining: number; label: string };
      const expiry = (e._source as { duration?: { expiry?: string | null } }).duration?.expiry;
      if (Number.isFinite(d.remaining)) return d.label;
      const event = expiry ? (ActiveEffect.EXPIRY_EVENTS as Record<string, string>)[expiry] : undefined;
      return event ? `Until ${game.i18n?.localize(event) ?? event}` : "";
    };
    const items: { id: string; name: string; text: string; inactive: string }[] = [];
    for (const item of actor.items) {
      for (const e of item.effects as unknown as ActiveEffect.Implementation[]) {
        if (!e.transfer) continue;
        items.push({ id: e.id ?? "", name: e.name === item.name ? item.name : `${item.name}: ${e.name}`, text: text(e), inactive: e.disabled ? "Disabled" : e.isSuppressed ? "Not in use" : "" });
      }
    }
    return {
      conditions,
      stance: conditions.find((c) => c.id === STANCE),
      // The hit point state and the conditions have their own rows under Conditions.
      timed: own.filter((e) => !isHpState(e) && !isCondition(e)).map((e) => ({ id: e.id, name: e.name, text: text(e), remaining: remaining(e), expired: (e.duration as unknown as { expired?: boolean }).expired === true }))
        .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "")),
      items: items.sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  /** Records the chosen class; level 1 is taken at once (its hit points are the class's), later levels ask for hit points. */
  async #chooseClass(ref: ClassRef): Promise<void> {
    if ((this.actor.system as CharacterModel).progression.length === 0) {
      this.#levelUp = null;
      await this.#takeLevel(ref, 1, 0);
      return;
    }
    this.#levelUp = { step: "hp", ref };
    await this.render();
  }

  /**
   * Each level's slots (rules/slots.ts), filled from the items that record the slot they filled. A
   * base class's starting feat shows as granted at that class's first level; the feat item it names
   * is granted, not a pick, so a slot it once filled shows empty again (rulings.md, Classes).
   */
  #levelSlotsContext(editMode: boolean) {
    const actor = this.actor as Actor.Implementation;
    const s = actor.system as CharacterModel;
    const counts = new Map<string, number>();
    const levels = s.progression.map((entry, i) => {
      const cls = actor.items.get(entry.class);
      const sys = cls?.system as { category?: string; techniqueLevels?: number[]; secretLevels?: number[]; startingFeat?: string } | undefined;
      const classLevel = (counts.get(entry.class) ?? 0) + 1;
      counts.set(entry.class, classLevel);
      return {
        info: { level: i + 1, classLevel, base: sys?.category === "base", abilities: classAbilityTree(cls?.name ?? "") !== null, techniqueLevels: sys?.techniqueLevels ?? [], secretLevels: sys?.secretLevels ?? [] },
        className: cls?.name ?? "", startingFeat: sys?.category === "base" && classLevel === 1 ? sys.startingFeat ?? "" : "",
      };
    });
    const granted = new Map<number, Item.Implementation>();
    for (const l of levels) {
      const feat = l.startingFeat ? actor.items.find((i) => i.type === "feat" && i.name === l.startingFeat) as Item.Implementation | undefined : undefined;
      if (feat) granted.set(l.info.level, feat);
    }
    const grantedIds = new Set([...granted.values()].map((i) => i.id));
    const picks: Pick[] = actor.items.contents.flatMap((i) => {
      const slot = i.getFlag("holocron", "slot");
      if (!slot || grantedIds.has(i.id) || !["feat", "talent", "feature"].includes(i.type)) return [];
      return [{ id: i.id ?? "", name: nameWithChoice(i), level: slot.level, kind: slot.kind as SlotKind, tree: (i.system as { tree?: string }).tree ?? "" }];
    });
    const species = actor.items.find((i) => i.type === "species");
    const speciesBonusFeat = ((species?.system as { traits?: { name: string }[] } | undefined)?.traits ?? []).some((t) => t.name === "Bonus Feat");
    const powers = actor.items.filter((i) => i.type === "forcePower").sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""))
      .flatMap((p) => {
        const at = powerLevels(p as Item.Implementation);
        return Array.from({ length: (p.system as { copies?: number }).copies ?? 1 }, (_, i) => ({ id: p.id ?? "", name: p.name ?? "", ...(at[i] !== undefined && { level: at[i] }) }));
      });
    const slots = progressionSlots(levels.map((l) => l.info), picks, { speciesBonusFeat, powersPerTraining: forcePowersKnown(1, s.scores.int.mod), powers });
    const idle = (id: string) => { const item = actor.items.get(id); return item ? idleMark(item.type, item.name) : ""; };
    return slots.map((row, i) => {
      const level = levels[i];
      const startingFeat = level ? granted.get(level.info.level) : undefined;
      return [
        ...(startingFeat ? [{ label: "Starting feat", granted: true, filled: { id: startingFeat.id ?? "", name: startingFeat.name, idle: "", tree: "" }, kind: "", level: i + 1, cls: "", canFill: false }] : []),
        ...row.map((slot) => ({ ...slot, filled: slot.filled && { ...slot.filled, idle: idle(slot.filled.id) }, granted: false, level: i + 1, cls: level?.className ?? "", canFill: editMode && !slot.filled })),
      ];
    });
  }

  /** Changes the levels, which an update replaces as a whole. `change` returns false for no change. */
  #editProgression(change: (progression: ReturnType<CharacterModel["toObject"]>["progression"]) => boolean): Promise<void> {
    return inTurn(this.actor, async () => {
      const progression = (this.actor.system as CharacterModel).toObject().progression;
      if (this.isEditable && change(progression)) await this.actor.update({ "system.progression": progression } as never);
    });
  }

  /** Adds this level: the class item from the compendium if the character does not have it, then the progression entry. */
  async #takeLevel(ref: ClassRef, level: number, hitPoints: number): Promise<void> {
    if (this.#taking) return;
    this.#taking = true;
    try {
      await this.#addLevel(ref, level, hitPoints);
    } finally {
      this.#taking = false;
    }
  }

  async #addLevel(ref: ClassRef, level: number, hitPoints: number): Promise<void> {
    let itemId = ref.itemId;
    if (!itemId && ref.uuid) {
      const source = await fromUuid(ref.uuid) as Item.Implementation | null;
      if (!source) return void ui.notifications?.error(`Holocron: ${ref.name} is not in the Classes compendium.`);
      const [created] = await this.actor.createEmbeddedDocuments("Item", [source.toObject()]);
      itemId = created?.id ?? undefined;
    }
    if (!itemId) return;
    if (!this.actor.items.has(itemId)) return void ui.notifications?.warn(`${ref.name} was taken off this character. Choose the class again.`);
    const cls = itemId;
    let first = false;
    await this.#editProgression((progression) => {
      if (progression.length !== level - 1) return false;
      first = !progression.some((e) => e.class === cls);
      progression.push({ class: cls, hitPoints, increases: [], destiny: true });
      return true;
    });
    if (first) await grantStartingFeat(this.actor as Actor.Implementation, cls);
    if (!(await this.#gainDestiny(1))) {
      await this.#editProgression((progression) => {
        const entry = progression[level - 1];
        if (entry) entry.destiny = false;
        return Boolean(entry);
      });
    }
    // A level is taken on a rest (rulings.md, Hit points and healing), and a new character starts rested.
    if ((this.actor.system as CharacterModel).hpState === "dead") return;
    await longRest(this.actor as Actor.Implementation, { chat: false });
    this.#startingHp = (this.actor.system as CharacterModel).hp.value;
  }

  /** "You also gain 1 Destiny Point per level", up to the maximum (episode-vii). A level removed takes its own back. Whether the points changed. */
  async #gainDestiny(points: number): Promise<boolean> {
    let changed = false;
    await inTurn(this.actor, async () => {
      const { destiny, destinyMax } = this.actor.system as CharacterModel;
      const next = Math.max(0, Math.min(destinyMax, destiny.value + points));
      changed = next !== destiny.value;
      if (changed) await this.actor.update({ "system.destiny.value": next } as never);
    });
    return changed;
  }

  static async #levelUpStart(this: CharacterSheet): Promise<void> {
    if (!this.isEditable) return;
    this.#levelUp = { step: "class" };
    await this.render();
  }

  static async #levelUpCancel(this: CharacterSheet): Promise<void> {
    this.#levelUp = null;
    await this.render();
  }

  /** A class the character already has, or one of the classes level 1 can be. */
  static async #levelClass(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const { uuid, name, die } = target.dataset;
    if (uuid) return this.#chooseClass({ name: name ?? "", die: Number(die) || 0, uuid });
    const item = this.actor.items.get(target.dataset["classId"] ?? "");
    if (item?.type !== "class") return;
    await this.#chooseClass({ name: item.name ?? "", die: (item.system as { hitDie?: number }).hitDie ?? 0, itemId: item.id ?? undefined });
  }

  /** Hit points for the new level: the average, or a roll posted to chat (rulings.md, Hit points and healing). */
  static async #levelHp(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const state = this.#levelUp;
    if (state?.step !== "hp") return;
    const { ref } = state;
    const level = (this.actor.system as CharacterModel).level + 1;
    // Cleared first, so a second click takes and rolls nothing.
    this.#levelUp = null;
    const hitPoints = await this.#hitDie(target.dataset["mode"], level, ref);
    if (hitPoints !== null) return this.#takeLevel(ref, level, hitPoints);
    this.#levelUp = state;
    await this.render();
  }

  /** The average, or with mode "roll" a roll posted to chat. At the table the die's face is entered; closing the entry gives null. */
  async #hitDie(mode: string | undefined, level: number, cls: { name: string; die: number }): Promise<number | null> {
    if (mode !== "roll") return averageHitDie(cls.die);
    let formula = `1d${cls.die}`;
    if (rollsAtTable(this.actor as Actor.Implementation)) {
      const entry = await askTable({ title: `Level ${level} hit points`, what: formula, faceLabel: `d${cls.die} face`, faces: cls.die, modifier: 0, allowTotal: false });
      if (!entry) return null;
      if (entry !== "foundry") formula = enteredDice(formula, entry.face ?? 0);
    }
    const roll = await new Roll(formula).evaluate();
    await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor: this.actor as Actor.Stored }), flavor: `Level ${level} hit points (${cls.name})`, flags: { holocron: { hitDie: level } } } as never);
    return roll.total ?? null;
  }

  /** Edit mode: a taken level's hit points again, at the average or rolled. */
  static async #setLevelHp(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    if (!this.#editMode || !this.isEditable) return;
    const level = Number(target.dataset["level"]);
    const cls = this.actor.items.get((this.actor.system as CharacterModel).progression[level - 1]?.class ?? "");
    if (!cls) return;
    const hitPoints = await this.#hitDie(target.dataset["mode"], level, { name: cls.name ?? "", die: (cls.system as { hitDie: number }).hitDie });
    if (hitPoints !== null) await this.#saveLevelHp(level, hitPoints);
  }

  #saveLevelHp(level: number, hitPoints: number): Promise<void> {
    return this.#editProgression((progression) => {
      const entry = progression[level - 1];
      if (entry) entry.hitPoints = hitPoints;
      return Boolean(entry);
    });
  }

  /**
   * Whether what was taken at a level goes with it: true or false, or null to leave the level. Kept, it fills the level's
   * slots again when the level is taken again, as when a class is changed.
   */
  async #askPicks(level: number): Promise<boolean | null> {
    const { whole, copies } = picksFrom(this.actor as Actor.Implementation, level);
    const names = [...whole.map(nameWithChoice), ...copies.map(({ power }) => `${power.name} (a copy)`)].sort((a, b) => a.localeCompare(b));
    if (!names.length) return true;
    const answer = await foundry.applications.api.DialogV2.wait({
      renderOptions: dialogWindow(),
      window: { title: `Remove level ${level}` },
      content: `<p>Taken at level ${level}:</p><ul>${names.map((n) => `<li>${foundry.utils.escapeHTML(n)}</li>`).join("")}</ul><p>Kept, they fill the same slots when level ${level} is taken again.</p>`,
      buttons: [{ action: "remove", label: "Remove them", default: true }, { action: "keep", label: "Keep them" }, { action: "cancel", label: "Cancel" }],
      rejectClose: false,
    } as never) as unknown;
    return answer === "remove" ? true : answer === "keep" ? false : null;
  }

  /** Removes the level on the button if it is still the last, with what was taken at it, and its class when that was the class's only level. */
  static async #removeLevel(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const level = Number(target.dataset["level"]);
    if (!this.isEditable || level < 1 || (this.actor.system as CharacterModel).progression.length !== level) return;
    const picks = await this.#askPicks(level);
    if (picks === null) return;
    // A level-up under way counted on this level, and may have picked the class that goes with it.
    this.#levelUp = null;
    let gone = "", removed = false, gained = true;
    await this.#editProgression((progression) => {
      if (progression.length !== level) return false;
      const last = progression.pop(), cls = last?.class ?? "";
      gained = last?.destiny ?? true;
      if (!progression.some((entry) => entry.class === cls) && this.actor.items.has(cls)) gone = cls;
      return removed = true;
    });
    if (!removed) return;
    if (gone) await removeClasses(this.actor as Actor.Implementation, [gone]);
    if (picks) await removePicks(this.actor as Actor.Implementation, level);
    // With no point of its own it takes none, but the maximum may be lower without it.
    await this.#gainDestiny(gained ? -1 : 0);
    // The hit points the level added go with it. Without a class there are none, and taking level 1 again starts at full.
    const { hp, hpMax, progression } = this.actor.system as CharacterModel, left = progression.length ? Math.min(hp.value, hpMax.total) : 0;
    this.#startingHp = progression.length && hp.value === this.#startingHp ? left : null;
    if (left !== hp.value) await this.actor.update({ "system.hp.value": left } as never);
  }

  /** Picks or unpicks an ability for a level's +1 and +1: two different abilities. */
  static async #increasePick(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const level = Number(target.dataset["level"]);
    const a = target.dataset["ability"] as AbilityKey;
    if (!ABILITY_INCREASE_LEVELS.includes(level) || !ABILITIES.includes(a)) return;
    const picks = this.#increasePicks.get(level) ?? [];
    const next = picks.includes(a) ? picks.filter((x) => x !== a) : picks.length < 2 ? [...picks, a] : picks;
    this.#increasePicks.set(level, next);
    await this.render();
  }

  static async #increaseSave(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const level = Number(target.dataset["level"]);
    const picks = this.#increasePicks.get(level) ?? [];
    if (picks.length !== 2 || picks[0] === picks[1]) return;
    this.#increasePicks.delete(level);
    await this.#editProgression((progression) => {
      const entry = progression[level - 1];
      if (entry) entry.increases = [...picks];
      return Boolean(entry);
    });
  }

  /** A skill check: the dialog (Normal or a Force Point's advantage, other modifier); Shift+click rolls straight away. */
  static async #rollSkill(this: CharacterSheet, event: PointerEvent, target: HTMLElement): Promise<void> {
    const key = target.dataset["skill"] as SkillKey | undefined;
    if (key && SKILL_KEYS.includes(key)) await this.#skillRoll(key, event.shiftKey);
  }

  async #skillRoll(key: SkillKey, skipDialog: boolean): Promise<void> {
    const actor = this.actor as Actor.Implementation;
    const choice = skipDialog ? { advantage: false, other: 0 } : await checkDialog(actor, key);
    if (choice) await rollCheck(actor, key, choice);
  }

  static async #rest(this: CharacterSheet): Promise<void> {
    if (this.isEditable) await askRest(this.actor as Actor.Implementation);
  }

  static async #firstAid(this: CharacterSheet): Promise<void> {
    if (this.isEditable) await firstAid(this.actor as Actor.Implementation);
  }

  static async #secondWind(this: CharacterSheet): Promise<void> {
    if (this.isEditable) await useSecondWind(this.actor as Actor.Implementation);
  }

  static async #rollDying(this: CharacterSheet): Promise<void> {
    if (this.isEditable) await rollDying(this.actor as Actor.Implementation);
  }

  static async #treatDying(this: CharacterSheet): Promise<void> {
    if (this.isEditable) await rollDying(this.actor as Actor.Implementation, true);
  }

  static async #setDying(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    if (this.isEditable) await setDying(this.actor as Actor.Implementation, target.dataset["part"] ?? "");
  }

  /** Carried, then In hands (if the hands have room for it), then Stowed (src/rules/inventory.ts). */
  static async #cycleCarry(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const item = this.actor.items.get(target.dataset["itemId"] ?? "");
    if (!item || !["weapon", "equipment"].includes(item.type)) return;
    const sys = item.system as unknown as CarriedItem;
    if (sabersOf(this.actor as Actor.Implementation).some((t) => saberOf(t) === item)) return openSabers(this.actor as Actor.Implementation);
    const others = this.actor.items.filter((i) => i.id !== item.id && ["weapon", "equipment"].includes(i.type)).map((i) => i.system as unknown as CarriedItem);
    await item.update({ "system.carry": nextCarry(sys.carry, handsFor(sys), handsFree(others)) } as never);
  }

  static async #stepQuantity(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const item = this.actor.items.get(target.dataset["itemId"] ?? "");
    if (this.isEditable && item?.type === "equipment") await stepQuantity(item as Item.Implementation, Number(target.dataset["step"]));
  }

  /** Edit mode: an equipment item's or droid system's size, none, Light, Kit (src/rules/inventory.ts, nextSize). */
  static async #cycleSize(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    if (!this.#editMode) return;
    const item = this.actor.items.get(target.dataset["itemId"] ?? "");
    if (item?.type === "equipment" || item?.type === "droidSystem") await item.update({ "system.slot": nextSize((item.system as { slot: SlotSize }).slot) } as never);
  }

  /** Armor or gloves on or off. */
  static async #toggleWorn(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const item = this.actor.items.get(target.dataset["itemId"] ?? "");
    if (item) await wear(this.actor as Actor.Implementation, item as Item.Implementation, !worn(item));
  }

  static async #toggleInstalled(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const item = this.actor.items.get(target.dataset["itemId"] ?? "");
    if (item?.type === "droidSystem") await item.update({ "system.installed": !(item.system as { installed?: boolean }).installed } as never);
  }

  /** Edit mode: a droid system hidden, or not. */
  static async #toggleHidden(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    if (!this.#editMode) return;
    const item = this.actor.items.get(target.dataset["itemId"] ?? "");
    if (item?.type === "droidSystem") await item.update({ "system.hidden": !(item.system as { hidden?: boolean }).hidden } as never);
  }

  /** Removes an item, after Foundry's own confirmation. Edit mode only. */
  static async #deleteItem(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    if (!this.#editMode || !this.isEditable) return;
    const item = this.actor.items.get(target.dataset["itemId"] ?? "");
    if (item) await item.deleteDialog();
  }

  /**
   * A Force power, species or choice feat or talent from elsewhere goes through addItem (a copy, a
   * replacement, the choice dialog); the rest drop as Foundry drops them.
   */
  override async _onDropItem(event: DragEvent, item: Item.Implementation) {
    // addItem also leaves out the level slot and species mark an item dragged from another character carries.
    if ((item.type === "forcePower" || item.type === "species" || choiceListOf(item) || item.getFlag("holocron", "slot") || item.getFlag("holocron", "fromSpecies")) && item.parent !== this.actor) {
      return this.isEditable ? addItem(this.actor as Actor.Implementation, item) : null;
    }
    return super._onDropItem(event, item);
  }

  static async #toggleMode(this: CharacterSheet): Promise<void> {
    if (!this.isEditable) return;
    this.#editMode = !this.#editMode;
    const s = this.actor.system as CharacterModel;
    if (!this.#editMode && s.progression.length) {
      // The first time a new character goes to Play, on its Play tab. After any level, with the hit points its picks came to.
      if (this.#making) this.tabGroups["primary"] = "play";
      const unhurt = s.hp.value === this.#startingHp;
      this.#making = false;
      this.#startingHp = null;
      if (unhurt) await longRest(this.actor as Actor.Implementation, { chat: false });
    }
    await this.render();
  }

  /** The size of a species that comes in several. */
  static async #pickSize(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    await this.actor.update({ "system.speciesSize": target.dataset["size"] ?? "" } as never);
  }

  static async #pickSkills(this: CharacterSheet): Promise<void> {
    if (this.#editMode && this.isEditable) await pickTrainedSkills(this.actor as Actor.Implementation);
  }

  /** Point buy's steppers: 1 to 18 (rulings.md, Character creation); entered scores use the inputs instead. */
  static async #abilityStep(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const a = target.dataset["ability"] as AbilityKey | undefined;
    if (!a || !ABILITIES.includes(a)) return;
    await inTurn(this.actor, async () => {
      const next = (this.actor.system as CharacterModel).abilities[a].base + Number(target.dataset["delta"]);
      if (next >= 1 && next <= POINT_BUY_MAX) await this.actor.update({ [`system.abilities.${a}.base`]: next });
    });
  }

  static async #abilityEntry(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const mode = target.dataset["mode"];
    if (mode === "buy" || mode === "enter") await this.actor.update({ "system.abilityEntry": mode } as never);
  }

  /** Moves the species' +2 to this ability, where the rule allows it (episode-vii, Species). */
  static async #speciesPick(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const a = target.dataset["ability"] as AbilityKey | undefined;
    const s = this.actor.system as CharacterModel;
    const species = this.actor.items.find((i) => i.type === "species");
    const droid = (species?.system as { droid?: boolean } | undefined)?.droid === true;
    if (!a || !ABILITIES.includes(a) || !speciesChoiceAllowed(a, s.size, droid) || s.speciesChoice === a) return;
    await this.actor.update({ "system.speciesChoice": a } as never);
  }

  /** Defense points within the level's limits (episode-vii, Classes). */
  static async #defenseStep(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const d = target.dataset["defense"] as DefenseKey | undefined;
    if (!d || !DEFENSES.includes(d)) return;
    await inTurn(this.actor, async () => {
      const s = this.actor.system as CharacterModel;
      const limits = defensePointLimits(s.level);
      const next = s.defensePoints[d] + Number(target.dataset["delta"]);
      const others = DEFENSES.filter((x) => x !== d).reduce((n, x) => n + s.defensePoints[x], 0);
      if (next >= 0 && next <= limits.each && others + next <= limits.total) await this.actor.update({ [`system.defensePoints.${d}`]: next });
    });
  }

  /** Marks or clears a trained skill. Over the allowance is shown, not blocked. */
  static async #toggleTrained(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const k = target.dataset["skill"] as SkillKey | undefined;
    if (!k || !SKILL_KEYS.includes(k)) return;
    const s = this.actor.system as CharacterModel;
    await this.actor.update({ [`system.skills.${k}.trained`]: !s.skills[k].trained });
  }

  /** Edit mode: a derived tree is removed, or a removed one restored. */
  static async #toggleTree(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const tree = target.dataset["tree"] ?? "";
    if (!this.#editMode || !this.isEditable || !tree) return;
    await inTurn(this.actor, () => {
      const removed = (this.actor.system as CharacterModel).talentAccess.removed;
      return this.actor.update({ "system.talentAccess.removed": removed.includes(tree) ? removed.filter((t) => t !== tree) : [...removed, tree] } as never);
    });
  }

  static async #unaddTree(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const tree = target.dataset["tree"] ?? "";
    if (!this.#editMode || !this.isEditable || !tree) return;
    await inTurn(this.actor, () => this.actor.update({ "system.talentAccess.added": (this.actor.system as CharacterModel).talentAccess.added.filter((t) => t !== tree) } as never));
  }

  /** Edit mode: adds the tree chosen in the card's select (Bryan: no note, no badge; mockup 1). */
  static async #addTree(this: CharacterSheet): Promise<void> {
    const tree = this.element.querySelector<HTMLSelectElement>("select.add-tree")?.value ?? "";
    if (!this.#editMode || !this.isEditable || !tree) return;
    await inTurn(this.actor, async () => {
      const added = (this.actor.system as CharacterModel).talentAccess.added;
      if (!added.includes(tree)) await this.actor.update({ "system.talentAccess.added": [...added, tree] } as never);
    });
  }

  /** Pins or unpins a row; a new pin goes last. */
  async #pin(id: string): Promise<void> {
    if (!this.isEditable || !id) return;
    await inTurn(this.actor, () => {
      const pins = [...(this.actor.system as CharacterModel).pins];
      const at = pins.indexOf(id);
      if (at >= 0) pins.splice(at, 1);
      else pins.push(id);
      return this.actor.update({ "system.pins": pins } as never);
    });
  }

  static async #togglePin(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    await this.#pin(target.dataset["pinId"] ?? "");
  }

  /** A chip does what its row's main button does: Attack, roll the power or skill, Use, the stance or the full attack. */
  static async #usePin(this: CharacterSheet, event: PointerEvent, target: HTMLElement): Promise<void> {
    const id = target.dataset["pinId"] ?? "";
    if (id === "stance") {
      if (this.isEditable) await (this.actor as Actor.Implementation).toggleStatusEffect(STANCE);
      return;
    }
    if (id === "fullAttack") {
      if (this.isEditable) await toggleFullAttack(this.actor as Actor.Implementation);
      return;
    }
    const skill = pinnedSkill(id);
    if (skill) return this.#skillRoll(skill, event.shiftKey);
    const actor = this.actor as Actor.Implementation, item = weaponOf(actor, id);
    if (!item) return void await this.#useAbilityRow(id);
    if (item.type === "weapon") await attackButton(actor, item as Item.Implementation, event.shiftKey);
    else if (item.type === "forcePower") await usePower(actor, item as Item.Implementation, !event.shiftKey);
    else await useAbility(actor, item as Item.Implementation);
  }

  static async #useItem(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const id = target.dataset["itemId"] ?? "", item = this.actor.items.get(id);
    if (item) await useAbility(this.actor as Actor.Implementation, item as Item.Implementation);
    else await this.#useAbilityRow(id);
  }

  /** The Use of a species trait or class ability, by its row's id. */
  async #useAbilityRow(id: string): Promise<void> {
    const actor = this.actor as Actor.Implementation, ability = abilityOf(actor, id);
    if (ability) await useAbility(actor, ability.item, [ability.use]);
  }

  /** Talents & Feats' Send to chat: the text alone, with no use taken. */
  static async #sendItem(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const item = this.actor.items.get(target.dataset["itemId"] ?? "");
    if (item) await postItem(this.actor as Actor.Implementation, item as Item.Implementation);
  }

  static async #useMark(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    if (this.isEditable) await clickMark(this.actor as Actor.Implementation, target);
  }

  /** A condition's switch: the same effect the token's status menu makes. */
  static async #toggleCondition(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    if (this.isEditable) await (this.actor as Actor.Implementation).toggleStatusEffect(target.dataset["condition"] ?? "");
  }

  static async #toggleFullAttack(this: CharacterSheet): Promise<void> {
    if (this.isEditable) await toggleFullAttack(this.actor as Actor.Implementation);
  }

  /** Edit mode: removes an effect on the character, after Foundry's confirmation. */
  static async #deleteEffect(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    if (!this.#editMode || !this.isEditable) return;
    const effect = this.actor.effects.get(target.dataset["effectId"] ?? "");
    if (effect) await effect.deleteDialog();
  }

  /** Sets the Dark Side score to the clicked pip; set by hand only (Bryan, mockup 1). */
  static async #darkSide(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const value = Number(target.dataset["value"]);
    const s = this.actor.system as CharacterModel;
    if (this.isEditable && Number.isInteger(value) && value >= 0 && value <= s.darkSideMax && value !== s.darkSide.value) await this.actor.update({ "system.darkSide.value": value } as never);
  }

  /** The Gamemaster brings a fallen character back: a score at the maximum goes one below it. */
  static async #removeFallen(this: CharacterSheet): Promise<void> {
    const s = this.actor.system as CharacterModel;
    if (game.user.isGM) await this.actor.update({ "system.darkSide": { fallen: false, value: Math.min(s.darkSide.value, Math.max(0, s.darkSideMax - 1)) } } as never);
  }

  /** A power's ready copies, one lit pip each: clicking a lit one marks it used, an empty one ready. */
  static async #powerPip(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const item = this.actor.items.get(target.dataset["itemId"] ?? "");
    if (item?.type !== "forcePower" || !this.isEditable) return;
    await inTurn(item, async () => {
      const d = item.system as unknown as { copies: number; ready: number };
      const lit = Number(target.dataset["index"]) < d.ready;
      const next = Math.max(0, Math.min(d.copies, d.ready + (lit ? -1 : 1)));
      if (next !== d.ready) await item.update({ "system.ready": next } as never);
    });
  }

  static async #readyPowers(this: CharacterSheet): Promise<void> {
    if (this.isEditable) await endOfCombat(this.actor as Actor.Implementation);
  }

  /** Edit mode: one copy fewer; the last copy removes the power, after Foundry's confirmation. */
  static async #removeCopy(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    if (!this.#editMode || !this.isEditable) return;
    const item = this.actor.items.get(target.dataset["itemId"] ?? "");
    if (item?.type !== "forcePower") return;
    const power = () => item.system as unknown as { copies: number; ready: number };
    if (power().copies <= 1) return void await item.deleteDialog();
    await inTurn(item, async () => {
      const { copies, ready } = power();
      if (copies > 1) await item.update({ "system.copies": copies - 1, "system.ready": Math.min(ready, copies - 1) } as never);
    });
  }

  /** A power's check, through the check dialog, which uses a ready copy; Shift+click rolls straight away, as skills do. */
  static async #rollPower(this: CharacterSheet, event: PointerEvent, target: HTMLElement): Promise<void> {
    const item = this.actor.items.get(target.dataset["itemId"] ?? "");
    if (item?.type === "forcePower") await usePower(this.actor as Actor.Implementation, item as Item.Implementation, !event.shiftKey);
  }

  static async #expand(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const id = target.dataset["itemId"] ?? "";
    if (!this.#expanded.delete(id)) this.#expanded.add(id);
    await this.render();
  }

  /** Play mode: "Choice not set" opens the pickers for the languages still to be chosen. */
  static async #pickLanguage(this: CharacterSheet): Promise<void> {
    this.#pickingLanguage = true;
    await this.render({ parts: ["build"] });
  }

  /** Back from typing a language to the list. */
  static async #languageList(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    this.#typingLanguage.delete(target.dataset["language"] ?? "");
    await this.render({ parts: ["build"] });
  }

  /** What is still to choose: shows the card it is chosen on, at its first empty field. */
  static #goTo(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): void {
    const card = this.element.querySelector<HTMLElement>(`[data-tab="build"] [data-card="${target.dataset["to"]}"]`);
    if (!card) return;
    card.scrollIntoView({ block: "center" });
    [...card.querySelectorAll<HTMLSelectElement | HTMLInputElement>("select, input[type=text]")].find((e) => !e.value && e.name !== "system.languages.other")?.focus({ preventScroll: true });
    const colour = getComputedStyle(card).getPropertyValue("--hc-accent");
    card.animate([{ boxShadow: `0 0 0 2px ${colour}` }, { boxShadow: "0 0 0 2px transparent" }], 1500);
  }

  /** Edit mode: an empty level slot opens the browser to fill it (mockup 3). */
  static async #fillSlot(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    if (!this.#editMode || !this.isEditable) return;
    const level = Number(target.dataset["level"]);
    const kind = target.dataset["kind"] as SlotKind;
    await CompendiumBrowser.open({ actor: this.actor as Actor.Implementation, slot: { level, kind, cls: target.dataset["class"] ?? "" } });
  }

  /** Opens the compendium browser to add to this character: Force powers, gear, a species. */
  static async #browse(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    await CompendiumBrowser.open({ actor: this.actor as Actor.Implementation, target: target.dataset["target"] as BrowseTarget, installed: target.dataset["installed"] === "true" });
  }

  static async #poolDestiny(this: CharacterSheet): Promise<void> {
    if (this.isEditable) await poolDestiny(this.actor as Actor.Implementation);
  }

  /** A lit pip spends one, an empty pip restores one (mockup 1, sidebar pips). */
  static async #pip(this: CharacterSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const key = target.dataset["resource"] as PipResource | undefined;
    if (!key || !(key in PIP_RESOURCES)) return;
    await inTurn(this.actor, async () => {
      const s = this.actor.system as CharacterModel;
      const value = s[key].value;
      const lit = Number(target.dataset["index"]) < value;
      const next = Math.max(0, Math.min(PIP_RESOURCES[key].max(s), value + (lit ? -1 : 1)));
      if (next !== value) await this.actor.update({ [`system.${key}.value`]: next });
    });
  }
}
