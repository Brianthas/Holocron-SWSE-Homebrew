import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { untyped } from "../src/rules/modifiers.ts";
import { speeds, type SpeedInput } from "../src/rules/speed.ts";

const plain: SpeedInput = { size: "medium", armor: null, systems: [], juggernaut: false, longStride: false, bonuses: [] };
const feet = (change: Partial<SpeedInput>) => speeds({ ...plain, ...change }).map((s) => s.breakdown.total);
const suit = { name: "Battle Armor", penalty: 5 };

describe("speed in feet", () => {
  it("comes from size (episode-vii, Species)", () => {
    expect((["small", "medium", "large"] as const).map((size) => feet({ size }))).toEqual([[25], [30], [30]]);
    expect([feet({ size: "large", species: "Hutt" }), feet({ size: "large", species: "Hutt", armor: suit }), feet({ size: "large", species: "Herglic" })]).toEqual([[10], [5], [30]]);
    expect(feet({ size: "huge" })).toEqual([]);
  });
  it("loses 5 to armor, none with Juggernaut or in Mesh Armor", () => {
    expect([feet({ armor: suit }), feet({ armor: suit, juggernaut: true }), feet({ armor: { name: "Mesh Armor", penalty: 0 } })]).toEqual([[25], [30], [30]]);
  });
  it("Long Stride counts without armor and in Mesh Armor, and in no other, Juggernaut or not", () => {
    const mesh = { name: "Mesh Armor", penalty: 0 };
    expect([feet({ longStride: true }), feet({ longStride: true, armor: mesh })]).toEqual([[40], [40]]);
    expect([feet({ longStride: true, armor: suit }), feet({ longStride: true, armor: suit, juggernaut: true })]).toEqual([[25], [30]]);
  });
  it("takes a bonus, and never goes below 0", () => {
    expect([feet({ bonuses: [untyped("Implant", 10)] }), feet({ bonuses: [untyped("Slowed", -50)] })]).toEqual([[40], [0]]);
  });
  it("gives a droid one speed for each installed locomotion system", () => {
    const systems = ["Walking", "Tracked", "Hovering", "Wheeled", "Flying", "Stationary"];
    expect(feet({ systems })).toEqual([30, 30, 25, 40, 60, 0]);
    expect(feet({ systems, size: "small" })).toEqual([25, 25, 20, 35, 45, 0]);
    expect(feet({ systems: ["Wheeled", "Stationary"], armor: suit })).toEqual([35, 0]);
  });
  it("reads the packs' six ways of moving, and gives no speed to a system that adds to one", () => {
    const dir = new URL("../packs/_source/droid-systems/", import.meta.url);
    const names = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8")) as { name: string; system: { group: string } })
      .filter((d) => d.system.group === "locomotion").map((d) => d.name).sort();
    expect(speeds({ ...plain, systems: names }).map((s) => s.name)).toEqual(["Flying", "Hovering", "Stationary", "Tracked", "Walking", "Wheeled"]);
    expect(names.length).toBe(12);
    expect(feet({ systems: ["Magnetic Feet"] })).toEqual([30]);
  });
});
