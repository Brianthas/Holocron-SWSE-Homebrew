import { describe, expect, it } from "vitest";
import { attackOutcome, damageFor, isCritical, knocksOut, marginText, takeDamage, type DamageRoll, type DamageTarget } from "../src/rules/damage.ts";

// Mockup 2's sample cards: Battle Armor DR 2/Lightsabers (episode-vii armor table).
const trooper: DamageTarget = { organic: true, reductions: [{ name: "Battle Armor", dr: 2, bypass: "lightsabers" }] };
const droid: DamageTarget = { organic: false, reductions: [] };
const unknown: DamageTarget = { organic: null, reductions: [] };
const saber: DamageRoll = { total: 23, type: "Energy", group: "lightsabers", groupLabel: "Lightsabers", halfOnMiss: false };
const grenade: DamageRoll = { total: 21, type: "Stun", group: "simple", groupLabel: "Simple Weapons", halfOnMiss: true };

describe("several kinds of Damage Reduction (core rulebook, page 158)", () => {
  const armor = { name: "Battle Armor", dr: 2, bypass: "lightsabers" }, own = { name: "Elite Trooper", dr: 5, bypass: "lightsabers" }, ion = { name: "Plating", dr: 9, bypass: "ion" };
  const shot = (group: string): DamageRoll => ({ total: 20, type: "Energy", group, groupLabel: group === "ion" ? "Ion Weapons" : "Lightsabers", halfOnMiss: false });
  it("do not add: the highest counts, in whichever order they come", () => {
    for (const reductions of [[armor, own], [own, armor]]) expect(damageFor({ organic: true, reductions }, "hit", shot("rifles"))).toEqual({ n: 15, chips: [{ text: "Elite Trooper DR 5 (20 to 15)" }] });
  });
  it("the highest the weapon does not ignore counts", () => {
    expect(damageFor({ organic: true, reductions: [armor, ion] }, "hit", shot("ion")).n).toBe(18);
    expect(damageFor({ organic: true, reductions: [armor, ion] }, "hit", shot("rifles")).n).toBe(11);
  });
  it("all ignored: each is named and nothing comes off", () => {
    expect(damageFor({ organic: true, reductions: [armor, own] }, "hit", shot("lightsabers"))).toEqual({ n: 20, chips: [{ text: "Elite Trooper DR 5: bypassed by lightsabers" }, { text: "Battle Armor DR 2: bypassed by lightsabers" }] });
  });
  it("one of 0, a class's at level 1, is not there", () => expect(damageFor({ organic: true, reductions: [{ ...own, dr: 0 }] }, "hit", shot("rifles"))).toEqual({ n: 20, chips: [] }));
});

