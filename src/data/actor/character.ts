import { ABILITIES, ABILITY_LABELS, type AbilityKey } from "../../config/abilities.ts";
import { SKILLS, SKILL_KEYS, type SkillKey } from "../../config/skills.ts";
import { REFLEX_SIZE_MODIFIER, SIZE_STEALTH, SIZES, type SizeKey } from "../../config/sizes.ts";
import type { EffectTargets, ExtraDice, Grant } from "../../effects/changes.ts";
import { FLAT_FOOTED } from "../../config/conditions.ts";
import type { GrantFlag, SwapKind } from "../../effects/selectors.ts";
import { LEVEL_CLASSES } from "../../config/classes.ts";
import { DROID_DEGREE_TREES, TRADITIONS } from "../../config/talents.ts";
import type { AccessInput } from "../../rules/talent-access.ts";
import { abilityMod, abilityScore } from "../../rules/abilities.ts";
import { weaponAbilities, weaponAttack, weaponDamage, type Damage, type WieldedWeapon } from "../../rules/attacks.ts";
import { defensePointLimits, speciesChoiceAllowed, trainedSkillsAllowed } from "../../rules/build.ts";
import { handsFor, slotsUsed, systemCarried, type Carry, type CarriedItem, type DroidSystemSize, type SlotSize } from "../../rules/inventory.ts";
import { isAreaAttack } from "../../rules/dueling.ts";
import { deflectionBonus, type HeldSaber } from "../../rules/lightsaber-defense.ts";
import { opportunitiesPerRound } from "../../rules/opportunity.ts";
import { CHECK_PENALTY_SKILLS, armorProficient, isProficient, notProficient, weaponGroups } from "../../rules/proficiency.ts";
import { fullAttack, MULTIATTACK, pickedWeapons, shotoPair, type FullAttackWeapon } from "../../rules/full-attack.ts";
import { DEFENSES, DEFENSE_ABILITY, DEFENSE_LABELS, defense, maneuverDefense, reflexAbilityTerm, type DefenseKey } from "../../rules/defenses.ts";
import { total, untyped, type Breakdown, type Modifier } from "../../rules/modifiers.ts";
import {
  POOLED_FORCE_MAX, carrySlots, darkSideChange, darkSideMax, destinyMax, forcePointsPerDay, healing, hitPointMax, hpState, languages, type HpState,
} from "../../rules/resources.ts";
import { armorReductions, type ArmorFields } from "../../rules/armor.ts";
import { reductionsOf, type Reduction } from "../../rules/damage.ts";
import { EXCEPTIONAL, skill } from "../../rules/skills.ts";
import { CRITICAL_TIMES, criticalTimes, type Critical } from "../../rules/criticals.ts";
import { attackPenalties, cannotReact, conditionsOf, dexterityDenied, SCORE_ZERO, stopped } from "../../rules/conditions.ts";
import { speeds, type Speed } from "../../rules/speed.ts";
import { bestTerm, highest, reflexTerm, standIn, type ScopedSwap, type Term } from "../../rules/swaps.ts";
import { attunedTerm, crystalDamage, crystalTerms, wieldedBonuses, type Crystal, type WieldedUse } from "../../rules/crystals.ts";
import { floatingModifiers } from "../../rules/kinetic-combat.ts";
import { armorModification, armorModifiers, modificationTerms } from "../../rules/modifications.ts";
import { UNARMED_ID, unarmedDie, unarmedWeapon } from "../../rules/unarmed.ts";

/**
 * The weapon fields an attack reads. `damageTwoHanded`: its dice held in two hands, when they differ.
 * `unarmed`: the unarmed attack, which takes `*.unarmed` changes too. `natural`: a bite, a claw or
 * another natural weapon (rules/npc.ts).
 */
export interface WeaponData extends WieldedWeapon { damage: string; damageTwoHanded?: string; unarmed?: boolean; natural?: string; slot?: SlotSize; carry?: Carry; double?: boolean; reducesDual?: boolean; crystal?: Crystal; attuned?: boolean; modification?: string }

/** What a weapon adds to its own attack or damage: its modification, being attuned to it, and its crystal. A floating saber's count too. */
const ownTerms = (weapon: WeaponData, roll: "attack" | "damage"): Modifier[] =>
  [...modificationTerms(weapon.modification, roll), ...(roll === "attack" ? attunedTerm(weapon) : []), ...crystalTerms(weapon, roll)];

const fields = foundry.data.fields;
const int = (initial: number, min?: number) =>
  new fields.NumberField({ required: true, nullable: false, integer: true, initial, ...(min === undefined ? {} : { min }) });
const ability = () => new fields.SchemaField({ base: int(10, 1) });
const trained = () => new fields.SchemaField({ trained: new fields.BooleanField({ initial: false }) });
const pool = () => new fields.SchemaField({ value: int(0, 0) });

