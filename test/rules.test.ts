import { describe, expect, it } from "vitest";
import { ABILITIES } from "../src/config/abilities.ts";
import { abilityMod, abilityScore } from "../src/rules/abilities.ts";
import { weaponAbilities, weaponAttack, weaponDamage } from "../src/rules/attacks.ts";

const DEX = (mod: number) => ({ label: "DEX", mod });
const rangedAttack = ({ bab, dexMod }: { bab: number; dexMod: number }) => weaponAttack({ bab, ability: DEX(dexMod) });
const rangedDamage = ({ dice, dexMod, heroicLevel }: { dice: string; dexMod: number; heroicLevel: number }) =>
  weaponDamage({ dice, ability: DEX(dexMod), heroicLevel });
import { defense, maneuverDefense, reflexAbilityTerm } from "../src/rules/defenses.ts";
import { total, untyped, type Modifier } from "../src/rules/modifiers.ts";
import { skill } from "../src/rules/skills.ts";
import { REFLEX_SIZE_MODIFIER } from "../src/config/sizes.ts";

const improvedDefenses: Modifier = { label: "Improved Defenses", value: 1, type: null };

describe("ability modifiers (core rulebook Table 1-1)", () => {
  it("follows the table at its edges", () => {
    expect([1, 8, 9, 10, 11, 12, 14, 15, 18, 19].map(abilityMod)).toEqual([-5, -1, -1, 0, 0, 1, 2, 2, 4, 4]);
  });
});

describe("ability scores (episode-vii species table)", () => {
  const dex = (size: "small" | "medium" | "large", speciesChoice: "dex" | "wis" | null) =>
    abilityScore("dex", { base: 14, size, speciesChoice, increases: 0 });
  it("adds the size's fixed adjustment and the +2 choice, and nothing else", () => {
    expect(dex("medium", "wis")).toBe(14);
    expect(dex("medium", "dex")).toBe(16);
    expect(dex("small", "wis")).toBe(16);
    expect(dex("large", "wis")).toBe(12);
    expect(abilityScore("str", { base: 12, size: "small", speciesChoice: null, increases: 1 })).toBe(11);
  });
  it("gives a Hutt its own in place of Large's, and the +2 choice beside them, on any ability (rulings.md, Content)", () => {
    const hutt = (choice: "dex" | "con" | null) => ABILITIES.map((a) => abilityScore(a, { base: 10, species: "Hutt", size: "large", speciesChoice: choice, increases: 0 }));
    expect(ABILITIES).toEqual(["str", "dex", "con", "int", "wis", "cha"]);
    expect(hutt(null)).toEqual([12, 4, 12, 12, 10, 10]);
    expect(hutt("dex")).toEqual([12, 6, 12, 12, 10, 10]);
    expect(hutt("con")).toEqual([12, 4, 14, 12, 10, 10]);
    expect(abilityScore("dex", { base: 10, species: "Herglic", size: "large", speciesChoice: null, increases: 0 })).toBe(8);
  });
});

describe("stacking (rulings.md, Combat)", () => {
  it("keeps the highest bonus of a type and sums untyped ones", () => {
    const result = total([
      { label: "Weapon Focus", value: 1, type: "competence" },
      { label: "Battle Strike", value: 2, type: "competence" },
      untyped("A", 1),
      untyped("B", 1),
    ]);
    // Summing everything would give 5; keeping the highest competence bonus gives 4.
    expect(result.total).toBe(4);
    expect(result.suppressed.map((m) => m.label)).toEqual(["Weapon Focus"]);
    expect(result.applied.map((m) => m.label)).toEqual(["Battle Strike", "A", "B"]);
  });
  it("sums penalties even when typed", () => {
    expect(total([{ label: "a", value: -2, type: "morale" }, { label: "b", value: -1, type: "morale" }]).total).toBe(-3);
  });
});

