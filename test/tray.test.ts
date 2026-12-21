import { describe, expect, it } from "vitest";
import { toggleForcePoint } from "../src/dice/tray.ts";

describe("the Dice Tray's Force Point button", () => {
  it("makes the d20 2d20 keep the higher and back, keeping the command, modifier and other dice", () => {
    expect(toggleForcePoint("/r 1d20+5")).toEqual({ formula: "/r 2d20kh+5", count: 2, on: true });
    expect(toggleForcePoint("/r 2d20kh+5")).toEqual({ formula: "/r 1d20+5", count: 1, on: false });
    expect(toggleForcePoint("/gmr 2d6+1d20-1")).toEqual({ formula: "/gmr 2d6+2d20kh-1", count: 2, on: true });
  });
  it("replaces keep the lower, and never rolls more than two", () => {
    expect(toggleForcePoint("/r 2d20kl")?.formula).toBe("/r 2d20kh");
    expect(toggleForcePoint("/r 3d20")?.formula).toBe("/r 2d20kh");
  });
  it("finds no d20 in an empty box, in damage dice, or in a d200", () => {
    expect([toggleForcePoint(""), toggleForcePoint("/r 3d8+2"), toggleForcePoint("/r 1d200")]).toEqual([null, null, null]);
  });
});