export function characterSchema() {
  return {
    /** Scores as set at creation, before species, level increases and effects. */
    abilities: new fields.SchemaField({ str: ability(), dex: ability(), con: ability(), int: ability(), wis: ability(), cha: ability() }),
    /** How the sheet sets those scores: point buy against the budget, or entered as rolled or as the GM sets them. */
    abilityEntry: new fields.StringField({ required: true, blank: false, initial: "buy", choices: ["buy", "enter"] }),
    /** The ability that takes the species' "+2 ANY" (episode-vii species table); blank until chosen. */
    speciesChoice: new fields.StringField({ required: true, blank: true, initial: "", choices: [...ABILITIES] }),
    /** The size picked at creation, for a species that offers a choice (Killik); blank otherwise. */
    speciesSize: new fields.StringField({ required: true, blank: true, initial: "", choices: [...SIZES] }),
    /**
     * The character's levels in order, one entry per level: the class item taken, the hit die result
     * for that level (unused at level 1, where the class's level-1 hit points apply), and the ability
     * increases chosen at levels 4, 8, 12, 16 and 20. Level, heroic level and hit points derive from it.
     */
    progression: new fields.ArrayField(new fields.SchemaField({
      class: new fields.StringField({ required: true, blank: false }),
      hitPoints: int(0, 0),
      increases: new fields.ArrayField(new fields.StringField({ required: true, blank: false, choices: [...ABILITIES] })),
      /** Whether its Destiny Point was gained: false for a level taken at the maximum. */
      destiny: new fields.BooleanField({ initial: true }),
    })),
    /** Defense points (episode-vii: 4 to assign, at most 2 to one Defense; 8 and 4 at level 10). */
    defensePoints: new fields.SchemaField({ reflex: int(0, 0), fortitude: int(0, 0), will: int(0, 0) }),
    skills: new fields.SchemaField(
      Object.fromEntries(SKILL_KEYS.map((key) => [key, trained()])) as Record<SkillKey, ReturnType<typeof trained>>,
    ),
    hp: new fields.SchemaField({ value: int(0), temp: int(0, 0) }),
    /** Knocked out by Stun or Ion damage: Unconscious while at 0 hit points. */
    knockedOut: new fields.BooleanField({ initial: false }),
    /** The rolls of a Dying character (rules/dying.ts). */
    dying: new fields.SchemaField({
      rounds: int(0, 0),
      healed: new fields.BooleanField({ initial: false }),
      damaged: new fields.BooleanField({ initial: false }),
      treated: new fields.BooleanField({ initial: false }),
      combat: new fields.StringField({ required: true, blank: true, initial: "" }),
    }),
    /** Second Wind uses left today. */
    secondWind: pool(),
    forcePoints: pool(),
    destiny: pool(),
    /** Force Points pooled from a Destiny Point, at most 3 (episode-vii, Destiny Points). */
    pooledForce: pool(),
    darkSide: new fields.SchemaField({ value: int(0, 0), fallen: new fields.BooleanField({ initial: false }) }),
    languages: new fields.SchemaField({
      /** One of Galactic Basic, Huttese or Ryl, spoken besides the species language (INT 10+); blank until picked. */
      alsoSpeaks: new fields.StringField({ required: true, blank: true, initial: "" }),
      /** The language a droid's Vocabulator gives it besides Binary (episode-vii, Languages); blank until chosen. */
      vocabulator: new fields.StringField({ required: true, blank: true, initial: "" }),
      /** The language a Translator Unit adds for a droid that can speak (episode-vii, Droids); blank until chosen. */
      translator: new fields.StringField({ required: true, blank: true, initial: "" }),
      /** The language Linguist adds, any one (episode-vii, Languages); blank until chosen. */
      linguist: new fields.StringField({ required: true, blank: true, initial: "" }),
      /** Further languages the character speaks, as the GM decides, separated by commas (rulings.md). */
      other: new fields.StringField({ required: true, blank: true, initial: "" }),
    }),
    details: new fields.SchemaField({ biography: new fields.HTMLField() }),
    credits: int(0, 0),
    /**
     * Talent tree access (mockup 1): the Jedi class's tradition and the tree picked where the
     * tradition lists several, and trees added or removed by hand (rules/talent-access.ts).
     */
    talentAccess: new fields.SchemaField({
      tradition: new fields.StringField({ required: true, blank: false, initial: "jediOrder", choices: Object.keys(TRADITIONS) }),
      traditionTree: new fields.StringField({ required: true, blank: true, initial: "" }),
      added: new fields.ArrayField(new fields.StringField({ required: true, blank: false })),
      removed: new fields.ArrayField(new fields.StringField({ required: true, blank: false })),
    }),
    /**
     * What a full attack is made with (rules/full-attack.ts): weapon ids, "none" for no second weapon, blank for
     * whatever is in hands; and how many of Double and Triple Attack are used.
     */
    fullAttack: new fields.SchemaField({
      first: new fields.StringField({ required: true, blank: true, initial: "" }),
      second: new fields.StringField({ required: true, blank: true, initial: "" }),
      extra: new fields.NumberField({ required: true, nullable: false, integer: true, initial: 0, min: 0, max: 2 }),
    }),
    /** Pinned to the top of Play, in order: item ids, "skill.<key>", "stance" for Defensive Stance (mockup 1), or "fullAttack". */
    pins: new fields.ArrayField(new fields.StringField({ required: true, blank: false })),
    /** The sheet's own settings (mockup 1, the gear in its title bar). An unset accent uses the world's. */
    appearance: new fields.SchemaField({
      accent: new fields.ColorField({ nullable: true, initial: null }),
      portrait: new fields.StringField({ required: true, blank: false, initial: "round", choices: ["round", "square", "token"] }),
    }),
    /** What the character's weapons are drawn in, unless a weapon has its own colour. Unset: the default. */
    fx: new fields.SchemaField({
      saberColor: new fields.ColorField({ nullable: true, initial: null }),
      boltColor: new fields.ColorField({ nullable: true, initial: null }),
    }),
    settings: new fields.SchemaField({
      /** "Enter my own roll results": dice rolled at the table (mockup 1). */
      rollAtTable: new fields.BooleanField({ initial: false }),
    }),
  };
}

/**
 * The character. Everything below the schema is derived on every prepare and never written back.
 */
export class CharacterModel extends foundry.abstract.TypeDataModel<ReturnType<typeof characterSchema>, Actor.Implementation> {
  static override defineSchema() {
    return characterSchema();
  }

