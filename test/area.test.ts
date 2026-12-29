import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { areaChoice, areaRows, hitsSquare, reachesArea, settledRows, type AreaWeapon } from "../src/rules/area.ts";
import { attackOutcome, damageFor, isCritical } from "../src/rules/damage.ts";
import type { RollRow } from "../src/rules/roll-rows.ts";

const weapon = (file: string) => (JSON.parse(readFileSync(new URL(`../packs/_source/weapons/${file}.json`, import.meta.url), "utf8")) as { system: AreaWeapon }).system;
const shown = (rows: readonly RollRow[]) => rows.map((r) => `${r.label} ${r.value}${r.on ? " on" : ""}`);
const turn = (rows: readonly RollRow[], ...ids: string[]) => rows.map((r) => (ids.includes(r.id) ? { ...r, on: true } : r));

describe("what a weapon's area offers (episode-vii, Weapons)", () => {
  it("each weapon of the house tables has what its own line says", () => {
    expect(shown(areaRows(weapon("grenade"), 1))).toEqual(["Burst -5", "At a square -5"]);
    expect(shown(areaRows(weapon("repeating-cannon"), 1))).toEqual(["Burst -5", "At a square -5"]);
    expect(shown(areaRows(weapon("flamethrower"), 1))).toEqual(["At a square -5"]);
    expect(shown(areaRows(weapon("assault-cannon"), 3))).toEqual(["Half damage on a miss -5"]);
    expect(areaRows(weapon("blaster-carbine"), 3)).toEqual([]);
    expect(areaRows(weapon("vibroknife"), 3)).toEqual([]);
  });
  it("the bursts reach 2 squares and 1", () => {
    expect([weapon("grenade").burst, weapon("repeating-cannon").burst]).toEqual([2, 1]);
  });
  it("a burst starts on with a second creature targeted, not with one or none", () => {
    expect([0, 1, 2].map((n) => areaChoice(areaRows(weapon("grenade"), n)).burst)).toEqual([false, false, true]);
  });
  it("at a square there is one -5: the burst has no row of its own", () => {
    const rows = settledRows(turn(areaRows(weapon("grenade"), 2), "square"));
    expect(shown(rows)).toEqual(["At a square -5 on"]);
    expect(areaChoice(rows)).toEqual({ burst: false, square: true, half: false });
  });
  it("a Repeating Cannon reaches an area only with its burst or at a square; a Grenade and a Flamethrower always", () => {
    const none = { burst: false, square: false, half: false };
    expect([none, { ...none, burst: true }, { ...none, square: true }, { ...none, half: true }].map((c) => reachesArea(weapon("repeating-cannon"), c))).toEqual([false, true, true, false]);
    expect([weapon("grenade"), weapon("flamethrower"), weapon("assault-cannon")].map((w) => reachesArea(w, none))).toEqual([true, true, false]);
  });
});

describe("an attack at a square (episode-vii, Weapons; the errata to page 155)", () => {
  it("hits at DC 10 or on a natural 20, and misses at 9 or on a natural 1", () => {
    expect([[8, 10], [8, 9], [20, 5], [1, 30]].map(([n, t]) => hitsSquare(n!, t!))).toEqual([true, false, true, false]);
  });
  it("under DC 10 reaches nobody, whatever their Reflex Defense", () => {
    expect(attackOutcome(8, 9, 5, { square: 9 })).toBe("wide");
    expect(attackOutcome(1, 30, 5, { square: 30 })).toBe("wide");
  });
  it("at 10 or more each Reflex Defense is compared", () => {
    expect([10, 11].map((reflex) => attackOutcome(8, 10, reflex, { square: 10 }))).toEqual(["hit", "miss"]);
    expect(attackOutcome(8, 10, null, { square: 10 })).toBe("nodefense");
  });
  it("a bonus against one creature counts for its Reflex Defense and not for the square", () => {
    expect(attackOutcome(8, 14, 12, { square: 9 })).toBe("wide");
    expect(attackOutcome(8, 15, 15, { square: 10 })).toBe("hit");
  });
  it("a natural 20 hits everyone and is no critical, on a Dying creature or with no defense set too", () => {
    expect([40, null].map((reflex) => attackOutcome(20, 15, reflex, { square: 15 }))).toEqual(["hit", "hit"]);
    expect(attackOutcome(12, 30, 10, { square: 30, dying: true, margin: 5 })).toBe("hit");
    expect(isCritical(20, 20, ["hit"], true)).toBe(false);
    expect(isCritical(20, 20, [], true)).toBe(false);
    expect(isCritical(20, 20, [])).toBe(true);
  });
  it("a missed square deals nothing, though the weapon deals half on a miss", () => {
    const roll = { total: 21, type: "Energy", group: "simple", groupLabel: "Simple Weapons", halfOnMiss: true }, target = { organic: true, armor: null };
    expect(damageFor(target, "wide", roll)).toEqual({ n: 0, chips: [{ text: "Missed the square: no damage" }] });
    expect(damageFor(target, "miss", roll).n).toBe(10);
  });
});