describe("the F1 character: Human Jedi 1, DEX 14, 2 Reflex points, Improved Defenses", () => {
  const reflex = (bonuses: Modifier[], size = 0) =>
    defense({ heroicLevel: 1, ability: { label: "DEX", mod: abilityMod(14) }, points: 2, size, bonuses });

  it("has Reflex 16: 10 + 1 level + 2 DEX + 2 points + 1 Improved Defenses (core rulebook p145)", () => {
    const result = reflex([improvedDefenses]);
    expect(result.total).toBe(16);
    expect(result.applied.map((m) => `${m.label} ${m.value}`)).toEqual([
      "Base 10", "Heroic level 1", "DEX 2", "Defense points 2", "Improved Defenses 1",
    ]);
  });
  it("loses exactly 1 without Improved Defenses", () => {
    expect(reflex([]).total).toBe(15);
  });
  it("gains the size modifier only when not Medium: Small +1, Large -1", () => {
    expect(reflex([], REFLEX_SIZE_MODIFIER.small).total).toBe(16);
    expect(reflex([], REFLEX_SIZE_MODIFIER.large).total).toBe(14);
    expect(reflex([]).applied.some((m) => m.label === "Size")).toBe(false);
  });
  it("has Stealth +7 trained: 0 half level + 5 trained + 2 DEX", () => {
    expect(skill({ level: 1, trained: true, ability: { label: "DEX", mod: 2 } }).total).toBe(7);
    expect(skill({ level: 1, trained: false, ability: { label: "DEX", mod: 2 } }).total).toBe(2);
  });
  it("attacks with the Blaster Pistol at +3: BAB 1 + DEX 2", () => {
    expect(rangedAttack({ bab: 1, dexMod: 2 }).total).toBe(3);
  });
  it("deals 3d6 + 2 with the Blaster Pistol: DEX 2, half of level 1 is 0", () => {
    expect(rangedDamage({ dice: "3d6", dexMod: 2, heroicLevel: 1 }).formula).toBe("3d6 + 2");
  });
});

describe("half level rounds down", () => {
  it("adds nothing at level 1, 1 at levels 2 and 3", () => {
    expect([1, 2, 3].map((heroicLevel) => rangedDamage({ dice: "3d6", dexMod: 0, heroicLevel }).formula)).toEqual(["3d6", "3d6 + 1", "3d6 + 1"]);
    expect([1, 2, 3].map((level) => skill({ level, trained: false, ability: { label: "DEX", mod: 0 } }).total)).toEqual([0, 1, 1]);
  });
  it("writes a negative modifier as a subtraction", () => {
    expect(rangedDamage({ dice: "3d6", dexMod: -1, heroicLevel: 1 }).formula).toBe("3d6 - 1");
  });
});

describe("armor and DT+5 (rulings.md, Combat; house armor table)", () => {
  const dex = { label: "DEX", mod: 3 };
  it("keeps DEX when no armor is worn", () => {
    expect(reflexAbilityTerm(dex, null)).toEqual(dex);
  });
  it("replaces the DEX term with a flat number or an ability", () => {
    expect(reflexAbilityTerm(dex, { name: "Battle Armor", ability: null, flat: 4 })).toEqual({ label: "Battle Armor", mod: 4 });
    expect(reflexAbilityTerm(dex, { name: "Assault Armor", ability: { label: "STR", mod: 1 }, flat: 0 }))
      .toEqual({ label: "Assault Armor (STR)", mod: 1 });
  });
  it("gives Reflex no armor bonus: a DEX 16 wearer of Battle Armor has 10 + 1 + 4", () => {
    const worn = reflexAbilityTerm(dex, { name: "Battle Armor", ability: null, flat: 4 });
    expect(defense({ heroicLevel: 1, ability: worn, points: 0 }).total).toBe(15);
  });
  it("makes DT+5 Fortitude + 5, plus DT bonuses", () => {
    const fortitude = { label: "Fortitude", mod: 14 };
    expect(maneuverDefense(fortitude).total).toBe(19);
    expect(maneuverDefense(fortitude, [untyped("Improved Damage Threshold", 5)]).total).toBe(24);
  });
});

