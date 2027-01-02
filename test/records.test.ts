import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { BASE_CLASS_LINES } from "../src/config/classes.ts";
import { DROID_DEGREES } from "../src/config/droids.ts";
import { SPECIES_ADJUSTMENTS } from "../src/config/sizes.ts";
import { classFacts, droidSystemFacts, featureFacts, speciesFacts, type ClassFields, type DroidSystemFields, type FeatureFields, type SpeciesFields } from "../src/rules/records.ts";
import type { ItemFact } from "../src/rules/armor.ts";

const read = <T>(pack: string) => Object.fromEntries(readdirSync(`packs/_source/${pack}`).map((f) => {
  const doc = JSON.parse(readFileSync(`packs/_source/${pack}/${f}`, "utf8")) as { name: string; system: T };
  return [doc.name, doc.system];
}));
const species = read<SpeciesFields>("species");
const classes = read<ClassFields>("classes");
const systems = read<DroidSystemFields>("droid-systems");
const techniques = read<FeatureFields>("force-techniques");
const lines = (facts: ItemFact[]) => facts.map((f) => `${f.label}: ${f.text}`);

it("a species' size, language and rarity", () => {
  expect(lines(speciesFacts("Bothan", species["Bothan"]!))).toEqual(["Size: Medium", `Speaks: ${species["Bothan"]!.language || "Bothan"}`, "Rarity: Common"]);
  expect(lines(speciesFacts("Killik", species["Killik"]!))[0]).toBe("Size: Small, medium or large, chosen when the character is made");
  expect(lines(speciesFacts("Ewok", species["Ewok"]!))).toContain("Rarity: Denied: only if the GM allows it");
  expect(lines(speciesFacts("Hutt", species["Hutt"]!)).slice(0, 3)).toEqual(["Size: Large", "Abilities: +2 STR, +2 CON, +2 INT, -6 DEX, and +2 to one of your choice", "Speed: 10 feet"]);
  for (const name of Object.keys(SPECIES_ADJUSTMENTS)) expect(species[name], name).toBeDefined();
  const unlisted = Object.entries(species).filter(([, s]) => !s.rarity && !s.droid);
  expect(unlisted.map(([name, s]) => lines(speciesFacts(name, s)).some((l) => l.startsWith("Rarity")))).toEqual([false]);
});

it("a base class's level-1 numbers, and a prestige class's Force levels", () => {
  const jedi = lines(classFacts(classes["Jedi"]!));
  expect(jedi.slice(0, 5)).toEqual(["Hit Die: 1d10", "Hit points at level 1: 30, plus CON", `Trained skills: ${classes["Jedi"]!.trainedSkills}, plus INT`, "Proficient with: Advanced Melee Weapons, Lightsabers, Pistols and Simple Weapons", "Starting feat: Force Sensitivity"]);
  const knight = lines(classFacts(classes["Jedi Knight"]!));
  expect(knight).toContain("Force techniques: At levels 2, 4, 6, 8 and 10");
  expect(knight.some((l) => /^(Hit points|Trained|Starting|Heroic)/.test(l))).toBe(false);
  expect(lines(classFacts({ ...classes["Jedi"]!, heroic: false, secretLevels: [3] }))).toEqual(expect.arrayContaining(["Heroic level: Does not count toward it", "Force secrets: At level 3"]));
});

it("a droid system's price is credits, a printed formula, or left out", () => {
  const cost = (c: string) => lines(droidSystemFacts({ group: "sensor", cost: c, requires: "", installed: false, slot: "light", hidden: false }))[1];
  expect([cost("5000"), cost("20 x Cost Factor"), cost("-500"), cost("0")]).toEqual(["Cost: 5,000 credits", "Cost: 20 x Cost Factor", "Cost: -500", "Size: Light installed"]);
  expect(lines(droidSystemFacts(systems["Translator Unit"]!))).toEqual(["Type: Translator Units", "Cost: 5,000 credits", "Size: Light installed"]);
  expect(lines(droidSystemFacts({ ...systems["Translator Unit"]!, hidden: true })).at(-1)).toBe("Size: Light installed, hidden: twice the slots");
  // "Do not factor in frame and locomotion elements into carrying capacity."
  expect(Object.entries(systems).filter(([, s]) => s.slot === "none").map(([name, s]) => (s.group === "locomotion" ? "locomotion" : name)).filter((n, i, all) => all.indexOf(n) === i).sort()).toEqual(["Translation Pack", "locomotion"]);
  expect(Object.values(systems).every((s) => !lines(droidSystemFacts(s)).some((l) => l.includes("undefined")))).toBe(true);
});

it("the five droid Degrees are Small, Medium or Large by choice, speak Binary, and have no rarity", () => {
  const droids = Object.entries(species).filter(([, s]) => s.droid);
  expect(droids.map(([name]) => name)).toEqual(["1st", "2nd", "3rd", "4th", "5th"].map((n) => `${n}-Degree Droid`));
  for (const [name, s] of droids) expect(lines(speciesFacts(name, s)).slice(1, 3)).toEqual(["Size: Small, medium or large, chosen when the character is made", "Speaks: Binary"]);
});

it("every droid species has its job, and every base class its line", () => {
  expect(Object.keys(DROID_DEGREES)).toEqual(Object.entries(species).filter(([, s]) => s.droid).map(([name]) => name).sort());
  expect(Object.keys(BASE_CLASS_LINES)).toEqual(Object.entries(classes).filter(([, c]) => c.category === "base").map(([name]) => name).sort());
});

it("every species, class, droid system and Force feature reads without a gap", () => {
  const regimens = read<FeatureFields>("force-regimens");
  const secrets = read<FeatureFields>("force-secrets");
  const all = [...Object.entries(species).map(([n, s]) => speciesFacts(n, s)), ...Object.values(classes).map(classFacts), ...Object.values(systems).map(droidSystemFacts), ...Object.values({ ...techniques, ...regimens, ...secrets }).map(featureFacts)].flat();
  expect(all.length).toBeGreaterThan(700);
  expect(all.filter((f) => !f.text.trim() || /undefined|null|NaN|object/.test(f.text))).toEqual([]);
});

it("a technique's power, and one that can be taken again", () => {
  expect(lines(featureFacts(techniques["Advanced Vital Transfer"]!))).toEqual(["For: Vital Transfer"]);
  const again = Object.entries(techniques).filter(([, t]) => t.repeatable);
  expect(again.map(([name, t]) => [name, lines(featureFacts(t)).at(-1)])).toEqual([["Force Power Mastery", "Again: Can be taken more than once"]]);
});
