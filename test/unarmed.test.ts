import { describe, expect, it } from "vitest";
import { snapshotTables, weaponTable } from "../tools/convert/lib/rules-tables.ts";
import { UNARMED_DIE, UNARMED_TYPE, unarmedDie, unarmedWeapon } from "../src/rules/unarmed.ts";

// The house species table: SIZE ... UNARMED DMG, read from the episode-vii snapshot.
const speciesTable = () => {
  const table = snapshotTables().find((t) => t[0]?.includes("UNARMED DMG"));
  if (!table) throw new Error("episode-vii: no table with UNARMED DMG");
  const col = table[0]?.indexOf("UNARMED DMG") ?? -1;
  return table.slice(1).map((row) => ({ size: (row[0] ?? "").toLowerCase(), die: row[col] ?? "" }));
};

describe("unarmed damage", () => {
  it("takes its die from the house species table, and covers every size the table gives", () => {
    const rows = speciesTable();
    expect(rows.map((r) => r.size).sort()).toEqual(Object.keys(UNARMED_DIE).sort());
    for (const { size, die } of rows) expect(`d${unarmedDie(size as never)}`).toBe(die);
  });

  it("steps one size larger for Teräs Käsi: Small to Medium's die, Medium to Large's, Large to d10", () => {
    expect(unarmedDie("small", true)).toBe(UNARMED_DIE.medium);
    expect(unarmedDie("medium", true)).toBe(UNARMED_DIE.large);
    expect(unarmedDie("large", true)).toBe(10);
    expect(unarmedDie("huge")).toBeNull();
  });

  it("adds one die for gloves, which set the type; Physical without", () => {
    expect(unarmedWeapon(6, null)).toEqual({ category: "melee", group: "simple", damage: "1d6", damageTypes: [UNARMED_TYPE], damageType: UNARMED_TYPE, unarmed: true });
    expect(unarmedWeapon(6, { type: "Energy" })).toMatchObject({ damage: "2d6", damageTypes: ["Energy", UNARMED_TYPE], damageType: "Energy" });
  });

  it("every pair of gloves switches: on, a die and their type; off, no die and Physical; each type listed once", () => {
    expect(unarmedWeapon(4, { type: "Stun" })).toMatchObject({ damage: "2d4", damageTypes: ["Stun", UNARMED_TYPE], damageType: "Stun" });
    expect(unarmedWeapon(4, { type: "Stun", off: true })).toMatchObject({ damage: "1d4", damageTypes: ["Stun", UNARMED_TYPE], damageType: UNARMED_TYPE });
    expect(unarmedWeapon(4, { type: "Energy", off: true })).toMatchObject({ damage: "1d4", damageTypes: ["Energy", UNARMED_TYPE], damageType: UNARMED_TYPE });
    expect(unarmedWeapon(4, { type: "Physical" })).toMatchObject({ damage: "2d4", damageTypes: [UNARMED_TYPE], damageType: UNARMED_TYPE });
    expect(unarmedWeapon(4, { type: "Physical", off: true })).toMatchObject({ damage: "1d4", damageTypes: [UNARMED_TYPE], damageType: UNARMED_TYPE });
  });

  it("the house weapon table's three gloves each give one die of one type", () => {
    const gloves = weaponTable().filter((r) => /Gloves$/.test(r.name)).map((r) => [r.name, r.damage]);
    expect(gloves).toEqual([
      ["Combat Gloves", "+1 Die Unarmed Physical"], ["Power Gloves", "+1 Die Unarmed Energy"], ["Shock Gloves", "+1 Die Unarmed Stun"],
    ]);
  });
});
