import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DAMAGE_TYPES } from "../src/config/weapons.ts";
import { isSelector } from "../src/effects/selectors.ts";
import {
  attunedTerm, blockPenalty, CRYSTAL_KEYS, CRYSTALS, crystalDamage, crystalDice, crystalKey, crystalName, crystalTerms, crystalType, smallerDice, wieldedBonuses, type CrystalEntry, type CrystalKey, type CrystalWeapon,
} from "../src/rules/crystals.ts";
import { ARMOR_MODIFICATIONS, armorModification, armorModifiers, modificationGroups, modificationTerms, WEAPON_MODIFICATIONS } from "../src/rules/modifications.ts";
import { armorFacts, armorReductions, type ArmorFields } from "../src/rules/armor.ts";
import { weaponDamage } from "../src/rules/attacks.ts";
import { total, withBonuses } from "../src/rules/modifiers.ts";
import { damageOf, damageRows } from "../src/rules/roll-rows.ts";

const saber = (key: CrystalKey | "" | "none" | "custom", more: Partial<CrystalWeapon> = {}): CrystalWeapon => ({ group: "lightsabers", carry: "hands", crystal: { key, name: "", attack: 0, damage: 0 }, ...more });
const entries: [CrystalKey, CrystalEntry][] = CRYSTAL_KEYS.map((key) => [key, CRYSTALS[key]]);
const pack = (path: string) => JSON.parse(readFileSync(`packs/_source/${path}.json`, "utf8")) as { system: Record<string, unknown> & { description: string } };

