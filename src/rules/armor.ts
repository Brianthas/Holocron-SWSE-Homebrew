import { ABILITY_NAMES, type AbilityKey } from "../config/abilities.ts";
import { SKILLS } from "../config/skills.ts";
import { WEAPON_GROUPS, type WeaponGroupKey } from "../config/weapons.ts";
import type { Reduction } from "./damage.ts";
import { armorModification, notForArmor } from "./modifications.ts";
import { CHECK_PENALTY_SKILLS } from "./proficiency.ts";

export const BESKAR = "Beskar'gam";

/** Armor's stored fields (src/data/item/models.ts). */
export interface ArmorFields {
  description: string; reflex: { ability: AbilityKey | ""; flat: number }; damageReduction: number; drBypass: string;
  material: string; beskarReduction: number; modification?: string; speedPenalty: number; armorCheckPenalty: number; worn: boolean;
}
/** One line about an item: armor's here, equipment's in rules/equipment.ts. */
export interface ItemFact { label: string; text: string; hint?: string }

const signed = (n: number) => (n < 0 ? String(n) : `+${n}`);
const groupName = (key: string) => WEAPON_GROUPS[key as WeaponGroupKey] ?? key;
const penaltySkills = new Intl.ListFormat("en-GB", { type: "conjunction" }).format(CHECK_PENALTY_SKILLS.map((k) => SKILLS[k].label));

/**
 * The Damage Reductions armor gives while worn. Beskar'gam's stops everything, lightsabers included (rulings.md, Combat).
 * It does not add to the armor's own, which is left out when it is no higher. Reinforced Armor's is the same kind as Battle Armor's: two do not
 * add, and Lightsabers ignore it ("unless specifically noted otherwise", core rulebook, page 158).
 */
export function armorReductions(name: string, armor: Pick<ArmorFields, "damageReduction" | "drBypass" | "material" | "beskarReduction" | "modification" | "speedPenalty">): Reduction[] {
  const given = armorModification(armor), reinforced = given?.damageReduction ?? 0;
  const own = reinforced > armor.damageReduction ? { name: `${name} (${given?.label})`, dr: reinforced, bypass: "lightsabers" } : { name, dr: armor.damageReduction, bypass: armor.drBypass };
  if (armor.material !== "beskar") return [own];
  return [{ name: `${name} (${BESKAR})`, dr: armor.beskarReduction, bypass: "" }, ...(own.dr > armor.beskarReduction ? [own] : [])];
}

/** What armor does while worn, a line for each field. `mods`: the ability modifiers of the character that has it, or null. */
export function armorFacts(armor: ArmorFields, mods: Readonly<Record<AbilityKey, number>> | null): ItemFact[] {
  const { ability, flat } = armor.reflex, given = armorModification(armor), more = given?.reflex ?? 0;
  const named = (a: AbilityKey) => `${ABILITY_NAMES[a]}${mods ? ` (${signed(mods[a])})` : ""}`;
  const facts: ItemFact[] = [{ label: "Reflex Defense", text: `${ability ? `${named(ability)}${more ? ` ${signed(more)}` : ""}` : signed(flat + more)} in place of ${named("dex")}` }];
  const reductions = armorReductions("", armor).filter((r) => r.dr > 0);
  if (reductions.length) facts.push({ label: "Damage Reduction", text: reductions.map((r) => `${r.dr}${r.bypass ? `, not against ${groupName(r.bypass)}` : ""}`).join("; "), ...(armor.material === "beskar" ? { hint: BESKAR } : {}) });
  if (armor.speedPenalty) facts.push({ label: "Speed", text: `${armor.speedPenalty} feet slower` });
  if (armor.armorCheckPenalty) facts.push({ label: "Check penalty", text: `-${armor.armorCheckPenalty} to ${penaltySkills}` });
  if (!armor.speedPenalty && !armor.armorCheckPenalty) facts.push({ label: "Penalties", text: "None" });
  if (given) facts.push({ label: "Modification", text: `${given.label}: ${given.effect}` });
  else if (armor.modification && notForArmor(armor.modification, armor)) facts.push({ label: "Modification", text: `Does not count: ${notForArmor(armor.modification, armor)}` });
  return facts;
}

/**
 * Armor's text without the sentences its fields already show. A sentence is left out only while it
 * says the same as the field, so one that has come to differ from an edited field is still read.
 */
export function armorText(armor: ArmorFields): string {
  const { reflex: { ability, flat }, damageReduction: dr, drBypass, speedPenalty: speed, armorCheckPenalty: check } = armor;
  const shown = [
    ability ? `Uses your ${ABILITY_NAMES[ability]} modifier in place of your Dexterity modifier for Reflex Defense.` : `Replaces your Dexterity modifier with a flat ${signed(flat)} for Reflex Defense.`,
    `Damage Reduction ${dr}${drBypass ? ` (does not apply against ${groupName(drBypass).toLowerCase()})` : ""}.`,
    speed || check ? `Reduces speed by ${speed} feet and imposes a -${check} Armor Check Penalty to ${penaltySkills}.` : "No speed penalty or Armor Check Penalty.",
  ];
  // Only at the start of a paragraph or after another sentence: the Beskar'gam upgrade's own Damage Reduction stays.
  return shown.reduce((html, sentence) => html.replace(`<p>${sentence}`, "<p>").replace("<p> ", "<p>").replace(`. ${sentence}`, "."), armor.description)
    .replaceAll("<p></p>", "");
}
