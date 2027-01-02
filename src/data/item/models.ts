import { ABILITIES } from "../../config/abilities.ts";
import { CHOICE_LIST_KEYS } from "../../config/choices.ts";
import { DROID_SYSTEM_GROUP_KEYS } from "../../config/droids.ts";
import { FORCE_DESCRIPTOR_KEYS } from "../../config/force.ts";
import { SIZES, type SizeKey } from "../../config/sizes.ts";
import { WEAPON_GROUP_KEYS } from "../../config/weapons.ts";
import { OTHER_ABILITIES } from "../../rules/attacks.ts";
import { bladePicture } from "../../rules/blades.ts";
import { CRYSTAL_KEYS, CUSTOM, NO_CRYSTAL } from "../../rules/crystals.ts";
import { CARRY_STATES, SLOT_SIZES, WEAPON_HANDS } from "../../rules/inventory.ts";
import { ARMOR_MODIFICATIONS, WEAPON_MODIFICATIONS } from "../../rules/modifications.ts";
import { NATURAL_KEYS, naturalDice } from "../../rules/npc.ts";
import { PERS } from "../../rules/uses.ts";

// Item models. The converter fills them from the fork's packs; fields hold what the house tables and
// the fork's data carry, and the character's derivation reads them.

const fields = foundry.data.fields;
const int = (initial: number, min?: number) =>
  new fields.NumberField({ required: true, nullable: false, integer: true, initial, ...(min === undefined ? {} : { min }) });
const text = (initial = "") => new fields.StringField({ required: true, blank: true, initial });
const strings = () => new fields.ArrayField(new fields.StringField({ required: true, blank: false }));
/** Limited uses, each with how many are spent (rules/uses.ts). */
const uses = () => new fields.ArrayField(new fields.SchemaField({
  name: text(), max: text("1"), per: new fields.StringField({ required: true, blank: false, initial: "encounter", choices: [...PERS] }), action: text(), spent: int(0, 0),
}));
const choiceList = () => new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...CHOICE_LIST_KEYS] });

/** A prerequisite as the fork stores it: the printed text, and the parsed tree the checker walks. */
const prerequisite = () => new fields.SchemaField({
  text: text(),
  nodes: new fields.ObjectField({ required: false, nullable: true, initial: null }),
});

/** Where a carried item is: carried (uses slots), in hands (one Kit rides free), stowed (no slots). */
const carry = (...more: string[]) => new fields.StringField({ required: true, blank: false, initial: "carried", choices: [...CARRY_STATES, ...more] });
/** Inventory size from the house tables: Light, 2 Light, Kit, 2 Kits; worn and installed use none. */
const slot = () => new fields.StringField({ required: true, blank: false, initial: "light", choices: [...SLOT_SIZES] });

function speciesSchema() {
  return {
    description: new fields.HTMLField(),
    size: new fields.StringField({ required: true, blank: false, initial: "medium", choices: [...SIZES] }),
    /** Sizes a character of this species picks from at creation (Killik); empty for a fixed size. */
    sizeChoices: new fields.ArrayField(new fields.StringField({ required: true, blank: false, choices: [...SIZES] })),
    /** From the species rarity page: common, rare or denied; blank for a species it does not list. */
    rarity: new fields.StringField({ required: true, blank: true, initial: "", choices: ["common", "rare", "denied"] }),
    /** Droids have CON, heal as organics and are immune to Stun (episode-vii, Droids). */
    droid: new fields.BooleanField({ initial: false }),
    /** The language its people always speak; blank when it is named after the species. */
    language: new fields.StringField({ required: true, blank: true, initial: "" }),
    /** The bonus feat added with the species, by name and choice. More than one: the player picks one (Tof), or gets them all (Sorcerer of Rhand). */
    bonusFeat: new fields.ArrayField(new fields.SchemaField({ name: text(), choice: text() })),
    bonusFeatAll: new fields.BooleanField({ initial: false }),
    /** The species' traits as text; their mechanics are effects on the species item. */
    traits: new fields.ArrayField(new fields.SchemaField({ name: text(), description: text() })),
    /** The traits with limited uses, each under its trait's name. */
    uses: uses(),
  };
}
export class SpeciesModel extends foundry.abstract.TypeDataModel<ReturnType<typeof speciesSchema>, Item.Implementation> {
  static override defineSchema() {
    return speciesSchema();
  }
}