describe("the abilities a weapon uses (episode-vii, Weapons)", () => {
  const mods = (str: number, dex: number) => ({ str, dex, con: 9, int: 5, wis: 6, cha: 7 });
  const use = (weapon: object, m = mods(2, 4), ataru = false, noble = false) => {
    const { attack, damage, doubled } = weaponAbilities({ category: "melee", group: "lightsabers", ...weapon }, m, ataru, noble);
    return [attack, damage, doubled];
  };
  it("takes the higher of STR and DEX for melee and thrown weapons, STR on a tie, and DEX for ranged", () => {
    expect(use({})).toEqual(["dex", "dex", false]);
    expect(use({}, mods(4, 2))).toEqual(["str", "str", false]);
    expect(use({}, mods(3, 3))).toEqual(["str", "str", false]);
    expect(use({ category: "ranged", group: "pistols" }, mods(4, 2))).toEqual(["dex", "dex", false]);
    expect(use({ category: "ranged", group: "simple", thrown: true }, mods(4, 2))).toEqual(["str", "str", false]);
  });
  it("uses STR twice in two hands, by the weapon or by its grip, even with a higher DEX or DEX chosen", () => {
    for (const held of [{ hands: "two" }, { hands: "either", grip: "two" }, { hands: "two", attackAbility: "dex", damageAbility: "dex" }]) {
      expect(use(held)).toEqual(["str", "str", true]);
    }
    expect(use({ hands: "either", grip: "one" })).toEqual(["dex", "dex", false]);
    expect(use({ hands: "one", grip: "two" })).toEqual(["dex", "dex", false]);
  });
  it("lets Ataru use DEX, twice, for a Lightsaber in two hands and no other weapon", () => {
    expect(use({ hands: "two" }, mods(2, 4), true)).toEqual(["dex", "dex", true]);
    expect(use({ hands: "two" }, mods(4, 2), true)).toEqual(["str", "str", true]);
    expect(use({ hands: "two", attackAbility: "dex" }, mods(4, 2), true)).toEqual(["dex", "dex", true]);
    expect(use({ hands: "two", group: "advancedMelee" }, mods(2, 4), true)).toEqual(["str", "str", true]);
    expect(use({}, mods(2, 4), true)).toEqual(["dex", "dex", false]);
  });
  it("follows a chosen ability for the attack and the damage apart, and doubles only STR and Ataru's DEX", () => {
    expect(use({ attackAbility: "cha" })).toEqual(["cha", "cha", false]);
    expect(use({ damageAbility: "int" })).toEqual(["dex", "int", false]);
    expect(use({ category: "ranged", group: "heavyWeapons", damageAbility: "int" })).toEqual(["dex", "int", false]);
    expect(use({ hands: "two", attackAbility: "cha" })).toEqual(["cha", "cha", false]);
    expect(use({ hands: "two", attackAbility: "cha", damageAbility: "str" })).toEqual(["cha", "str", true]);
  });
  it("Noble Fencing Style: CHA for attack and damage in one hand, double weapons included, and STR x2 in two", () => {
    const cha = { attackAbility: "cha", hands: "either" };
    expect(use({ ...cha, grip: "one" }, mods(2, 4), false, true)).toEqual(["cha", "cha", false]);
    expect(use({ attackAbility: "cha", hands: "one", double: true }, mods(2, 4), false, true)).toEqual(["cha", "cha", false]);
    expect(use({ ...cha, grip: "two" }, mods(2, 4), false, true)).toEqual(["str", "str", true]);
    expect(use({ hands: "two", attackAbility: "str", damageAbility: "cha" }, mods(2, 4), false, true)).toEqual(["str", "str", true]);
  });
});

describe("two-handed melee damage (episode-vii, Weapons: STR x 2)", () => {
  const STR = (mod: number) => ({ label: "STR", mod });
  it("adds the ability twice with two hands, once with one", () => {
    expect(weaponDamage({ dice: "3d10", ability: STR(1), heroicLevel: 1, doubled: true }).formula).toBe("3d10 + 2");
    expect(weaponDamage({ dice: "3d10", ability: STR(1), heroicLevel: 1 }).formula).toBe("3d10 + 1");
    expect(weaponDamage({ dice: "3d10", ability: STR(3), heroicLevel: 4, doubled: true }).formula).toBe("3d10 + 6 + 2");
  });
  it("names the doubled term in the breakdown", () => {
    expect(weaponDamage({ dice: "3d10", ability: STR(2), heroicLevel: 1, doubled: true }).flat.applied[0]).toMatchObject({ label: "STR x2 (2)", value: 4 });
  });
});
