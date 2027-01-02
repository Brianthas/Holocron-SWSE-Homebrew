import { untyped, type Modifier } from "./modifiers.ts";

/**
 * What Tech Specialist (Starships of the Galaxy, page 21) and Superior Tech (Scum and Villainy, pages 24 and 25, with the official
 * errata) do to one weapon or suit of armor: "you cannot grant more than one benefit to a single device, suit of armor, weapon". Left
 * out: Selective Fire, since there is no Autofire, and Superior Capacity, since shots are not counted. Pure.
 */

const TECH = "Tech Specialist";
const SUPERIOR = "Superior Tech";

interface WeaponEntry { label: string; feat: string; effect: string; note?: string; attack?: number; damage?: number }
interface ArmorEntry {
  label: string; feat: string; effect: string;
  /** Added to the number armor gives in place of Dexterity (rulings.md, Talent trees). */
  reflex?: number;
  fortitude?: number; perception?: number; damageReduction?: number;
  /** In feet. Medium and heavy armor only. */
  speed?: number;
}

export const WEAPON_MODIFICATIONS = {
  improvedAccuracy: { label: "Improved Accuracy", feat: TECH, effect: "+1 equipment to attack", attack: 1 },
  improvedDamage: { label: "Improved Damage", feat: TECH, effect: "+2 damage", damage: 2 },
  superiorAccuracy: { label: "Superior Accuracy", feat: SUPERIOR, effect: "+2 equipment to attack", attack: 2 },
  superiorDamage: { label: "Superior Damage", feat: SUPERIOR, effect: "+5 damage", damage: 5 },
  superiorRange: { label: "Superior Range", feat: SUPERIOR, effect: "ranges 50% longer", note: "Ranges are by hand." },
} as const satisfies Record<string, WeaponEntry>;

export const ARMOR_MODIFICATIONS = {
  agile: { label: "Agile Armor", feat: TECH, effect: "+1 to the Dexterity bonus it gives", reflex: 1 },
  fortifying: { label: "Fortifying Armor", feat: TECH, effect: "+1 equipment to Fortitude", fortitude: 1 },
  protective: { label: "Protective Armor", feat: TECH, effect: "+1 to Reflex", reflex: 1 },
  mobile: { label: "Mobile Armor", feat: SUPERIOR, effect: "5 feet faster", speed: 5 },
  reinforced: { label: "Reinforced Armor", feat: SUPERIOR, effect: "Damage Reduction 2", damageReduction: 2 },
  superiorAgile: { label: "Superior Agile Armor", feat: SUPERIOR, effect: "+2 to the Dexterity bonus it gives", reflex: 2 },
  superiorFortifying: { label: "Superior Fortifying Armor", feat: SUPERIOR, effect: "+2 equipment to Fortitude", fortitude: 2 },
  superiorHelmet: { label: "Superior Helmet Package", feat: SUPERIOR, effect: "+5 equipment to Perception", perception: 5 },
  superiorProtective: { label: "Superior Protective Armor", feat: SUPERIOR, effect: "+2 to Reflex", reflex: 2 },
} as const satisfies Record<string, ArmorEntry>;

/** The modifications of a table by the feat that gives them, for a select. `barred`: why one is not for this item, or blank. */
export const modificationGroups = (entries: Record<string, { label: string; feat: string; effect: string }>, current: string, barred: (key: string) => string = () => "") =>
  [TECH, SUPERIOR].map((feat) => ({
    feat, options: Object.entries(entries).filter(([, e]) => e.feat === feat)
      .map(([value, { label, effect }]) => ({ value, label: `${label}: ${barred(value) || effect}`, selected: value === current, disabled: barred(value) !== "" })),
  }));

export const weaponModification = (key = ""): WeaponEntry | null => (Object.hasOwn(WEAPON_MODIFICATIONS, key) ? WEAPON_MODIFICATIONS[key as keyof typeof WEAPON_MODIFICATIONS] : null);

/** What the modification adds to the weapon's attack (an equipment bonus) or damage. */
export function modificationTerms(key: string | undefined, roll: "attack" | "damage"): Modifier[] {
  const entry = weaponModification(key), value = entry?.[roll];
  return entry && value ? [{ label: entry.label, value, type: roll === "attack" ? "equipment" : null }] : [];
}

/** The part of armor read here. `speedPenalty`: Light Armor is the one that does not slow (rulings.md). */
export interface ModifiedArmor { modification?: string; speedPenalty: number }

/** Why a modification is not for this armor, or blank. */
export const notForArmor = (key: string, { speedPenalty }: ModifiedArmor): string => (key === "mobile" && speedPenalty === 0 ? "medium and heavy armor only" : "");

export const armorModification = (armor: ModifiedArmor): ArmorEntry | null => {
  const key = armor.modification ?? "";
  return Object.hasOwn(ARMOR_MODIFICATIONS, key) && !notForArmor(key, armor) ? ARMOR_MODIFICATIONS[key as keyof typeof ARMOR_MODIFICATIONS] : null;
};

/** What worn armor's modification adds, by modifier selector (effects/selectors.ts). Its Reflex and Damage Reduction are worked out with the armor's own. */
export function armorModifiers(armor: ModifiedArmor): [string, Modifier][] {
  const entry = armorModification(armor);
  if (!entry) return [];
  const equipment = (value: number): Modifier => ({ label: entry.label, value, type: "equipment" });
  return [
    ...(entry.fortitude ? [["defense.fortitude", equipment(entry.fortitude)] as [string, Modifier]] : []),
    ...(entry.perception ? [["skill.perception", equipment(entry.perception)] as [string, Modifier]] : []),
    ...(entry.speed ? [["speed", untyped(entry.label, entry.speed)] as [string, Modifier]] : []),
  ];
}
