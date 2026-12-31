import { describe, expect, it } from "vitest";
import { describeChange } from "../src/effects/describe.ts";

describe("change descriptions", () => {
  it("name the amount, the bonus type, the target and the condition", () => {
    expect(describeChange({ key: "defense.reflex", type: "bonus", value: 1 })).toBe("+1 Reflex Defense");
    expect(describeChange({ key: "defense.will", type: "bonus", value: 2, bonusType: "species", condition: "against Mind-Affecting effects" }))
      .toBe("+2 species bonus to Will Defense against Mind-Affecting effects");
    expect(describeChange({ key: "attack.group.lightsabers", type: "bonus", value: 1 })).toBe("+1 attack with Lightsabers");
    expect(describeChange({ key: "damage.melee", type: "bonus", value: -2 })).toBe("-2 melee damage");
    expect(describeChange({ key: "attack.opportunity.ranged", type: "bonus", value: 2 })).toBe("+2 ranged attack on Attacks of Opportunity");
    expect(describeChange({ key: "attack.opportunity.group.rifles", type: "bonus", value: 2 })).toBe("+2 attack with Rifles on Attacks of Opportunity");
    expect(describeChange({ key: "damage.opportunity.all", type: "dice", value: 1 })).toBe("+1 die of damage on Attacks of Opportunity");
    expect(describeChange({ key: "skill.stealth", type: "bonus", value: 5 })).toBe("+5 Stealth");
    expect(describeChange({ key: "ability.str", type: "bonus", value: 2 })).toBe("+2 STR");
    expect(describeChange({ key: "hp.max", type: "bonus", value: "@level" })).toBe("+1 HP per level");
    expect(describeChange({ key: "hp.max", type: "bonus", value: "5 + @level" })).toBe("+(5 + @level) HP");
  });
  it("put the packs' formulas and conditional dice in words", () => {
    expect(describeChange({ key: "damage.melee", type: "bonus", value: "max(1, @scores.cha.mod)" })).toBe("+CHA (at least 1) melee damage");
    expect(describeChange({ key: "damage.melee", type: "bonus", value: "floor(@level / 2)", condition: "on a Charge" })).toBe("+half level melee damage on a Charge");
    expect(describeChange({ key: "attack.ranged", type: "bonus", value: "@scores.str.value >= 13 ? -2 : -5", condition: "when you use it" })).toBe("-2 (-5 with STR under 13) ranged attack when you use it");
    expect(describeChange({ key: "damage.ranged", type: "dice", value: 1, condition: "when you use it" })).toBe("+1 die of ranged damage when you use it");
    expect(describeChange({ key: "damage.group.lightsabers", type: "dice", value: "1d6" })).toBe("+1d6 damage with Lightsabers");
  });
  it("name the class whose level counts, and Damage Reduction", () => {
    expect(describeChange({ key: "damage.ranged", type: "bonus", value: "floor(@levelIn.gunslinger / 2)" })).toBe("+half Gunslinger level ranged damage");
    expect(describeChange({ key: "damage.all", type: "bonus", value: "@levelIn.bountyHunter", condition: "against your Hunter's Target" })).toBe("+Bounty Hunter level damage against your Hunter's Target");
    expect(describeChange({ key: "damage.ranged", type: "bonus", value: "floor((@levelIn.agent + @levelIn.operative) / 2)" })).toBe("+half Agent and Operative levels ranged damage");
    expect(describeChange({ key: "dr", type: "bonus", value: "floor(@levelIn.eliteTrooper / 2)" })).toBe("+half Elite Trooper level Damage Reduction");
  });
  it("name a critical's range and multiplier", () => {
    expect(describeChange({ key: "critical.range.group.rifles", type: "bonus", value: 1 })).toBe("+1 critical range with Rifles");
    expect(describeChange({ key: "critical.multiplier.group.{choice}", type: "bonus", value: 1 })).toBe("+1 critical multiplier with the chosen group");
  });
  it("describe dice, grants and unknown keys", () => {
    expect(describeChange({ key: "damage.unarmed", type: "dice", value: 1 })).toBe("+1 die of unarmed damage");
    expect(describeChange({ key: "damage.all", type: "dice", value: 2 })).toBe("+2 dice of damage");
    expect(describeChange({ key: "flag", type: "grant", value: "extendedCapacity" })).toBe("Light and Kit slots doubled");
    expect(describeChange({ key: "flag", type: "grant", value: "ancientKnowledge" })).toBe("-2 instead of -5 with weapons you are not proficient with");
    expect(describeChange({ key: "skill.trained", type: "grant", value: "perception" })).toBe("Trained in Perception");
    expect(describeChange({ key: "skill.focus", type: "grant", value: "perception" })).toBe("Skill Focus in Perception while trained in it");
    expect(describeChange({ key: "mystery", type: "bonus", value: 3 })).toBe("mystery +3");
  });
  it("name what an unchosen choice feat will apply to", () => {
    expect(describeChange({ key: "attack.group.{choice}", type: "bonus", value: 1 })).toBe("+1 attack with the chosen group");
    expect(describeChange({ key: "skill.{choice}", type: "bonus", value: 5, bonusType: "competence" })).toBe("+5 competence bonus to the chosen skill");
  });
});
