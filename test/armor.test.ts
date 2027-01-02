import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { phaseOf } from "../src/effects/selectors.ts";
import { armorFacts, armorReductions, armorText, type ArmorFields } from "../src/rules/armor.ts";

const DIR = "packs/_source/armor";
const pack = Object.fromEntries(readdirSync(DIR).map((f) => {
  const doc = JSON.parse(readFileSync(`${DIR}/${f}`, "utf8")) as { name: string; system: ArmorFields };
  return [doc.name, doc.system];
}));
const armor = (name: string) => pack[name]!;
const lines = (a: ArmorFields, mods: Parameters<typeof armorFacts>[1] = null) => armorFacts(a, mods).map((f) => `${f.label}: ${f.text}`);
const PENALTY = "Check penalty: -2 to Acrobatics, Athletics, Endurance, Initiative and Stealth";
const mods = { str: 1, dex: -1, con: 0, int: 0, wis: 0, cha: 0 };

describe("what armor does while worn", () => {
  it("each armor of the house table", () => {
    expect(Object.keys(pack).sort()).toEqual(["Assault Armor", "Battle Armor", "Mesh Armor", "Power Armor"]);
    expect(lines(armor("Assault Armor"))).toEqual(["Reflex Defense: Strength in place of Dexterity", "Speed: 5 feet slower", PENALTY]);
    expect(lines(armor("Battle Armor"))).toEqual(["Reflex Defense: +4 in place of Dexterity", "Damage Reduction: 2, not against Lightsabers", "Speed: 5 feet slower", PENALTY]);
    expect(lines(armor("Mesh Armor"))).toEqual(["Reflex Defense: +5 in place of Dexterity", "Penalties: None"]);
    expect(lines(armor("Power Armor"))).toEqual(["Reflex Defense: +4 in place of Dexterity", "Speed: 5 feet slower", PENALTY]);
  });
  it("gives a character's own modifiers, a negative one too", () => {
    expect(lines(armor("Assault Armor"), mods)[0]).toBe("Reflex Defense: Strength (+1) in place of Dexterity (-1)");
    expect(lines(armor("Mesh Armor"), mods)[0]).toBe("Reflex Defense: +5 in place of Dexterity (-1)");
  });
  it("Damage Reduction with nothing that gets through is the number alone", () => {
    expect(lines({ ...armor("Battle Armor"), damageReduction: 5, drBypass: "" })[1]).toBe("Damage Reduction: 5");
  });
});

describe("Beskar'gam", () => {
  const made = (name: string, more: Partial<ArmorFields> = {}) => armorReductions(name, { ...armor(name), material: "beskar", ...more });
  it("gives each armor the Damage Reduction of the house table, against everything", () => {
    expect(Object.keys(pack).sort().map((name) => made(name))).toEqual([["Assault Armor", 2], ["Battle Armor", 5], ["Mesh Armor", 2], ["Power Armor", 2]].map(([name, dr]) => [{ name: `${name} (Beskar'gam)`, dr, bypass: "" }]));
  });
  it("armor of another material keeps its own alone", () => {
    expect(armorReductions("Battle Armor", armor("Battle Armor"))).toEqual([{ name: "Battle Armor", dr: 2, bypass: "lightsabers" }]);
  });
  it("its line is one number, and the armor's own stays beside it only when higher", () => {
    expect(armorFacts({ ...armor("Battle Armor"), material: "beskar" }, null)[1]).toEqual({ label: "Damage Reduction", text: "5", hint: "Beskar'gam" });
    expect(made("Battle Armor", { damageReduction: 8 }).map((r) => [r.dr, r.bypass])).toEqual([[5, ""], [8, "lightsabers"]]);
  });
});

describe("armor's text beside its fields", () => {
  const rest = "Has 1 Upgrade Point. Without Armor Proficiency you gain none of this armor's benefits; its penalties still apply.";
  const beskar = (dr: number) => `<p><b>Beskar'gam Upgrade</b> (Mandalorians only): Damage Reduction ${dr}.</p>`;
  it("leaves out what the lines say, and nothing else", () => {
    expect(armorText(armor("Assault Armor"))).toBe(`<p>${rest}</p>${beskar(2)}`);
    expect(armorText(armor("Battle Armor"))).toBe(`<p>${rest}</p>${beskar(5)}`);
    expect(armorText(armor("Mesh Armor"))).toBe(`<p>${rest}</p>${beskar(2)}`);
    expect(armorText(armor("Power Armor"))).toBe(`<p>Grants a +2 Strength Score while worn.</p><p>${rest}</p>${beskar(2)}`);
  });
  it("still reads a sentence that differs from its field", () => {
    const text = armorText({ ...armor("Battle Armor"), damageReduction: 5, drBypass: "", armorCheckPenalty: 1 });
    expect(text).toContain("Damage Reduction 2 (does not apply against lightsabers).");
    expect(text).toContain("imposes a -2 Armor Check Penalty");
    expect(text).not.toContain("Replaces your Dexterity");
    expect(armorText({ ...armor("Mesh Armor"), speedPenalty: 5 })).toContain("No speed penalty");
  });
  it("leaves the Beskar'gam line when Damage Reduction is set to its number", () => {
    expect(armorText({ ...armor("Mesh Armor"), damageReduction: 2 })).toContain(beskar(2));
  });
});

it("an ability bonus applies before scores are derived; every other change after", () => {
  expect([["bonus", "ability.str"], ["bonus", "defense.will"], ["grant", "skill.trained"], ["dice", "damage.all"]].map(([t, k]) => phaseOf(t!, k!))).toEqual(["initial", "derived", "derived", "derived"]);
});
