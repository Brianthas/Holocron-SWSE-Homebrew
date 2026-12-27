import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { POWER_STRIKES } from "../src/config/power-strikes.ts";
import { opportunitiesPerRound, opportunityOn } from "../src/rules/opportunity.ts";

const pack = (path: string) => JSON.parse(readFileSync(`packs/_source/${path}.json`, "utf8")) as {
  name: string; system: { description: string }; effects: { system: { changes: { key: string; type: string; value: number }[] } }[];
};

describe("Attacks of Opportunity", () => {
  it("one for everyone; Combat Reflexes adds the DEX modifier (core p. 83: DEX 15 makes three), and a negative one takes none away", () => {
    expect(opportunitiesPerRound(5, false).total).toBe(1);
    expect(opportunitiesPerRound(2, true).total).toBe(3);
    expect(opportunitiesPerRound(0, true).total).toBe(1);
    expect(opportunitiesPerRound(-2, true).total).toBe(1);
    expect(opportunitiesPerRound(15, true).total).toBe(16);
    expect([opportunitiesPerRound(2, false, { flatFooted: true }).total, opportunitiesPerRound(2, true, { flatFooted: true }).total, opportunitiesPerRound(2, true, { barred: "Defensive Stance" }).total]).toEqual([0, 3, 0]);
    expect(pack("feats/combat-reflexes").system.description).toContain("can't make Attacks of Opportunity while Flat-Footed");
    expect(pack("feats/combat-reflexes").system.description).toContain("you may make a number of additional Attacks of Opportunity equal to your Dexterity modifier.");
  });

  it("the switch sets itself on another's turn while one is left; a click wins either way", () => {
    expect(opportunityOn({ clicked: null, othersTurn: true, left: 1 })).toBe(true);
    expect(opportunityOn({ clicked: null, othersTurn: true, left: 0 })).toBe(false);
    expect(opportunityOn({ clicked: null, othersTurn: false, left: 3 })).toBe(false);
    expect(opportunityOn({ clicked: false, othersTurn: true, left: 1 })).toBe(false);
    expect(opportunityOn({ clicked: true, othersTurn: false, left: 0 })).toBe(true);
  });

  it("the converted feat and talents carry the bonus their text states", () => {
    for (const [path, text, key, value] of [
      ["feats/opportunistic-shooter", "+2 bonus on Attacks of Opportunity with ranged weapons", "attack.opportunity.ranged", 2],
      ["talents/carbineer--opportunity-fire", "+2 bonus on Attacks of Opportunity made with Rifles", "attack.opportunity.group.rifles", 2],
      ["talents/melee-duelist--advantageous-strike", "+5 bonus on Attacks of Opportunity with melee weapons", "attack.opportunity.melee", 5],
    ] as const) {
      const doc = pack(path);
      expect(doc.system.description, path).toContain(text);
      expect(doc.effects.flatMap((e) => e.system.changes), path).toMatchObject([{ key, type: "bonus", value }]);
    }
  });

  it("Contentious Opportunity is the one power attack that is an Attack of Opportunity", () => {
    expect(Object.entries(POWER_STRIKES).filter(([, s]) => s.opportunity).map(([name]) => name)).toEqual(["Contentious Opportunity"]);
  });
});
