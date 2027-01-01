import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TECHNIQUE_RANGE } from "../src/config/force-range.ts";
import { applySecret, applyTechniques, RANGE_SECRETS, shapeOf } from "../src/rules/force-range.ts";

interface Doc { name: string; system: { description: string; target?: string; power?: string; category?: string } }
const read = (pack: string): Doc[] => readdirSync(`packs/_source/${pack}`).map((f) => JSON.parse(readFileSync(`packs/_source/${pack}/${f}`, "utf8")) as Doc);
const powers = read("force-powers");
const techniques = read("force-techniques");
const secrets = read("force-secrets");
const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
const target = (name: string) => powers.find((p) => p.name === name)!.system.target!;

describe("range techniques, against the converted packs", () => {
  it("each entry is a technique for its power, its text states the new distance, and its phrase is in the power's target line once", () => {
    for (const [name, t] of Object.entries(TECHNIQUE_RANGE)) {
      const technique = techniques.find((d) => d.name === name);
      expect(technique?.system.power, name).toBe(t.power);
      expect(plain(technique!.system.description), name).toContain(`${/\d+/.exec(t.replace)![0]} squares`);
      expect(target(t.power).split(t.find).length - 1, name).toBe(1);
    }
  });
  it("every technique whose text changes a range is in the table", () => {
    const changing = techniques.filter((d) => /range of your .* increases to \d+ squares|against a target within \d+ squares/i.test(plain(d.system.description))).map((d) => d.name).sort();
    expect(changing).toEqual(Object.keys(TECHNIQUE_RANGE).sort());
  });
  it("applies only the caster's techniques for that power: Extended Force Grip reads 18 squares", () => {
    expect(applyTechniques(target("Force Grip"), "Force Grip", ["Extended Force Grip", "Extended Blind"]))
      .toEqual({ line: "One target within 18 squares and within Line of Sight.", used: ["Extended Force Grip"] });
    expect(applyTechniques(target("Force Grip"), "Force Grip", ["Extended Blind"]).used).toEqual([]);
    expect(applyTechniques(target("Vital Transfer"), "Vital Transfer", ["Improved Vital Transfer"]).line)
      .toBe("One creature within 6 squares and within your line of sight.");
  });
});

describe("range secrets", () => {
  it("names four secrets that exist in the pack", () => {
    for (const name of Object.keys(RANGE_SECRETS)) expect(secrets.some((s) => s.name === name && s.system.category === "forceSecret"), name).toBe(true);
  });
  it("reads every power's target line: one cone, five radii centred on the user, and 32 ranges", () => {
    const by = (kind: string) => powers.filter((p) => shapeOf(p.system.target ?? "")?.kind === kind).map((p) => p.name).sort();
    expect(by("cone")).toEqual(["Force Slam"]);
    expect(by("radius")).toEqual(["Force Light", "Force Scream", "Hatred", "Inspire", "Thought Bomb"]);
    expect(by("range")).toHaveLength(32);
    expect(by("range")).toEqual(expect.arrayContaining(["Ballistakinesis", "Combustion", "Force Storm (Jedi Academy)", "Force Grip", "Rend"]));
    expect(shapeOf(target("Lightning Burst"))).toBeNull();
    expect(shapeOf(target("Force Storm (Force Unleashed)"))).toBeNull();
    expect(shapeOf(target("Vital Transfer"))).toBeNull();
  });
  it("Distant Power multiplies a range by 10, or reaches the star system, and keeps line of sight; not a radius", () => {
    expect(applySecret("One target within 18 squares and within Line of Sight.", "Distant Power", "force")).toBe("One target within 180 squares and within Line of Sight.");
    expect(applySecret(target("Force Grip"), "Distant Power", "destiny")).toBe("One target anywhere in the same star system and within Line of Sight.");
    expect(applySecret(target("Combustion"), "Distant Power", "force")).toContain("within 120 squares of you");
    expect(applySecret(target("Hatred"), "Distant Power", "force")).toBeNull();
    expect(applySecret("Self", "Distant Power", "force")).toBeNull();
  });
  it("Enlarged Power doubles a radius or cone, or multiplies it by 5; not a range", () => {
    expect(applySecret(target("Hatred"), "Enlarged Power", "force")).toBe("All creatures within 12 squares of you.");
    expect(applySecret(target("Force Slam"), "Enlarged Power", "destiny")).toBe("All targets within a 30 square cone and within line of sight.");
    expect(applySecret(target("Force Grip"), "Enlarged Power", "force")).toBeNull();
  });
  it("Shaped Power turns a cone into a line 5 times its length, which Enlarged Power then doubles; or targets of choice, which nothing changes", () => {
    const line = applySecret(target("Force Slam"), "Shaped Power", "force")!;
    expect(line).toBe("All targets in a line 1 square wide and 30 squares long and within line of sight.");
    expect(applySecret(line, "Enlarged Power", "force")).toBe("All targets in a line 1 square wide and 60 squares long and within line of sight.");
    expect(applySecret(line, "Shaped Power", "force")).toBeNull();
    const choice = applySecret(target("Force Slam"), "Shaped Power", "destiny")!;
    expect(choice).toBe("One or more targets of your choice within 6 squares of you.");
    expect(Object.keys(RANGE_SECRETS).map((s) => applySecret(choice, s, "force"))).toEqual([null, null, null, null]);
  });
  it("Remote Power moves where a cone or radius starts; not a range", () => {
    expect(applySecret(target("Thought Bomb"), "Remote Power", "force")).toBe("All opponents within 2 squares of you. Originates from a square within 6 squares of you.");
    expect(applySecret(target("Force Scream"), "Remote Power", "destiny")).toBe("All creatures within 12 squares and can hear you. Originates from any square within your line of sight.");
    expect(applySecret(target("Force Grip"), "Remote Power", "force")).toBeNull();
  });
});
