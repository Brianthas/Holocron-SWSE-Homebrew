import { ABILITY_NAMES, type AbilityKey } from "../config/abilities.ts";
import { SKILLS } from "../config/skills.ts";
import { WEAPON_GROUPS, type WeaponGroupKey } from "../config/weapons.ts";
import { CHECK_PENALTY_SKILLS } from "./proficiency.ts";

/** Armor's stored fields (src/data/item/models.ts). */
export interface ArmorFields {
  description: string; reflex: { ability: AbilityKey | ""; flat: number }; damageReduction: number; drBypass: string;
  speedPenalty: number; armorCheckPenalty: number; worn: boolean;
}
/** One line about an item: armor's here, equipment's in rules/equipment.ts. */
export interface ItemFact { label: string; text: string; hint?: string }

const signed = (n: number) => (n < 0 ? String(n) : `+${n}`);
const groupName = (key: string) => WEAPON_GROUPS[key as WeaponGroupKey] ?? key;
const penaltySkills = new Intl.ListFormat("en-GB", { type: "conjunction" }).format(CHECK_PENALTY_SKILLS.map((k) => SKILLS[k].label));

/** What armor does while worn, a line for each field. `mods`: the ability modifiers of the character that has it, or null. */
export function armorFacts(armor: ArmorFields, mods: Readonly<Record<AbilityKey, number>> | null): ItemFact[] {
  const { ability, flat } = armor.reflex;
  const named = (a: AbilityKey) => `${ABILITY_NAMES[a]}${mods ? ` (${signed(mods[a])})` : ""}`;
  const facts: ItemFact[] = [{ label: "Reflex Defense", text: `${ability ? named(ability) : signed(flat)} in place of ${named("dex")}` }];
  if (armor.damageReduction) facts.push({ label: "Damage Reduction", text: `${armor.damageReduction}${armor.drBypass ? `, not against ${groupName(armor.drBypass)}` : ""}` });
  if (armor.speedPenalty) facts.push({ label: "Speed", text: `${armor.speedPenalty} feet slower`, hint: "The sheet does not track speed." });
  if (armor.armorCheckPenalty) facts.push({ label: "Check penalty", text: `-${armor.armorCheckPenalty} to ${penaltySkills}` });
  if (!armor.speedPenalty && !armor.armorCheckPenalty) facts.push({ label: "Penalties", text: "None" });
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
