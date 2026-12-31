import { describe, expect, it } from "vitest";
import { SIZES } from "../src/config/sizes.ts";
import { weaponDamage } from "../src/rules/attacks.ts";
import { total, untyped } from "../src/rules/modifiers.ts";
import {
  averageRolls, companionLevel, damageEntry, naturalDice, npcPointBuy, npcPointsSpent, npcDamageReduction, npcFirstHp, npcHitDie, npcLevelBonus, npcStealth, npcWeaponGroups, numberEntry, spreadPoints, stepClass, typedDamage, typedOver,
} from "../src/rules/npc.ts";
import { hitPointMax } from "../src/rules/resources.ts";

const hp = (kind: "beast" | "nonheroic", size: (typeof SIZES)[number], level: number, con: number) => hitPointMax({
  firstLevel: npcFirstHp(kind), firstLabel: "", laterRolls: averageRolls(Array<number>(level - 1).fill(npcHitDie(kind, size))), conMod: Math.floor((con - 10) / 2),
}).total;

describe("NPC hit points: \"HP at level 1\" 24 for a beast and 18 nonheroic, then the average of the die", () => {
  it("goes by size for a beast and is a d6 for the rest", () => {
    // Nexu, medium, level 6, CON 17: 24 + 5 x 5 + 6 x 3. Rancor, huge, level 12, CON 23: 24 + 11 x 7 + 12 x 6.
    expect(hp("beast", "medium", 6, 17)).toBe(67);
    expect(hp("beast", "huge", 12, 23)).toBe(173);
    // Stormtrooper, level 4, CON 11: 18 + 3 x 4.
    expect(hp("nonheroic", "medium", 4, 11)).toBe(30);
  });
  it("has no later levels at level 1", () => expect(hp("nonheroic", "colossal", 1, 10)).toBe(18));
  it("counts a class that is gone as 0", () => expect(averageRolls([10, 0, 12])).toEqual([6, 0, 7]));
});

describe("NPC level bonus, Defense points, proficiency and Stealth", () => {
  it("is 3/4 of the level, rounded down", () => expect([1, 2, 4, 6, 12, 20].map(npcLevelBonus)).toEqual([0, 1, 3, 4, 9, 15]));
  it("spreads all 4 points below level 10 and all 8 from it", () => {
    expect(spreadPoints(9)).toEqual({ reflex: 2, fortitude: 1, will: 1 });
    expect(spreadPoints(10)).toEqual({ reflex: 3, fortitude: 3, will: 2 });
  });
  it("gives a beast no weapon group", () => {
    expect(npcWeaponGroups("beast")).toEqual([]);
    expect(npcWeaponGroups("droid")).toContain("rifles");
  });
  it("trains a Small person instead of adding the beast table's +5", () => {
    expect(npcStealth("beast", "small")).toBe(5);
    expect(npcStealth("droid", "small")).toBe(0);
    expect(npcStealth("beast", "colossal")).toBe(-20);
  });
});

describe("the point buy an NPC is built with (rulings.md, Point buy)", () => {
  it("goes by what it is built as, and is 15 for any companion", () => {
    const kinds = ["nonheroic", "droid", "heroic", "beast"] as const;
    expect(kinds.map((k) => npcPointBuy(k, false))).toEqual([[15], [15], [20, 25], [15, 20, 25]]);
    expect(kinds.map((k) => npcPointBuy(k, true))).toEqual([[15], [15], [15], [15]]);
  });
  it("counts a beast's INT as 10, and anyone else's as it is", () => {
    // The Nexu: 17 + 17 + 13 + 5 + 2, and an INT of 2 gives 2 back outside a beast.
    const nexu = { str: 18, dex: 18, con: 17, int: 2, wis: 14, cha: 12 };
    expect([npcPointsSpent("beast", nexu), npcPointsSpent("nonheroic", nexu)]).toEqual([54, 52]);
  });
});