describe("attack outcome (rulings.md, Combat)", () => {
  it("meeting the defense hits, one below misses", () => {
    expect(attackOutcome(10, 16, 16)).toBe("hit");
    expect(attackOutcome(10, 15, 16)).toBe("miss");
  });
  it("a natural 20 is a critical and a natural 1 a miss, whatever the total or the defense", () => {
    expect(attackOutcome(20, 5, 30)).toBe("crit");
    expect(attackOutcome(20, 5, null)).toBe("crit");
    expect(attackOutcome(1, 40, 10)).toBe("miss");
  });
  it("a widened range is a critical only on a hit, from its lowest roll up", () => {
    expect(attackOutcome(19, 20, 16, { from: 19 })).toBe("crit");
    expect(attackOutcome(18, 20, 16, { from: 19 })).toBe("hit");
    expect(attackOutcome(19, 15, 16, { from: 19 })).toBe("miss");
  });
  it("beating the defense by the margin, or hitting a Dying target, is a critical", () => {
    expect(attackOutcome(10, 21, 16, { margin: 5 })).toBe("crit");
    expect(attackOutcome(10, 20, 16, { margin: 5 })).toBe("hit");
    expect(attackOutcome(10, 16, 16, { dying: true })).toBe("crit");
    expect(attackOutcome(10, 15, 16, { dying: true })).toBe("miss");
  });
  it("no hit on a creature caught in an area attack aimed at another is a critical, a natural 20's included", () => {
    expect(attackOutcome(20, 5, 30, { caught: true })).toBe("hit");
    expect(attackOutcome(12, 16, 16, { caught: true, dying: true })).toBe("hit");
    expect(attackOutcome(12, 15, 16, { caught: true, dying: true })).toBe("miss");
    expect(attackOutcome(12, 16, 16, { caught: false, dying: true })).toBe("crit");
  });
  it("rolls critical damage for any target it is one against, and in the range with nothing to compare it to", () => {
    expect(isCritical(12, 20, ["hit", "crit"])).toBe(true);
    expect(isCritical(12, 20, ["hit"])).toBe(false);
    expect(isCritical(19, 19, [])).toBe(true);
    expect(isCritical(19, 19, ["nodefense"])).toBe(true);
    expect(isCritical(19, 19, ["miss"])).toBe(false);
    expect(isCritical(18, 19, [])).toBe(false);
  });
  it("no Reflex Defense gives no verdict", () => {
    expect(attackOutcome(12, 30, null)).toBe("nodefense");
  });
  it("the GM line gives the margin, or the die that decided it", () => {
    expect(marginText(16, 24, 14)).toBe("vs Reflex 16, by 8");
    expect(marginText(25, 24, 14)).toBe("vs Reflex 25, missed by 1");
    expect(marginText(25, 24, 20)).toBe("vs Reflex 25, natural 20");
    expect(marginText(null, 24, 14)).toBe("no Reflex Defense set");
  });
});

describe("damage per target (mockup 2; rulings.md, Combat)", () => {
  it("lightsabers bypass Battle Armor's DR; other groups lose 2", () => {
    expect(damageFor(trooper, "hit", saber)).toEqual({ n: 23, chips: [{ text: "Battle Armor DR 2: bypassed by lightsabers" }] });
    expect(damageFor(trooper, "hit", { ...saber, group: "pistols", groupLabel: "Pistols" }).n).toBe(21);
  });
  it("a miss deals nothing, or half before DR for a half-on-a-miss weapon (21 to 10, then 8)", () => {
    expect(damageFor(trooper, "miss", saber)).toEqual({ n: 0, chips: [{ text: "Miss: no damage" }] });
    expect(damageFor(trooper, "miss", grenade)).toEqual({ n: 8, chips: [{ text: "Miss: half (21 to 10)" }, { text: "Battle Armor DR 2 (10 to 8)" }] });
  });
  it("Evasion takes away a weapon's half on a miss and halves an area attack's hit, and takes nothing from another hit or from a half that is no weapon's", () => {
    const nimble = { ...trooper, evasion: true }, carbine = { ...grenade, evadable: true };
    expect(damageFor(nimble, "miss", carbine)).toEqual({ n: 0, chips: [{ text: "Evasion: no damage" }] });
    expect(damageFor(trooper, "miss", carbine).n).toBe(8);
    expect(damageFor(nimble, "hit", carbine).n).toBe(19);
    expect(damageFor(nimble, "miss", grenade).n).toBe(8);
    const frag = { ...carbine, area: true };
    expect(damageFor(nimble, "hit", frag)).toEqual({ n: 8, chips: [{ text: "Evasion: half (21 to 10)" }, { text: "Battle Armor DR 2 (10 to 8)" }] });
    expect(["crit", "selected", "nodefense", "half"].map((o) => damageFor(nimble, o as "crit", frag).n)).toEqual([8, 8, 8, 8]);
    expect(damageFor(nimble, "miss", { ...grenade, area: true }).n).toBe(0);
    expect(damageFor(trooper, "hit", frag).n).toBe(19);
    expect(damageFor(nimble, "miss", { ...carbine, halfOnMiss: false }).chips[0]?.text).toMatch(/no damage/);
  });
  it("on critical damage, a target only hit takes the damage before the multiplier, and a half is of that", () => {
    const crit = { ...saber, total: 46, before: 23 };
    expect(damageFor(unknown, "crit", crit)).toEqual({ n: 46, chips: [] });
    expect(damageFor(unknown, "hit", crit)).toEqual({ n: 23, chips: [{ text: "No critical (46 to 23)" }] });
    expect(damageFor(unknown, "miss", { ...crit, halfOnMiss: true }).n).toBe(11);
    expect(damageFor(unknown, "half", crit).n).toBe(23);
  });
  it("DR applies to Stun; a droid is immune to Stun and an organic to Ion", () => {
    expect(damageFor(trooper, "hit", grenade).n).toBe(19);
    expect(damageFor(droid, "hit", grenade)).toEqual({ n: 0, chips: [{ text: "Droid: immune to Stun", immune: true }] });
    expect(damageFor(trooper, "hit", { ...saber, type: "Ion" }).n).toBe(0);
    expect(damageFor(droid, "hit", { ...saber, type: "Ion" }).n).toBe(23);
  });
  it("a target with no statblock takes the full roll: no immunity or DR it cannot know", () => {
    expect(damageFor(unknown, "nodefense", grenade)).toEqual({ n: 21, chips: [] });
    expect(damageFor(unknown, "hit", { ...saber, type: "Ion" }).n).toBe(23);
  });
  it("a half chosen by hand rounds down, then DR", () => {
    expect(damageFor(trooper, "half", { ...saber, group: "pistols", groupLabel: "Pistols" })).toEqual({
      n: 9, chips: [{ text: "Half (23 to 11)" }, { text: "Battle Armor DR 2 (11 to 9)" }],
    });
  });
  it("a deflected attack deals nothing, before any immunity or DR", () => {
    expect(damageFor(trooper, "deflected", { ...saber, group: "pistols", groupLabel: "Pistols" })).toEqual({ n: 0, chips: [{ text: "Dueling Stance: negated" }] });
  });
  it("a willing creature moved by Move Object takes nothing", () => {
    expect(damageFor(unknown, "willing", grenade)).toEqual({ n: 0, chips: [{ text: "Willing: no damage" }] });
  });
  it("DR never takes damage below 0", () => {
    expect(damageFor(trooper, "hit", { ...saber, total: 1, group: "pistols" }).n).toBe(0);
  });
});

