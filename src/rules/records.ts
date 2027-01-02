import { DROID_DEGREES, DROID_SYSTEM_GROUPS, type DroidSystemGroupKey } from "../config/droids.ts";
import { ABILITY_LABELS, type AbilityKey } from "../config/abilities.ts";
import { SPECIES_ADJUSTMENTS, type SizeKey } from "../config/sizes.ts";
import { WEAPON_GROUPS, type WeaponGroupKey } from "../config/weapons.ts";
import type { ItemFact } from "./armor.ts";
import { SLOT_LABELS, type SlotSize } from "./inventory.ts";
import { speciesLanguage } from "./resources.ts";

/** The stored fields (src/data/item/models.ts) of the items a character has but does not carry or use from a list. */
export interface SpeciesFields { size: SizeKey; sizeChoices: SizeKey[]; rarity: string; droid: boolean; language: string }
export interface ClassFields {
  category: "base" | "prestige" | "nonheroic" | "beast"; heroic: boolean; hitDie: number; hpFirstLevel: number; trainedSkills: number; weaponProficiencies: WeaponGroupKey[];
  startingFeat: string; talentTrees: string[]; talents: string[]; traditionApproval: boolean; techniqueLevels: number[]; secretLevels: number[];
}
export interface DroidSystemFields { group: DroidSystemGroupKey; cost: string; requires: string; installed: boolean; slot: SlotSize; hidden: boolean }
export interface FeatureFields { category: string; power: string; repeatable: boolean }

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (items: readonly string[], type: "conjunction" | "disjunction" = "conjunction") => new Intl.ListFormat("en-GB", { type }).format(items);
const only = (facts: (ItemFact | false)[]) => facts.filter((f): f is ItemFact => f !== false);

export const CATEGORY_LABELS: Record<ClassFields["category"], string> = { base: "Base class", prestige: "Prestige class", nonheroic: "Nonheroic class", beast: "Beast class" };
const FEATURE_LABELS: Record<string, string> = {
  forceTechnique: "Force technique", forceSecret: "Force secret", forceRegimen: "Force regimen", speciesTrait: "Species trait", classFeature: "Class feature", beastQuality: "Beast quality",
};
export const featureLabel = (category: string): string => FEATURE_LABELS[category] ?? "Feature";

/** The scores and speed of a species whose own stand in for its size's. */
function ownAdjustments(name: string): ItemFact[] {
  const own = SPECIES_ADJUSTMENTS[name];
  if (!own) return [];
  const scores = Object.entries(own.abilities).map(([a, n]) => `${n > 0 ? "+" : ""}${n} ${ABILITY_LABELS[a as AbilityKey]}`);
  return [{ label: "Abilities", text: `${scores.join(", ")}, and +2 to one of your choice` }, { label: "Speed", text: `${own.speed} feet` }];
}

export const speciesFacts = (name: string, s: SpeciesFields): ItemFact[] => only([
  name in DROID_DEGREES && { label: DROID_DEGREES[name]?.job ?? "", text: DROID_DEGREES[name]?.line ?? "" },
  { label: "Size", text: s.sizeChoices.length ? `${capital(list(s.sizeChoices, "disjunction"))}, chosen when the character is made` : capital(s.size) },
  ...ownAdjustments(name),
  { label: "Speaks", text: speciesLanguage({ name, language: s.language, droid: s.droid }) },
  Boolean(s.rarity) && { label: "Rarity", text: s.rarity === "denied" ? "Denied: only if the GM allows it" : capital(s.rarity) },
]);

export function classFacts(c: ClassFields): ItemFact[] {
  const levels = (at: number[]) => `At level${at.length === 1 ? "" : "s"} ${list(at.map(String))}`;
  return only([
    { label: "Hit Die", text: `1d${c.hitDie}` },
    c.hpFirstLevel > 0 && { label: "Hit points at level 1", text: `${c.hpFirstLevel}, plus CON` },
    c.trainedSkills > 0 && { label: "Trained skills", text: `${c.trainedSkills}, plus INT` },
    c.weaponProficiencies.length > 0 && { label: "Proficient with", text: list(c.weaponProficiencies.map((k) => WEAPON_GROUPS[k])) },
    Boolean(c.startingFeat) && { label: "Starting feat", text: c.startingFeat },
    !c.heroic && { label: "Heroic level", text: "Does not count toward it" },
    c.techniqueLevels.length > 0 && { label: "Force techniques", text: levels(c.techniqueLevels) },
    c.secretLevels.length > 0 && { label: "Force secrets", text: levels(c.secretLevels) },
    c.talentTrees.length > 0 && { label: "Talent trees", text: list(c.talentTrees) },
    c.talents.length > 0 && { label: "Other talents", text: list(c.talents) },
    c.traditionApproval && { label: "Force Traditions", text: "Any other tradition's tree, one talent at a time, with the GM's approval" },
  ]);
}

/** A price is a number of credits, or the printed formula ("20 x Cost Factor"). */
export const droidSystemFacts = (d: DroidSystemFields): ItemFact[] => only([
  { label: "Type", text: DROID_SYSTEM_GROUPS[d.group] },
  Boolean(d.cost) && d.cost !== "0" && { label: "Cost", text: /^[0-9]+$/.test(d.cost) ? `${Number(d.cost).toLocaleString("en-US")} credits` : d.cost },
  Boolean(d.requires) && { label: "Requires", text: d.requires },
  { label: "Size", text: d.slot === "none" ? "Uses no slots" : `${SLOT_LABELS[d.slot]} installed${d.hidden ? ", hidden: twice the slots" : ""}` },
]);

export const featureFacts = (f: FeatureFields): ItemFact[] => only([
  Boolean(f.power) && { label: "For", text: f.power },
  f.repeatable && { label: "Again", text: "Can be taken more than once" },
]);
