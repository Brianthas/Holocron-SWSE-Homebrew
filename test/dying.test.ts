import { describe, expect, it } from "vitest";
import { dyingAfter, dyingRoll, dyingSwitched, NOT_DYING, outOfRounds, roundPassed, treatedDying, type Dying } from "../src/rules/dying.ts";

const at = (over: Partial<Dying>): Dying => ({ ...NOT_DYING, ...over });

describe("hit points and Dying (episode-vii, Healing)", () => {
  it("starts below 0, with the blow that drops them not counted as damage while Dying", () => {
    expect(dyingAfter(at({ rounds: 3, damaged: true, treated: true }), 5, -4, "")).toEqual(NOT_DYING);
    expect(dyingAfter(NOT_DYING, 0, -1, "")).toEqual(NOT_DYING);
    expect(dyingAfter(NOT_DYING, 5, 0, "")).toBe(null);
    expect(dyingAfter(NOT_DYING, 5, 9, "")).toBe(null);
  });
  it("damage gives disadvantage and ends Treat Injury's advantage; healing gives advantage and starts the rounds again", () => {
    expect(dyingAfter(at({ rounds: 2, treated: true }), -4, -5, "")).toEqual(at({ rounds: 2, damaged: true }));
    expect(dyingAfter(at({ rounds: 2, damaged: true }), -5, -1, "")).toEqual(at({ healed: true, damaged: true }));
    expect(dyingAfter(at({ rounds: 2 }), -5, -5, "")).toBe(null);
  });
  it("healed and dropped again counts as healed in the same combat alone", () => {
    const up = dyingAfter(at({ rounds: 2 }), -5, 3, "A") as Dying;
    expect(up).toEqual(at({ healed: true, combat: "A" }));
    expect(dyingAfter(up, 3, -2, "A")).toEqual(at({ healed: true }));
    expect(dyingAfter(up, 3, -2, "B")).toEqual(NOT_DYING);
    const outside = dyingAfter(NOT_DYING, -5, 3, "") as Dying;
    expect(dyingAfter(outside, 3, -2, "")).toEqual(NOT_DYING);
  });
});

describe("the roll to rise", () => {
  it("takes advantage when healed or treated, disadvantage when damaged, and neither with both", () => {
    const formulas = [{}, { healed: true }, { treated: true }, { damaged: true }, { healed: true, damaged: true }, { healed: true, treated: true, damaged: true }].map((d) => dyingRoll(at(d)).formula);
    expect(formulas).toEqual(["1d20", "2d20kh", "2d20kh", "2d20kl", "1d20", "1d20"]);
  });
  it("a round's roll uses up healed and damaged and keeps Treat Injury's advantage", () => {
    expect(roundPassed(at({ rounds: 1, healed: true, damaged: true, treated: true }))).toEqual(at({ rounds: 2, treated: true }));
    expect(dyingRoll(roundPassed(treatedDying())).how).toBe("advantage");
  });
  it("the Healed switch off ends Treat Injury's advantage too, and Damaged on ends it as lost hit points do", () => {
    expect(dyingSwitched(treatedDying(), "healed")).toEqual(NOT_DYING);
    expect(dyingSwitched(at({ rounds: 1, healed: true, treated: true }), "healed")).toEqual(at({ rounds: 1 }));
    expect(dyingSwitched(at({ rounds: 1 }), "healed")).toEqual(at({ rounds: 1, healed: true }));
    expect(dyingSwitched(at({ rounds: 1, treated: true }), "damaged")).toEqual(dyingAfter(at({ rounds: 1, treated: true }), -4, -5, ""));
    expect(dyingSwitched(at({ healed: true, damaged: true }), "damaged")).toEqual(at({ healed: true }));
  });
  it("runs out after as many rounds as the level", () => {
    expect([4, 5, 6].map((rounds) => outOfRounds(at({ rounds }), 5))).toEqual([false, true, true]);
  });
});
