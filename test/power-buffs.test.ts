import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buffValue, POWER_BUFFS } from "../src/config/power-buffs.ts";
import { isSelector } from "../src/effects/selectors.ts";

interface Power { name: string; system: { target: string; bands: { dc: number; text: string }[] } }
const powers: Power[] = readdirSync("packs/_source/force-powers").map((f) => JSON.parse(readFileSync(`packs/_source/force-powers/${f}`, "utf8")) as Power);

describe("buff powers, against the converted packs", () => {
  it("Dark Rage reads +2, +4 and +6 from its three bands, on melee attack and damage, a rage bonus", () => {
    const rage = powers.find((p) => p.name === "Dark Rage")!;
    expect(rage.system.bands.map((b) => buffValue(POWER_BUFFS["Dark Rage"]!, b.text))).toEqual([2, 4, 6]);
    expect(rage.system.bands.every((b) => /melee attack rolls and melee damage rolls until the end of your turn/.test(b.text))).toBe(true);
    expect(POWER_BUFFS["Dark Rage"]).toMatchObject({ selectors: ["attack.melee", "damage.melee"], bonusType: "rage", extend: true });
  });
  it("every entry's selectors are in the grammar, and its pattern reads every band of a Self power", () => {
    for (const [name, buff] of Object.entries(POWER_BUFFS)) {
      for (const s of buff.selectors) expect(isSelector(s), `${name} ${s}`).toBe(true);
      const power = powers.find((p) => p.name === name)!;
      expect(power.system.target, name).toBe("Self");
      for (const band of power.system.bands) expect(buffValue(buff, band.text), `${name} DC ${band.dc}`).not.toBeNull();
    }
  });
  it("no other power's bands give a Rage bonus", () => {
    expect(powers.filter((p) => p.system.bands.some((b) => /Rage bonus/.test(b.text))).map((p) => p.name)).toEqual(["Dark Rage"]);
  });
});
