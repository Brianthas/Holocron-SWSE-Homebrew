import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { POWER_STRIKES, strikeBand, type StrikeBand } from "../src/config/power-strikes.ts";
import { withDice } from "../src/rules/attacks.ts";

interface Power { name: string; system: { description: string; bands: { dc: number; text: string }[] } }
const powers: Power[] = readdirSync("packs/_source/force-powers").map((f) => JSON.parse(readFileSync(`packs/_source/force-powers/${f}`, "utf8")) as Power);
const byName = (name: string) => powers.find((p) => p.name === name)!;

/** What a band's text says it changes on the attack, read with the band's own wording. */
function fromText(text: string): StrikeBand {
  const n = (re: RegExp) => { const m = re.exec(text); return m ? Number(m[1]) : undefined; };
  const dice = n(/\+(\d+) di(?:e|ce) of damage/);
  const plus = n(/deals \+(\d+) points? of damage/);
  const minus = n(/-(\d+) penalty on your damage roll/);
  const bonus = n(/\+(\d+) Force bonus to the attack roll/);
  const penalty = n(/made at a -(\d+) penalty/);
  const critical = n(/beat the target's Reflex Defense by (\d+) or more, the attack is considered a Critical Hit/);
  const band: StrikeBand = {};
  if (critical) band.critical = critical;
  if (dice) band.dice = dice;
  if (plus) band.damage = plus;
  if (minus) band.damage = -minus;
  if (bonus) band.attack = bonus;
  if (penalty) band.attack = -penalty;
  return band;
}

describe("Force powers' Lightsaber attacks, against the converted packs", () => {
  it("lists every power whose text makes a Lightsaber attack, and Contentious Opportunity's Attack of Opportunity", () => {
    const attacking = powers.filter((p) => /melee attack with a Lightsaber|Lightsaber melee attacks/.test(p.system.description)).map((p) => p.name);
    expect(Object.keys(POWER_STRIKES).sort()).toEqual([...attacking, "Contentious Opportunity"].sort());
    expect(attacking).toHaveLength(19);
  });

  it("every band's change is the one its text states, and every listed DC is one of the power's bands", () => {
    for (const [name, strike] of Object.entries(POWER_STRIKES)) {
      const power = byName(name);
      const dcs = power.system.bands.map((b) => b.dc);
      for (const dc of Object.keys(strike.bands ?? {})) expect(dcs, `${name} DC ${dc}`).toContain(Number(dc));
      for (const band of power.system.bands) expect(strikeBand(strike, band.dc), `${name} DC ${band.dc}`).toEqual(fromText(band.text));
    }
  });

  it("the rest of each entry is read from the power's description", () => {
    for (const [name, strike] of Object.entries(POWER_STRIKES)) {
      const text = byName(name).system.description;
      expect(strike.twoSabers === true, `${name} two`).toBe(/must be wielding two Lightsabers/.test(text));
      expect(strike.keepHigher === true, `${name} keep`).toBe(/rolling twice and keeping the higher/.test(text));
      expect(strike.otherSaber === true, `${name} other`).toBe(/base damage dice of your other Lightsaber/.test(text));
      expect(strike.halfOnMiss === true, `${name} half`).toBe(/half damage to the target on a miss/.test(text));
      expect(strike.attacks ?? 1, `${name} attacks`).toBe(/two Lightsaber melee attacks/.test(text) ? 2 : 1);
      expect(strike.attackType ?? null, `${name} type`).toBe(/Force bonus to the attack roll/.test(text) ? "force" : null);
    }
  });

  it("reads the bands it was written from: Vornskr's Ferocity +1 to +4 dice, Saber Swarm -5 to 0, Assured Strike -5 to 0 damage", () => {
    const at = (name: string) => byName(name).system.bands.map((b) => strikeBand(POWER_STRIKES[name]!, b.dc));
    expect(at("Vornskr's Ferocity").map((b) => b.dice)).toEqual([1, 2, 3, 4]);
    expect(at("Saber Swarm").map((b) => b.attack ?? 0)).toEqual([-5, -2, -1, 0]);
    expect(at("Assured Strike").map((b) => b.damage ?? 0)).toEqual([-5, -2, -1, 0]);
    expect(at("Deflecting Slash").map((b) => b.damage ?? 0)).toEqual([0, 1, 3, 5]);
    expect(at("Twin Strike").map((b) => b.attack ?? 0)).toEqual([0, 1, 2]);
  });
});

describe("double weapons in the converted packs", () => {
  it("marks the weapons whose text says double weapon, and no other", () => {
    const weapons = readdirSync("packs/_source/weapons").map((f) => JSON.parse(readFileSync(`packs/_source/weapons/${f}`, "utf8")) as { name: string; system: { description: string; double: boolean } });
    expect(weapons.filter((w) => w.system.double).map((w) => w.name).sort()).toEqual(["Electrostaff", "Lightsaber Staff", "Staff", "Vibrostaff"]);
    expect(weapons.filter((w) => w.system.description.includes("double weapon")).map((w) => w.name).sort()).toEqual(["Electrostaff", "Lightsaber Staff", "Staff", "Vibrostaff"]);
  });
});

describe("withDice: Twin Strike's other Lightsaber", () => {
  it("joins dice of the same size to the leading term, so the table enters one total", () => {
    expect(withDice("2d8 + 3", "2d8")).toBe("4d8 + 3");
    expect(withDice("3d8 - 2", "2d8")).toBe("5d8 - 2");
  });
  it("puts dice of another size after the leading term", () => {
    expect(withDice("2d8 + 3", "2d6")).toBe("2d8 + 2d6 + 3");
    expect(withDice("2d8", "1d10")).toBe("2d8 + 1d10");
  });
  it("puts the dice before damage that has none", () => {
    expect(withDice("5 + 2", "2d8")).toBe("2d8 + 5 + 2");
  });
  it("refuses dice that are not NdM", () => {
    expect(() => withDice("2d8", "2d8x")).toThrow();
  });
});
