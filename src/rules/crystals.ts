import { untyped, type Modifier } from "./modifiers.ts";

/**
 * Lightsaber crystals (Jedi Academy Training Manual, pages 55 to 59, table 3-3) and being attuned to a
 * Lightsaber (rulings.md, Equipment). Each Lightsaber has its own, a floating one too. Pure.
 */

/** What a crystal gives while its Lightsaber is in hands or floating: a modifier selector (effects/selectors.ts), or a check made with it. */
export type WieldedUse = "defense.will" | "skill.treatInjury" | "block" | "deflect" | "selfPower" | "vitalTransfer";

interface Bonus { value: number; type: string | null; condition?: string }

export interface CrystalEntry {
  label: string;
  group: "attack" | "damage" | "other";
  /** What it does, in a few words, for the list. */
  effect: string;
  /** What the player does by hand, or what else there is to know. */
  note?: string;
  attack?: Bonus;
  damage?: Bonus;
  /** The damage type its blade deals "instead of normal damage". */
  damageType?: string;
  /** The weapon's die type is one step lower. */
  smallerDie?: true;
  /** One more die of the weapon's: against some targets, or on a critical, added after the multiplier. */
  die?: { condition: string; critical?: true };
  wielded?: { uses: readonly WieldedUse[]; value: number; lightSideOnly?: true };
  /** What takes its penalty to Block when attacked with it. */
  againstBlock?: number;
  nothing?: true;
}

const force = (value: number, condition?: string): Bonus => ({ value, type: "force", ...(condition ? { condition } : {}) });
const ON_CRITICAL = { condition: "on a critical, added after the multiplier", critical: true } as const;
const PLUS_ONE: Pick<CrystalEntry, "group" | "effect" | "attack"> = { group: "attack", effect: "+1 to attack", attack: { value: 1, type: null } };
/** Other names printed for the same crystal (Knights of the Old Republic Campaign Guide, pages 66 and 67). */
const sameAs = (names: string) => `Also sold as ${names}.`;

export const CRYSTALS = {
  heartOfTheGuardian: { label: "Heart of the Guardian", group: "attack", effect: "+2 Force to attack against Lightsaber wielders", attack: force(2, "against a target wielding an active Lightsaber") },
  hurikane: { label: "Hurikane crystal", group: "attack", effect: "+2 Force to attack against targets in armor", attack: force(2, "against a target in armor") },
  ilum: { label: "Ilum crystal", ...PLUS_ONE },
  kathracite: { label: "Kathracite crystal", ...PLUS_ONE, effect: "+1 to attack, damage die one step lower", smallerDie: true },
  mephite: { label: "Mephite crystal", ...PLUS_ONE },
  synthetic: { label: "Standard synthetic crystal", ...PLUS_ONE },
  barab: { label: "Barab ingot", group: "damage", effect: "Burn damage", damageType: "Burn", note: "What it damages catches fire, by hand." },
  bondar: { label: "Bondar crystal", group: "damage", effect: "Stun damage", damageType: "Stun" },
  corusca: { label: "Corusca gem", group: "damage", effect: "+1 die against Damage Reduction", die: { condition: "against a target with Damage Reduction" } },
  dragite: { label: "Dragite crystal", group: "damage", effect: "+1 die of Sonic on a critical", die: ON_CRITICAL },
  firkraan: { label: "Firkraan crystal", group: "damage", effect: "Ion damage", damageType: "Ion", note: sameAs("Luxum") },
  krayt: { label: "Krayt dragon pearl", group: "damage", effect: "+3 Force to damage", damage: force(3) },
  opila: { label: "Opila crystal", group: "damage", effect: "+1 die on a critical", die: ON_CRITICAL },
  phond: { label: "Phond crystal", group: "damage", effect: "", nothing: true },
  rubat: { label: "Rubat crystal", group: "damage", effect: "reroll one damage roll per encounter", note: `Keep the better of the two, by hand. ${sameAs("Eralam or Upari")}` },
  sigil: { label: "Sigil crystal", group: "damage", effect: "+2 Force to damage", damage: force(2), note: sameAs("Daminia, Nextor or Sapith") },
  unstable: { label: "Unstable crystal", group: "damage", effect: "+1 die on a critical, goes out on a natural 1", die: ON_CRITICAL, note: "After a natural 1 on an attack it cannot be lit again until after the end of your next turn, by hand." },
  ankarres: {
    label: "Ankarres Sapphire", group: "other", effect: "+5 Force to Treat Injury and Vital Transfer at Dark Side 0",
    wielded: { uses: ["skill.treatInjury", "vitalTransfer"], value: 5, lightSideOnly: true },
  },
  compressed: { label: "Compressed crystal", group: "other", effect: "-2 to targets' Block", againstBlock: -2 },
  dantari: { label: "Dantari crystal", group: "other", effect: "", nothing: true },
  durindfire: { label: "Durindfire crystal", group: "other", effect: "glows like a fusion lantern", note: "The light is by hand." },
  jenraux: { label: "Jenraux crystal", group: "other", effect: "+2 Force to Block", wielded: { uses: ["block"], value: 2 } },
  kaiburr: { label: "Kaiburr Crystal shard", group: "other", effect: "", nothing: true },
  kasha: { label: "Kasha crystal", group: "other", effect: "+2 Force to Will Defense", wielded: { uses: ["defense.will"], value: 2 } },
  lambent: { label: "Lambent crystal", group: "other", effect: "", nothing: true },
  mantle: { label: "Mantle of the Force", group: "other", effect: "+2 Force to use powers on yourself alone", wielded: { uses: ["selfPower"], value: 2 } },
  pontite: { label: "Pontite crystal", group: "other", effect: "no Persuasion penalty with the unfriendly", note: "To change the attitude of an unfriendly or indifferent creature within 6 squares, by hand." },
  solari: { label: "Solari crystal", group: "other", effect: "+2 Force to Deflect", wielded: { uses: ["deflect"], value: 2 } },
} as const satisfies Record<string, CrystalEntry>;
export type CrystalKey = keyof typeof CRYSTALS;
export const CRYSTAL_KEYS = Object.keys(CRYSTALS) as CrystalKey[];
export const CRYSTAL_GROUPS: Record<CrystalEntry["group"], string> = { attack: "Attack", damage: "Damage", other: "Other" };
export const CUSTOM = "custom";
export const NO_CRYSTAL = "none";

