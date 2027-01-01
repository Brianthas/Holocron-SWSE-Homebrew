import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { equipmentFacts, equipmentIdle, equipmentText, type EquipmentFields } from "../src/rules/equipment.ts";
import { cleanDescription } from "../tools/convert/lib/html.ts";

const DIR = "packs/_source/equipment";
const pack = Object.fromEntries(readdirSync(DIR).map((f) => {
  const doc = JSON.parse(readFileSync(`${DIR}/${f}`, "utf8")) as { name: string; system: EquipmentFields };
  return [doc.name, doc.system];
}));
const gear = (name: string, change: Partial<EquipmentFields> = {}): EquipmentFields => ({ ...pack[name]!, ...change });
const lines = (item: EquipmentFields, owned = false) => equipmentFacts(item, owned).map((f) => [f.label, f.text, f.hint].filter(Boolean).join(": "));

describe("what equipment is", () => {
  it("size and cost from the compendium", () => {
    expect(lines(gear("Security Kit"))).toEqual(["Size: Kit", "Cost: 750 credits"]);
    expect(lines(gear("Portable Computer"))).toEqual(["Size: Kit", "Cost: 5,000 credits"]);
    expect(lines(gear("Power Recharger"))).toEqual(["Size: None set, so it uses no slots", "Cost: 100 credits"]);
  });
  it("a price that varies points at the text, and no price says nothing", () => {
    expect(lines(gear("Computer Spike"))).toEqual(["Size: None set, so it uses no slots", "Cost: Varies; the text gives it"]);
    expect(lines(gear("Comlink"))).toEqual(["Size: Light"]);
  });
  it("on a character, the slots it uses now", () => {
    expect(lines(gear("Glow Rod", { quantity: 3 }), true)).toEqual(["Size: Light: Uses 3 Light slots now.", "Cost: 10 credits each"]);
    expect(lines(gear("Security Kit"), true)[0]).toBe("Size: Kit: Uses 1 Kit slot now.");
    expect(lines(gear("Security Kit", { integrated: true }), true)[0]).toBe("Size: Kit, integrated: twice the slots: Uses 2 Kit slots now.");
    expect(lines(gear("Security Kit", { carry: "hands" }), true)[0]).toBe("Size: Kit: Uses no slots now.");
    expect(lines(gear("Security Kit", { carry: "stowed" }), true)[0]).toBe("Size: Kit: Uses no slots now.");
  });
  it("gloves say their die, and on a character whether it counts", () => {
    expect(lines(gear("Power Gloves"))).toEqual(["Unarmed attacks: +1 die, Energy damage", "Size: Light"]);
    expect(lines(gear("Power Gloves"), true)[0]).toBe("Unarmed attacks: +1 die, Energy damage: Counts while worn.");
    expect(lines(gear("Power Gloves", { worn: true }), true)[0]).toBe("Unarmed attacks: +1 die, Energy damage");
    expect(lines(gear("Power Gloves", { worn: true, switchedOff: true }), true)[0]).toContain("Switched off: Physical damage and no extra die.");
  });
});

it("a bonus counts while the item is carried or in hands; gloves, while worn", () => {
  const cloak = gear("All-Temperature Cloak");
  expect([equipmentIdle(cloak), equipmentIdle({ ...cloak, carry: "hands" }), equipmentIdle({ ...cloak, carry: "stowed" }), equipmentIdle({ ...cloak, quantity: 0 })]).toEqual(["", "", "Not while stowed", "None left"]);
  const gloves = gear("Shock Gloves");
  expect([equipmentIdle(gloves), equipmentIdle({ ...gloves, worn: true })]).toEqual(["Counts while worn", ""]);
});

describe("equipment's text", () => {
  it("the gloves' one sentence is their line, so only a changed text is read", () => {
    for (const name of ["Combat Gloves", "Power Gloves", "Shock Gloves"]) expect(equipmentText(gear(name))).toBe("");
    expect(equipmentText(gear("Power Gloves", { description: "<p>Scorched.</p>" }))).toBe("<p>Scorched.</p>");
    expect(equipmentText(gear("Power Gloves", { unarmed: "" }))).toContain("Adds one die");
    expect(equipmentText(gear("Medical Kit"))).toBe(pack["Medical Kit"]!.description);
  });
  it("text typed with blank lines becomes paragraphs; text that has them is left alone", () => {
    expect(cleanDescription("One.\n\nTwo.\n \nThree.\n").html).toBe("<p>One.</p><p>Two.</p><p>Three.</p>");
    expect(cleanDescription("One line\nbroken.").html).toBe("One line\nbroken.");
    expect(cleanDescription("<p>One.</p>\n\n<p>Two.</p>").html).toBe("<p>One.</p>\n\n<p>Two.</p>");
    for (const name of ["Bacta (liter)", "Bacta Tank", "Basic Datapad", "Datapad"]) expect(pack[name]!.description.startsWith("<p>")).toBe(true);
  });
  it("a wiki notice about another page is left out, and the tables that are content stay", () => {
    expect(pack["Darth Krayt's Holocron"]!.description).not.toContain("For other uses");
    expect(pack["Darth Krayt's Holocron"]!.description.startsWith("<p>There is a secret")).toBe(true);
    expect(pack["Comlink"]!.description.startsWith("<table>")).toBe(true);
  });
});
