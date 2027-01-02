import { describe, expect, it } from "vitest";
import { untyped } from "../src/rules/modifiers.ts";
import {
  averageHitDie, carrySlots, darkSideChange, darkSideMax, destinyMax, firstAidDc, firstAidTo, forcePointsPerDay, healing, healingSkill, healTo, hitDieEntry, hitPointMax, hpEntry, hpState, languages, speciesLanguages, spokenLanguages, tradeLanguage,
} from "../src/rules/resources.ts";

describe("Force Points per day (episode-vii)", () => {
  it("changes at the level-band edges", () => {
    expect([1, 5, 6, 10, 11, 15, 16, 20].map((l) => forcePointsPerDay(l).total)).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
  });
  it("adds Force Sensitivity and Force Boon, and Destiny's cap follows", () => {
    const fp = forcePointsPerDay(6, [untyped("Force Sensitivity", 1), untyped("Force Boon", 2)]).total;
    expect(fp).toBe(5);
    expect(destinyMax(fp)).toBe(5);
  });
});

describe("Dark Side maximum: half WIS, rounded up", () => {
  it("rounds up on odd scores", () => {
    expect([18, 19, 15, 10].map(darkSideMax)).toEqual([9, 10, 8, 5]);
  });
  it("is a fall that only the Gamemaster undoes (rulings.md, The Force)", () => {
    const light = { fallen: false, max: 5 }, fell = { fallen: true, max: 5 };
    expect(darkSideChange({ value: 4 }, light, false)).toEqual({ value: 4 });
    expect(darkSideChange({ value: 5 }, light, false)).toEqual({ value: 5, fallen: true });
    for (const gm of [false, true]) expect(darkSideChange({ value: 1 }, fell, gm)).toEqual({ value: 1, fallen: true });
    expect(darkSideChange({ value: 1, fallen: false }, fell, false)).toEqual({ value: 1, fallen: true });
    expect(darkSideChange({ value: 4, fallen: false }, fell, true)).toEqual({ value: 4, fallen: false });
    expect(darkSideChange({ value: 0 }, { fallen: false, max: 0 }, false)).toEqual({ value: 0 });
  });
});

describe("hit points (rulings.md)", () => {
  it("takes floor(die / 2) + 1 as the average", () => {
    expect([6, 8, 10, 12].map(averageHitDie)).toEqual([4, 5, 6, 7]);
  });
  it("adds level 1's class hit points, later rolls, and CON once per level", () => {
    // Jedi 30 at level 1, then 6 and 4 on d10, CON +2 over 3 levels.
    const hp = hitPointMax({ firstLevel: 30, firstLabel: "Jedi level 1", laterRolls: [6, 4], conMod: 2 });
    expect(hp.total).toBe(30 + 10 + 6);
    expect(hitPointMax({ firstLevel: 30, firstLabel: "Jedi level 1", laterRolls: [], conMod: -1 }).total).toBe(29);
  });
});

describe("HP state (episode-vii, Healing)", () => {
  it("is staggered at exactly 0, dying down to minus the maximum, dead below it", () => {
    expect([1, 0, -1, -29, -30, -31].map((v) => hpState(v, 30))).toEqual(["healthy", "staggered", "dying", "dying", "dying", "dead"]);
  });
  it("has no Dying with nothing below 0 to be Dying in: an NPC without a heroic class", () => {
    expect([1, 0, -1, -30].map((v) => hpState(v, 0))).toEqual(["healthy", "staggered", "dead", "dead"]);
  });
  it("is Unconscious at 0 when knocked out, and by its hit points above or below that", () => {
    expect([1, 0, -1].map((v) => hpState(v, 30, true))).toEqual(["healthy", "unconscious", "dying"]);
    expect(hpState(0, 0, true)).toBe("unconscious");
  });
});

describe("healing (episode-vii, Healing)", () => {
  it("rolls the highest Hit Die and adds CON, level and healing received", () => {
    const h = healing({ hitDice: [10, 8, 6], conMod: 1, level: 6, bonuses: [untyped("Toughness", 1)] });
    expect(h.die).toBe(10);
    expect(h.flat.total).toBe(1 + 6 + 1);
    expect(h.flat.applied.map((m) => m.label)).toEqual(["CON", "Level", "Toughness"]);
  });
  it("stops at the maximum, and never lowers hit points already over it", () => {
    expect([healTo(20, 5, 30), healTo(28, 5, 30), healTo(-3, 5, 30), healTo(35, 5, 30)]).toEqual([25, 30, 2, 35]);
  });
});

