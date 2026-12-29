import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONDITIONS } from "../src/config/conditions.ts";
import { attackOn, attackPenalties, cannotReact, cannotWind, conditionsOf, dexterityDenied, stopped } from "../src/rules/conditions.ts";

const of = (...ids: string[]) => conditionsOf(ids);
const term = (m: { label: string; value: number } | null) => m && [m.label, m.value];

describe("conditions", () => {
  it("Unconscious brings Helpless and Prone, Dying brings Helpless", () => {
    expect([...of("unconscious")].sort()).toEqual(["helpless", "prone", "unconscious"]);
    expect([...of("dying")].sort()).toEqual(["dying", "helpless"]);
    expect([...of("prone", "grabbed")].sort()).toEqual(["grabbed", "prone"]);
  });

  it("an attack on a Prone target: melee +5, ranged -5; Helpless: melee +5 only, and the two do not add up (core p. 159, 161)", () => {
    expect([term(attackOn(of("prone"), "melee")), term(attackOn(of("prone"), "ranged"))]).toEqual([["Prone", 5], ["Prone", -5]]);
    expect([term(attackOn(of("helpless"), "melee")), attackOn(of("helpless"), "ranged")]).toEqual([["Helpless", 5], null]);
    expect([attackOn(of("unconscious"), "melee")?.value, attackOn(of("unconscious"), "ranged")?.value]).toEqual([5, -5]);
    expect([attackOn(of("flatFooted", "pinned", "grabbed"), "melee"), attackOn(of(), "ranged")]).toEqual([null, null]);
  });

  it("the attacker: Prone -5 on melee, Grabbed -2 on what takes both hands (core p. 153, 161)", () => {
    const sum = (ids: string[], category: string, hands: number) => attackPenalties(of(...ids), category, hands).reduce((n, m) => n + m.value, 0);
    expect([sum(["prone"], "melee", 1), sum(["prone"], "melee", 2), sum(["prone"], "ranged", 2)]).toEqual([-5, -5, 0]);
    expect([sum(["grabbed"], "melee", 1), sum(["grabbed"], "ranged", 1), sum(["grabbed"], "melee", 2), sum(["grabbed"], "ranged", 2)]).toEqual([0, 0, -2, -2]);
    expect(sum(["prone", "grabbed"], "melee", 2)).toBe(-7);
  });

  it("Uncanny Dodge I keeps the Dexterity bonus while flat-footed, not while Pinned or Immobilized", () => {
    expect(["flatFooted", "pinned", "immobilized", "grabbed", "prone"].map((id) => [dexterityDenied(of(id), false), dexterityDenied(of(id), true)]))
      .toEqual([["Flat-footed", null], ["Pinned", "Pinned"], ["Immobilized", "Immobilized"], [null, null], [null, null]]);
  });

  it("who cannot move, and who cannot react", () => {
    const ids = [...CONDITIONS.map((c) => c.id), "dying", "dead", "staggered"];
    expect(ids.filter((id) => stopped(of(id)))).toEqual(["grabbed", "helpless", "immobilized", "pinned", "unconscious", "dying", "dead"]);
    expect(ids.filter((id) => cannotReact(of(id)))).toEqual(["defensiveStance", "helpless", "pinned", "unconscious", "dying", "dead"]);
  });

  it("Second Wind: \"You must be conscious and not helpless\" (episode-vii, Healing)", () => {
    expect([...CONDITIONS.map((c) => c.id), "dying", "dead", "staggered"].filter((id) => cannotWind(of(id)))).toEqual(["helpless", "unconscious", "dying", "dead"]);
  });

  it("each picture of our own is in the build's files", () => {
    const own = CONDITIONS.filter((c) => c.img.startsWith("systems/holocron/"));
    expect(own.map((c) => existsSync(c.img.replace("systems/holocron/", "static/")))).toEqual([true]);
  });
});
