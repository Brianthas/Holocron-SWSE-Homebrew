import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buffDice, buffValue, POWER_BUFFS } from "../src/config/power-buffs.ts";
import { isSelector } from "../src/effects/selectors.ts";

interface Power { name: string; system: { target: string; description: string; bands: { dc: number; text: string }[] } }
const powers: Power[] = readdirSync("packs/_source/force-powers").map((f) => JSON.parse(readFileSync(`packs/_source/force-powers/${f}`, "utf8")) as Power);

describe("buff powers, against the converted packs", () => {
  it("Dark Rage reads +2, +4 and +6 from its three bands, on melee attack and damage, a rage bonus", () => {
    const rage = powers.find((p) => p.name === "Dark Rage")!;
    expect(rage.system.bands.map((b) => buffValue(POWER_BUFFS["Dark Rage"]!, b.text))).toEqual([2, 4, 6]);
    expect(rage.system.bands.every((b) => /melee attack rolls and melee damage rolls until the end of your turn/.test(b.text))).toBe(true);
    expect(POWER_BUFFS["Dark Rage"]).toMatchObject({ selectors: ["attack.melee", "damage.melee"], bonusType: "rage", extend: true });
  });
  it("every entry's selectors are in the grammar, and its pattern reads every band of a Self power, or of one used against a target", () => {
    for (const [name, buff] of Object.entries(POWER_BUFFS)) {
      for (const s of buff.selectors) expect(isSelector(s), `${name} ${s}`).toBe(true);
      const power = powers.find((p) => p.name === name)!;
      expect(power.system.target, name).toMatch(buff.against ? /^One target/ : buff.selectors.length || buff.unarmed ? /^Self\.?$/ : /^One enemy within reach/);
      // High Ground Defense's first band has no bonus; its own test reads each band.
      if (!buff.form) for (const band of power.system.bands) expect(buffValue(buff, band.text), `${name} DC ${band.dc}`).not.toBeNull();
    }
  });
  it("Battle Strike reads +1 and 1d6, 2d6, 3d6 from its bands, its Special's 2d6, a one-round next-attack Force bonus", () => {
    const strike = powers.find((p) => p.name === "Battle Strike")!;
    const buff = POWER_BUFFS["Battle Strike"]!;
    expect(strike.system.bands.map((b) => [buffValue(buff, b.text), buffDice(buff, b.text)])).toEqual([[1, "1d6"], [1, "2d6"], [1, "3d6"]]);
    expect(strike.system.description.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).toContain(`Special: You can spend a Force Point to deal an additional ${buff.next!.forceDice} points of damage on your next attack.`);
    expect(strike.system.bands.every((b) => /on your next attack roll made before the end of your next turn/.test(b.text))).toBe(true);
    expect(buff).toMatchObject({ selectors: ["attack.all"], bonusType: "force", next: { rounds: 1, trance: "Combat Trance" } });
  });
  it("the Combat Trance talent it names exists, and repeats only the bonus on attack rolls", () => {
    const talents = readdirSync("packs/_source/talents").map((f) => JSON.parse(readFileSync(`packs/_source/talents/${f}`, "utf8")) as { name: string; system: { description: string } });
    const trance = talents.filter((t) => t.name === POWER_BUFFS["Battle Strike"]!.next!.trance);
    expect(trance).toHaveLength(1);
    expect(trance[0]!.system.description).toContain("you gain the Force Power's bonus on attack rolls on your first melee attack made each round until the end of the encounter. If you do not attack in a round, this effect ends.");
  });
  it("Convection reads 1d6 to 4d6 of fire from its four bands, on unarmed attacks until the start of the next turn, with no bonus", () => {
    const convection = powers.find((p) => p.name === "Convection")!;
    const buff = POWER_BUFFS["Convection"]!;
    expect(convection.system.bands.map((b) => buffDice(buff, b.text))).toEqual(["1d6", "2d6", "3d6", "4d6"]);
    expect(convection.system.bands.every((b) => b.text.startsWith("Until the start of your next turn, all your Unarmed melee attacks deal +"))).toBe(true);
    expect(buff).toMatchObject({ selectors: [], unarmed: { type: "fire" } });
    expect(buff.next).toBeUndefined();
  });
  it("High Ground Defense reads no bonus, then +1, +2 and +5 on Attacks of Opportunity, until the start of the next turn, and Sokan's die", () => {
    const ground = powers.find((p) => p.name === "High Ground Defense")!;
    const buff = POWER_BUFFS["High Ground Defense"]!;
    expect(ground.system.bands.map((b) => [b.dc, buffValue(buff, b.text)])).toEqual([[15, null], [20, 1], [25, 2], [30, 5]]);
    expect(ground.system.description).toContain("If you have the <b>Sokan</b> Talent, you deal +1 die of damage on Attacks of Opportunity until the start of your next turn.");
    expect(buff).toMatchObject({ selectors: ["attack.opportunity.all"], bonusType: "force", expiry: "turnStart", form: { talent: "Sokan", selector: "damage.opportunity.all", dice: 1 } });
    expect(isSelector(buff.form!.selector ?? "")).toBe(true);
    expect(powers.filter((p) => p.system.bands.some((b) => buff.pattern!.test(b.text))).map((p) => p.name)).toEqual(["High Ground Defense"]);
  });
  it("Prescience reads +1, +2 and +3 insight from its bands, on attacks and all three Defenses against its target, until the end of the next turn", () => {
    const prescience = powers.find((p) => p.name === "Prescience")!;
    const buff = POWER_BUFFS["Prescience"]!;
    expect(prescience.system.bands.map((b) => [b.dc, buffValue(buff, b.text)])).toEqual([[15, 1], [20, 2], [25, 3]]);
    for (const [i, band] of prescience.system.bands.entries()) {
      expect(band.text).toBe(`Until the end of your next turn, you gain a +${i + 1} insight bonus to all Defenses against attacks or effects originating from the target, as well as a +${i + 1} insight bonus on attack rolls made against the target.`);
    }
    expect(prescience.system.description).toContain("You can spend a Force Point when you activate this Force Power to affect one additional target in your line of sight.");
    expect(buff).toMatchObject({ selectors: ["attack.all", "defense.reflex", "defense.fortitude", "defense.will"], bonusType: "insight", expiry: "nextTurnEnd", against: true });
    expect(Object.entries(POWER_BUFFS).filter(([, b]) => b.against).map(([n]) => n)).toEqual(["Prescience"]);
  });
  it("Contentious Opportunity gives Makashi's +2 Force on Attacks of Opportunity until the end of the next turn, and no bonus from its bands", () => {
    const seize = powers.find((p) => p.name === "Contentious Opportunity")!;
    const buff = POWER_BUFFS["Contentious Opportunity"]!;
    expect(seize.system.description).toContain("If you have the <b>Makashi</b> Talent, you gain a +2 Force bonus on Attacks of Opportunity (including this one) until the end of your next turn.");
    expect(seize.system.bands.map((b) => buffValue(buff, b.text))).toEqual([null, null, null, null]);
    expect(buff).toMatchObject({ selectors: [], bonusType: "force", expiry: "nextTurnEnd", form: { talent: "Makashi", selector: "attack.opportunity.all", bonus: 2 } });
    expect(isSelector(buff.form!.selector ?? "")).toBe(true);
  });
  it("no other power's bands give a Rage bonus", () => {
    expect(powers.filter((p) => p.system.bands.some((b) => /Rage bonus/.test(b.text))).map((p) => p.name)).toEqual(["Dark Rage"]);
  });
});