  declare size: SizeKey;
  /** Its species' name; an NPC has no species. */
  declare speciesName: string | undefined;
  /** A droid by its species, or an NPC built as one. */
  declare droid: boolean;
  declare level: number;
  declare heroicLevel: number;
  declare bab: number;
  /** Levels per class item id, from the progression. */
  declare classLevels: Record<string, number>;
  declare scores: Record<AbilityKey, { value: number; mod: number; breakdown: Breakdown }>;
  /** What Active Effects add, by selector or kind; filled by the change types in src/effects/changes.ts. */
  declare modifiers: EffectTargets["modifiers"];
  declare grants: EffectTargets["grants"];
  declare dice: EffectTargets["dice"];
  declare defenses: Record<DefenseKey, Breakdown>;
  /** What a denied Dexterity bonus would take off Reflex as it stands (dice/against.ts takes it off). */
  declare reflexDexterity: number;
  /** Weapon groups the character is proficient with, and whether it is with armor (rules/proficiency.ts). */
  declare weaponGroups: ReadonlySet<string>;
  declare armorProficient: boolean;
  /** DT+5: the Defense against forced movement, grapple and disarm. */
  declare maneuver: Breakdown;
  declare skillTotals: Record<SkillKey, Breakdown>;
  /** The ability each skill adds: its own, or a higher one that may stand in for it (Charismatic Force). */
  declare skillAbilities: Record<SkillKey, AbilityKey>;
  /** Swaps that cover only some uses of a skill: the check dialog offers them. */
  declare skillSwaps: Record<SkillKey, ScopedSwap[]>;
  /** Trained skills the character may mark (rulings.md, Skills), and how many are marked by hand. */
  declare trainedSkillsAllowed: Breakdown;
  declare trainedSkillsMarked: number;
  declare hpMax: Breakdown;
  declare hpState: HpState;
  /** The state as a status; null when healthy, and for a character with no maximum yet, one without a class. */
  declare hpStatus: Exclude<HpState, "healthy"> | null;
  /** Second Wind uses per day: 1 unless a feat adds more (rulings.md, Hit points and healing). */
  declare secondWindMax: Breakdown;
  /** What healing (Second Wind among it) rolls: the highest Hit Die, plus CON, level and healing received. */
  declare healing: ReturnType<typeof healing>;
  declare forcePointsPerDay: Breakdown;
  declare destinyMax: number;
  /** Worn armor's Damage Reduction, which needs Armor Proficiency, and what effects give, the highest first (rules/damage.ts). */
  declare damageReductions: Reduction[];
  declare pooledForceMax: number;
  declare darkSideMax: number;
  /** Fallen to the Dark Side: kept since the score reached its maximum, or there now. */
  declare fallen: boolean;
  declare languageTier: ReturnType<typeof languages>;
  declare slots: ReturnType<typeof carrySlots>;
  /** Light and Kit slots the carried weapons and equipment use (src/rules/inventory.ts). */
  declare slotsUsed: { light: number; kit: number };
  /** The unarmed attack (rules/unarmed.ts) with the gloves it counts, or null for a size with no unarmed die. */
  declare unarmed: (ReturnType<typeof unarmedWeapon> & { glove: string | null; gloveId: string | null; gloveOff: boolean }) | null;
  /**
   * The full attack the picks give: the weapons it can use (those in hands, then unarmed), the two picked, how
   * many of Double and Triple Attack those allow and use, the attacks and the penalty on each.
   */
  declare fullAttackPlan: ReturnType<typeof fullAttack> & { usable: FullAttackWeapon[]; first: FullAttackWeapon | null; second: FullAttackWeapon | null; extraAllowed: number; extra: number };
  /** Speeds in feet, one for each of a droid's installed locomotion systems (rules/speed.ts). */
  declare speeds: Speed[];
  /** The statuses on the character with the ones they bring (rules/conditions.ts). */
  declare conditions: ReadonlySet<string>;
  /** The condition that lowers a Defense, for the attack card. */
  declare defenseConditions: Partial<Record<DefenseKey, string>>;
  /** Attacks of Opportunity a round (rules/opportunity.ts); dice/opportunity.ts counts the ones made. */
  declare opportunities: Breakdown;
  /** Problems derivation found in the data, e.g. a progression entry naming a class item that is gone. */
  declare problems: string[];

  /** Every way of changing the Dark Side score passes here (rules/resources.ts darkSideChange). */
  override async _preUpdate(...[changed, options, user]: Parameters<foundry.abstract.TypeDataModel<foundry.data.fields.DataSchema, Actor.Implementation>["_preUpdate"]>): Promise<boolean | void> {
    const change = foundry.utils.getProperty(changed, "system.darkSide") as { value?: number; fallen?: boolean } | undefined;
    if (change) foundry.utils.setProperty(changed, "system.darkSide", darkSideChange(change, { fallen: this.fallen, max: this.darkSideMax }, game.user.isGM));
    return super._preUpdate(changed, options, user);
  }

  override prepareBaseData(): void {
    this.modifiers = {};
    this.grants = {};
    this.dice = {};
    this.problems = [];
  }

  /** What size does to Stealth: a modifier, or training for a Small species ("Skill Training", episode-vii, Species). */
  protected sizeStealth(): { bonus: number; trained: boolean } {
    return { bonus: SIZE_STEALTH[this.size] ?? 0, trained: this.size === "small" };
  }

  /** What trains a skill without a pick: an effect, or Stealth by size. */
  trainedBy(key: SkillKey): string[] {
    return [...(key === "stealth" && this.sizeStealth().trained ? ["Small size"] : []), ...(this.grants["skill.trained"] ?? []).filter((g) => g.value === key).map((g) => g.label)];
  }

  /** Whether a skill is trained: marked on the sheet, or by something else. */
  isTrained(key: SkillKey): boolean {
    return this.skills[key].trained || this.trainedBy(key).length > 0;
  }

  /** A skill's bonuses from the species: Skill Focus "with [the skill] as a trained skill", and Large's Stealth. */
  private speciesSkillBonuses(key: SkillKey): Modifier[] {
    const stealth = key === "stealth" ? this.sizeStealth().bonus : 0;
    return [
      ...(this.isTrained(key) ? (this.grants["skill.focus"] ?? []).filter((g) => g.value === key).map((g) => ({ label: g.label, value: 5, type: "competence" })) : []),
      ...(stealth ? [untyped(`Size (${this.size})`, stealth)] : []),
    ];
  }

  hasFlag(flag: GrantFlag): boolean {
    return (this.grants["flag"] ?? []).some((g) => g.value === flag);
  }

  /** What effects let stand in for a statistic: always, or with `scoped` for some of its uses. */
  private swaps(kind: SwapKind, scoped = false): Grant[] {
    return (this.grants[kind] ?? []).filter((g) => Boolean(g.condition) === scoped);
  }

  /** The ability terms that may stand in for a Defense's own, named with what allows each. */
  private swapTerms(kind: SwapKind): Term[] {
    return this.swaps(kind).map((g) => ({ label: `${ABILITY_LABELS[g.value as AbilityKey]} (${g.label})`, mod: this.scores[g.value as AbilityKey].mod }));
  }

  /**
   * Skill totals, with what stands in for each. A skill used for another gives the modifier it has before
   * any skill stands in for it, so swaps do not chain.
   */
  private prepareSkills(checkPenalty: Modifier[]): void {
    const isAbility = (v: string): v is AbilityKey => (ABILITIES as readonly string[]).includes(v);
    const withAbility = (key: SkillKey, ability: Term) => skill({
      level: this.level,
      trained: this.isTrained(key),
      ability,
      bonuses: [...(this.modifiers["skill.all"] ?? []), ...(this.modifiers[`skill.${key}`] ?? []), ...this.speciesSkillBonuses(key), ...(CHECK_PENALTY_SKILLS.includes(key) ? checkPenalty : [])],
    });
    const perSkill = <T>(value: (key: SkillKey) => T) => Object.fromEntries(SKILL_KEYS.map((key) => [key, value(key)])) as Record<SkillKey, T>;
    const abilities = perSkill((key) => {
      const own = { key: SKILLS[key].ability as AbilityKey, ...this.abilityTerm(SKILLS[key].ability) };
      return highest(own, this.swaps(`swap.skill.${key}`).filter((g) => isAbility(g.value))
        .map((g) => ({ key: g.value as AbilityKey, label: `${ABILITY_LABELS[g.value as AbilityKey]} (${g.label})`, mod: this.scores[g.value as AbilityKey].mod })), (t) => t.mod);
    });
    this.skillAbilities = perSkill((key) => abilities[key].key);
    const own = perSkill((key) => withAbility(key, abilities[key]));
    const other = (key: SkillKey, g: Grant) => standIn(g.value, SKILLS[g.value as SkillKey].label, g.label, own[g.value as SkillKey], { skill: own[key], ability: abilities[key].label });
    this.skillTotals = perSkill((key) => this.settled(`skill_${key}`, highest(own[key], this.swaps(`swap.skill.${key}`).filter((g) => !isAbility(g.value)).map((g) => other(key, g)), (b) => b.total)));
    this.skillSwaps = perSkill((key) => this.swaps(`swap.skill.${key}`, true)
      // "any Knowledge skill you are not Trained in".
      .filter((g) => g.label !== "Insight of the Force" || !this.isTrained(key))
      .map((g) => ({
        source: g.label, scope: g.condition ?? "",
        ...(isAbility(g.value)
          ? { label: `${SKILLS[key].label} with ${ABILITY_LABELS[g.value]}`, skill: withAbility(key, { label: `${ABILITY_LABELS[g.value]} (${g.label})`, mod: this.scores[g.value].mod }) }
          : { label: SKILLS[g.value as SkillKey].label, skill: other(key, g) }),
      })));
  }

