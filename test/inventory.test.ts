import { describe, expect, it } from "vitest";
import { HANDS, handsFor, handsFree, nextCarry, nextSize, slotsUsed, systemCarried } from "../src/rules/inventory.ts";

describe("slots used (episode-vii, Equipment)", () => {
  it("counts carried items by size and quantity, and nothing in hands or stowed", () => {
    expect(slotsUsed([
      { slot: "light", carry: "carried", quantity: 3 },
      { slot: "twoLight", carry: "carried" },
      { slot: "kit", carry: "carried" },
      { slot: "twoKits", carry: "carried" },
      { slot: "kit", carry: "hands" },
      { slot: "light", carry: "stowed", quantity: 5 },
      { slot: "none", carry: "carried" },
    ])).toEqual({ light: 3 + 2, kit: 1 + 2 });
  });
  it("counts any item in hands as no slot, and a stack in hands as one fewer", () => {
    expect(slotsUsed([
      { slot: "light", carry: "hands" },
      { slot: "twoKits", carry: "hands" },
      { slot: "light", carry: "hands", quantity: 4 },
    ])).toEqual({ light: 3, kit: 0 });
  });
  it("doubles integrated equipment", () => {
    expect(slotsUsed([{ slot: "light", carry: "carried", quantity: 2, integrated: true }, { slot: "kit", carry: "carried", integrated: true }])).toEqual({ light: 4, kit: 2 });
  });
});

describe("a droid's systems (droids page, Systems)", () => {
  it("take their size installed, twice when hidden, and nothing when removed or a frame or locomotion element", () => {
    const used = (...systems: Parameters<typeof systemCarried>[0][]) => slotsUsed(systems.map(systemCarried));
    expect(used({ slot: "light", hidden: false, installed: true }, { slot: "kit", hidden: true, installed: true })).toEqual({ light: 1, kit: 2 });
    expect(used({ slot: "light", hidden: true, installed: false }, { slot: "none", hidden: true, installed: true })).toEqual({ light: 0, kit: 0 });
  });
});

describe("the equipment size button", () => {
  it("goes none, Light, Kit, none, and takes the larger sizes back to none", () => {
    expect([nextSize("none"), nextSize("light"), nextSize("kit"), nextSize("twoLight"), nextSize("twoKits")]).toEqual(["light", "kit", "none", "none", "none"]);
  });
});

describe("hands (episode-vii, Equipment)", () => {
  it("takes one hand for Light, 2 Light and unsized items, two for Kits, 2 Kits and two-handed weapons", () => {
    expect([
      handsFor({ slot: "light" }), handsFor({ slot: "twoLight" }), handsFor({ slot: "none" }),
      handsFor({ slot: "kit" }), handsFor({ slot: "twoKits" }), handsFor({ slot: "light", hands: "two" }),
    ]).toEqual([1, 1, 1, 2, 2, 2]);
  });
  it("takes both for a weapon made for either only when it is held in two", () => {
    expect([
      handsFor({ slot: "light", hands: "either", grip: "one" }), handsFor({ slot: "light", hands: "either", grip: "two" }),
      handsFor({ slot: "light", hands: "one", grip: "two" }), handsFor({ slot: "light", hands: "two", grip: "one" }),
    ]).toEqual([1, 2, 1, 2]);
  });
  it("a double weapon takes both hands, a Light one too (Bryan, 2026-12-26)", () => {
    expect(handsFor({ slot: "light", hands: "one", double: true })).toBe(2);
    expect(handsFor({ slot: "light", hands: "one", double: false })).toBe(1);
    expect(handsFree([{ slot: "light", carry: "hands", hands: "one", double: true }])).toBe(0);
  });
  it("counts the hands free beside the items in hands only", () => {
    expect([
      handsFree([]), handsFree([{ slot: "light", carry: "hands" }]), handsFree([{ slot: "light", carry: "hands" }, { slot: "light", carry: "hands" }]),
      handsFree([{ slot: "kit", carry: "hands" }]), handsFree([{ slot: "kit", carry: "carried" }, { slot: "light", carry: "stowed" }]),
    ]).toEqual([HANDS, 1, 0, 0, 2]);
  });
});

describe("the carry button", () => {
  it("goes Carried, In hands (if the hands have room), Stowed, Carried", () => {
    expect([
      nextCarry("carried", 1, 2), nextCarry("carried", 1, 1), nextCarry("carried", 2, 2), nextCarry("carried", 2, 1),
      nextCarry("carried", 1, 0), nextCarry("hands", 1, 2), nextCarry("stowed", 2, 0),
    ]).toEqual(["hands", "hands", "hands", "stowed", "stowed", "stowed", "carried"]);
  });
});
