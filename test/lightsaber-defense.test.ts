import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { POWER_BUFFS } from "../src/config/power-buffs.ts";
import { deflectionBonus, type HeldSaber } from "../src/rules/lightsaber-defense.ts";

const doc = (path: string) => JSON.parse(readFileSync(`packs/_source/${path}.json`, "utf8")) as { name: string; system: HeldSaber & { group: string; description: string; maxTimes?: number } };
const text = (path: string) => doc(path).system.description.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
// The house weapon tables' own Lightsabers, as converted: which hands they are made for, and which is double.
const saber = (name: string, grip: "one" | "two" = "one"): HeldSaber => ({ ...doc(`weapons/${name}`).system, grip });
const one = saber("lightsaber"), two = saber("lightsaber", "two"), shoto = saber("shotosaber"), staff = saber("lightsaber-staff");

describe("Lightsaber Defense (core rulebook, pages 41 and 218)", () => {
  it("+1 for each time taken, to +3, with a Lightsaber in hands, and nothing without one", () => {
    expect([0, 1, 2, 3, 4].map((ranks) => deflectionBonus({ ranks, sabers: [one] }))).toEqual([0, 1, 2, 3, 3]);
    expect(deflectionBonus({ ranks: 3, sabers: [], makashi: true, jarKai: true })).toBe(0);
    expect(doc("talents/lightsaber-combat--lightsaber-defense").system.maxTimes).toBe(3);
  });
  it("Makashi adds 2, to +5, with a single Lightsaber held in one hand", () => {
    expect([1, 2, 3].map((ranks) => deflectionBonus({ ranks, sabers: [one], makashi: true }))).toEqual([3, 4, 5]);
    expect(deflectionBonus({ ranks: 3, sabers: [shoto], makashi: true })).toBe(5);
    expect(deflectionBonus({ ranks: 3, sabers: [two], makashi: true })).toBe(3);
    expect(deflectionBonus({ ranks: 3, sabers: [one, shoto], makashi: true })).toBe(3);
    expect(deflectionBonus({ ranks: 3, sabers: [staff], makashi: true })).toBe(3);
    expect(text("talents/lightsaber-forms--makashi")).toContain("When wielding a single Lightsaber in one hand");
  });
  it("Jar'Kai doubles it with two Lightsabers, a double-bladed one counting as two, and Twin Strike triples it", () => {
    expect([1, 2, 3].map((ranks) => deflectionBonus({ ranks, sabers: [one, shoto], jarKai: true }))).toEqual([2, 4, 6]);
    expect(deflectionBonus({ ranks: 2, sabers: [staff], jarKai: true })).toBe(4);
    expect(deflectionBonus({ ranks: 2, sabers: [one], jarKai: true, tripled: true })).toBe(2);
    expect([1, 2, 3].map((ranks) => deflectionBonus({ ranks, sabers: [one, shoto], jarKai: true, tripled: true }))).toEqual([3, 6, 9]);
    expect(deflectionBonus({ ranks: 3, sabers: [one, shoto], tripled: true })).toBe(3);
  });
  it("Twin Strike's Jar'Kai line is the one the buff names, until the end of the next turn", () => {
    expect(text("force-powers/twin-strike")).toMatch(/If you have the Jar'Kai Talent, you triple your deflection bonus from the Lightsaber Defense Talent instead of doubling it until the end of your next turn\./);
    expect(POWER_BUFFS["Twin Strike"]).toMatchObject({ selectors: [], expiry: "nextTurnEnd", form: { talent: "Jar'Kai", grant: "jarKaiTriple" } });
    expect(doc("talents/lightsaber-forms--jar-kai").name).toBe("Jar'Kai");
  });
});