describe("the sheet's hit point box", () => {
  it("sets a typed total, takes damage on -n and heals on +n", () => {
    expect([hpEntry("40", 30), hpEntry("-5", 30), hpEntry("+3", 30), hpEntry(" - 12 ", 5), hpEntry("0", 30)]).toEqual([40, 25, 33, -7, 0]);
  });
  it("changes nothing on anything else", () => {
    expect(["", "abc", "5d6", "-", "+-3", "4.5"].map((t) => hpEntry(t, 30))).toEqual([null, null, null, null, null, null]);
  });
});

describe("a level's hit die result as typed", () => {
  it("is a whole number from 1 to the die", () => {
    expect(["1", " 7 ", "10"].map((t) => hitDieEntry(t, 10))).toEqual([1, 7, 10]);
    expect(["", "0", "11", "-3", "+2", "4.5", "six"].map((t) => hitDieEntry(t, 10))).toEqual([null, null, null, null, null, null, null]);
    expect(hitDieEntry("7", 6)).toBeNull();
  });
});

describe("languages spoken", () => {
  const human = { name: "Human", language: "Galactic Basic", droid: false };
  it("lists the species language, the trade language, Linguist's and the GM's, in that order", () => {
    expect(spokenLanguages(human, "Huttese", ["Shyriiwook"], "Sith, Bocce")).toEqual(["Galactic Basic", "Huttese", "Shyriiwook", "Sith", "Bocce"]);
  });
  it("names a language after the species when it has no other name, and a droid's is Binary", () => {
    expect([{ name: "Talz", language: "", droid: false }, { name: "Astromech", language: "", droid: true }].map((s) => spokenLanguages(s, "", [""], ""))).toEqual([["Talz"], ["Binary"]]);
  });
  it("a droid without a Vocabulator speaks Binary and what the GM grants; with one, Binary, its own language and the rest", () => {
    const droid = (vocabulator: string | null) => ({ name: "Astromech", language: "", droid: true, vocabulator });
    expect([null, "", " Bocce "].map((v) => spokenLanguages(droid(v), "Ryl", ["Sith"], "Shyriiwook"))).toEqual([["Binary", "Shyriiwook"], ["Binary", "Ryl", "Sith", "Shyriiwook"], ["Binary", "Bocce", "Ryl", "Sith", "Shyriiwook"]]);
  });
  it("a picker offers every species' own language once, without the three trade languages or a droid's", () => {
    const of = (name: string, language: string, droid = false) => ({ name, language, droid });
    expect(speciesLanguages([of("Twi'lek", "Ryl"), of("Wookiee", "Shyriiwook"), of("Talz", ""), of("Sith Pureblood", "Sith"), of("Kissai", "Sith"), of("Astromech", "", true)])).toEqual(["Shyriiwook", "Sith", "Talz"]);
  });
  it("lists a language once, and nothing for a blank", () => {
    expect(spokenLanguages(human, "Galactic Basic", [""], " huttese, Huttese,, ")).toEqual(["Galactic Basic", "huttese"]);
    expect(spokenLanguages(null, "", [""], "")).toEqual([]);
  });
});

describe("the trade language (rulings.md, Languages)", () => {
  const human = { name: "Human", language: "Galactic Basic", droid: false };
  const bothan = { name: "Bothan", language: "Bothese", droid: false };
  it("is owed from INT 10, and not at 9", () => {
    expect(tradeLanguage(bothan, 9, "")).toEqual({ own: false, options: [], chosen: "", unset: false });
    expect(tradeLanguage(bothan, 10, "")).toEqual({ own: false, options: ["Galactic Basic", "Huttese", "Ryl"], chosen: "", unset: true });
  });
  it("a species whose own language is one of the three has none to pick, and one stored earlier does not count", () => {
    const own = [human, { name: "Hutt", language: "Huttese", droid: false }, { name: "Twi'lek", language: "Ryl", droid: false }];
    for (const species of own) for (const stored of ["", "Galactic Basic", "Huttese", "Ryl"])
      expect(tradeLanguage(species, 18, stored)).toEqual({ own: true, options: [], chosen: "", unset: false });
  });
  it("a pick is kept for a species with a language of its own", () => {
    expect(tradeLanguage(bothan, 10, "Ryl")).toMatchObject({ chosen: "Ryl", unset: false });
  });
  it("a pick made before INT fell below 10 does not count", () => {
    expect(tradeLanguage(bothan, 8, "Huttese").chosen).toBe("");
  });
  it("a droid has none without a Vocabulator or before its language is set, then as any species; nothing is asked before there is a species", () => {
    const droid = (vocabulator: string | null) => ({ name: "Astromech", language: "", droid: true, vocabulator });
    expect([droid(null), droid(""), droid("Bocce"), droid("Galactic Basic")].map((s) => tradeLanguage(s, 12, "Ryl"))).toEqual([
      { own: false, options: [], chosen: "", unset: false }, { own: false, options: [], chosen: "", unset: false },
      { own: false, options: ["Galactic Basic", "Huttese", "Ryl"], chosen: "Ryl", unset: false }, { own: true, options: [], chosen: "", unset: false },
    ]);
    expect(tradeLanguage(droid("Bocce"), 12, "").unset).toBe(true);
    expect(tradeLanguage(null, 12, "").unset).toBe(false);
  });
});