  /** Levels in each class an effect counts ("your Agent level" is "@levelIn.agent"). */
  get levelIn(): Record<string, number> {
    const taken = Object.entries(this.classLevels ?? {}).map(([id, n]) => ({ name: this.parent.items.get(id)?.name, n }));
    return Object.fromEntries(Object.entries(LEVEL_CLASSES).map(([key, name]) => [key, taken.reduce((sum, c) => sum + (c.name === name ? c.n : 0), 0)]));
  }

  /** The d20 a skill is checked with: Exceptional Skill's where it was taken for that skill or for the one standing in for it (rules/skills.ts). */
  checkDie(key: SkillKey, skill: Breakdown = this.skillTotals[key]): string {
    const exceptional = this.parent.items.some((i) => {
      const { choice } = i.system as { choice?: string };
      return i.type === "talent" && i.name === "Exceptional Skill" && Boolean(choice) && (choice === key || choice === skill.standsIn);
    });
    return exceptional ? `1d20${EXCEPTIONAL}` : "1d20";
  }

  /** The combat tracker's formula reads it (holocron.ts). */
  get initiativeDie(): string {
    return this.checkDie("initiative");
  }

  /** What tree access is computed from: the classes taken with their trees, Force Sensitivity, and the stored choices. */
  get accessInput(): AccessInput {
    const items = this.parent.items;
    return {
      classes: Object.keys(this.classLevels ?? {}).map((id) => items.get(id)).filter((i) => i?.type === "class")
        .map((i) => ({ name: i?.name ?? "", trees: (i?.system as { talentTrees?: string[] } | undefined)?.talentTrees ?? [] })),
      forceSensitive: items.some((i) => i.type === "feat" && i.name === "Force Sensitivity"),
      droid: this.droid,
      degree: this.droid ? items.find((i) => i.type === "species" && DROID_DEGREE_TREES.includes(i.name))?.name ?? "" : "",
      ...this.talentAccess,
    };
  }

  /**
   * The selectors a roll with this weapon collects: all, melee or ranged, its group, and unarmed for the
   * unarmed attack; for an Attack of Opportunity, the same again under "opportunity".
   */
  private weaponSelectors(roll: "attack" | "damage" | "critical.range" | "critical.multiplier", weapon: { category: string; group: string; unarmed?: boolean }, opportunity: boolean): string[] {
    const kinds = ["all", weapon.category, ...(weapon.group ? [`group.${weapon.group}`] : []), ...(weapon.unarmed ? ["unarmed"] : [])];
    return [...kinds.map((k) => `${roll}.${k}`), ...(opportunity ? kinds.map((k) => `${roll}.opportunity.${k}`) : [])];
  }

  /**
   * The bonuses an attack or damage roll with this weapon collects (weaponSelectors). Advantageous Strike:
   * "a +5 bonus on Attacks of Opportunity with melee weapons you are proficient with".
   */
  weaponModifiers(roll: "attack" | "damage", weapon: { category: string; group: string; unarmed?: boolean; natural?: string }, opportunity = false): Modifier[] {
    const proficient = isProficient(weapon, this.weaponGroups);
    return this.weaponSelectors(roll, weapon, opportunity).flatMap((selector) => this.modifiers[selector] ?? [])
      .filter((m) => proficient || m.label !== "Advantageous Strike");
  }

  /** Extra damage dice from damage.* dice changes (weaponSelectors), each with what gives it. Conditional ones are in no total. */
  weaponExtraDice(weapon: { category: string; group: string; unarmed?: boolean }, opportunity = false): ExtraDice[] {
    return this.weaponSelectors("damage", weapon, opportunity).flatMap((selector) => this.dice[selector] ?? []);
  }

  /**
   * This character's critical hits with a weapon (rules/criticals.ts).
   * "Area Effects and Burst Effects can only crit on Natural 20 when targeting a character" (episode-vii; rules/area.ts). A floating saber takes no feat or talent
   * but Weapon Focus and Combat Reflexes (rulings.md, The Force).
   */
  criticalFor(weapon: WeaponData & { area?: boolean; thrown?: boolean; halfOnMiss?: boolean }): Critical<Modifier> {
    if (weapon.carry === "floating") return { range: [], times: CRITICAL_TIMES };
    const range = this.weaponSelectors("critical.range", weapon, false), multiplier = this.weaponSelectors("critical.multiplier", weapon, false);
    const given = (selectors: string[]) => selectors.flatMap((selector) => this.modifiers[selector] ?? []);
    const raises = given(multiplier).filter((m) => !m.condition), times = criticalTimes(raises.map((m) => m.value));
    return { range: isAreaAttack(weapon) ? [] : given(range), times, ...(times > CRITICAL_TIMES ? { by: raises.find((m) => m.value === times - CRITICAL_TIMES)!.label } : {}) };
  }

  /** The abilities this character's attack and damage with the weapon use (src/rules/attacks.ts). */
  abilitiesFor(weapon: WieldedWeapon): ReturnType<typeof weaponAbilities> {
    const mods = Object.fromEntries(ABILITIES.map((a) => [a, this.scores[a].mod])) as Record<AbilityKey, number>;
    const nobleFencing = this.parent.items.some((i) => i.type === "talent" && i.name === "Noble Fencing Style");
    return weaponAbilities(weapon, mods, this.hasFlag("ataru"), nobleFencing);
  }

