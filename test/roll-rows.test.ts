import { describe, expect, it } from "vitest";
import { weaponAttack, weaponDamage, withDice } from "../src/rules/attacks.ts";
import { total, untyped, type Modifier } from "../src/rules/modifiers.ts";
import { typedDamage } from "../src/rules/npc.ts";
import { beaten, damageOf, damageRows, rowEntry, rowsOf, rowTotal } from "../src/rules/roll-rows.ts";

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
