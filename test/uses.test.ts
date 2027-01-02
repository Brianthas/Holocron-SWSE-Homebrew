import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { doesNothing } from "../src/config/automated.ts";
import { abilityText, afterClick, usesLeft, useTotal, type Use, type UseData } from "../src/rules/uses.ts";
import { readUses } from "../tools/convert/uses.ts";

/** Stands in for Foundry's Roll.safeEval, which also knows Math's functions by name. */
const evaluate = (expression: string): unknown => new Function("max", "min", "floor", `"use strict"; return (${expression});`)(Math.max, Math.min, Math.floor);
const data = (over: Partial<UseData> = {}): UseData => ({ level: 1, levelIn: {}, dex: 0, has: {}, ...over });

interface Doc { name: string; type: string; system: { description: string; tree?: string; uses?: Use[]; traits?: { name: string; description: string }[] }; items?: Doc[] }
const load = (pack: string) => readdirSync(`packs/_source/${pack}`).map((f) => JSON.parse(readFileSync(`packs/_source/${pack}/${f}`, "utf8")) as Doc);
const docs = ["feats", "talents", "species", "classes", "beasts"].flatMap(load);
const find = (name: string, tree?: string) => {
  const found = docs.filter((d) => d.name === name && (tree === undefined || d.system.tree === tree));
  expect(found.length, name).toBe(1);
  return found[0]!;
};
const stored = (name: string, tree?: string) => find(name, tree).system.uses ?? [];
const totals = (name: string, over: Partial<UseData>) => stored(name).map((u) => useTotal(u.max, data(over), evaluate));

describe("how many uses there are", () => {
  it("a number is that many, and a formula follows the character", () => {
    expect(useTotal("1", data(), evaluate)).toBe(1);
    expect([1, 2, 3, 20].map((level) => useTotal("floor(@level / 2)", data({ level }), evaluate))).toEqual([0, 1, 1, 10]);
    expect(useTotal("floor(@levelIn.agent / 2)", data({ level: 12, levelIn: { agent: 5 } }), evaluate)).toBe(2);
  });
  it("a term the character has nothing for counts 0, and text that is no formula gives none", () => {
    expect(useTotal("floor(@levelIn.agent / 2)", data({ level: 12 }), evaluate)).toBe(0);
    expect(useTotal("a few", data(), evaluate)).toBe(0);
    expect(useTotal("-2", data(), evaluate)).toBe(0);
  });
});

describe("clicking a mark", () => {
  it("uses up a lit one and gives back a dark one, never past either end", () => {
    expect(afterClick(3, 0, true)).toBe(1);
    expect(afterClick(3, 1, false)).toBe(0);
    expect(afterClick(3, 3, true)).toBe(3);
    expect(afterClick(3, 0, false)).toBe(0);
  });
  it("one whose count went down since it was spent has none left, and one click gives one back", () => {
    expect(usesLeft(1, 3)).toBe(0);
    expect(usesLeft(1, afterClick(1, 3, false))).toBe(1);
  });
});

describe("reading uses off a text", () => {
  it("one for once per encounter or once per day, and none for anything else", () => {
    expect(readUses("<p>Once per encounter, you can reroll.</p>")).toEqual([{ name: "", max: "1", per: "encounter", action: "", spent: 0 }]);
    expect(readUses("<p>You can use this once per&nbsp;day.</p>").map((u) => u.per)).toEqual(["day"]);
    expect(readUses("<p>Once per turn, until the end of the encounter.</p>")).toEqual([]);
  });
  it("one for each action of a list", () => {
    expect(readUses("Each of the following Actions once per encounter:<ul><li><b>Hold the Line!:</b> A.</li><li><b>To Me!:</b> B.</li></ul>").map((u) => u.name)).toEqual(["Hold the Line!", "To Me!"]);
  });
  it("a class ability's text is what stands under its heading", () => {
    const html = "<h4><b>Share Talent</b></h4><p>Once.</p><h4><b>Delay Damage</b></h4><p>Twice.</p><p>More.</p><h3>Talents</h3><p>No.</p>";
    expect(abilityText(html, "Delay Damage")).toBe("<p>Twice.</p><p>More.</p>");
    expect(abilityText(html, "Share Talent")).toBe("<p>Once.</p>");
    expect(abilityText(html, "Delay")).toBe("");
  });
});

