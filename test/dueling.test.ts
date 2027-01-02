import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { duelingPenalty, isAreaAttack, negates, reactionFor } from "../src/rules/dueling.ts";

const ranged = { category: "ranged", type: "Energy", area: false, thrown: false, halfOnMiss: false };

describe("Dueling Stance (talent text; rulings.md, Combat)", () => {
  it("Block answers melee, Deflect ranged, including the half-on-a-miss Blaster Carbine and arrows", () => {
    expect(reactionFor({ ...ranged, category: "melee" })).toBe("Block");
    expect(reactionFor(ranged)).toBe("Deflect");
    expect(reactionFor({ ...ranged, halfOnMiss: true })).toBe("Deflect");
    expect(reactionFor({ ...ranged, type: "Physical" })).toBe("Deflect");
  });
  it("each house weapon with half on a miss: the Carbine and both cannons are deflected, the Flamethrower and Grenade are not (rulings.md, Combat)", () => {
    const of = (file: string) => {
      const { category, damageTypes, area, thrown, halfOnMiss } = (JSON.parse(readFileSync(new URL(`../packs/_source/weapons/${file}.json`, import.meta.url), "utf8")) as { system: { category: string; damageTypes: string[]; area: boolean; thrown: boolean; halfOnMiss: boolean } }).system;
      return reactionFor({ category, type: damageTypes[0] ?? "", area, thrown, halfOnMiss });
    };
    expect(["blaster-carbine", "repeating-cannon", "assault-cannon", "flamethrower", "grenade"].map(of)).toEqual(["Deflect", "Deflect", "Deflect", null, null]);
  });
  it("no Deflect against the Flamethrower, the Grenade or Sonic damage", () => {
    expect(reactionFor({ ...ranged, area: true, halfOnMiss: true, type: "Burn" })).toBeNull();
    expect(reactionFor({ ...ranged, thrown: true, halfOnMiss: true, type: "Stun" })).toBeNull();
    expect(reactionFor({ ...ranged, type: "Sonic" })).toBeNull();
  });
  it("an area attack: the Flamethrower and the Grenade, not the Blaster Carbine or a thrown knife", () => {
    expect([{ area: true }, { thrown: true, halfOnMiss: true }].map(isAreaAttack)).toEqual([true, true]);
    expect([{ halfOnMiss: true }, { thrown: true }, {}].map(isAreaAttack)).toEqual([false, false, false]);
  });
  it("a thrown weapon without half on a miss can still be deflected", () => {
    expect(reactionFor({ ...ranged, thrown: true })).toBe("Deflect");
  });
  it("-5 per earlier use, -2 with Shii-Cho; meeting the attack total negates it", () => {
    expect([0, 1, 3].map((n) => duelingPenalty(n, false))).toEqual([0, 5, 15]);
    expect([0, 1, 3].map((n) => duelingPenalty(n, true))).toEqual([0, 2, 6]);
    expect(negates(18, 18)).toBe(true);
    expect(negates(17, 18)).toBe(false);
  });
});
