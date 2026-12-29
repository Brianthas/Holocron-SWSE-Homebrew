import { describe, expect, it } from "vitest";
import { weaponAttack, weaponDamage, withDice } from "../src/rules/attacks.ts";
import { total, untyped, type Modifier } from "../src/rules/modifiers.ts";
import { typedDamage } from "../src/rules/npc.ts";
import { beaten, damageOf, damageRows, labelledDice, largerRows, linkOf, rowEntry, rowsOf, rowTotal } from "../src/rules/roll-rows.ts";

const typed = (label: string, value: number, type: string): Modifier => ({ label, value, type });
const off = <R extends { label: string }>(rows: R[], label: string): R[] => rows.map((r) => (r.label === label ? { ...r, on: false } : r));
const on = <R extends { label: string }>(rows: R[], label: string): R[] => rows.map((r) => (r.label === label ? { ...r, on: true } : r));

describe("the rows of an attack", () => {
  const attack = weaponAttack({ bab: 4, ability: { label: "Wisdom", mod: 3 }, bonuses: [
    typed("Battle Meditation", 2, "insight"), typed("Force Perception", 1, "insight"), { ...typed("Against droids", 5, "untyped"), type: null, condition: "against droids" },
  ] });
  const rows = rowsOf(attack);

  it("add up to the breakdown they came from", () => {
    expect(rowTotal(rows).total).toBe(attack.total);
    expect(attack.total).toBe(4 + 3 + 2);
  });

  it("show the lower of two bonuses of one type as adding nothing", () => {
    expect([...beaten(rows)].map((id) => rows.find((r) => r.id === id)?.label)).toEqual(["Force Perception"]);
  });

  it("let the lower one count once the higher is off", () => {
    const now = off(rows, "Battle Meditation");
    expect(rowTotal(now).total).toBe(4 + 3 + 1);
    expect(beaten(now).size).toBe(0);
  });

  it("start a conditional bonus off, and add it when it is switched on", () => {
    expect(rows.find((r) => r.label === "Against droids")?.on).toBe(false);
    expect(rowTotal(on(rows, "Against droids")).total).toBe(9 + 5);
  });

  it("leave out zeros, and give two terms with one label an id each", () => {
    const b = total([untyped("Base attack bonus", 0), untyped("Aim", 1), untyped("Aim", 2)]);
    expect(rowsOf(b).map((r) => r.id)).toEqual(["Aim#1", "Aim#2"]);
  });

  it("keep a bonus that names a creature for that target's own total", () => {
    const named: Modifier = { ...untyped("Marked", 3), against: ["Actor.a"], condition: "against one" } as unknown as Modifier;
    const b = total([untyped("Base attack bonus", 4), named]);
    expect(rowsOf(b).map((r) => r.label)).toEqual(["Base attack bonus"]);
    const again = rowTotal(rowsOf(b), b.situational.filter((m) => m.against));
    expect(again.total).toBe(4);
    expect(again.situational.map((m) => m.label)).toEqual(["Marked"]);
  });
});

describe("dice in a roll's formula", () => {
  it("carry what gives them, with no bracket that would end the label", () => {
    expect(labelledDice([{ label: "Lightsaber", dice: "2d8" }, { label: "Aim [x]", dice: "1d6" }])).toBe("2d8[Lightsaber] + 1d6[Aim (x)]");
    expect(labelledDice([{ label: "Typed", dice: "2d6 + 1d4" }])).toBe("(2d6 + 1d4)[Typed]");
  });
  it("one step larger on a Tae-Jitsu critical: the attack's own size only", () => {
    const damage = weaponDamage({ dice: "1d8", ability: { label: "Strength", mod: 2 }, heroicLevel: 1, extraDice: 1 });
    const rows = damageRows(damage, "Unarmed", [{ label: "Feat", value: 1 }], [{ label: "Convection", dice: "1d8" }]);
    expect(largerRows(rows).dice.map((d) => d.dice)).toEqual(["1d10", "1d10", "1d8"]);
  });
});

