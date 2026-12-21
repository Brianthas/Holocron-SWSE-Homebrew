import { describe, expect, it } from "vitest";
import { untyped } from "../src/rules/modifiers.ts";
import {
  averageHitDie, carrySlots, darkSideMax, destinyMax, firstAidDc, firstAidTo, forcePointsPerDay, healing, healTo, hitPointMax, hpEntry, hpState, languages, spokenLanguages,
} from "../src/rules/resources.ts";

describe("Force Points per day (episode-vii)", () => {
  it("changes at the level-band edges", () => {
    expect([1, 5, 6, 10, 11, 15, 16, 20].map((l) => forcePointsPerDay(l).total)).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
  });
  it("adds Force Sensitivity and Force Boon, and Destiny's cap follows", () => {
    const fp = forcePointsPerDay(6, [untyped("Force Sensitivity", 1), untyped("Force Boon", 2)]).total;
    expect(fp).toBe(5);
    expect(destinyMax(fp)).toBe(5);
  });
});

describe("Dark Side maximum: half WIS, rounded up", () => {
  it("rounds up on odd scores", () => {
    expect([18, 19, 15, 10].map(darkSideMax)).toEqual([9, 10, 8, 5]);
  });
});

describe("hit points (rulings.md)", () => {
  it("takes floor(die / 2) + 1 as the average", () => {
    expect([6, 8, 10, 12].map(averageHitDie)).toEqual([4, 5, 6, 7]);
  });
  it("adds level 1's class hit points, later rolls, and CON once per level", () => {
    // Jedi 30 at level 1, then 6 and 4 on d10, CON +2 over 3 levels.
    const hp = hitPointMax({ firstLevel: 30, firstLabel: "Jedi level 1", laterRolls: [6, 4], conMod: 2 });
    expect(hp.total).toBe(30 + 10 + 6);
    expect(hitPointMax({ firstLevel: 30, firstLabel: "Jedi level 1", laterRolls: [], conMod: -1 }).total).toBe(29);
  });
});

describe("HP state (episode-vii, Healing)", () => {
  it("is staggered at exactly 0, dying down to minus the maximum, dead below it", () => {
    expect([1, 0, -1, -29, -30, -31].map((v) => hpState(v, 30))).toEqual(["healthy", "staggered", "dying", "dying", "dying", "dead"]);
  });
});

describe("healing (episode-vii, Healing)", () => {
  it("rolls the highest Hit Die and adds CON, level and healing received", () => {
    const h = healing({ hitDice: [10, 8, 6], conMod: 1, level: 6, bonuses: [untyped("Toughness", 1)] });
    expect(h.die).toBe(10);
    expect(h.flat.total).toBe(1 + 6 + 1);
    expect(h.flat.applied.map((m) => m.label)).toEqual(["CON", "Level", "Toughness"]);
  });
  it("stops at the maximum, and never lowers hit points already over it", () => {
    expect([healTo(20, 5, 30), healTo(28, 5, 30), healTo(-3, 5, 30), healTo(35, 5, 30)]).toEqual([25, 30, 2, 35]);
  });
});

describe("the sheet's hit point box", () => {
  it("sets a typed total, takes damage on -n and heals on +n", () => {
    expect([hpEntry("40", 30), hpEntry("-5", 30), hpEntry("+3", 30), hpEntry(" - 12 ", 5), hpEntry("0", 30)]).toEqual([40, 25, 33, -7, 0]);
  });
  it("changes nothing on anything else", () => {
    expect(["", "abc", "5d6", "-", "+-3", "4.5"].map((t) => hpEntry(t, 30))).toEqual([null, null, null, null, null, null]);
  });
});

describe("languages spoken", () => {
  const human = { name: "Human", language: "Galactic Basic", droid: false };
  it("lists the species language, the trade language and the GM's, in that order", () => {
    expect(spokenLanguages(human, "Huttese", "Sith, Bocce")).toEqual(["Galactic Basic", "Huttese", "Sith", "Bocce"]);
  });
  it("names a language after the species when it has no other name, and a droid's is Binary", () => {
    expect([{ name: "Talz", language: "", droid: false }, { name: "Astromech", language: "", droid: true }].map((s) => spokenLanguages(s, "", ""))).toEqual([["Talz"], ["Binary"]]);
  });
  it("lists a language once, and nothing for a blank", () => {
    expect(spokenLanguages(human, "Galactic Basic", " huttese, Huttese,, ")).toEqual(["Galactic Basic", "huttese"]);
    expect(spokenLanguages(null, "", "")).toEqual([]);
  });
});

describe("languages by INT (episode-vii table)", () => {
  it("changes tier at 8, 10, 12, 16 and 20", () => {
    expect([7, 8, 10, 12, 16, 20].map((i) => languages(i).understands)).toEqual([
      "Species language only", "Galactic Basic, Huttese, or Ryl", "Galactic Basic, Huttese, or Ryl",
      "Commons, including Binary", "Commons and Rares", "Commons, Rares, and Secrets",
    ]);
    expect([9, 10].map((i) => languages(i).speaks)).toEqual(["Species language only", "one of Galactic Basic, Huttese, or Ryl"]);
  });
  it("counts Linguist as 4 higher and Primitive as 4 lower", () => {
    expect(languages(12, [untyped("Linguist", 4)]).understands).toBe("Commons and Rares");
    expect(languages(12, [untyped("Primitive", -4)]).understands).toBe("Galactic Basic, Huttese, or Ryl");
  });
});

describe("carrying (episode-vii, Equipment)", () => {
  it("gives Light slots equal to STR and Kit slots STR mod + 1, minimum 1", () => {
    const slots = carrySlots({ strScore: 12, strMod: 1, size: "medium", extendedCapacity: false });
    expect([slots.light.total, slots.kit.total, slots.handsKit]).toEqual([12, 2, 1]);
    expect(carrySlots({ strScore: 8, strMod: -1, size: "medium", extendedCapacity: false }).kit.total).toBe(1);
  });
  it("takes one Kit slot per size below Medium, never below 0", () => {
    expect(carrySlots({ strScore: 14, strMod: 2, size: "small", extendedCapacity: false }).kit.total).toBe(2);
    expect(carrySlots({ strScore: 8, strMod: -1, size: "tiny", extendedCapacity: false }).kit.total).toBe(0);
  });
  it("doubles both with Extended Capacity", () => {
    const slots = carrySlots({ strScore: 12, strMod: 1, size: "medium", extendedCapacity: true });
    expect([slots.light.total, slots.kit.total]).toEqual([24, 4]);
  });
});

describe("First Aid (episode-vii, Healing)", () => {
  it("DC 20, or DC 30 on a Dying character", () => {
    expect([firstAidDc(false), firstAidDc(true)]).toEqual([20, 30]);
  });
  it("heals from the current hit points up to the maximum; a Dying character's healing starts from 0", () => {
    expect(firstAidTo(10, 12, 30, false)).toBe(22);
    expect(firstAidTo(25, 12, 30, false)).toBe(30);
    expect(firstAidTo(-8, 12, 30, true)).toBe(12);
    expect(firstAidTo(-8, 12, 30, false)).toBe(4);
  });
});