/** What a weapon stores. `key` is blank until one is picked, and a name or number typed then counts as Custom. */
export interface Crystal { key?: string; name: string; attack: number; damage: number }
/** The part of a weapon read here. */
export interface CrystalWeapon { group?: string; crystal?: Crystal; attuned?: boolean; carry?: string }

const SABERS = "lightsabers";
const entryOf = (key: string): CrystalEntry | null => (Object.hasOwn(CRYSTALS, key) ? CRYSTALS[key as CrystalKey] : null);

/** The crystal a weapon has: one of the list, "custom" or "none". Only a Lightsaber has one. */
export function crystalKey({ group, crystal }: CrystalWeapon): string {
  if (group !== SABERS || !crystal) return NO_CRYSTAL;
  return crystal.key || (crystal.name || crystal.attack || crystal.damage ? CUSTOM : NO_CRYSTAL);
}
export const crystalOf = (weapon: CrystalWeapon): CrystalEntry | null => entryOf(crystalKey(weapon));

/** Its name for a card or a list; blank for none. */
export const crystalName = (weapon: CrystalWeapon): string =>
  crystalOf(weapon)?.label ?? (crystalKey(weapon) === CUSTOM ? weapon.crystal?.name || "Crystal" : "");

/** What the crystal adds to the weapon's own attack or damage. A condition leaves it for the player to judge. */
export function crystalTerms(weapon: CrystalWeapon, roll: "attack" | "damage"): Modifier[] {
  const label = crystalName(weapon), bonus = crystalOf(weapon)?.[roll];
  if (bonus) return [{ label, ...bonus }];
  const typed = crystalKey(weapon) === CUSTOM ? weapon.crystal?.[roll] : 0;
  return typed ? [untyped(label, typed)] : [];
}

/** "if attuned, there is a +1 to hit. This is separate from the crystal" (rulings.md, Equipment). */
export const attunedTerm = ({ group, attuned }: CrystalWeapon): Modifier[] => (group === SABERS && attuned ? [untyped("Attuned", 1)] : []);

/** The die a crystal adds, as an extra die of the weapon's size (rules/roll-rows.ts). */
export function crystalDice(weapon: CrystalWeapon): { label: string; value: number; condition: string; critical?: true }[] {
  const die = crystalOf(weapon)?.die;
  return die ? [{ label: crystalName(weapon), value: 1, ...die }] : [];
}

/** The damage type a crystal gives the blade, or null for the weapon's own. */
export const crystalType = (weapon: CrystalWeapon): string | null => crystalOf(weapon)?.damageType ?? null;

const STEPS = [4, 6, 8, 10, 12];

/** Dice one step smaller: d8 is d6, d6 is d4, and a d4 "becomes d6, but has one less die of damage (for example, 2d4 becomes 1d6)". */
export const smallerDice = (dice: string): string => dice.replace(/(\d+)d(\d+)/, (all, n: string, faces: string) => {
  const at = STEPS.indexOf(Number(faces));
  if (at > 0) return `${n}d${STEPS[at - 1]}`;
  return at === 0 && Number(n) > 1 ? `${Number(n) - 1}d6` : all;
});

/** The weapon's dice as its crystal leaves them. */
export const crystalDamage = (weapon: CrystalWeapon, dice: string): string => (crystalOf(weapon)?.smallerDie ? smallerDice(dice) : dice);

/**
 * What the crystals of the Lightsabers a character wields, in hands or floating, give one use. `light`: a Dark Side score of 0.
 * They are Force bonuses, so two of one kind count once.
 */
export const wieldedBonuses = (weapons: readonly CrystalWeapon[], use: WieldedUse, light: boolean): Modifier[] => weapons.flatMap((w) => {
  const given = crystalOf(w)?.wielded;
  if (!given?.uses.includes(use) || (given.lightSideOnly && !light) || (w.carry !== "hands" && w.carry !== "floating")) return [];
  return [{ label: crystalName(w), value: given.value, type: "force" }];
});

/** What an attack with the weapon takes off its target's Block. */
export function blockPenalty(weapon: CrystalWeapon): { label: string; value: number } | null {
  const value = crystalOf(weapon)?.againstBlock;
  return value ? { label: crystalName(weapon), value } : null;
}
