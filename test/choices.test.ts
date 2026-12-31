import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CHOICE_LISTS, CHOICE_LIST_KEYS } from "../src/config/choices.ts";
import { fillChoice, isChoiceSelector } from "../src/effects/selectors.ts";
import { choiceOptions, type ChoiceState } from "../src/rules/choices.ts";

const state = (over: Partial<ChoiceState> = {}): ChoiceState => ({
  proficient: new Set(["advancedMelee", "pistols", "rifles", "simple"]), natural: false, taken: new Map(), trainedSkills: [{ key: "stealth", label: "Stealth" }, { key: "perception", label: "Perception" }],
  level: 1, forms: ["Ataru", "Soresu"], formsHeld: new Set(), ...over,
});
const values = (list: Parameters<typeof choiceOptions>[0], s: ChoiceState) => choiceOptions(list, s).map((o) => o.value);

// The fork side (every option name the converted packs use maps to a list) is checked by the
// converter, which fails on one it cannot map; CI has no fork to read.
describe("choice lists", () => {
  it("draw only from lists that exist, and the converted packs name only known lists", () => {
    for (const key of CHOICE_LIST_KEYS) {
      const { from } = CHOICE_LISTS[key];
      if (Array.isArray(from)) expect(from.every((k) => (CHOICE_LIST_KEYS as readonly string[]).includes(k)), key).toBe(true);
    }
    const named = ["feats", "talents"].flatMap((pack) => readdirSync(`packs/_source/${pack}`)
      .map((f) => JSON.parse(readFileSync(`packs/_source/${pack}/${f}`, "utf8")).system.choiceList as string | undefined).filter(Boolean));
    expect(named.filter((k) => !(CHOICE_LIST_KEYS as readonly string[]).includes(k ?? ""))).toEqual([]);
  });
});

describe("filling {choice}", () => {
  it("puts the item's choice in the selector, gives null while unset, and leaves other keys alone", () => {
    expect([fillChoice("attack.group.{choice}", "rifles"), fillChoice("skill.{choice}", ""), fillChoice("defense.will", "")]).toEqual(["attack.group.rifles", null, "defense.will"]);
    expect([isChoiceSelector("attack.group.{choice}"), isChoiceSelector("skill.{choice}"), isChoiceSelector("attack.weapon.{choice}"), isChoiceSelector("attack.group.rifles"), isChoiceSelector("critical.multiplier.group.{choice}")]).toEqual([true, true, false, false, true]);
  });
});

describe("choice options", () => {
  it("Weapon Focus offers proficient groups not yet focused; Weapon Proficiency the groups not proficient", () => {
    expect(values("weaponFocus", state({ taken: new Map([["weaponFocus", ["rifles"]]]) }))).toEqual(["simple", "advancedMelee", "pistols"]);
    expect(values("weaponProficiency", state())).toEqual(["lightsabers", "heavyWeapons"]);
  });
  it("Triple Crit offers proficient groups; Accurate Blow the melee ones; Brutal Attack the ones with Weapon Focus", () => {
    const s = state({ taken: new Map([["tripleCrit", ["simple"]], ["weaponFocus", ["rifles"]]]) });
    expect([values("tripleCrit", s), values("accurateBlow", s), values("brutalAttack", s)]).toEqual([["advancedMelee", "pistols", "rifles"], ["simple", "advancedMelee"], ["rifles"]]);
  });
  it("a beast with a natural weapon and no proficiency can choose Simple Weapons, and still take the proficiency", () => {
    const beast = state({ proficient: new Set(), natural: true });
    expect([values("weaponFocus", beast), values("weaponFocus", { ...beast, natural: false }), values("weaponProficiency", beast).includes("simple")]).toEqual([["simple"], [], true]);
  });
  it("a list built on another offers only that list's choices, less its own", () => {
    const s = state({ taken: new Map([["weaponFocus", ["pistols", "rifles"]], ["weaponSpecialization", ["pistols"]]]) });
    expect(values("weaponSpecialization", s)).toEqual(["rifles"]);
    expect(values("greaterWeaponSpecialization", s)).toEqual(["pistols"]);
    expect(values("tripleAttack", s)).toEqual([]);
  });
  it("Greater Devastating Attack needs both Devastating Attack and Greater Weapon Focus in the group", () => {
    const s = state({ taken: new Map([["devastatingAttack", ["pistols", "rifles"]], ["greaterWeaponFocus", ["rifles"]]]) });
    expect(values("greaterDevastatingAttack", s)).toEqual(["rifles"]);
  });
  it("skills come from trained skills, forms from the forms not held, exotic weapons from nothing", () => {
    expect(choiceOptions("skillFocus", state({ taken: new Map([["skillFocus", ["stealth"]]]) }))).toEqual([{ value: "perception", label: "Perception" }]);
    const force = (level: number) => choiceOptions("skillFocus", state({ level, trainedSkills: [{ key: "useTheForce", label: "Use the Force" }] }))[0]?.label;
    expect([force(9), force(10)]).toEqual(["Use the Force (needs level 10 and a justification)", "Use the Force (needs a justification)"]);
    expect(values("lightsaberForms", state({ formsHeld: new Set(["Ataru"]) }))).toEqual(["Soresu"]);
    expect(values("exoticWeaponProficiency", state())).toEqual([]);
  });
});
