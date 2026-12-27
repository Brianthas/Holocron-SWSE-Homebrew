import { heldInTwo, type Grip, type WeaponHands } from "./inventory.ts";
import { total, untyped, type Breakdown, type Modifier } from "./modifiers.ts";

/** A weapon a full attack can use, as far as the penalty reads it. */
export interface FullAttackWeapon {
  id: string; name: string; group: string; unarmed?: boolean; gloved?: boolean; double?: boolean; hands?: WeaponHands; grip?: Grip;
  /** "Reduces penalties for dual-wielding by 2, min 0" (episode-vii weapon tables). */
  reducesDual?: boolean;
}

/** The player's picks: weapon ids, NONE for no second weapon, blank for automatic; `extra` counts Double and Triple Attack. */
export interface FullAttackPicks { first: string; second: string; extra: number }

export const NONE = "none";

/** Attacking with both ends: a double weapon, unless it is held as one two-handed weapon (the Staff's 1d8). */
export const bothEnds = (w: { double?: boolean; hands?: WeaponHands; grip?: Grip }): boolean => w.double === true && !heldInTwo(w);

const lightsaber = (w: FullAttackWeapon) => w.group === "lightsabers" && w.double !== true && !heldInTwo(w);

/** A one-handed Lightsaber and a light one, the Shotosaber, held together (Shoto Master, Shoto Focus); null without both. */
export function shotoPair<T extends FullAttackWeapon>(weapons: readonly T[]): { oneHanded: T; light: T } | null {
  const oneHanded = weapons.find((w) => lightsaber(w) && !w.reducesDual);
  const light = weapons.find((w) => lightsaber(w) && w.reducesDual);
  return oneHanded && light ? { oneHanded, light } : null;
}

/**
 * What can be the second weapon beside `first`: nothing beside a double weapon, which is both itself. The
 * unarmed attack goes with a weapon only in gloves (rulings.md, Attacks).
 */
export function secondWeapons<T extends FullAttackWeapon>(usable: readonly T[], first: T): T[] {
  if (bothEnds(first)) return [];
  const bare = (w: T) => w.unarmed === true && w.gloved !== true;
  return usable.filter((w) => w !== first && !bare(w) && !bare(first));
}

/**
 * The weapons a full attack is made with: the picks that can still be used, else what is in hands.
 * `usable` is the weapons in hands, then the unarmed attack, which is never picked automatically beside a
 * weapon.
 */
export function pickedWeapons<T extends FullAttackWeapon>(usable: readonly T[], picks: FullAttackPicks): { first: T | null; second: T | null } {
  const first = usable.find((w) => w.id === picks.first) ?? usable.find((w) => !w.unarmed) ?? usable[0] ?? null;
  if (!first || picks.second === NONE) return { first, second: null };
  const others = secondWeapons(usable, first);
  return { first, second: others.find((w) => w.id === picks.second) ?? others.find((w) => !w.unarmed) ?? null };
}

/** The talents that lower a full attack's penalty by 2 each time they are taken, by the weapon group all its attacks must be with. */
export const MULTIATTACK: Readonly<Record<string, string>> = {
  "Multiattack Proficiency (Advanced Melee)": "advancedMelee",
  "Multiattack Proficiency (Heavy Weapons)": "heavyWeapons",
  "Multiattack Proficiency (Lightsabers)": "lightsabers",
  "Multiattack Proficiency (Pistols)": "pistols",
  "Multiattack Proficiency (Rifles)": "rifles",
  "Multiattack Proficiency (Simple Weapons)": "simple",
  "Flurry of Blows": "unarmed",
};

const MASTERY = [
  ["Two weapons", -10], ["Dual Weapon Mastery I", -5], ["Dual Weapon Mastery II", -2], ["Dual Weapon Mastery III", 0],
] as const;

/**
 * How many attacks a full attack makes, and the penalty on every attack until the start of the
 * character's next turn (core rulebook, pages 84, 89, 154 and 155). Two weapons or both ends of a
 * double weapon: -10, or less with Dual Weapon Mastery (`mastery`, 0 to 3) when the character is
 * proficient with them. Each weapon that "Reduces penalties for dual-wielding by 2, min 0" takes 2 off
 * that part, and Shoto Master counts the one-handed Lightsaber beside a light one as light. Double and
 * Triple Attack (`extra`) add an attack and -5 each. `talents`: MULTIATTACK names, one for each time
 * taken; they lower the whole penalty, never past 0.
 */
export function fullAttack({ first, second, mastery, proficient, shotoMaster, extra, talents }: {
  first: FullAttackWeapon | null; second: FullAttackWeapon | null; mastery: number; proficient: boolean; shotoMaster: boolean; extra: number; talents: readonly string[];
}): { attacks: number; penalty: Breakdown } {
  if (!first) return { attacks: 0, penalty: total([]) };
  const weapons = second ? [first, second] : [first];
  const two = second !== null || bothEnds(first);
  const attacks = 1 + (two ? 1 : 0) + extra;
  const terms: Modifier[] = [];
  const reduce = (label: string, by: number) => {
    const left = -terms.reduce((n, m) => n + m.value, 0);
    if (left > 0) terms.push(untyped(label, Math.min(by, left)));
  };
  if (two) {
    const [label, value] = MASTERY[proficient ? mastery : 0] ?? MASTERY[0];
    terms.push(untyped(!second && label === "Two weapons" ? "Both ends of a double weapon" : label, value));
    for (const w of weapons) if (w.reducesDual) reduce(w.name, 2);
    const pair = shotoMaster ? shotoPair(weapons) : null;
    if (pair) reduce(`Shoto Master (${pair.oneHanded.name})`, 2);
  }
  if (extra > 0) terms.push(untyped("Double Attack", -5));
  if (extra > 1) terms.push(untyped("Triple Attack", -5));
  if (attacks > 1) {
    for (const [name, group] of Object.entries(MULTIATTACK)) {
      const times = talents.filter((t) => t === name).length;
      if (times && weapons.every((w) => (group === "unarmed" ? w.unarmed === true : w.group === group))) reduce(name, 2 * times);
    }
  }
  return { attacks, penalty: total(terms) };
}