  /**
   * Lightsaber Defense's bonus while it is in use (effects/lightsaber-defense.ts), a typed term of Reflex; none
   * otherwise: "you don't gain the deflection bonus if you are Flat-Footed or otherwise unaware of the incoming
   * attack", and Helpless is unaware or unable.
   */
  private deflection(): Modifier[] {
    if (!this.hasFlag("lightsaberDefense") || this.conditions.has(FLAT_FOOTED) || this.conditions.has("helpless")) return [];
    const items = this.parent.items;
    const has = (name: string) => items.some((i) => i.type === "talent" && i.name === name);
    const value = deflectionBonus({
      ranks: items.filter((i) => i.type === "talent" && i.name === "Lightsaber Defense").length,
      sabers: items.filter((i) => i.type === "weapon" && (i.system as { group?: string }).group === "lightsabers" && (i.system as { carry?: string }).carry === "hands")
        .map((i) => i.system as unknown as HeldSaber),
      makashi: has("Makashi"), jarKai: has("Jar'Kai"), tripled: this.hasFlag("jarKaiTriple"),
    });
    return value ? [{ label: "Lightsaber Defense", value, type: "deflection" }] : [];
  }

  /** The weapons in hands, as a full attack reads them. */
  private weaponsHeld(): FullAttackWeapon[] {
    return this.parent.items.filter((i) => i.type === "weapon" && (i.system as WeaponData).carry === "hands").map((i) => {
      const { group, double, hands, grip, reducesDual } = i.system as WeaponData;
      return { id: i.id ?? "", name: i.name, group, double, hands, grip, reducesDual } as FullAttackWeapon;
    });
  }

  /** Shoto Focus: "Whenever you wield both a one-handed Lightsaber and a Short Lightsaber", +2 competence with the short one. */
  private shotoFocus(weapon: WeaponData): Modifier[] {
    if (weapon.group !== "lightsabers" || !weapon.reducesDual || weapon.double || weapon.carry !== "hands") return [];
    if (!this.parent.items.some((i) => i.type === "talent" && i.name === "Shoto Focus") || !shotoPair(this.weaponsHeld())) return [];
    return [{ label: "Shoto Focus", value: 2, type: "competence" }];
  }

  private planFullAttack(): CharacterModel["fullAttackPlan"] {
    const items = this.parent.items;
    const usable: FullAttackWeapon[] = [...this.weaponsHeld(), ...(this.unarmed ? [{ id: UNARMED_ID, name: "Unarmed", group: this.unarmed.group, unarmed: true, gloved: this.unarmed.glove !== null }] : [])];
    const { first, second } = pickedWeapons(usable, this.fullAttack);
    const weapons = [first, second].filter((w) => w !== null);
    // Double and Triple Attack work "when wielding such a weapon", one of the group each was taken for.
    const has = (list: string) => items.some((i) => i.type === "feat" && (i.system as { choiceList?: string }).choiceList === list && weapons.some((w) => w.group === (i.system as { choice?: string }).choice));
    const extraAllowed = !has("doubleAttack") ? 0 : has("tripleAttack") ? 2 : 1;
    const extra = Math.min(this.fullAttack.extra, extraAllowed);
    const feat = (name: string) => items.some((i) => i.type === "feat" && i.name === name);
    return {
      usable, first, second, extraAllowed, extra,
      ...fullAttack({
        first, second, extra,
        mastery: feat("Dual Weapon Mastery III") ? 3 : feat("Dual Weapon Mastery II") ? 2 : feat("Dual Weapon Mastery I") ? 1 : 0,
        proficient: weapons.every((w) => isProficient(w, this.weaponGroups)),
        shotoMaster: items.some((i) => i.type === "talent" && i.name === "Shoto Master"),
        talents: items.filter((i) => i.type === "talent" && i.name in MULTIATTACK).map((i) => i.name),
      }),
    };
  }

  private abilityTerm(a: AbilityKey) {
    return { label: ABILITY_LABELS[a], mod: this.scores[a].mod };
  }

  /** The attack penalty for a weapon the character is not proficient with; empty when it is. */
  proficiencyPenalty(weapon: { group: string; unarmed?: boolean; natural?: string }): Modifier[] {
    return isProficient(weapon, this.weaponGroups) ? [] : [notProficient(this.hasFlag("ancientKnowledge"))];
  }

  /** With what the character's own conditions take off. `extra`: terms the attack adds for itself, a Force power's band (dice/strike.ts). `opportunity`: an Attack of Opportunity. */
  attackFor(weapon: WeaponData, extra: readonly Modifier[] = [], opportunity = false): Breakdown {
    if (weapon.carry === "floating") return this.floatingAttackFor(weapon);
    return weaponAttack({ bab: this.bab, ability: this.abilityTerm(this.abilitiesFor(weapon).attack), bonuses: [...this.proficiencyPenalty(weapon), ...this.weaponModifiers("attack", weapon, opportunity), ...attackPenalties(this.conditions, weapon.category, handsFor(weapon)), ...this.shotoFocus(weapon), ...ownTerms(weapon, "attack"), ...extra] });
  }

  /**
   * The attack of a Lightsaber floating with Kinetic Combat: base attack bonus and the ability Use the Force
   * uses, with the saber's own bonuses, the few modifiers that count (rules/kinetic-combat.ts) and the
   * character's penalties. `extra`: Flanking, and the power's Force Point. `met`: the target is one its crystal's bonus is against.
   */
  floatingAttackFor(weapon: WeaponData, extra: readonly Modifier[] = [], met = false): Breakdown {
    const own = ownTerms(weapon, "attack").map((m) => (met ? { ...m, condition: null } : m));
    return weaponAttack({ bab: this.bab, ability: this.abilityTerm(this.skillAbilities.useTheForce), bonuses: [...this.proficiencyPenalty(weapon), ...floatingModifiers(this.weaponModifiers("attack", weapon)), ...attackPenalties(this.conditions, weapon.category, 0), ...own, ...extra] });
  }

  /** Its damage: the weapon's dice, half heroic level, the same ability and the saber's own bonuses. */
  floatingDamageFor(weapon: WeaponData): Damage {
    return weaponDamage({ dice: crystalDamage(weapon, weapon.damage), ability: this.abilityTerm(this.skillAbilities.useTheForce), heroicLevel: this.heroicLevel, bonuses: ownTerms(weapon, "damage") });
  }

