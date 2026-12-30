import type { AbilityKey } from "../../config/abilities.ts";
import { SIZES, type SizeKey } from "../../config/sizes.ts";
import type { DefenseKey } from "../../rules/defenses.ts";
import { conditionsOf } from "../../rules/conditions.ts";
import { total, untyped, type Breakdown, type Modifier } from "../../rules/modifiers.ts";
import type { Damage } from "../../rules/attacks.ts";
import {
  averageRolls, companionLevel, maxLevel, NPC_KINDS, npcDamageReduction, npcFirstHp, npcHitDie, npcLevelBonus, npcStealth, npcWeaponGroups, spreadPoints, typedDamage, typedOver,
  type NpcKind,
} from "../../rules/npc.ts";
import { armorProficient, weaponGroups } from "../../rules/proficiency.ts";
import { hitPointMax } from "../../rules/resources.ts";
import { UNARMED_ID } from "../../rules/unarmed.ts";
import { companionToken, npcToken } from "../../tokens.ts";
import { CharacterModel, characterSchema, type WeaponData } from "./character.ts";

const fields = foundry.data.fields;
const text = () => new fields.StringField({ required: true, blank: true, initial: "" });

function npcSchema() {
  return {
    ...characterSchema(),
    npc: new fields.SchemaField({
      kind: new fields.StringField({ required: true, blank: false, initial: "nonheroic", choices: Object.keys(NPC_KINDS) }),
      /** Its level while it has neither class levels nor an owner; with class levels, level is the length of the progression. */
      level: new fields.NumberField({ required: true, nullable: false, integer: true, initial: 1, min: 1, max: maxLevel("beast") }),
      size: new fields.StringField({ required: true, blank: false, initial: "medium", choices: [...SIZES] }),
      cl: text(),
      speed: text(),
      /** Lightsabers do not ignore its own Damage Reduction, "/-". Worn armor's says so itself. */
      drAll: new fields.BooleanField({ initial: false }),
      /** The character it is a companion of, by actor id; its token is linked while it has one. */
      companionOf: text(),
      /** Numbers typed over the worked-out ones, by the keys of `standing`; null for one put back. */
      typed: new fields.TypedObjectField(new fields.NumberField({ required: true, nullable: true, integer: true, initial: null })),
      /** Damage typed over ("3d8 + 15"), by weapon id. */
      typedDamage: new fields.TypedObjectField(new fields.StringField({ required: true, nullable: true, blank: false, initial: null })),
    }),
  };
}

/** What the `npc` field holds, prepared. */
interface NpcFields {
  kind: NpcKind; level: number; size: SizeKey; cl: string; speed: string; drAll: boolean; companionOf: string;
  typed: Record<string, number | null>; typedDamage: Record<string, string | null>;
}

/** The key of a weapon's attack in `standing` and `npc.typed`. */
export const attackKey = (weaponId: string) => `attack_${weaponId}`;

/**
 * An NPC. It has everything a character has, worked out from fewer choices, and any number of it can be
 * typed over. Scores are entered as they are: no size, species or level adjusts them.
 *
 * Statistics are worked out twice. The first pass leaves out conditions and effects on the creature
 * itself, which end; its totals are `standing`, what the sheet's boxes show and what a typed number
 * replaces. The second has everything, and a typed number carries the difference (rules/npc.ts, typedOver).
 */
export class NpcModel extends CharacterModel {
  static override defineSchema() {
    return npcSchema();
  }

  declare npc: NpcFields;
  /** Worked-out totals with nothing temporary: a companion's level, hp, reflex, fortitude, will, dt, dr, skill_<key> and attack_<weapon id>. */
  declare standing: Record<string, Breakdown>;
  /** The same for damage, by weapon id. */
  declare standingDamage: Record<string, Damage>;
  /** Damage Reduction with what it comes from, and the weapon group that ignores it; blank for none. */
  declare damageReduction: ReturnType<typeof npcDamageReduction>;
  declare firstPass: boolean;

  get hasClassLevels(): boolean {
    return this.npc.kind === "heroic";
  }

  /** The character it is a companion of, or null. */
  get owner(): Actor.Implementation | null {
    const owner = this.npc.companionOf ? (game.actors?.get(this.npc.companionOf) as Actor.Implementation | undefined) : undefined;
    return owner?.type === "character" ? owner : null;
  }