function classSchema() {
  return {
    description: new fields.HTMLField(),
    // Levels taken are not stored here: the character's progression lists each level's class.
    category: new fields.StringField({ required: true, blank: false, initial: "base", choices: ["base", "prestige", "nonheroic", "beast"] }),
    /** Counts toward heroic level: base and prestige classes, including Agent, Engineer and Operative (episode-vii). */
    heroic: new fields.BooleanField({ initial: true }),
    hitDie: int(6, 4),
    /** Base classes: hit points at level 1 (house class table), before CON. */
    hpFirstLevel: int(0, 0),
    /** Base classes: trained skills at level 1, before INT (house class table). */
    trainedSkills: int(0, 0),
    weaponProficiencies: new fields.ArrayField(new fields.StringField({ required: true, blank: false, choices: [...WEAPON_GROUP_KEYS] })),
    startingFeat: text(),
    talentTrees: strings(),
    /** Single talents open to the class outside their trees (Many Shades of the Force; rulings.md, Talent trees). */
    talents: strings(),
    /** May take a talent from any other Force Tradition tree, one at a time, with GM approval (rulings.md, Classes). */
    traditionApproval: new fields.BooleanField({ initial: false }),
    /** Class levels that give a Force technique or secret (core rulebook Tables 12-6 to 12-13; Legacy Era 3-3). */
    techniqueLevels: new fields.ArrayField(new fields.NumberField({ required: true, nullable: false, integer: true, min: 1 })),
    secretLevels: new fields.ArrayField(new fields.NumberField({ required: true, nullable: false, integer: true, min: 1 })),
    /** The abilities with limited uses, each under its heading in the description. */
    uses: uses(),
  };
}
export class ClassModel extends foundry.abstract.TypeDataModel<ReturnType<typeof classSchema>, Item.Implementation> {
  static override defineSchema() {
    return classSchema();
  }
}

/**
 * What using a talent or feat costs ("Swift Action", "Reaction"; "No Action" for one with limited uses
 * that takes none). Blank for a passive one, which the sheet's Play tab leaves out.
 */
const action = () => text();

function featSchema() {
  return {
    description: new fields.HTMLField(),
    prerequisite: prerequisite(),
    /** Can be taken more than once: Force Training, Skill Focus, Skill Training, Toughness, Weapon Focus. */
    repeatable: new fields.BooleanField({ initial: false }),
    /** What a choice feat was taken for: a weapon group or skill key ("pistols", "stealth"). */
    choice: text(),
    /** The list its choice offers (config/choices.ts); blank for a feat with no choice. */
    choiceList: choiceList(),
    action: action(),
    uses: uses(),
  };
}
export class FeatModel extends foundry.abstract.TypeDataModel<ReturnType<typeof featSchema>, Item.Implementation> {
  static override defineSchema() {
    return featSchema();
  }
}

function talentSchema() {
  return {
    description: new fields.HTMLField(),
    tree: text(),
    prerequisite: prerequisite(),
    repeatable: new fields.BooleanField({ initial: false }),
    /** For a repeatable talent with a limit (Commanding Officer: 3); 0 means no limit. */
    maxTimes: int(0, 0),
    /** What a choice talent was taken for, and the list it offers (config/choices.ts). */
    choice: text(),
    choiceList: choiceList(),
    action: action(),
    uses: uses(),
  };
}
export class TalentModel extends foundry.abstract.TypeDataModel<ReturnType<typeof talentSchema>, Item.Implementation> {
  static override defineSchema() {
    return talentSchema();
  }
}