  /** The level half of which goes on this weapon's damage, and what the term is called. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- an NPC's depends on the weapon
  protected damageLevel(weapon: WeaponData): { level: number; label: string } {
    return { level: this.heroicLevel, label: "Half heroic level" };
  }

  /** `extra`: flat terms and dice the attack adds for itself, a Force power's band (dice/strike.ts). */
  damageFor(weapon: WeaponData, extra: { bonuses?: readonly Modifier[]; dice?: number; opportunity?: boolean } = {}): Damage {
    if (weapon.carry === "floating") return this.floatingDamageFor(weapon);
    const { damage, doubled, twoHanded } = this.abilitiesFor(weapon);
    const { level, label } = this.damageLevel(weapon);
    const always = this.weaponExtraDice(weapon, extra.opportunity).filter((d) => !d.condition).map((d) => d.value);
    return weaponDamage({
      dice: crystalDamage(weapon, (twoHanded && weapon.hands === "either" && weapon.damageTwoHanded) || weapon.damage),
      ability: this.abilityTerm(damage),
      heroicLevel: level,
      levelLabel: label,
      bonuses: [...this.weaponModifiers("damage", weapon, extra.opportunity), ...ownTerms(weapon, "damage"), ...(extra.bonuses ?? [])],
      extraDice: always.reduce<number>((n, v) => (typeof v === "number" ? n + v : n), extra.dice ?? 0),
      fixedDice: always.filter((v) => typeof v === "string"),
      doubled,
    });
  }

  /** Size, levels and scores, then the effects that read them, then every statistic. */
  override prepareDerivedData(): void {
    this.prepareBuild();
    // Effects in the "derived" phase read the scores and levels above and add labelled bonuses.
    this.parent.applyActiveEffects("derived");
    this.addGear();
    this.prepareStatistics();
  }

  /** What the crystals of the Lightsabers this character wields give one use of them (rules/crystals.ts). */
  wieldedBonuses(use: WieldedUse): Modifier[] {
    const weapons = this.parent.items.filter((i) => i.type === "weapon").map((i) => i.system as unknown as WeaponData);
    return wieldedBonuses(weapons, use, this.darkSide.value === 0 && !this.darkSide.fallen);
  }

  /** The suit of armor that counts, when several are worn. */
  private get wornArmor(): Item.Implementation | undefined {
    return this.parent.items.find((i) => i.type === "armor" && (i.system as { worn?: boolean }).worn === true) as Item.Implementation | undefined;
  }

  /** Adds what crystals and worn armor's modification give a Defense, a skill or speed. Armor's needs Armor Proficiency, as its effects do. */
  private addGear(): void {
    const worn = this.armorProficient ? this.wornArmor : undefined;
    const given: [string, Modifier][] = [
      ...(["defense.will", "skill.treatInjury"] as const).flatMap((key) => this.wieldedBonuses(key).map((m): [string, Modifier] => [key, m])),
      ...(worn ? armorModifiers(worn.system as unknown as ArmorFields) : []),
    ];
    for (const [key, modifier] of given) (this.modifiers[key] ??= []).push(modifier);
  }

  /** A statistic's finished total. An NPC's typed number stands over it (data/actor/npc.ts). */
  protected settled(_key: string, breakdown: Breakdown): Breakdown {
    return breakdown;
  }

  /** Whether it is a droid with this system installed. */
  hasSystem(name: string): boolean {
    return this.droid && this.parent.items.some((i) => i.type === "droidSystem" && i.name === name && (i.system as { installed?: boolean }).installed === true);
  }

  /** Size, levels, base attack, proficiencies and ability scores. */
  protected prepareBuild(): void {
    const species = this.parent.items.find((i) => i.type === "species");
    const speciesData = species?.system as { size?: string; sizeChoices?: string[]; droid?: boolean } | undefined;
    this.speciesName = species?.name;
    this.droid = speciesData?.droid === true;
    // A species with size choices takes the one picked at creation (rulings.md, Content: Killik).
    let size = String(speciesData?.size ?? "medium");
    if (speciesData?.sizeChoices?.length) {
      if (speciesData.sizeChoices.includes(this.speciesSize)) size = this.speciesSize;
      else this.problems.push(`${species?.name} is ${speciesData.sizeChoices.join(", ")} by choice; no size has been chosen.`);
    }
    this.size = (SIZES as readonly string[]).includes(size) ? (size as SizeKey) : "medium";

    this.prepareLevels();

    // Ability scores: base, the species' or its size's fixed adjustments, the +2 choice and level increases.
    const choice = this.speciesChoice === "" ? null : (this.speciesChoice as AbilityKey);
    const increases = this.progression.flatMap((entry) => entry.increases);
    this.prepareScores((a) => abilityScore(a, { base: this.abilities[a].base, species: this.speciesName, size: this.size, speciesChoice: choice, increases: increases.filter((x) => x === a).length }));
  }

  /** Each score before effects, then "ability.*" bonuses, which are authored in the "initial" phase so they apply before this runs. */
  protected prepareScores(score: (a: AbilityKey) => number): void {
    this.scores = Object.fromEntries(ABILITIES.map((a) => {
      const breakdown = total([{ label: "Score", value: score(a), type: null }, ...(this.modifiers[`ability.${a}`] ?? [])]);
      return [a, { value: breakdown.total, mod: abilityMod(breakdown.total), breakdown }];
    })) as Record<AbilityKey, { value: number; mod: number; breakdown: Breakdown }>;
  }

  /**
   * Levels come from the progression. An entry whose class item is missing counts toward level (the level
   * was taken) but not heroic level, and is reported.
   */
  protected prepareLevels(): void {
    const items = this.parent.items;
    const classOf = (id: string) => items.get(id);
    this.classLevels = {};
    let heroicLevel = 0;
    this.progression.forEach((entry, index) => {
      const cls = classOf(entry.class);
      if (!cls || cls.type !== "class") {
        this.problems.push(`Level ${index + 1} names class item "${entry.class}", which this character does not have.`);
        return;
      }
      this.classLevels[cls.id ?? entry.class] = (this.classLevels[cls.id ?? entry.class] ?? 0) + 1;
      if ((cls.system as { heroic?: boolean }).heroic) heroicLevel += 1;
    });
    // A character is level 1 before its class is chosen.
    this.level = Math.max(1, this.progression.length);
    this.heroicLevel = heroicLevel;
    // "All Heroic and Prestige Classes have BAB equal to Level" (episode-vii). Nonheroic BAB is M2.
    this.bab = heroicLevel;
    this.weaponGroups = weaponGroups(Object.keys(this.classLevels).map((id) => (classOf(id)?.system ?? {}) as { weaponProficiencies?: string[] }), items);
    this.armorProficient = armorProficient(items);
  }

