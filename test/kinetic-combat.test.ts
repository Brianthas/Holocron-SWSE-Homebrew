import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canFloat, concentrationDc, crystalTerms, floatingModifiers, kineticPoint, sabersAllowed } from "../src/rules/kinetic-combat.ts";
import { handsFree, nextCarry, slotsUsed, type CarriedItem } from "../src/rules/inventory.ts";
import { untyped } from "../src/rules/modifiers.ts";

const pack = (path: string) => JSON.parse(readFileSync(`packs/_source/${path}.json`, "utf8")) as { name: string; system: { group: string; double: boolean; hands: string }; effects: { name: string }[] };

describe("Kinetic Combat", () => {
  it("one saber, three with Improved Kinetic Combat", () => {
    expect([sabersAllowed(false), sabersAllowed(true)]).toEqual([1, 3]);
  });

  it("one-handed Lightsabers float; the double-bladed one and other weapons do not", () => {
    const floats = (name: string) => canFloat(pack(`weapons/${name}`).system);
    expect([floats("lightsaber"), floats("shotosaber"), floats("lightsaber-staff"), floats("vibroblade")]).toEqual([true, true, false, false]);
    expect(canFloat({ group: "lightsabers", hands: "two" })).toBe(false);
  });

  it("of the attack modifiers, Weapon Focus and penalties count, under the name the pack gives it", () => {
    const focus = pack("feats/weapon-focus").effects[0]!.name;
    const all = [untyped(focus, 1), untyped("Greater Weapon Focus", 1), untyped("Battle Strike", 2), untyped("Full Attack", -5)];
    expect(floatingModifiers(all).map((m) => m.label)).toEqual(["Weapon Focus", "Full Attack"]);
  });

  it("a crystal adds to the roll it names, under its own name", () => {
    const crystal = { name: "Ilum crystal", attack: 1, damage: 0 };
    expect(crystalTerms(crystal, "attack")).toEqual([{ label: "Ilum crystal", value: 1, type: null }]);
    expect(crystalTerms(crystal, "damage")).toEqual([]);
    expect(crystalTerms({ name: "", attack: 0, damage: 2 }, "damage")[0]?.label).toBe("Crystal");
    expect(crystalTerms(undefined, "attack")).toEqual([]);
  });

  it("the power's Force Point is +1, and the check to keep it is 10 + the damage", () => {
    expect(kineticPoint(true)[0]?.value).toBe(1);
    expect(kineticPoint(false)).toEqual([]);
    expect(concentrationDc(12)).toBe(22);
  });

  it("a floating saber is in no hand and uses no slot", () => {
    const saber: CarriedItem = { slot: "light", carry: "floating", hands: "either", grip: "one" };
    expect(slotsUsed([saber])).toEqual({ light: 0, kit: 0 });
    expect(handsFree([saber, { ...saber, carry: "hands" }])).toBe(1);
    expect(nextCarry("floating", 1, 2)).toBe("carried");
  });
});