describe("Lightsaber crystals", () => {
  it("are the 28 of the book's table, and each does something, is by hand, or is marked", () => {
    expect(entries).toHaveLength(28);
    for (const [key, e] of entries) {
      const built = e.attack ?? e.damage ?? e.damageType ?? e.smallerDie ?? e.die ?? e.wielded ?? e.againstBlock;
      expect([key, Boolean(built) || Boolean(e.note) || e.nothing === true]).toEqual([key, true]);
      if (e.nothing) expect([key, built]).toEqual([key, undefined]);
    }
    expect(entries.filter(([, e]) => e.nothing).map(([key]) => key).sort()).toEqual(["dantari", "kaiburr", "lambent", "phond"]);
  });

  it("add to attack or damage by name, a Force bonus as one, and against some targets only as a row to switch on", () => {
    expect(crystalTerms(saber("ilum"), "attack")).toEqual([{ label: "Ilum crystal", value: 1, type: null }]);
    expect(crystalTerms(saber("ilum"), "damage")).toEqual([]);
    expect(crystalTerms(saber("krayt"), "damage")).toEqual([{ label: "Krayt dragon pearl", value: 3, type: "force" }]);
    expect(total(crystalTerms(saber("hurikane"), "attack"))).toMatchObject({ total: 0, situational: [{ value: 2, type: "force", condition: "against a target in armor" }] });
  });

  it("a name or number typed before the list is a Custom crystal, and a listed one leaves them unused", () => {
    const typed = { name: "Mine", attack: 2, damage: 3 };
    expect(crystalKey(saber("", { crystal: typed }))).toBe("custom");
    expect(crystalTerms(saber("", { crystal: typed }), "attack")).toEqual([{ label: "Mine", value: 2, type: null }]);
    expect(crystalTerms(saber("", { crystal: { name: "", attack: 0, damage: 2 } }), "damage")[0]?.label).toBe("Crystal");
    expect(crystalTerms(saber("", { crystal: { key: "krayt", ...typed } }), "attack")).toEqual([]);
    expect(crystalTerms(saber("", { crystal: { key: "none", ...typed } }), "attack")).toEqual([]);
    expect(crystalKey(saber(""))).toBe("none");
  });

  it("count on a Lightsaber alone", () => {
    const pistol = saber("ilum", { group: "pistols", attuned: true });
    expect([crystalTerms(pistol, "attack"), attunedTerm(pistol), crystalName(pistol), crystalTerms({}, "attack")]).toEqual([[], [], "", []]);
  });

  it("being attuned is +1 to attack beside the crystal's own", () => {
    const both = saber("ilum", { attuned: true });
    expect(total([...attunedTerm(both), ...crystalTerms(both, "attack")]).total).toBe(2);
    for (const [key, { attack, damage }] of entries) {
      const own = saber(key), with1 = saber(key, { attuned: true }), sum = (w: CrystalWeapon) => total([...attunedTerm(w), ...crystalTerms(w, "attack")].map(({ label, value, type }) => ({ label, value, type }))).total;
      expect([key, sum(own), sum(with1)]).toEqual([key, attack?.value ?? 0, (attack?.value ?? 0) + 1]);
      expect(total(crystalTerms(with1, "damage")).total).toBe(damage?.value ?? 0);
    }
    expect(attunedTerm(saber("bondar", { attuned: true }))).toEqual([{ label: "Attuned", value: 1, type: null }]);
    expect(attunedTerm(saber("ilum"))).toEqual([]);
  });

  it("change the blade's damage type to one the system has", () => {
    expect(entries.flatMap(([, e]) => (e.damageType ? [e.damageType] : []))).toEqual(["Burn", "Stun", "Ion"]);
    for (const [, e] of entries) if (e.damageType) expect(DAMAGE_TYPES).toContain(e.damageType);
    expect(crystalType(saber("ilum"))).toBeNull();
  });

  it("Kathracite's die is one step lower, and a d4 is a d6 with one die less", () => {
    const own = (name: string) => crystalDamage(saber("kathracite"), pack(`weapons/${name}`).system["damage"] as string);
    expect([own("lightsaber"), own("shotosaber"), crystalDamage(saber("ilum"), "3d8")]).toEqual(["3d6", "3d4", "3d8"]);
    expect(["2d4", "1d4", "2d12", "2d10"].map(smallerDice)).toEqual(["1d6", "1d4", "2d10", "2d8"]);
  });

  it("the die of a critical is a row of its own, on and out of the formula; Corusca's starts off", () => {
    const damage = weaponDamage({ dice: "3d8", ability: { label: "Dexterity", mod: 3 }, heroicLevel: 4 });
    const rows = damageRows(damage, "Lightsaber", crystalDice(saber("opila")));
    expect(rows.dice[1]).toMatchObject({ label: "Opila crystal", dice: "1d8", on: true, critical: true });
    expect(damageOf(rows).formula).toBe("3d8 + 3 + 2");
    const corusca = damageRows(damage, "Lightsaber", crystalDice(saber("corusca")));
    expect(corusca.dice[1]).toMatchObject({ dice: "1d8", on: false });
    expect(damageOf({ ...corusca, dice: corusca.dice.map((d) => ({ ...d, on: true })) }).formula).toBe("4d8 + 3 + 2");
  });

  it("give a Defense, a skill or a check while wielded, a floating one too, and once for two of a kind", () => {
    const uses = (list: CrystalWeapon[], light = true) => (["defense.will", "skill.treatInjury", "block", "deflect", "selfPower", "vitalTransfer"] as const).map((use) => total(wieldedBonuses(list, use, light)).total);
    expect(uses([saber("kasha")])).toEqual([2, 0, 0, 0, 0, 0]);
    expect(uses([saber("jenraux"), saber("solari", { carry: "floating" }), saber("mantle", { carry: "stowed" })])).toEqual([0, 0, 2, 2, 0, 0]);
    expect(uses([saber("jenraux"), saber("jenraux")])[2]).toBe(2);
    expect([uses([saber("ankarres")]), uses([saber("ankarres")], false)]).toEqual([[0, 5, 0, 0, 0, 5], [0, 0, 0, 0, 0, 0]]);
    for (const key of ["defense.will", "skill.treatInjury"]) expect(isSelector(key)).toBe(true);
  });

  it("two Force bonuses on one check do not add", () => {
    const check = total([{ label: "Training", value: 5, type: null }, { label: "A power", value: 1, type: "force" }]);
    expect(withBonuses({ ...check, standsIn: "useTheForce" }, wieldedBonuses([saber("jenraux")], "block", true))).toMatchObject({ total: 7, standsIn: "useTheForce" });
  });

  it("Compressed takes 2 off the target's Block", () => {
    expect([blockPenalty(saber("compressed")), blockPenalty(saber("ilum"))]).toEqual([{ label: "Compressed crystal", value: -2 }, null]);
  });
});