  /** The class taken at level 1. */
  protected get firstClass(): Item.Implementation | undefined {
    return this.parent.items.get(this.progression[0]?.class ?? "") as Item.Implementation | undefined;
  }

  /** The class of each level, in order; undefined for one that is gone. */
  protected classOfLevels(): (Item.Implementation | undefined)[] {
    return this.progression.map((entry) => this.parent.items.get(entry.class) as Item.Implementation | undefined);
  }

  /** Hit points: the starting class's level-1 hit points, later levels' die results, CON per level. */
  protected hitPoints(laterRolls: readonly number[] = this.progression.slice(1).map((entry) => entry.hitPoints)): Breakdown {
    const first = this.firstClass;
    if (!this.progression.length) return total([untyped("No class yet", 0)]);
    return hitPointMax({
      firstLevel: (first?.system as { hpFirstLevel?: number } | undefined)?.hpFirstLevel ?? 0,
      firstLabel: first ? `${first.name} level 1` : "No level 1",
      laterRolls,
      conMod: this.scores.con.mod,
      bonuses: this.modifiers["hp.max"] ?? [],
    });
  }

  /** How far below 0 hit points it is Dying and not dead. */
  protected mostBelowZero(): number {
    return this.hpMax.total;
  }

  /** The dice healing may roll: one for each class taken. */
  protected hitDice(): number[] {
    return Object.keys(this.classLevels).map((id) => (this.parent.items.get(id)?.system as { hitDie?: number } | undefined)?.hitDie ?? 0);
  }

  /** What level adds to each Defense, and what the term is called. */
  protected levelBonus(): { value: number; label: string } {
    return { value: this.heroicLevel, label: "Heroic level" };
  }

  /** The Defense points in each Defense. */
  protected pointsAssigned(): Record<DefenseKey, number> {
    return this.defensePoints;
  }

  /** The conditions on the character, its hit point state among them. */
  protected conditionsNow(): ReadonlySet<string> {
    const { statuses } = this.parent as Actor.Implementation;
    // On every client as soon as the hit points change; the effect that draws it is stored just after
    // (effects/hp-state.ts), and until then a token's label would be the one for no hit points left.
    if (this.hpStatus) statuses.add(this.hpStatus);
    return conditionsOf(statuses);
  }

  /** The unarmed attack's die, or null for a size with none. */
  protected unarmedDie(): number | null {
    const has = (type: string, name: string) => this.parent.items.some((i) => i.type === type && i.name === name);
    return unarmedDie(this.size, has("feat", "Teräs Käsi Training") && has("talent", "Teräs Käsi Basics"));
  }

