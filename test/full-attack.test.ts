import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bothEnds, fullAttack, MULTIATTACK, NONE, pickedWeapons, shotoPair, type FullAttackWeapon } from "../src/rules/full-attack.ts";

type Doc = { name: string; type: string; system: Omit<FullAttackWeapon, "id" | "name"> & { description: string } };
const read = (path: string) => JSON.parse(readFileSync(`packs/_source/${path}`, "utf8")) as Doc;
// The house weapon tables' own weapons, as converted.
const weapon = (file: string, change: Partial<FullAttackWeapon> = {}): FullAttackWeapon => {
  const { group, double, hands, reducesDual } = read(`weapons/${file}.json`).system;
  return { id: file, name: read(`weapons/${file}.json`).name, group, double, hands, reducesDual, grip: "one", ...change } as FullAttackWeapon;
};
const saber = weapon("lightsaber"), shoto = weapon("shotosaber"), staff = weapon("lightsaber-staff"), pistol = weapon("blaster-pistol"), knife = weapon("vibroknife");
const unarmed: FullAttackWeapon = { id: "unarmed", name: "Unarmed", group: "simple", unarmed: true };

const plan = (first: FullAttackWeapon | null, second: FullAttackWeapon | null, more: Partial<Parameters<typeof fullAttack>[0]> = {}) => {
  const { attacks, penalty } = fullAttack({ first, second, mastery: 0, proficient: true, shotoMaster: false, extra: 0, talents: [], ...more });
  return [attacks, penalty.total];
};
const masteries = (first: FullAttackWeapon, second: FullAttackWeapon | null, more = {}) => [0, 1, 2, 3].map((mastery) => plan(first, second, { mastery, ...more })[1]);

