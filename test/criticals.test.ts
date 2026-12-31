import { describe, expect, it } from "vitest";
import { criticalFrom, criticalTimes, largerDice, rangeText } from "../src/rules/criticals.ts";
import { rollParts, type RollTermLike } from "../src/rules/roll-parts.ts";
import { exceptionalCount } from "../src/rules/skills.ts";

describe("critical range and multiplier", () => {
  it("each +1 adds, and Flèche's 17 is a range of its own that they do not widen", () => {
    expect(criticalFrom([])).toBe(20);
    expect(criticalFrom([1])).toBe(19);
    expect(criticalFrom([1, 1])).toBe(18);
    expect(criticalFrom([3])).toBe(17);
    expect(criticalFrom([3, 1, 1])).toBe(17);
    expect(criticalFrom([1, 1, 1, 1])).toBe(16);
  });
  it("never reaches a natural 1", () => {
    expect(criticalFrom(Array.from({ length: 30 }, () => 1))).toBe(2);
  });
  it("two raises of the multiplier do not stack", () => {
    expect([criticalTimes([]), criticalTimes([1]), criticalTimes([1, 1])]).toEqual([2, 3, 3]);
  });
  it("reads as a range", () => {
    expect([rangeText(20), rangeText(19)]).toEqual(["20", "19-20"]);
  });
  it("dice go one step up, to d12", () => {
    expect(["1", "2d3", "1d6 + 1d10", "3d12", "1d20"].map(largerDice)).toEqual(["1", "2d4", "1d8 + 1d12", "3d12", "1d20"]);
  });
});

// Terms as Foundry has them: a die's `roll` is a method, a parenthetical's is its own roll.
const op = (operator: string): RollTermLike => ({ operator });
const n = (total: number, flavor = ""): RollTermLike => ({ total, flavor });
const die = (faces: number, results: number[], flavor = "", modifiers: string[] = []): RollTermLike => {
  const kept = modifiers.length ? Math.max(...results) : null;
  return {
    faces, number: results.length, modifiers, flavor, roll: () => undefined,
    results: results.map((result) => ({ result, active: kept === null || result === kept })), total: kept ?? results.reduce((a, b) => a + b, 0),
  };
};
const paren = (terms: RollTermLike[], total: number, flavor = ""): RollTermLike => ({ roll: { terms }, total, flavor });

describe("a roll taken apart for its card", () => {
  it("names the d20, and gives each term its label and sign", () => {
    expect(rollParts([die(20, [14]), op("+"), n(4, "Base attack bonus"), op("-"), n(2, "Range")]).parts).toEqual([
      { label: "1d20", value: 14, dice: { faces: 20, rolled: [{ n: 14, dropped: false }] } }, { label: "Base attack bonus", value: 4 }, { label: "Range", value: -2 },
    ]);
  });
  it("marks the die that was not kept", () => {
    const [d20] = rollParts([die(20, [9, 16], "", ["kh"])]).parts;
    expect(d20).toEqual({ label: "2d20, the higher", value: 16, dice: { faces: 20, rolled: [{ n: 9, dropped: true }, { n: 16, dropped: false }] } });
    expect(rollParts([die(20, [9, 16], "", ["kl"])]).parts[0]?.label).toBe("2d20, the lower");
  });
  it("says what an Exceptional Skill's die counts as, and leaves one that counts as itself alone", () => {
    const es = (result: number, total: number) => ({ ...die(20, [result]), modifiers: ["es"], results: [{ result, active: true, ...exceptionalCount(result) }], total });
    expect(rollParts([es(3, 8)]).parts[0]).toEqual({ label: "1d20, counts as 8", value: 8, dice: { faces: 20, rolled: [{ n: 3, dropped: false }] } });
    expect(rollParts([es(12, 12)]).parts[0]?.label).toBe("1d20");
    expect([1, 2, 7, 8, 20].map((n) => exceptionalCount(n).count ?? n)).toEqual([1, 8, 8, 8, 20]);
  });
  it("critical damage has its parts, the damage before it and the multiplier", () => {
    const inside = [die(8, [8, 5], "Lightsaber"), op("+"), n(3, "Half level")];
    expect(rollParts([paren(inside, 16), op("*"), n(3, "Critical, Triple Crit")])).toMatchObject({
      parts: [{ label: "Lightsaber 2d8", value: 13 }, { label: "Half level", value: 3 }], times: { n: 3, label: "Critical, Triple Crit", before: 16 },
    });
  });
  it("a set of dice in brackets takes the label outside them, and its sign", () => {
    expect(rollParts([n(9, "A"), op("-"), paren([die(6, [2]), op("-"), n(1)], 1, "Typed")]).parts.map((p) => [p.label, p.value])).toEqual([["A", 9], ["Typed 1d6", -2], ["Typed", 1]]);
  });
  it("an older card's roll has no labels, and a total typed at the table no dice", () => {
    expect(rollParts([die(8, [4]), op("+"), n(2), op("+"), n(0)]).parts.map((p) => p.label)).toEqual(["1d8", "Modifier"]);
    expect(rollParts([n(23, "Total entered at the table")])).toEqual({ parts: [{ label: "Total entered at the table", value: 23 }] });
  });
});
