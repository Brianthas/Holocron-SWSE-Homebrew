import { describe, expect, it } from "vitest";
import { SKILLS } from "../src/config/skills.ts";
import { armorProficient, CHECK_PENALTY_SKILLS, isProficient, notProficient, weaponGroups } from "../src/rules/proficiency.ts";

const feat = (name: string, system: Record<string, unknown> = {}, type = "feat") => ({ name, type, system });

describe("weapon proficiency", () => {
  const jedi = { weaponProficiencies: ["lightsabers", "pistols", "simple"] };
  it("takes every class's groups and the groups Weapon Proficiency was taken for", () => {
    const groups = weaponGroups([jedi, { weaponProficiencies: ["rifles", "simple"] }, {}], [
      feat("Weapon Proficiency", { choice: "heavyWeapons", choiceList: "weaponProficiency" }),
      feat("Weapon Proficiency", { choice: "", choiceList: "weaponProficiency" }),
      feat("Weapon Focus", { choice: "advancedMelee", choiceList: "weaponFocus" }),
      feat("Penetrating Attack", { choice: "advancedMelee", choiceList: "weaponProficiency" }, "talent"),
    ]);
    expect([...groups].sort()).toEqual(["heavyWeapons", "lightsabers", "pistols", "rifles", "simple"]);
  });
  it("covers a weapon of a known group, and unarmed attacks always", () => {
    const groups = new Set(["pistols"]);
    expect(isProficient({ group: "pistols" }, groups)).toBe(true);
    expect(isProficient({ group: "rifles" }, groups)).toBe(false);
    expect(isProficient({ group: "simple", unarmed: false }, groups)).toBe(false);
    expect(isProficient({ group: "simple", unarmed: true }, groups)).toBe(true);
  });
  it("does not penalise a weapon with no group: a redirected bolt, a hand-made weapon", () => {
    expect(isProficient({ group: "" }, new Set())).toBe(true);
  });
  it("costs 5 without it, 2 with Ancient Knowledge", () => {
    expect(notProficient(false)).toMatchObject({ label: "Not proficient", value: -5, type: null });
    expect(notProficient(true).value).toBe(-2);
  });
});

describe("armor", () => {
  it("needs the Armor Proficiency feat", () => {
    expect(armorProficient([feat("Weapon Proficiency"), feat("Armor Proficiency")])).toBe(true);
    expect(armorProficient([feat("Armor Proficiency", {}, "talent"), feat("Improved Defenses")])).toBe(false);
  });
  it("lowers the core book's seven skills: Climb, Jump and Swim are Athletics here", () => {
    expect(CHECK_PENALTY_SKILLS.map((k) => SKILLS[k].label)).toEqual(["Acrobatics", "Athletics", "Endurance", "Initiative", "Stealth"]);
  });
});