describe("modifications", () => {
  /** The rows of a feat's own table, so a number here is the one its text prints. */
  const printed = (feat: string) => [...pack(`feats/${feat}`).system.description.matchAll(/<tr>\s*<td>([^<]+)<\/td>\s*(?:<td><\/td>\s*)?<td>([^<]+)<\/td>/g)].map((m) => [m[1]!, m[2]!] as const);
  const rows = new Map([...printed("tech-specialist"), ...printed("superior-tech")]);

  it("carry the numbers the feats print", () => {
    const all = [...Object.values(WEAPON_MODIFICATIONS), ...Object.values(ARMOR_MODIFICATIONS)];
    expect(all).toHaveLength(14);
    for (const entry of all) {
      const { label } = entry, text = rows.get(label);
      expect([label, typeof text]).toEqual([label, "string"]);
      const value = Object.values(entry as Record<string, unknown>).find((v) => typeof v === "number") as number | undefined;
      // Mobile Armor is printed in squares, and Superior Range has no number here.
      const want = label === "Mobile Armor" ? "1 square" : label === "Superior Range" ? "50%" : String(value);
      expect([label, text!.includes(want)]).toEqual([label, true]);
    }
  });

  it("a weapon's accuracy is an equipment bonus and its damage is untyped", () => {
    expect(modificationTerms("superiorAccuracy", "attack")).toEqual([{ label: "Superior Accuracy", value: 2, type: "equipment" }]);
    expect(modificationTerms("superiorDamage", "damage")).toEqual([{ label: "Superior Damage", value: 5, type: null }]);
    expect([modificationTerms("superiorDamage", "attack"), modificationTerms("", "attack"), modificationTerms(undefined, "damage")]).toEqual([[], [], []]);
  });

  const armor = (name: string, modification: string, more: Partial<ArmorFields> = {}) => ({ ...(pack(`armor/${name}`).system as unknown as ArmorFields), modification, ...more });
  const lines = (a: ArmorFields) => armorFacts(a, null).map((f) => `${f.label}: ${f.text}`);

  it("an armor's changes what it gives: Mesh from +5 to +7 with Superior Agile Armor", () => {
    expect(lines(armor("mesh-armor", "superiorAgile"))).toEqual(["Reflex Defense: +7 in place of Dexterity", "Penalties: None", "Modification: Superior Agile Armor: +2 to the Dexterity bonus it gives"]);
    expect(lines(armor("assault-armor", "agile"))[0]).toBe("Reflex Defense: Strength +1 in place of Dexterity");
    expect(armorModifiers(armor("mesh-armor", "superiorHelmet"))).toEqual([["skill.perception", { label: "Superior Helmet Package", value: 5, type: "equipment" }]]);
  });

  it("Mobile Armor is for armor that slows", () => {
    expect(armorModifiers(armor("battle-armor", "mobile"))).toEqual([["speed", { label: "Mobile Armor", value: 5, type: null }]]);
    expect([armorModification(armor("mesh-armor", "mobile")), lines(armor("mesh-armor", "mobile")).at(-1)]).toEqual([null, "Modification: Does not count: medium and heavy armor only"]);
    expect(modificationGroups(ARMOR_MODIFICATIONS, "agile", (key) => (key === "mobile" ? "no" : "")).flatMap((g) => g.options).filter((o) => o.disabled || o.selected).map((o) => o.value)).toEqual(["agile", "mobile"]);
  });

  it("Reinforced Armor's Damage Reduction does not add to armor that has as much, and Lightsabers ignore it", () => {
    const dr = (a: ArmorFields) => armorReductions("It", a).map((r) => [r.dr, r.bypass]);
    expect(dr(armor("mesh-armor", "reinforced"))).toEqual([[2, "lightsabers"]]);
    expect(dr(armor("battle-armor", "reinforced"))).toEqual([[2, "lightsabers"]]);
    expect(dr(armor("mesh-armor", "reinforced", { material: "beskar", beskarReduction: 2 }))).toEqual([[2, ""]]);
  });
});