  /**
   * The level its owner's gives it; null without one. The owner's is counted off its stored progression,
   * since a companion can be prepared before its owner is.
   */
  get companionLevel(): number | null {
    const owner = this.owner;
    return owner ? companionLevel(this.npc.kind, (owner.system as CharacterModel).progression.length) : null;
  }

  /** The number typed over a worked-out one, or null. */
  typedNumber(key: string): number | null {
    return this.npc.typed[key] ?? null;
  }

  protected override settled(key: string, breakdown: Breakdown): Breakdown {
    if (this.firstPass) this.standing[key] = breakdown;
    return typedOver(breakdown, this.standing[key]?.total ?? breakdown.total, this.typedNumber(key));
  }

  protected override prepareBuild(): void {
    this.size = this.npc.size;
    this.droid = this.npc.kind === "droid" || this.parent.items.some((i) => i.type === "droidSystem" && (i.system as { installed?: boolean }).installed === true);
    this.prepareLevels();
    this.prepareScores((a) => this.abilities[a].base);
  }

  protected override prepareLevels(): void {
    if (this.hasClassLevels) return super.prepareLevels();
    const { kind } = this.npc, given = this.companionLevel;
    const level = given === null ? this.npc.level : this.typedNumber("level") ?? given;
    this.classLevels = {};
    this.level = level;
    this.heroicLevel = 0;
    this.bab = npcLevelBonus(level);
    this.weaponGroups = weaponGroups([{ weaponProficiencies: npcWeaponGroups(kind) }], this.parent.items);
    this.armorProficient = armorProficient(this.parent.items);
  }

  protected override hitPoints(): Breakdown {
    if (this.hasClassLevels) return super.hitPoints(averageRolls(this.classOfLevels().slice(1).map((c) => (c?.system as { hitDie?: number } | undefined)?.hitDie ?? 0)));
    const { kind, size } = this.npc, { level } = this;
    return hitPointMax({
      firstLevel: npcFirstHp(kind), firstLabel: `${NPC_KINDS[kind]} level 1`,
      laterRolls: averageRolls(Array<number>(level - 1).fill(npcHitDie(kind, size))),
      conMod: this.scores.con.mod, bonuses: this.modifiers["hp.max"] ?? [],
    });
  }

  protected override mostBelowZero(): number {
    return this.hasClassLevels ? super.mostBelowZero() : 0;
  }

  protected override hitDice(): number[] {
    return this.hasClassLevels ? super.hitDice() : [npcHitDie(this.npc.kind, this.npc.size)];
  }

  protected override levelBonus(): { value: number; label: string } {
    return this.hasClassLevels ? super.levelBonus() : { value: npcLevelBonus(this.level), label: "3/4 level" };
  }

  protected override pointsAssigned(): Record<DefenseKey, number> {
    return this.hasClassLevels ? spreadPoints(this.level) : { reflex: 0, fortitude: 0, will: 0 };
  }

  protected override sizeStealth(): { bonus: number; trained: boolean } {
    return { bonus: npcStealth(this.npc.kind, this.size), trained: this.size === "small" && this.npc.kind !== "beast" };
  }

  protected override conditionsNow(): ReadonlySet<string> {
    return this.firstPass ? conditionsOf([]) : super.conditionsNow();
  }

  /** A beast attacks with its natural weapons, not unarmed. */
  protected override unarmedDie(): number | null {
    return this.npc.kind === "beast" ? null : super.unarmedDie();
  }

  /** A beast adds half its level to the damage of its natural weapons (core rulebook, page 274). Other weapons add half heroic level, which is 0 without class levels. */
  protected override damageLevel(weapon: WeaponData): { level: number; label: string } {
    return weapon.natural && this.npc.kind === "beast" ? { level: this.level, label: "Half beast level" } : super.damageLevel(weapon);
  }

  /** The id a weapon's typed numbers are under; null for one that is not its own (a bolt sent back) and for a floating saber. */
  private weaponId(weapon: WeaponData): string | null {
    if (weapon.carry === "floating") return null;
    return weapon.unarmed ? UNARMED_ID : (weapon as { parent?: { id?: string | null } }).parent?.id ?? null;
  }

  override attackFor(weapon: WeaponData, extra: readonly Modifier[] = [], opportunity = false): Breakdown {
    const now = super.attackFor(weapon, extra, opportunity);
    const key = attackKey(this.weaponId(weapon) ?? "");
    const standing = this.standing[key];
    return standing ? typedOver(now, standing.total, this.typedNumber(key)) : now;
  }