describe("taking damage", () => {
  it("temporary hit points go first, and hit points may go below 0", () => {
    expect(takeDamage(12, 5, 8)).toEqual({ hp: 9, temp: 0, fromTemp: 5, fromHp: 3, out: false });
    expect(takeDamage(12, 5, 3)).toEqual({ hp: 12, temp: 2, fromTemp: 3, fromHp: 0, out: false });
    expect(takeDamage(2, 0, 10)).toEqual({ hp: -8, temp: 0, fromTemp: 0, fromHp: 10, out: false });
  });
  it("Stun and Ion stop at 0 hit points and knock out there; other damage does not", () => {
    expect(["Stun", "Ion", "Energy", "Physical", "Force"].map(knocksOut)).toEqual([true, true, false, false, false]);
    expect(takeDamage(5, 2, 20, true)).toEqual({ hp: 0, temp: 0, fromTemp: 2, fromHp: 5, out: true });
    expect(takeDamage(5, 0, 5, true)).toEqual({ hp: 0, temp: 0, fromTemp: 0, fromHp: 5, out: true });
    expect(takeDamage(5, 0, 4, true)).toEqual({ hp: 1, temp: 0, fromTemp: 0, fromHp: 4, out: false });
  });
  it("Stun knocks out one Staggered at 0, not while temporary hit points take it all, and does nothing below 0", () => {
    expect(takeDamage(0, 0, 3, true)).toEqual({ hp: 0, temp: 0, fromTemp: 0, fromHp: 0, out: true });
    expect(takeDamage(0, 5, 5, true)).toEqual({ hp: 0, temp: 0, fromTemp: 5, fromHp: 0, out: false });
    expect(takeDamage(-3, 0, 8, true)).toEqual({ hp: -3, temp: 0, fromTemp: 0, fromHp: 0, out: false });
  });
});