function forcePowerSchema() {
  return {
    description: new fields.HTMLField(),
    descriptors: new fields.ArrayField(new fields.StringField({ required: true, blank: false, choices: [...FORCE_DESCRIPTOR_KEYS] })),
    action: text(),
    target: text(),
    /** The skill the power rolls; Use the Force unless the power names another (Bryan's fork, v1.4.7). */
    skill: text("useTheForce"),
    /** DC bands, lowest first; a check gives the highest one it reaches. */
    bands: new fields.ArrayField(new fields.SchemaField({ dc: int(10, 0), text: text() })),
    /** Copies known, and copies ready to use (one per use, restored at the end of combat). */
    copies: int(1, 1),
    ready: int(1, 0),
  };
}
export class ForcePowerModel extends foundry.abstract.TypeDataModel<ReturnType<typeof forcePowerSchema>, Item.Implementation> {
  static override defineSchema() {
    return forcePowerSchema();
  }
}

function featureSchema() {
  return {
    description: new fields.HTMLField(),
    category: new fields.StringField({
      required: true, blank: false, initial: "classFeature",
      choices: ["forceTechnique", "forceSecret", "forceRegimen", "speciesTrait", "classFeature", "beastQuality"],
    }),
    /** A technique's power ("Move Object" for Extended Move Object); blank when it improves none. */
    power: text(),
    repeatable: new fields.BooleanField({ initial: false }),
    uses: uses(),
  };
}
export class FeatureModel extends foundry.abstract.TypeDataModel<ReturnType<typeof featureSchema>, Item.Implementation> {
  static override defineSchema() {
    return featureSchema();
  }
}

const whole = () => new fields.NumberField({ required: true, nullable: false, integer: true, initial: 0 });

/** An ability for a weapon's attack or damage; blank is the automatic one. */
const weaponAbility = () => new fields.StringField({ required: true, blank: true, initial: "", choices: ["", "str", "dex", ...OTHER_ABILITIES] });