describe("languages by INT (episode-vii table)", () => {
  it("changes tier at 8, 10, 12, 16 and 20", () => {
    expect([7, 8, 10, 12, 16, 20].map((i) => languages(i).understands)).toEqual([
      "Species language only", "Galactic Basic, Huttese, or Ryl", "Galactic Basic, Huttese, or Ryl",
      "Commons, including Binary", "Commons and Rares", "Commons, Rares, and Secrets",
    ]);
  });
  it("a Vocabulator keeps Binary understood below INT 12, where Commons does not have it yet", () => {
    expect([7, 11, 12, 16].map((i) => languages(i, [], true).understands)).toEqual([
      "Species language only, and Binary", "Galactic Basic, Huttese, or Ryl, and Binary", "Commons, including Binary", "Commons and Rares",
    ]);
  });
  it("a droid's healer rolls Mechanics", () => {
    expect([healingSkill(true), healingSkill(false)]).toEqual(["Mechanics", "Treat Injury"]);
  });
  it("speaks by INT without Linguist's 4, and with Primitive's -4", () => {
    expect(languages(8, [untyped("Linguist", 4)])).toMatchObject({ speakingInt: 8, understands: "Commons, including Binary" });
    expect(languages(13, [untyped("Primitive", -4), untyped("Linguist", 4)]).speakingInt).toBe(9);
  });
  it("counts Linguist as 4 higher and Primitive as 4 lower", () => {
    expect(languages(12, [untyped("Linguist", 4)]).understands).toBe("Commons and Rares");
    expect(languages(12, [untyped("Primitive", -4)]).understands).toBe("Galactic Basic, Huttese, or Ryl");
  });
});

describe("carrying (episode-vii, Equipment)", () => {
  it("gives Light slots equal to STR and Kit slots STR mod + 1, minimum 1", () => {
    const slots = carrySlots({ strScore: 12, strMod: 1, size: "medium", extendedCapacity: false });
    expect([slots.light.total, slots.kit.total, slots.handsKit]).toEqual([12, 2, 1]);
    expect(carrySlots({ strScore: 8, strMod: -1, size: "medium", extendedCapacity: false }).kit.total).toBe(1);
  });
  it("takes one Kit slot per size below Medium, never below 0", () => {
    expect(carrySlots({ strScore: 14, strMod: 2, size: "small", extendedCapacity: false }).kit.total).toBe(2);
    expect(carrySlots({ strScore: 8, strMod: -1, size: "tiny", extendedCapacity: false }).kit.total).toBe(0);
  });
  it("doubles both with Extended Capacity", () => {
    const slots = carrySlots({ strScore: 12, strMod: 1, size: "medium", extendedCapacity: true });
    expect([slots.light.total, slots.kit.total]).toEqual([24, 4]);
  });
});

describe("First Aid (episode-vii, Healing)", () => {
  it("DC 20, or DC 30 on a Dying character", () => {
    expect([firstAidDc(false), firstAidDc(true)]).toEqual([20, 30]);
  });
  it("heals from the current hit points up to the maximum; a Dying character's healing starts from 0", () => {
    expect(firstAidTo(10, 12, 30, false)).toBe(22);
    expect(firstAidTo(25, 12, 30, false)).toBe(30);
    expect(firstAidTo(-8, 12, 30, true)).toBe(12);
    expect(firstAidTo(-8, 12, 30, false)).toBe(4);
  });
});
