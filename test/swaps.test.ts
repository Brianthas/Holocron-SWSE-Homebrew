import { describe, expect, it } from "vitest";
import { describeChange } from "../src/effects/describe.ts";
import { isSwap } from "../src/effects/selectors.ts";
import { total, untyped } from "../src/rules/modifiers.ts";
import { bestTerm, reflexTerm, standIn } from "../src/rules/swaps.ts";
import { skillSwap, swapValue, type ChangeOut } from "../tools/convert/lib/changes.ts";

const dex = (mod: number) => ({ label: "DEX", mod });
const int = (mod: number) => ({ label: "INT (Predictive Defense)", mod });

describe("what stands in for a statistic's own term", () => {
  it("counts when it is higher, and the best of several does", () => {
    const own = { label: "WIS", mod: 1 };
    expect(bestTerm(own, []).label).toBe("WIS");
    expect(bestTerm(own, [{ label: "CHA", mod: 0 }]).label).toBe("WIS");
    expect(bestTerm(own, [{ label: "CHA", mod: 1 }]).label).toBe("WIS");
    expect(bestTerm(own, [{ label: "CHA", mod: 2 }, { label: "INT", mod: 3 }, { label: "STR", mod: 2 }]).label).toBe("INT");
  });
});

describe("Reflex's term and a denied Dexterity bonus (core rulebook, page 145)", () => {
  const read = (own: ReturnType<typeof dex>, others: ReturnType<typeof dex>[], denied: boolean) => {
    const { term, lost, atRisk } = reflexTerm(own, others, denied);
    return [term.label, term.mod - lost, atRisk];
  };
  it("loses a Dexterity bonus and keeps a penalty", () => {
    expect(read(dex(3), [], false)).toEqual(["DEX", 3, 3]);
    expect(read(dex(3), [], true)).toEqual(["DEX", 0, 0]);
    expect(read(dex(-1), [], false)).toEqual(["DEX", -1, 0]);
    expect(read(dex(-1), [], true)).toEqual(["DEX", -1, 0]);
  });
  it("loses Intelligence standing in for it the same way", () => {
    expect(read(dex(1), [int(4)], false)).toEqual(["INT (Predictive Defense)", 4, 4]);
    expect(read(dex(1), [int(4)], true)).toEqual(["INT (Predictive Defense)", 0, 0]);
    expect(read(dex(4), [int(3)], true)).toEqual(["DEX", 0, 0]);
    expect(read(dex(-1), [int(2)], true)).toEqual(["INT (Predictive Defense)", 0, 0]);
  });
});

describe("a skill used for another", () => {
  it("says which skill it is, which Exceptional Skill asks", () => {
    expect(standIn("useTheForce", "Use the Force", "Force Stealth", total([]), { skill: total([]), ability: "DEX" }).standsIn).toBe("useTheForce");
  });
  it("gives its whole total as one term, and keeps its conditional bonuses listed", () => {
    const force = total([untyped("Half level", 1), untyped("Trained", 5), untyped("WIS", 3), { label: "Omen", value: 2, type: null, condition: "at night" }]);
    const b = standIn("useTheForce", "Use the Force", "Force Stealth", force, { skill: total([untyped("DEX", 2), untyped("Omen", 3)]), ability: "DEX" });
    expect([b.total, b.applied.map((m) => m.label), b.situational.map((m) => m.label)]).toEqual([9, ["Use the Force (Force Stealth)"], ["Omen"]]);
  });
  it("takes the replaced skill's penalties, but not its ability's or one both skills have", () => {
    const sick = untyped("Sick", -1), rain = { label: "Rain", value: -2, type: null, condition: "in the open" };
    const force = total([untyped("Trained", 5), untyped("WIS", 3), sick]);
    const stealth = total([untyped("DEX", -1), untyped("Cloak", 2), untyped("Battle Armor check penalty", -2), untyped("Size (large)", -5), sick, rain]);
    const b = standIn("useTheForce", "Use the Force", "Force Stealth", force, { skill: stealth, ability: "DEX" });
    expect([b.total, b.applied.map((m) => m.label), b.situational]).toEqual([0, ["Use the Force (Force Stealth)", "Battle Armor check penalty", "Size (large)"], [rain]]);
  });
});

describe("swap grants", () => {
  it("take an ability for a Defense, Will for the Damage Threshold, an ability or another skill for a skill", () => {
    const good: [string, string][] = [["swap.defense.will", "cha"], ["swap.dt", "will"], ["swap.skill.useTheForce", "cha"], ["swap.skill.stealth", "useTheForce"]];
    const bad: [string, string][] = [["swap.defense.will", "useTheForce"], ["swap.dt", "cha"], ["swap.skill.stealth", "stealth"], ["swap.skill.climb", "str"], ["swap.defense.dt", "will"], ["defense.will", "cha"]];
    expect(good.filter(([k, v]) => !isSwap(k, v))).toEqual([]);
    expect(bad.filter(([k, v]) => isSwap(k, v))).toEqual([]);
  });
  it("read as what stands in for what", () => {
    const text = (key: string, value: string, condition = "") => describeChange({ key, type: "grant", value, condition });
    expect(text("swap.defense.will", "cha")).toBe("CHA in place of WIS for Will Defense");
    expect(text("swap.dt", "will")).toBe("Will Defense in place of Fortitude Defense for Damage Threshold");
    expect(text("swap.skill.useTheForce", "cha")).toBe("CHA in place of WIS for Use the Force");
    expect(text("swap.skill.stealth", "useTheForce")).toBe("Use the Force in place of Stealth");
    expect(text("swap.skill.persuasion", "str", "to Intimidate")).toBe("STR in place of CHA for Persuasion (to Intimidate)");
  });
});

describe("the fork's swaps", () => {
  it("name what the formula puts in, whichever side it is on", () => {
    expect(["MAX(@WISMOD, @CHAMOD) - @WISMOD", "MAX(@STRMOD, @CONMOD) - @CONMOD", "MAX(@FortDef, @WillDef) - @FortDef"].map(swapValue)).toEqual(["cha", "str", "will"]);
    expect(["MAX(@WISMOD, @CHAMOD) - @DEXMOD", "2", "@WISMOD"].map(swapValue)).toEqual([null, null, null]);
  });
  it("convert a skill substitution, its scope, and one that names every Knowledge skill", () => {
    const run = (value: string) => {
      const changes: ChangeOut[] = [], failed: string[] = [];
      skillSwap(value, { name: "Probe", changes, repeatable: false, maxTimes: 0, drop: () => undefined, fail: (m) => failed.push(m) });
      return { swaps: changes.map((c) => [c.key, c.value, c.condition]), failed: failed.length };
    };
    expect(run("Stealth:Use the Force")).toEqual({ swaps: [["swap.skill.stealth", "useTheForce", ""]], failed: 0 });
    expect(run("Survival:Use the Force:to Track")).toEqual({ swaps: [["swap.skill.survival", "useTheForce", "to Track"]], failed: 0 });
    expect(run("Knowledge:Use the Force:untrained only").swaps.length).toBe(5);
    expect(run("Climb:Use the Force")).toEqual({ swaps: [], failed: 1 });
  });
});