function weaponSchema() {
  return {
    description: new fields.HTMLField(),
    category: new fields.StringField({ required: true, blank: false, initial: "ranged", choices: ["melee", "ranged"] }),
    /** Weapon group (src/config/weapons.ts), as the house weapon tables divide them. */
    group: new fields.StringField({ required: true, blank: true, initial: "", choices: [...WEAPON_GROUP_KEYS] }),
    /** Damage dice, e.g. "3d6". */
    damage: new fields.StringField({ required: true, blank: false, initial: "1d6" }),
    damageTypes: strings(),
    /** Its dice held in two hands, for a weapon made for either; blank for the same dice. */
    damageTwoHanded: new fields.StringField({ required: true, blank: true, initial: "" }),
    /** The damage type in use, picked on its sheet or switched on the Play tab; blank means the first. */
    damageType: new fields.StringField({ required: true, blank: true, initial: "" }),
    /** The hands it is made for, and how one made for either is held (rules/attacks.ts, weaponAbilities). */
    hands: new fields.StringField({ required: true, blank: false, initial: "one", choices: [...WEAPON_HANDS] }),
    grip: new fields.StringField({ required: true, blank: false, initial: "one", choices: ["one", "two"] }),
    attackAbility: weaponAbility(),
    damageAbility: weaponAbility(),
    thrown: new fields.BooleanField({ initial: false }),
    /**
     * "Half damage on a miss" (episode-vii weapon tables: Grenade, Blaster Carbine, Flamethrower,
     * Repeating Cannon).
     */
    halfOnMiss: new fields.BooleanField({ initial: false }),
    /** "May deal half damage on a miss at -5" (Assault Cannon): the attacker's choice for each attack. */
    halfAtFive: new fields.BooleanField({ initial: false }),
    /** Squares its burst reaches: "2 square burst is at -5" (Grenade), "1 square burst is at -5" (Repeating Cannon). 0 for none. */
    burst: new fields.NumberField({ required: true, nullable: false, integer: true, min: 0, initial: 0 }),
    area: new fields.BooleanField({ initial: false }),
    /** A double weapon, "3d6/3d6" in the weapon tables. A Lightsaber that is one counts as two for powers and talents (rulings.md, The Force). */
    double: new fields.BooleanField({ initial: false }),
    /** "Reduces penalties for dual-wielding by 2, min 0" (episode-vii weapon tables; rules/full-attack.ts). */
    reducesDual: new fields.BooleanField({ initial: false }),
    /** Its own blade or bolt colour, one per weapon ("No dual/multi-colour lightsaber crystals", episode-vii). Unset: the character's. */
    fx: new fields.SchemaField({ color: new fields.ColorField({ nullable: true, initial: null }) }),
    /**
     * A Lightsaber's crystal, whatever the blade's colour (rules/crystals.ts). The name and the two numbers are a Custom one's; `key`
     * blank is a weapon from before the list, which is Custom when it has them.
     */
    crystal: new fields.SchemaField({
      key: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", NO_CRYSTAL, CUSTOM, ...CRYSTAL_KEYS] }), name: text(), attack: whole(), damage: whole(),
    }),
    /** Its wielder is attuned to this Lightsaber: +1 to attack, whatever its crystal (rulings.md, Equipment). */
    attuned: new fields.BooleanField({ initial: false }),
    /** What Tech Specialist or Superior Tech did to it (rules/modifications.ts). */
    modification: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...Object.keys(WEAPON_MODIFICATIONS)] }),
    /** The character's unarmed attack, which the sheet builds and never stores (src/dice/unarmed.ts). */
    unarmed: new fields.BooleanField({ initial: false }),
    /** A beast's natural weapon (rules/npc.ts), whose dice go by its size; "other" for one with dice of its own, blank for a made weapon. */
    natural: new fields.StringField({ required: true, blank: true, initial: "", choices: [...NATURAL_KEYS] }),
    /** How many of a natural weapon it has: "Attack with everything" rolls each once. */
    count: new fields.NumberField({ required: true, nullable: false, integer: true, initial: 1, min: 1 }),
    slot: slot(),
    carry: carry("floating"),
  };
}
export class WeaponModel extends foundry.abstract.TypeDataModel<ReturnType<typeof weaponSchema>, Item.Implementation> {
  static override defineSchema() {
    return weaponSchema();
  }

  /**
   * A natural weapon's dice go by the size of the NPC that has it. A lightsaber's picture has its blade in the weapon's own colour, else the character's. Only the
   * prepared `img` changes: the stored one, which a player may have picked, stays as it is.
   */
  override prepareBaseData() {
    super.prepareBaseData();
    const item = this.parent;
    const size = (item.actor?.system as { npc?: { size?: SizeKey } } | undefined)?.npc?.size;
    this.damage = (size && naturalDice(this.natural, size)) ?? this.damage;
    const own = this.fx.color ?? (item.actor?.system as { fx?: { saberColor?: string | null } } | undefined)?.fx?.saberColor;
    item.img = bladePicture(item._source.img ?? "", own ? String(own) : null) as typeof item.img;
  }

  /** v0.0.1 stored `twoHanded`, a switch; weapons made for either hand are migration 2's (src/migrations.ts). */
  static override migrateData(source: Record<string, unknown>) {
    if ("twoHanded" in source && !("hands" in source)) source["hands"] = source["twoHanded"] ? "two" : "one";
    return super.migrateData(source as never);
  }
}

