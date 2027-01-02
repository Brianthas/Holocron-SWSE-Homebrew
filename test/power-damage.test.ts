import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { POWER_DAMAGE } from "../src/config/power-damage.ts";
import { bandDice, bandSize, fortitudeSizeBonus, powerOutcome } from "../src/rules/power-damage.ts";

interface Power { name: string; system: { description: string; bands: { dc: number; text: string }[] } }
const powers: Power[] = readdirSync("packs/_source/force-powers").map((f) => JSON.parse(readFileSync(`packs/_source/force-powers/${f}`, "utf8")) as Power);
const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
const DEFENSE_WORDS = { reflex: "Reflex Defense", fortitude: "Fortitude Defense", will: "Will Defense" } as const;

describe("Force power damage table, against the converted powers", () => {
  it("names 25 powers, each in the pack: dice in every DC band, or fixed dice its text states", () => {
    expect(Object.keys(POWER_DAMAGE)).toHaveLength(25);
    for (const [name, spec] of Object.entries(POWER_DAMAGE)) {
      const power = powers.find((p) => p.name === name);
      expect(power, name).toBeDefined();
      if (spec.dice) {
        expect(power!.system.bands, name).toHaveLength(0);
        expect(plain(power!.system.description), name).toContain(`${spec.dice} points of`);
      } else {
        expect(power!.system.bands.length, name).toBeGreaterThan(0);
        for (const band of power!.system.bands) expect(bandDice(band.text), `${name} DC ${band.dc}`).not.toBeNull();
      }
    }
  });
  it("each judged power's text names the defense the table gives it; half on a failure only where the text says so", () => {
    for (const [name, d] of Object.entries(POWER_DAMAGE)) {
      const text = plain(powers.find((p) => p.name === name)!.system.description);
      if (d.defense) expect(text, name).toContain(DEFENSE_WORDS[d.defense]);
      if (d.sizeBonus) expect(text, name).toMatch(/size modifier/i);
      if (d.type) expect(text.toLowerCase(), name).toContain(`${d.type.toLowerCase()} damage`);
    }
    const half = Object.entries(POWER_DAMAGE).filter(([, d]) => d.halfOnMiss).map(([n]) => n);
    expect(half).toEqual(["Force Grip", "Combustion", "Force Lightning", "Force Slam", "Lightning Burst"]);
    for (const name of half) expect(plain(powers.find((p) => p.name === name)!.system.description), name).toContain("half damage");
    const area = Object.entries(POWER_DAMAGE).filter(([, d]) => d.area).map(([n]) => n).sort();
    expect(area).toEqual(powers.filter((p) => /is an Area Attack/i.test(plain(p.system.description))).map((p) => p.name).sort());
    expect(area).toEqual(["Ballistakinesis", "Combustion", "Force Slam"]);
    expect(Object.entries(POWER_DAMAGE).filter(([, d]) => d.critOnNatural20).map(([n]) => n)).toEqual(["Rend"]);
  });
  it("Move Object's bands each name the size they lift, Medium to Colossal, with 2d6 to 10d6", () => {
    const bands = powers.find((p) => p.name === "Move Object")!.system.bands;
    expect(bands.map((b) => `${bandSize(b.text)} ${bandDice(b.text)}`)).toEqual(["Medium 2d6", "Large 4d6", "Huge 6d6", "Gargantuan 8d6", "Colossal 10d6"]);
    expect(Object.entries(POWER_DAMAGE).filter(([, d]) => d.bySize).map(([n]) => n)).toEqual(["Move Object"]);
  });
  it("reads a band's dice, the Fortitude size bonus at each size, and meet-or-beat", () => {
    expect(bandDice("The Force Blast deals 3d6 points of damage to the target.")).toBe("3d6");
    expect(bandDice("the target takes 4d8 points of Force damage")).toBe("4d8");
    expect(bandDice("Gain a +1 Force bonus")).toBeNull();
    expect(["medium", "large", "huge", "gargantuan", "colossal", "small"].map(fortitudeSizeBonus)).toEqual([0, 5, 10, 20, 50, 0]);
    expect([powerOutcome(15, 15), powerOutcome(14, 15), powerOutcome(30, null)]).toEqual(["hit", "miss", "nodefense"]);
  });
});