describe("a companion's level, by its owner's (rulings.md, A companion's level)", () => {
  const levels = (kind: "beast" | "heroic" | "nonheroic" | "droid") => Array.from({ length: 20 }, (_, i) => companionLevel(kind, i + 1));
  it("is 3/4 for a beast and 1 less with class levels, both at least 2 below, and none below 1", () => {
    expect(levels("beast")).toEqual([1, 1, 1, 2, 3, 4, 5, 6, 6, 7, 8, 9, 9, 10, 11, 12, 12, 13, 14, 15]);
    expect(levels("heroic")).toEqual([1, 1, 1, 2, 2, 3, 4, 5, 5, 6, 7, 8, 8, 9, 10, 11, 11, 12, 13, 14]);
  });
  it("is the owner's for a nonheroic one and a droid", () => {
    for (const kind of ["nonheroic", "droid"] as const) expect(levels(kind)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });
  it("is 1 while the owner has no levels", () => expect(companionLevel("nonheroic", 0)).toBe(1));
});

describe("natural weapon dice (core rulebook, page 274)", () => {
  it("goes by size", () => {
    expect(SIZES.map((s) => naturalDice("bite", s))).toEqual(["1", "1d2", "1d3", "1d4", "1d6", "1d8", "2d6", "3d6", "4d6"]);
    expect(SIZES.map((s) => naturalDice("claw", s))).toEqual(["1", "1", "1d2", "1d3", "1d4", "1d6", "1d8", "2d6", "3d6"]);
  });
  it("is null for a weapon with dice of its own", () => {
    for (const key of ["", "other", "toString"]) expect(naturalDice(key, "large")).toBeNull();
  });
  it("adds half the beast's level: a Rancor's claw is 1d8 + 14", () => {
    const { dice, flat } = weaponDamage({ dice: naturalDice("claw", "huge")!, ability: { label: "STR", mod: 8 }, heroicLevel: 12 });
    expect([dice, flat.total]).toEqual(["1d8", 14]);
  });
  it("takes an extra die on the flat 1", () => {
    expect(weaponDamage({ dice: "1", ability: { label: "STR", mod: 0 }, heroicLevel: 0, extraDice: 1 }).dice).toBe("2d1");
  });
});

describe("numbers typed on the sheet", () => {
  it("sets one, or moves it with a sign", () => {
    expect(numberEntry("95", 60)).toBe(95);
    expect(numberEntry("+20", 60)).toBe(80);
    expect(numberEntry(" - 3 ", 60)).toBe(57);
    expect(numberEntry(`${String.fromCharCode(0x2212)}3`, 60)).toBe(57);
  });
  it("reads the sign as the bonus itself where the box shows one", () => {
    expect(numberEntry("+9", 4, true)).toBe(9);
    expect(numberEntry("-2", 4, true)).toBe(-2);
  });
  it("refuses what is not a whole number", () => {
    for (const text of ["", "lots", "1.5", "2d6", "+"]) expect(numberEntry(text, 60)).toBeNull();
  });
  it("reads damage in one spelling", () => {
    expect(damageEntry("3D8+15")).toBe("3d8 + 15");
    expect(damageEntry("2d6 +1d4- 1")).toBe("2d6 + 1d4 - 1");
    expect(damageEntry("5")).toBe("5");
    for (const text of ["", "d8", "3d", "3d8+", "3d0", "@level"]) expect(damageEntry(text)).toBeNull();
  });
});

describe("a typed number over a worked-out one", () => {
  const standing = total([untyped("Base", 10), untyped("DEX", 4)]);
  it("is the total while nothing temporary applies", () => {
    expect(typedOver(standing, standing.total, 20).total).toBe(20);
    expect(typedOver(standing, standing.total, null)).toBe(standing);
  });
  it("still takes a condition's penalty and a typed bonus", () => {
    const prone = total([...standing.applied, untyped("Prone", -5)]);
    expect(typedOver(prone, standing.total, 20).total).toBe(15);
    const insight = total([...standing.applied, { label: "A", value: 1, type: "insight" }, { label: "B", value: 2, type: "insight" }]);
    expect(typedOver(insight, standing.total, 20).total).toBe(22);
  });
  it("keeps typed damage's own dice and adds an extra die and a bonus", () => {
    const parts = (dice: string, flat: number) => ({ dice, flat: total([untyped("STR", flat)]) });
    expect(typedDamage(parts("1d8", 5), parts("1d8", 5), "3d8 + 15").formula).toBe("3d8 + 15");
    expect(typedDamage(parts("2d8", 7), parts("1d8", 5), "3d8 + 15").formula).toBe("4d8 + 17");
    expect(typedDamage(parts("1d8", 5), parts("1d8", 5), "2d6 + 1d4 - 1").formula).toBe("2d6 + 1d4 - 1");
    expect(typedDamage(parts("1d8", 5), parts("1d8", 5), "5").formula).toBe("5");
  });
});

describe("Damage Reduction", () => {
  const armor = { name: "Battle Armor", dr: 2, bypass: "ion" };
  const own = (typed: number | null, all = false) => ({ name: "Rancor", typed, all });
  it("is worn armor's, with the armor's bypass, while none is typed", () => {
    expect(npcDamageReduction(own(null), armor)).toEqual({ ...armor, own: false });
    expect(npcDamageReduction(own(null, true), armor)).toEqual({ ...armor, own: false });
  });
  it("is the creature's own when typed, in armor or out of it, and so is what ignores it", () => {
    for (const worn of [armor, null]) {
      expect(npcDamageReduction(own(10), worn)).toEqual({ name: "Rancor", dr: 10, bypass: "lightsabers", own: true });
      expect(npcDamageReduction(own(10, true), worn)).toEqual({ name: "Rancor", dr: 10, bypass: "", own: true });
    }
  });
  it("is 0 with neither", () => expect(npcDamageReduction(own(null), null).dr).toBe(0));
});

describe("class levels up and down", () => {
  const entry = (id: string) => ({ class: id });
  const levels = ["jedi", "jedi", "sith"].map(entry);
  it("takes a level off the end of that class and adds one at the end", () => {
    expect(stepClass(levels, "jedi", -1, entry)).toEqual(["jedi", "sith"].map(entry));
    expect(stepClass(levels, "jedi", 1, entry)?.map((l) => l.class)).toEqual(["jedi", "jedi", "sith", "jedi"]);
    expect(stepClass(levels, "sith", -1, entry)?.map((l) => l.class)).toEqual(["jedi", "jedi"]);
  });
  it("keeps the first level and stops at 20", () => {
    expect(stepClass([entry("jedi"), entry("sith")], "jedi", -1, entry)).toBeNull();
    expect(stepClass(Array<{ class: string }>(20).fill(entry("jedi")), "jedi", 1, entry)).toBeNull();
  });
});