function armorSchema() {
  return {
    description: new fields.HTMLField(),
    /**
     * What stands in for the DEX term of Reflex while worn (rulings.md, Combat; house armor table):
     * an ability's modifier (Assault Armor: STR) or a flat number (Battle 4, Mesh 5, Power 4).
     */
    reflex: new fields.SchemaField({
      ability: new fields.StringField({ required: true, blank: true, initial: "", choices: [...ABILITIES] }),
      flat: int(0, 0),
    }),
    damageReduction: int(0, 0),
    /** What gets through the DR: blank for nothing (2/-), or a weapon group ("lightsabers"). */
    drBypass: text(),
    /** "beskar" for Beskar'gam, which gives `beskarReduction` against all damage (episode-vii, Armor: the Beskar Upgrade column). */
    material: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", "beskar"] }),
    beskarReduction: int(2, 0),
    /** What Tech Specialist or Superior Tech did to it (rules/modifications.ts). */
    modification: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...Object.keys(ARMOR_MODIFICATIONS)] }),
    speedPenalty: int(5, 0),
    armorCheckPenalty: int(2, 0),
    worn: new fields.BooleanField({ initial: false }),
  };
}
export class ArmorModel extends foundry.abstract.TypeDataModel<ReturnType<typeof armorSchema>, Item.Implementation> {
  static override defineSchema() {
    return armorSchema();
  }
}

function equipmentSchema() {
  return {
    description: new fields.HTMLField(),
    quantity: int(1, 0),
    /** Price in credits; null where it depends on the variant and the description gives it. */
    cost: new fields.NumberField({ required: true, nullable: true, integer: true, min: 0, initial: 0 }),
    slot: slot(),
    carry: carry(),
    /** "Integrated Equipment takes up twice as many slots" (episode-vii, Equipment). */
    integrated: new fields.BooleanField({ initial: false }),
    /**
     * Gloves: the damage type they give unarmed attacks while worn, with one more die (episode-vii
     * weapon table: "+1 Die Unarmed Physical", Energy, Stun). Blank for other equipment.
     */
    unarmed: text(),
    /** Gloves only: worn. Worn gloves leave the hands free (Bryan, 2026-12-10); carry still sets their slot. */
    worn: new fields.BooleanField({ initial: false }),
    /** Gloves only: switched off, they add no die and the attack is Physical (rules/unarmed.ts). */
    switchedOff: new fields.BooleanField({ initial: false }),
  };
}
export class EquipmentModel extends foundry.abstract.TypeDataModel<ReturnType<typeof equipmentSchema>, Item.Implementation> {
  static override defineSchema() {
    return equipmentSchema();
  }
}

/**
 * A droid system: installed or removed, where only an installed one counts and uses its slots
 * (rules/inventory.ts, systemCarried). The cost is the printed one, often a
 * formula of the droid's Cost Factor.
 */
function droidSystemSchema() {
  return {
    description: new fields.HTMLField(),
    group: new fields.StringField({ required: true, blank: false, initial: "miscellaneous", choices: [...DROID_SYSTEM_GROUP_KEYS] }),
    cost: text(),
    /** What the system needs first, as printed ("Requires Walking"). */
    requires: text(),
    installed: new fields.BooleanField({ initial: false }),
    /** The slots it takes installed; "none" for a frame or locomotion element. */
    slot: new fields.StringField({ required: true, blank: false, initial: "light", choices: [...SLOT_SIZES] }),
    /** A hidden system: twice the slots. */
    hidden: new fields.BooleanField({ initial: false }),
  };
}
export class DroidSystemModel extends foundry.abstract.TypeDataModel<ReturnType<typeof droidSystemSchema>, Item.Implementation> {
  static override defineSchema() {
    return droidSystemSchema();
  }
}

export const ITEM_MODELS = {
  species: SpeciesModel,
  class: ClassModel,
  feat: FeatModel,
  talent: TalentModel,
  forcePower: ForcePowerModel,
  feature: FeatureModel,
  weapon: WeaponModel,
  armor: ArmorModel,
  equipment: EquipmentModel,
  droidSystem: DroidSystemModel,
};
