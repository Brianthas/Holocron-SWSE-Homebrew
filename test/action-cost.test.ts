import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACTION_COSTS, actionTag } from "../src/config/actions.ts";
import { actionCost } from "../tools/convert/action-cost.ts";

const cost = (text: string) => actionCost("Probe", text);
interface Doc { name: string; type: string; system: { action: string; tree?: string } }
const docs = ["talents", "feats"].flatMap((pack) => readdirSync(`packs/_source/${pack}`).map((f) => JSON.parse(readFileSync(`packs/_source/${pack}/${f}`, "utf8")) as Doc));
const stored = (name: string) => docs.filter((d) => d.name === name).map((d) => d.system.action);

describe("what a talent or feat costs to use", () => {
  it("reads the action you spend", () => {
    expect(cost("<p>As a Swift Action, you can designate an enemy.</p>")).toBe("Swift Action");
    expect(cost("You can spend a Force Point as a Reaction to negate the effect.")).toBe("Reaction");
    expect(cost("Spend two Swift Actions to select two allies.")).toBe("2 Swift Actions");
    expect(cost("The weapon must be attuned. This takes a Full-Round Action.")).toBe("Full-Round Action");
  });
  it("is passive when it only makes something else quicker", () => {
    expect(cost("You can draw a weapon as a Swift Action instead of a Move Action.")).toBe("");
    expect(cost("On your turn, you can catch a Second Wind as a Free Action rather than a Swift Action.")).toBe("");
  });
  it("is passive when the action is an enemy's, a condition, or the normal rule", () => {
    expect(cost("On a hit, the target must use a Standard Action to stand.")).toBe("");
    expect(cost("When you attack as a Standard Action, you deal +1 damage.")).toBe("");
    expect(cost("Prerequisite: Dexterity 13 Effect: You deal +1 die. Normal: As a Standard Action, you make one attack.")).toBe("");
  });
  it("is No Action when it is limited, or bought with a Force Point, and names no action", () => {
    expect(cost("Once per encounter, you can reroll an attack roll.")).toBe("No Action");
    expect(cost("You can spend a Force Point to reroll an Initiative check.")).toBe("No Action");
    expect(cost("The penalty applies only once per turn.")).toBe("");
    expect(cost("Whenever you spend a Force Point to add to an attack roll, you heal.")).toBe("");
  });
});

describe("the converted talents and feats", () => {
  it("the ones used at the table have their cost, and the passive ones none", () => {
    expect(stored("Dueling Stance")).toEqual(["Reaction"]);
    expect(stored("Adept Negotiator")).toEqual(["Standard Action"]);
    expect(stored("Force of Will")).toEqual(["Swift Action"]);
    expect(stored("Whirlwind Attack")).toEqual(["Full-Round Action"]);
    expect(stored("Dive for Cover")).toEqual(["Reaction"]);
    for (const name of ["Weapon Specialization", "Greater Weapon Focus", "Ataru", "Toughness", "Skill Focus", "Weapon Focus", "Quick Draw", "Dual Weapon Mastery III"]) {
      expect(stored(name).length, name).toBeGreaterThan(0);
      expect(stored(name).every((a) => a === ""), name).toBe(true);
    }
  });
  it("every cost is one the window offers", () => {
    const known = ["", ...ACTION_COSTS];
    expect(docs.filter((d) => !known.includes(d.system.action)).map((d) => `${d.name}: ${d.system.action}`)).toEqual([]);
  });
  it("reads short on a row", () => {
    expect(["Swift Action", "2 Swift Actions", "No Action", "Reaction", "Standard Action (when hit)"].map(actionTag)).toEqual(["Swift", "2 Swift", "No Action", "Reaction", "Standard"]);
  });
});