  /** Everything that reads the scores, levels and effects. */
  protected prepareStatistics(): void {
    const items = this.parent.items;
    const first = this.firstClass;
    this.hpMax = this.settled("hp", this.hitPoints());
    // With no maximum there is nothing to be hurt: a character without a class, or an NPC without levels.
    this.hpState = this.hpMax.total > 0 ? hpState(this.hp.value, this.mostBelowZero(), this.knockedOut) : "healthy";
    this.hpStatus = this.hpState === "healthy" ? null : this.hpState;
    this.conditions = this.conditionsNow();

    // One suit of armor counts. The sheet's Worn button takes the others off; two can still arrive worn.
    const suits = items.filter((i) => i.type === "armor" && (i.system as { worn?: boolean }).worn === true);
    const worn = this.wornArmor;
    if (suits.length > 1) this.problems.push(`${suits.map((s) => s.name).join(", ")} are all worn; one suit of armor counts (${worn?.name}).`);
    const traitNames = ((items.find((i) => i.type === "species")?.system as { traits?: { name: string }[] } | undefined)?.traits ?? []).map((t) => t.name);
    // The Taung's trait, 1 more on what the armor gives (rulings.md, Talent trees), and lost with it while denied the Dexterity bonus.
    const training = traitNames.includes("Armor Training") ? 1 : 0;
    // Without Armor Proficiency its number does not count; its penalties do.
    const armor = worn && this.armorProficient ? (() => {
      const r = (worn.system as { reflex: { ability: string; flat: number } }).reflex;
      const a = (ABILITIES as readonly string[]).includes(r.ability) ? (r.ability as AbilityKey) : null;
      const given = armorModification(worn.system as unknown as ArmorFields), more = training + (given?.reflex ?? 0);
      const name = new Intl.ListFormat("en", { type: "conjunction" }).format([worn.name, ...(given?.reflex ? [given.label] : []), ...(training ? ["Armor Training"] : [])]);
      return { name, ability: a ? { label: ABILITY_LABELS[a], mod: this.scores[a].mod + more } : null, flat: r.flat + more };
    })() : null;
    this.damageReductions = reductionsOf([
      ...(worn && this.armorProficient ? armorReductions(worn.name ?? "Armor", worn.system as unknown as ArmorFields) : []),
      // "Lightsaber ignore damage reduction unless specifically noted otherwise" (core rulebook, page 158).
      ...(this.modifiers["dr"] ?? []).filter((m) => !m.condition).map((m) => ({ name: m.label, dr: m.value, bypass: "lightsabers" })),
    ]);
    // Conditions: Helpless and Unconscious replace the ability term, whatever stands in for it; the others take off
    // a bonus and leave a penalty.
    const talent = (name: string, tree?: string) => items.some((i) => i.type === "talent" && i.name === name && (!tree || (i.system as { tree?: string }).tree === tree));
    const helpless = this.conditions.has("helpless");
    const unconscious = this.conditions.has("unconscious");
    const denied = helpless ? null : dexterityDenied(this.conditions, talent("Uncanny Dodge I"));
    const { term: reflex, lost, atRisk } = helpless ? { term: { label: "Helpless (DEX 0)", mod: SCORE_ZERO }, lost: 0, atRisk: 0 } : reflexTerm(
      reflexAbilityTerm(this.abilityTerm("dex"), armor), this.swapTerms("swap.defense.reflex"), Boolean(denied));
    this.defenseConditions = { ...(helpless ? { reflex: "Helpless" } : denied ? { reflex: denied } : {}), ...(unconscious ? { will: "Unconscious" } : {}) };
    const level = this.levelBonus();
    const assigned = this.pointsAssigned();
    this.defenses = Object.fromEntries(DEFENSES.map((d) => {
      const term = d === "will" && unconscious ? { label: "Unconscious (WIS 0)", mod: SCORE_ZERO } : bestTerm(this.abilityTerm(DEFENSE_ABILITY[d]), this.swapTerms(`swap.defense.${d}`));
      return [d, this.settled(d, defense({
        heroicLevel: level.value,
        levelLabel: level.label,
        ability: d === "reflex" ? reflex : term,
        points: assigned[d],
        size: d === "reflex" ? REFLEX_SIZE_MODIFIER[this.size] : 0,
        bonuses: [...(this.modifiers[`defense.${d}`] ?? []), ...(armor && d !== "will" && talent("Second Skin") ? [untyped("Second Skin", 1)] : []), ...(armor && d === "reflex" && talent("Armor Mastery", "Armor Specialist") ? [untyped("Armor Mastery", 1)] : []), ...(d === "reflex" ? [...this.deflection(), ...(denied && lost ? [untyped(denied, -lost)] : [])] : [])],
      }))];
    })) as Record<DefenseKey, Breakdown>;
    this.reflexDexterity = atRisk;
    this.maneuver = this.settled("dt", maneuverDefense(
      bestTerm({ label: DEFENSE_LABELS.fortitude, mod: this.defenses.fortitude.total }, this.swaps("swap.dt").map((g) => ({ label: `${DEFENSE_LABELS.will} (${g.label})`, mod: this.defenses.will.total }))),
      this.modifiers["dt"] ?? []));

    // Juggernaut: neither penalty of armor the character is proficient with (rulings.md, Talent trees).
    const juggernaut = this.armorProficient && talent("Juggernaut");
    const checkPenalty = juggernaut ? 0 : (worn?.system as { armorCheckPenalty?: number } | undefined)?.armorCheckPenalty ?? 0;
    this.prepareSkills(checkPenalty ? [untyped(`${worn?.name} check penalty`, -checkPenalty)] : []);

    this.speeds = speeds({
      size: this.size, species: this.speciesName,
      armor: worn ? { name: worn.name, penalty: (worn.system as { speedPenalty?: number }).speedPenalty ?? 0 } : null,
      systems: items.filter((i) => this.droid && i.type === "droidSystem" && (i.system as { installed?: boolean }).installed === true).map((i) => i.name),
      juggernaut, longStride: talent("Long Stride"),
      bonuses: this.modifiers["speed"] ?? [],
      stopped: stopped(this.conditions),
    });

    // Trained skills: a skill an effect grants is free; the ones marked by hand count against this.
    this.trainedSkillsAllowed = trainedSkillsAllowed({
      firstClass: first ? { name: first.name ?? "Class", skills: (first.system as { trainedSkills?: number }).trainedSkills ?? 0 } : null,
      intMod: this.scores.int.mod,
      bonusTraits: traitNames.filter((n) => n === "Bonus Trained Skill" || n === "Scholarly Inclination").length,
      primitive: traitNames.includes("Primitive"),
      skillTraining: items.filter((i) => i.type === "feat" && i.name === "Skill Training").length,
    });
    this.trainedSkillsMarked = SKILL_KEYS.filter((k) => this.skills[k].trained).length;

    // Choices the sheet's controls prevent, reported when the data holds them anyway.
    const choice = this.speciesChoice === "" ? null : (this.speciesChoice as AbilityKey);
    if (choice && !speciesChoiceAllowed(choice, this.size, this.droid)) {
      this.problems.push(`A Small species may not put its +2 on ${ABILITY_LABELS[choice]} (episode-vii, Species).`);
    }
    const limits = defensePointLimits(this.level);
    const points = DEFENSES.map((d) => this.defensePoints[d]);
    if (points.reduce((a, b) => a + b, 0) > limits.total || points.some((p) => p > limits.each)) {
      this.problems.push(`Defense points: ${limits.total} to spend, at most ${limits.each} in one Defense at level ${this.level}.`);
    }

    this.secondWindMax = total([{ label: "Base", value: 1, type: null }, ...(this.modifiers["secondWind"] ?? [])]);
    this.healing = healing({
      hitDice: this.hitDice(),
      conMod: this.scores.con.mod,
      level: this.level,
      bonuses: this.modifiers["healing.received"] ?? [],
    });

    this.forcePointsPerDay = forcePointsPerDay(this.level, this.modifiers["forcePoints"] ?? []);
    this.destinyMax = destinyMax(this.forcePointsPerDay.total);
    // Core draws a token bar from an object holding both value and max.
    Object.assign(this.hp, { max: this.hpMax.total });
    Object.assign(this.forcePoints, { max: this.forcePointsPerDay.total });
    this.pooledForceMax = POOLED_FORCE_MAX;
    this.darkSideMax = darkSideMax(this.scores.wis.value);
    this.fallen = this.darkSide.fallen || (this.darkSideMax > 0 && this.darkSide.value >= this.darkSideMax);
    this.languageTier = languages(this.scores.int.value, this.modifiers["languages.int"] ?? [], this.hasSystem("Vocabulator"));
    this.slots = carrySlots({
      strScore: this.scores.str.value,
      strMod: this.scores.str.mod,
      size: this.size,
      extendedCapacity: this.hasFlag("extendedCapacity"),
      lightBonuses: this.modifiers["slots.light"] ?? [],
      kitBonuses: this.modifiers["slots.kit"] ?? [],
    });
    const systems = this.droid ? items.filter((i) => i.type === "droidSystem").map((i) => systemCarried(i.system as unknown as DroidSystemSize)) : [];
    this.slotsUsed = slotsUsed([...items.filter((i) => i.type === "weapon" || i.type === "equipment").map((i) => i.system as unknown as CarriedItem), ...systems]);

    this.opportunities = opportunitiesPerRound(this.scores.dex.mod, items.some((i) => i.type === "feat" && i.name === "Combat Reflexes"),
      { flatFooted: this.conditions.has(FLAT_FOOTED), barred: cannotReact(this.conditions) });

    // Unarmed: worn gloves count, one pair (rulings.md, Equipment). The sheet's Worn button takes the
    // others off; two can still arrive worn.
    const gloves = items.filter((i) => {
      const data = i.system as { unarmed?: string; worn?: boolean };
      return i.type === "equipment" && Boolean(data.unarmed) && data.worn === true;
    });
    const glove = gloves[0];
    if (gloves.length > 1) this.problems.push(`${gloves.map((g) => g.name).join(", ")} are all worn; one pair of gloves counts (${glove?.name}).`);
    const die = this.unarmedDie();
    const gloveData = glove ? { type: (glove.system as { unarmed: string }).unarmed, off: (glove.system as { switchedOff?: boolean }).switchedOff === true } : null;
    this.unarmed = die ? { ...unarmedWeapon(die, gloveData), glove: glove?.name ?? null, gloveId: glove?.id ?? null, gloveOff: gloveData?.off === true } : null;
    this.fullAttackPlan = this.planFullAttack();
  }
}