describe("the converted limited uses", () => {
  it("half a level, and nothing at the first", () => {
    expect([1, 2, 7].map((level) => totals("Unflinching", { level }))).toEqual([[0], [1], [3]]);
    expect([1, 2, 10].map((agent) => totals("Executive Leadership", { level: 20, levelIn: { agent } }))).toEqual([[0], [1], [5]]);
    expect([1, 2, 10].map((n) => totals("Melee Duelist", { levelIn: { meleeDuelist: n } }))).toEqual([[0], [1], [5]]);
    expect([1, 2, 10].map((officer) => totals("Officer", { levelIn: { officer } }))).toEqual([[0], [1], [5]]);
  });
  it("Combat Reflexes makes three of them go by Dexterity, at least 1", () => {
    for (const name of ["Second Strike", "Swerve", "Return Fire"]) {
      expect(totals(name, { dex: 4 }), name).toEqual([1]);
      expect(totals(name, { dex: 4, has: { combatReflexes: 1 } }), name).toEqual([4]);
      expect(totals(name, { dex: -1, has: { combatReflexes: 1 } }), name).toEqual([1]);
    }
  });
  it("Rage is once per day and once more for each Extra Rage, and a beast's fit of rage is not limited", () => {
    expect(stored("Wookiee").map((u) => [u.name, u.per, u.action])).toEqual([["Rage", "day", "Swift Action"]]);
    expect([0, 1, 2].map((extraRage) => totals("Wookiee", { has: { extraRage } }))).toEqual([[1], [2], [3]]);
    expect(find("Reek").items?.find((i) => i.name === "Rage")?.system.uses).toBeUndefined();
  });
  it("the Expertise talents add their own use", () => {
    expect(totals("K'thri Training", {})).toEqual([1, 0]);
    expect(totals("K'thri Training", { has: { kthriExpertise: 1 } })).toEqual([1, 1]);
    expect(totals("Hijkata Training", { has: { hijkataExpertise: 1 } })).toEqual([1, 1]);
  });
  it("a list of actions has one for each", () => {
    expect(stored("Commanding Presence", "Leadership").map((u) => u.name)).toEqual(["Hold the Line!", "Lead the Assault", "Turn the Tide"]);
    expect(stored("Commanding Presence", "Mercenary").map((u) => u.name)).toEqual([""]);
    for (const d of docs.filter((d) => /each of the following actions/i.test(d.system.description) && /encounter/.test(d.system.description))) expect((d.system.uses ?? []).length, d.name).toBeGreaterThan(1);
  });
  it("once per target, per repair or by squares is no count, and neither is what does nothing", () => {
    for (const name of ["Feared Warrior", "Repairs on the Fly", "Create Cover", "Mystical Link", "Recurring Success", "Extra Second Wind", "Bolster Ally", "Killik"]) expect(stored(name), name).toEqual([]);
    const idle = docs.filter((d) => doesNothing(d.type, d.name));
    expect(idle.length).toBeGreaterThan(0);
    expect(idle.filter((d) => d.system.uses).map((d) => d.name)).toEqual([]);
  });
  it("every text that says once per encounter or day has a use, or is one of those read by hand to have none", () => {
    const none = docs.filter((d) => (d.type === "feat" || d.type === "talent") && /\bonce per (?:encounter|day)\b/i.test(d.system.description.replace(/&nbsp;/g, " ")) && !d.system.uses && !doesNothing(d.type, d.name)).map((d) => d.name);
    expect(none.sort()).toEqual(["Create Cover", "Extra Second Wind", "Feared Warrior", "Mystical Link", "Recurring Success", "Repairs on the Fly"]);
    const traits = docs.filter((d) => d.type === "species").flatMap((d) => (d.system.traits ?? []).filter((t) => /\bonce per (?:encounter|day)\b/i.test(t.description.replace(/&nbsp;/g, " ")) && !doesNothing("trait", t.name) && !d.system.uses?.some((u) => u.name === t.name)).map((t) => `${d.name}: ${t.name}`));
    expect(traits).toEqual(["Killik: Joiners"]);
  });
});
