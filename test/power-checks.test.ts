import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { POWER_CHECKS } from "../src/config/power-checks.ts";
import { POWER_DAMAGE } from "../src/config/power-damage.ts";
import { total, untyped, versus } from "../src/rules/modifiers.ts";

interface Power { name: string; system: { description: string } }
const powers = readdirSync("packs/_source/force-powers").map((f) => JSON.parse(readFileSync(`packs/_source/force-powers/${f}`, "utf8")) as Power);
const plain = (p: Power) => p.system.description.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
const WORDS = { reflex: "Reflex", fortitude: "Fortitude", will: "Will" } as const;

/** The Defenses a text compares its check to: "equal or exceed the target's Will Defense", "to the Fortitude Defense of the target". */
const compared = (text: string) => [...new Set([...text.matchAll(/(?:compare the result(?: of the Use the Force check)?|equals? or exceeds?)(?: to)? (?:the |your )?(?:target's |the )*(Reflex|Fortitude|Will) Defense/gi)].map((m) => m[1]))];

describe("powers judged against a Defense, against the converted packs", () => {
  it("each entry's text compares the check to the Defense the table gives it, with a size modifier only where it says so", () => {
    for (const [name, check] of Object.entries(POWER_CHECKS)) {
      const text = plain(powers.find((p) => p.name === name)!);
      expect(compared(text), name).toEqual([WORDS[check.defense]]);
      expect(/size modifier/i.test(text), name).toBe(check.sizeBonus === true);
    }
  });
  it("every power that makes the comparison is in this table or the damage one, except Pushing Slash, whose push follows its attack", () => {
    const missing = powers.filter((p) => compared(plain(p)).length && !POWER_CHECKS[p.name] && !POWER_DAMAGE[p.name]).map((p) => p.name);
    expect(missing).toEqual(["Pushing Slash"]);
    expect(Object.keys(POWER_CHECKS).filter((n) => POWER_DAMAGE[n])).toEqual([]);
  });
  it("Technometry and Mind Trick are the two that deny a target its Dexterity bonus against the caster's next attack", () => {
    const deny = powers.filter((p) => /next attack.*Dexterity bonus|Dexterity bonus.*next attack/i.test(plain(p))).map((p) => p.name);
    expect(Object.entries(POWER_CHECKS).filter(([, c]) => c.denies).map(([n]) => n).sort()).toEqual(deny.sort());
    expect(deny).toEqual(["Mind Trick", "Technometry"]);
  });
});

describe("a breakdown against one creature", () => {
  const sight = { label: "Prescience +2", value: 2, type: "insight", condition: "against Far", against: ["Actor.far"] };
  it("counts a bonus that names the creature, and only against that one", () => {
    const b = total([untyped("Base", 10), sight]);
    expect([b.total, versus(b, "Actor.far").total, versus(b, "Actor.near").total]).toEqual([10, 12, 10]);
  });
  it("stacks it by type with the rest: the higher insight bonus applies, never both", () => {
    const lower = total([untyped("Base", 10), { label: "Hunch", value: 1, type: "insight" }, sight]);
    const higher = total([untyped("Base", 10), { label: "Vision", value: 5, type: "insight" }, sight]);
    expect([lower.total, versus(lower, "Actor.far").total]).toEqual([11, 12]);
    expect([higher.total, versus(higher, "Actor.far").total]).toEqual([15, 15]);
  });
  it("leaves other conditional bonuses out", () => {
    const b = total([untyped("Base", 10), { label: "Defensive Acuity", value: 2, type: "circumstance", condition: "while fighting defensively" }]);
    expect(versus(b, "Actor.far").total).toBe(10);
  });
});