  override damageFor(weapon: WeaponData, extra: Parameters<CharacterModel["damageFor"]>[1] = {}): Damage {
    const now = super.damageFor(weapon, extra);
    const id = this.weaponId(weapon) ?? "";
    const typed = this.npc.typedDamage[id], standing = this.standingDamage[id];
    return typed && standing ? typedDamage(now, standing, typed) : now;
  }

  protected override prepareStatistics(): void {
    const all = { modifiers: this.modifiers, grants: this.grants, dice: this.dice, problems: [...this.problems] };
    const staying = <T extends { temporary?: true }>(by: Partial<Record<string, T[]>>) =>
      Object.fromEntries(Object.entries(by).map(([key, list]) => [key, (list ?? []).filter((m) => !m.temporary)]));
    this.standing = {};
    this.standingDamage = {};
    Object.assign(this, { modifiers: staying(all.modifiers), grants: staying(all.grants), dice: staying(all.dice), firstPass: true });
    this.pass();
    const weapons = this.parent.items.filter((i) => i.type === "weapon").map((i) => i.system as unknown as WeaponData);
    for (const weapon of this.unarmed ? [...weapons, this.unarmed] : weapons) {
      const id = this.weaponId(weapon);
      if (!id) continue;
      this.standing[attackKey(id)] = super.attackFor(weapon);
      this.standingDamage[id] = super.damageFor(weapon);
    }
    Object.assign(this, all, { firstPass: false });
    this.pass();
  }

  private pass(): void {
    this.prepareScores((a: AbilityKey) => this.abilities[a].base);
    super.prepareStatistics();
    this.prepareDamageReduction();
    if (this.hasClassLevels) return;
    const owner = this.owner, given = this.companionLevel;
    if (owner && given !== null) this.standing["level"] = total([untyped(`Companion of ${owner.name}`, given)]);
    // Force Points, Destiny and Second Wind come with class levels.
    const none = total([untyped("No class levels", 0)]);
    Object.assign(this, { forcePointsPerDay: none, secondWindMax: none, destinyMax: 0, pooledForceMax: 0 });
    Object.assign(this.forcePoints, { max: 0 });
  }

  /** Worn armor's Damage Reduction, which needs Armor Proficiency, or the number typed. */
  private prepareDamageReduction(): void {
    const armor = !this.armorProficient ? undefined : this.parent.items.find((i) => {
      const s = i.system as { worn?: boolean; damageReduction?: number };
      return i.type === "armor" && s.worn === true && (s.damageReduction ?? 0) > 0;
    });
    const worn = armor?.system as { damageReduction: number; drBypass: string } | undefined;
    this.standing["dr"] = total([untyped(armor?.name ?? "None", worn?.damageReduction ?? 0)]);
    this.damageReduction = npcDamageReduction(
      { name: this.parent.name ?? "", typed: this.typedNumber("dr"), all: this.npc.drAll },
      armor && worn ? { name: armor.name, dr: worn.damageReduction, bypass: worn.drBypass } : null,
    );
  }

  /** Whether a worked-out number is typed over. A creature's own Damage Reduction is not: nothing works it out. */
  isTyped(key: string): boolean {
    return this.standing[key] !== undefined && this.typedNumber(key) !== null && (key !== "dr" || this.standing[key].total > 0);
  }

  /** The update that puts every worked-out number back, and how many are typed over. */
  get putBack(): { update: Record<string, null>; count: number } {
    const update = Object.fromEntries([
      ...Object.keys(this.standing).filter((key) => this.isTyped(key)).map((key) => [`system.npc.typed.${key}`, null] as const),
      ...Object.keys(this.standingDamage).filter((id) => this.npc.typedDamage[id]).map((id) => [`system.npc.typedDamage.${id}`, null] as const),
    ]);
    return { update, count: Object.keys(update).length };
  }

  /** A companion's token is linked to it, and an NPC's is not. */
  override async _preUpdate(...[changed, options, user]: Parameters<CharacterModel["_preUpdate"]>): Promise<boolean | void> {
    const owner = foundry.utils.getProperty(changed, "system.npc.companionOf");
    if (typeof owner === "string" && Boolean(owner) !== Boolean(this.npc.companionOf)) {
      foundry.utils.mergeObject(changed, foundry.utils.expandObject({ prototypeToken: owner ? companionToken() : npcToken() }));
    }
    return super._preUpdate(changed, options, user);
  }
}