describe("full attack (core rulebook, pages 84, 89, 154 and 155)", () => {
  it("two weapons: -10, and -5, -2, 0 with Dual Weapon Mastery, which needs proficiency", () => {
    expect(masteries(saber, pistol)).toEqual([-10, -5, -2, 0]);
    expect(masteries(saber, pistol, { proficient: false })).toEqual([-10, -10, -10, -10]);
    expect(plan(saber, pistol)[0]).toBe(2);
  });

  it("a weapon that reduces dual-wielding penalties takes 2 off, never past 0, and two take 4", () => {
    expect(masteries(saber, shoto)).toEqual([-8, -3, 0, 0]);
    expect(masteries(shoto, weapon("shotosaber", { id: "other" }))).toEqual([-6, -1, 0, 0]);
    expect(masteries(pistol, knife)).toEqual([-8, -3, 0, 0]);
  });

  it("Shoto Master takes 2 more with a one-handed Lightsaber and a Shotosaber, and nothing with another pair", () => {
    expect(masteries(saber, shoto, { shotoMaster: true })).toEqual([-6, -1, 0, 0]);
    expect(masteries(shoto, saber, { shotoMaster: true })).toEqual([-6, -1, 0, 0]);
    expect(masteries(saber, weapon("lightsaber", { id: "other" }), { shotoMaster: true })).toEqual([-10, -5, -2, 0]);
    expect(plan(shoto, pistol, { shotoMaster: true })).toEqual([2, -8]);
    expect(shotoPair([staff, shoto])).toBeNull();
    expect(shotoPair([weapon("lightsaber", { grip: "two" }), shoto])).toBeNull();
  });

  it("a double weapon is both weapons and takes its 2 off once; the Staff held as one two-handed weapon is not", () => {
    expect(masteries(staff, null)).toEqual([-8, -3, 0, 0]);
    expect(plan(staff, null)[0]).toBe(2);
    expect(bothEnds(weapon("staff"))).toBe(true);
    expect(plan(weapon("staff", { grip: "two" }), null)).toEqual([1, 0]);
  });

  it("Double and Triple Attack add an attack and -5 each, which a light weapon does not lower", () => {
    expect([0, 1, 2].map((extra) => plan(saber, null, { extra }))).toEqual([[1, 0], [2, -5], [3, -10]]);
    expect([0, 1, 2].map((extra) => plan(saber, shoto, { mastery: 1, extra }))).toEqual([[2, -3], [3, -8], [4, -13]]);
    expect(plan(saber, shoto, { mastery: 3, extra: 1 })).toEqual([3, -5]);
    expect(plan(saber, shoto, { mastery: 1, extra: 1, shotoMaster: true })).toEqual([3, -6]);
  });

  it("Multiattack Proficiency takes 2 off the whole penalty for each time taken, when every weapon is of its group", () => {
    const talents = ["Multiattack Proficiency (Lightsabers)", "Multiattack Proficiency (Lightsabers)"];
    expect(plan(saber, shoto, { extra: 1, mastery: 1, talents })).toEqual([3, -4]);
    expect(plan(saber, shoto, { talents: talents.slice(1) })).toEqual([2, -6]);
    expect(plan(saber, shoto, { mastery: 1, talents })).toEqual([2, 0]);
    expect(plan(saber, null, { extra: 1, talents })).toEqual([2, -1]);
    expect(plan(saber, pistol, { talents })).toEqual([2, -10]);
    expect(plan(saber, null, { talents })).toEqual([1, 0]);
    expect(plan(unarmed, null, { extra: 1, talents: ["Flurry of Blows"] })).toEqual([2, -3]);
    expect(plan(weapon("crystal-tomahawk"), null, { extra: 1, talents: ["Flurry of Blows"] })).toEqual([2, -5]);
  });

  it("the breakdown names each term", () => {
    const { penalty } = fullAttack({ first: saber, second: shoto, mastery: 1, proficient: true, shotoMaster: true, extra: 1, talents: [] });
    expect(penalty.applied.map((m) => [m.label, m.value])).toEqual([["Dual Weapon Mastery I", -5], ["Shotosaber", 2], ["Shoto Master (Lightsaber)", 2], ["Double Attack", -5]]);
  });

  it("picks: what is in hands unless picked, a pick no longer in hands ignored, unarmed only alone, or picked in gloves", () => {
    const picks = (first = "", second = "") => ({ first, second, extra: 0 });
    const ids = (usable: FullAttackWeapon[], p: ReturnType<typeof picks>) => { const { first, second } = pickedWeapons(usable, p); return [first?.id ?? null, second?.id ?? null]; };
    const gloved = { ...unarmed, gloved: true };
    const usable = [saber, shoto, gloved];
    expect(ids(usable, picks())).toEqual(["lightsaber", "shotosaber"]);
    expect(ids(usable, picks("shotosaber", "shotosaber"))).toEqual(["shotosaber", "lightsaber"]);
    expect(ids(usable, picks("", "unarmed"))).toEqual(["lightsaber", "unarmed"]);
    expect(ids(usable, picks("", NONE))).toEqual(["lightsaber", null]);
    expect(ids(usable, picks("blaster-pistol", "vibroknife"))).toEqual(["lightsaber", "shotosaber"]);
    expect(ids([saber, gloved], picks("unarmed"))).toEqual(["unarmed", "lightsaber"]);
    expect(ids([saber, gloved], picks("unarmed", "unarmed"))).toEqual(["unarmed", "lightsaber"]);
    expect(ids([saber, unarmed], picks("", "unarmed"))).toEqual(["lightsaber", null]);
    expect(ids([saber, unarmed], picks("unarmed"))).toEqual(["unarmed", null]);
    expect(ids([staff, gloved], picks("", "unarmed"))).toEqual(["lightsaber-staff", null]);
    expect(ids([saber, unarmed], picks())).toEqual(["lightsaber", null]);
    expect(ids([unarmed], picks())).toEqual(["unarmed", null]);
    expect(ids([], picks())).toEqual([null, null]);
    expect(plan(null, null)).toEqual([0, 0]);
  });
});

describe("the converted packs", () => {
  it("six weapons reduce dual-wielding penalties, the ones whose table row says so", () => {
    const docs = readdirSync("packs/_source/weapons").map((f) => read(`weapons/${f}`));
    const names = docs.filter((d) => d.system.reducesDual).map((d) => d.name).sort();
    expect(names).toEqual(["Crystal Tomahawk", "Electrostaff", "Lightsaber Staff", "Shotosaber", "Vibroknife", "Vibrostaff"]);
    expect(docs.filter((d) => /dual-wield/i.test(d.system.description)).map((d) => d.name).sort()).toEqual(names);
  });

  it("every talent the penalty reads by name exists, and each Multiattack Proficiency is read but Exotic Weapons, which no house weapon is", () => {
    const names = new Set(readdirSync("packs/_source/talents").map((f) => read(`talents/${f}`).name));
    expect(["Shoto Master", "Shoto Focus", ...Object.keys(MULTIATTACK)].filter((n) => !names.has(n))).toEqual([]);
    expect([...names].filter((n) => n.startsWith("Multiattack") && !(n in MULTIATTACK))).toEqual(["Multiattack Proficiency (Exotic Weapons)"]);
  });
});
