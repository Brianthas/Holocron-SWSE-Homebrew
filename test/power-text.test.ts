import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FORCE_DESCRIPTORS, type ForceDescriptorKey } from "../src/config/force.ts";
import type { Band } from "../src/rules/force.ts";
import { powerText } from "../src/rules/power-text.ts";

interface Power { name: string; system: { description: string; action: string; target: string; descriptors: ForceDescriptorKey[]; bands: Band[] } }
const DIR = "packs/_source/force-powers";
const powers = readdirSync(DIR).map((f) => JSON.parse(readFileSync(`${DIR}/${f}`, "utf8")) as Power);
const power = (name: string) => powers.find((p) => p.name === name)!.system;
const shown = (s: Power["system"]) => powerText(s.description, { ...s, descriptors: s.descriptors.map((k) => FORCE_DESCRIPTORS[k]) });
const paragraphs = (html: string) => html.split("<p>").length - 1;

describe("a power's text beside its fields", () => {
  it("every power in the pack has an action and a target", () => {
    expect(powers.filter((p) => !p.system.action || !p.system.target).map((p) => p.name)).toEqual([]);
  });

  it("no power repeats its Time, Targets, descriptors or DC table, and none loses anything else", () => {
    expect(powers.length).toBeGreaterThan(80);
    for (const { name, system } of powers) {
      const text = shown(system);
      expect(text, name).not.toMatch(/<b>(Time|Targets?)\b/);
      // A descriptor inside a sentence stays (Tempered Aggression, Kinetic Combat).
      expect(text, name).not.toMatch(/<p>\s*(<b>)?\[/);
      const own = name === "Kinetic Combat" ? 2 : system.descriptors.length ? 3 : 2;
      expect(paragraphs(text), name).toBe(paragraphs(system.description) - own);
      expect(text.split("<table").length, name).toBe(system.description.split("<table").length - (system.bands.length ? 1 : 0));
    }
  });

  it("Move Object keeps its optional rules table, and loses only the DC table", () => {
    const text = shown(power("Move Object"));
    expect(text).toContain("Optional Rules that modify gameplay");
    expect(text).not.toContain("Can move object up to Huge size");
  });

  it("a line that differs from its field is still read", () => {
    const s = power("Move Object");
    expect(shown({ ...s, action: "Swift Action" })).toContain("Standard Action </p>");
    expect(shown({ ...s, target: "Anyone" })).toContain("One character or object within 12 squares");
    expect(shown({ ...s, descriptors: [] })).toContain("[<i>Telekinetic</i>]");
    expect(shown({ ...s, bands: s.bands.slice(1) })).toContain("Can move object up to Medium size");
  });
});