describe("the rows of damage", () => {
  const ability = { label: "Strength", mod: 2 };

  it("roll what the weapon rolls when nothing is switched", () => {
    for (const [dice, extraDice, mod] of [["2d8", 0, 2], ["2d8", 2, 2], ["1", 0, 2], ["1", 1, -1], ["1d6", 0, -3], ["2d8", 0, 0]] as const) {
      const damage = weaponDamage({ dice, ability: { label: "Strength", mod }, heroicLevel: 5, extraDice });
      expect(damageOf(damageRows(damage, "Weapon", extraDice ? [{ label: "Feat", value: extraDice }] : [])).formula, `${dice} +${extraDice} dice, ${mod}`).toBe(damage.formula.replace(/^1d1$/, "1"));
    }
  });

  it("name what gives each extra die, and take it off again", () => {
    const damage = weaponDamage({ dice: "2d8", ability, heroicLevel: 4, extraDice: 3 });
    const rows = damageRows(damage, "Lightsaber", [{ label: "Sneak Attack", value: 2 }, { label: "Power Strike", value: 1 }]);
    expect(rows.dice.map((d) => [d.label, d.dice])).toEqual([["Lightsaber", "2d8"], ["Sneak Attack", "2d8"], ["Power Strike", "1d8"]]);
    expect(damageOf(rows).formula).toBe("5d8 + 2 + 2");
    expect(damageOf({ ...rows, dice: off(rows.dice, "Sneak Attack") }).formula).toBe("3d8 + 2 + 2");
  });

  it("start conditional dice off and out of the weapon's own, and add them switched on", () => {
    const damage = weaponDamage({ dice: "3d8", ability, heroicLevel: 0, extraDice: 1 });
    const rows = damageRows(damage, "Lightsaber", [{ label: "Always", value: 1 }, { label: "Sneak Attack", value: 1, condition: "against the Flat-Footed" }]);
    expect(rows.dice.map((d) => [d.label, d.dice, d.on])).toEqual([["Lightsaber", "3d8", true], ["Always", "1d8", true], ["Sneak Attack", "1d8", false]]);
    expect(damageOf(rows).formula).toBe("4d8 + 2");
    expect(damageOf({ ...rows, dice: on(rows.dice, "Sneak Attack") }).formula).toBe("5d8 + 2");
  });

  it("put every copy of a talent on one row", () => {
    const sneak = { label: "Sneak Attack", value: 1, condition: "against the Flat-Footed" }, sentinel = { label: "Sentinel Strike", value: "1d6", condition: "against the Flat-Footed" };
    const rows = damageRows(weaponDamage({ dice: "2d6", ability, heroicLevel: 0 }), "Blaster", [sneak, sentinel, sneak, sentinel, sneak]);
    expect(rows.dice.map((d) => [d.label, d.dice, d.copies])).toEqual([["Blaster", "2d6", undefined], ["Sneak Attack", "3d6", 3], ["Sentinel Strike", "2d6", 2]]);
  });

  it("keep dice of their own size beside the weapon's", () => {
    const damage = weaponDamage({ dice: "3d8", ability, heroicLevel: 0, fixedDice: ["1d6"] });
    expect([damage.dice, damage.formula]).toEqual(["3d8 + 1d6", "3d8 + 1d6 + 2"]);
    const rows = damageRows(damage, "Lightsaber", [{ label: "Flame", value: "1d6" }, { label: "Weakness", value: "1d6", condition: "once known" }]);
    expect(rows.dice.map((d) => [d.label, d.dice, d.on])).toEqual([["Lightsaber", "3d8", true], ["Flame", "1d6", true], ["Weakness", "1d6", false]]);
    expect(damageOf(rows).formula).toBe(damage.formula);
  });

  it("take fewer dice off the weapon's own", () => {
    const damage = weaponDamage({ dice: "3d8", ability, heroicLevel: 0, extraDice: 1 });
    expect(damageOf(damageRows(damage, "Lightsaber", [{ label: "More", value: 2 }, { label: "Fewer", value: -1 }])).formula).toBe(damage.formula);
  });

  it("offer conditional dice beside damage typed over, of its first die or else the weapon's", () => {
    const now = weaponDamage({ dice: "1d8", ability, heroicLevel: 0 }), sneak = [{ label: "Sneak Attack", value: 1, condition: "against the Flat-Footed" }];
    for (const [text, formula] of [["3d6 + 7", "4d6 + 7"], ["5", "1d8 + 5"]] as const) {
      const rows = damageRows(typedDamage(now, now, text), "Bite", sneak);
      expect(damageOf({ ...rows, dice: on(rows.dice, "Sneak Attack") }).formula, text).toBe(formula);
    }
  });

  it("take a flat 1 as a die with one face", () => {
    const rows = damageRows(weaponDamage({ dice: "1", ability, heroicLevel: 0 }), "Bite", [{ label: "Sneak Attack", value: 2, condition: "against the Flat-Footed" }]);
    expect(damageOf(rows).formula).toBe("1 + 2");
    expect(damageOf({ ...rows, dice: on(rows.dice, "Sneak Attack") }).formula).toBe("2d1 + 1 + 2");
  });

  it("link the rows of one choice by name and condition, and no others", () => {
    const shot = { label: "Rapid Shot", condition: "when you use it" };
    expect(linkOf(shot)).toBe(linkOf({ ...shot }));
    expect(linkOf(shot)).not.toBe(linkOf({ ...shot, condition: "on a Charge" }));
    expect([linkOf({ label: "Rapid Shot", condition: null }), linkOf({ label: "Rapid Shot" })]).toEqual([null, null]);
  });

  it("never lose the weapon's own dice", () => {
    const rows = damageRows(weaponDamage({ dice: "2d8", ability, heroicLevel: 0 }), "Lightsaber");
    expect(damageOf({ ...rows, dice: off(rows.dice, "Lightsaber") }).formula).toBe("2d8 + 2");
  });

  it("put a power's dice on as the roll did before the popup", () => {
    const damage = weaponDamage({ dice: "2d8", ability, heroicLevel: 4 });
    const rows = damageRows(damage, "Lightsaber", [], [{ label: "Twin Strike", dice: "2d6" }, { label: "Battle Strike", dice: "1d8" }]);
    expect(damageOf(rows).formula).toBe(["2d6", "1d8"].reduce(withDice, damage.formula));
  });

  it("stack by type like the attack", () => {
    const damage = weaponDamage({ dice: "2d8", ability, heroicLevel: 0, bonuses: [typed("Rage", 2, "rage"), typed("Fury", 4, "rage")] });
    const rows = damageRows(damage, "Lightsaber");
    expect(damageOf(rows).flat.total).toBe(6);
    expect(damageOf({ ...rows, flat: off(rows.flat, "Fury") }).flat.total).toBe(4);
  });

  it("keep damage typed over on an NPC whole, and as typed", () => {
    const now = weaponDamage({ dice: "1d8", ability, heroicLevel: 4, extraDice: 1 });
    for (const [text, formula] of [["3d6 + 7", "3d6 + 7"], ["2d6 + 1d4 - 1", "2d6 + 1d4 - 1"], ["5", "5"]] as const) {
      const rows = damageRows(typedDamage(now, now, text), "Bite", [{ label: "Feat", value: 1 }]);
      expect(rows.dice.map((d) => d.label), text).toEqual(["Bite"]);
      expect(damageOf(rows).formula).toBe(formula);
    }
  });

  it("add a set of dice and a number of one's own", () => {
    const rows = damageRows(weaponDamage({ dice: "2d8", ability, heroicLevel: 0 }), "Lightsaber");
    rows.dice.push({ id: "a", label: "Other", dice: "1d6", on: true, added: true });
    rows.flat.push({ id: "b", label: "Other", value: -1, type: null, on: true, added: true });
    expect(damageOf(rows).formula).toBe("2d8 + 1d6 + 2 - 1");
  });
});

describe("a row of one's own", () => {
  it("takes a number either way, and dice for damage alone", () => {
    expect(rowEntry("2", false)).toEqual({ value: 2 });
    expect(rowEntry(" + 2 ", false)).toEqual({ value: 2 });
    expect(rowEntry("-1", true)).toEqual({ value: -1 });
    expect(rowEntry(`${String.fromCharCode(0x2212)}3`, true)).toEqual({ value: -3 });
    expect(rowEntry("+2D6", true)).toEqual({ dice: "2d6" });
    expect(rowEntry("2d6", false)).toBeNull();
  });

  it("refuses anything else, and nothing at all", () => {
    for (const text of ["", "0", "two", "1d6+2", "0d6", "1d0", "1.5", "2 Strength"]) expect(rowEntry(text, true), text).toBeNull();
  });
});
