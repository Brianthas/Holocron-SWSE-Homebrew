import { describe, expect, it } from "vitest";
import { cleanDescription, rewriteParagraphs, textNotIn } from "../tools/convert/lib/html.ts";
import { plainName, treeName } from "../tools/convert/packs/talents.ts";
import { idFor, slugify } from "../tools/convert/lib/ids.ts";
import { checkKeys, Report, type SourceDoc } from "../tools/convert/lib/pack.ts";
import { SAYS_REPEATABLE, withoutRemoved, type ChangeOut, type Prerequisite } from "../tools/convert/lib/changes.ts";
import { FEAT_KEYS } from "../tools/convert/packs/feats.ts";
import { techniquePower } from "../tools/convert/packs/force-features.ts";
import { parseBand } from "../tools/convert/packs/force-powers.ts";
import { traitText } from "../tools/convert/packs/species.ts";
import { bonusFeat, conditionalFocus, traitChanges } from "../tools/convert/packs/traits.ts";
import { applyErrata, ERRATA } from "../tools/convert/errata.ts";

// Extended Move Object's description exactly as the fork stores it.
const EXTENDED_MOVE_OBJECT = '<p><i>Reference Book:&nbsp;<a href="https://swse.fandom.com/wiki/Star_Wars_Saga_Edition_Jedi_Academy_Training_Manual" title="Star Wars Saga Edition Jedi Academy Training Manual">Star Wars Saga Edition Jedi Academy Training Manual</a></i> </p><p><i>See also:&nbsp;<a href="https://swse.fandom.com/wiki/Force_Techniques" title="Force Techniques">Force Techniques</a></i> </p><p>The base range of your <i><a href="https://swse.fandom.com/wiki/Move_Object" title="Move Object">Move Object</a></i> Force Power increases to 18 squares (instead of 12 squares). </p>';

describe("converter ids", () => {
  it("are 16 characters from Foundry's alphabet and the same on every run", () => {
    expect(idFor("force-techniques:extended-move-object")).toMatch(/^[A-Za-z0-9]{16}$/);
    expect(idFor("force-techniques:extended-move-object")).toBe(idFor("force-techniques:extended-move-object"));
    expect(idFor("talents:beastwarden:charm-beast")).not.toBe(idFor("talents:shaper:charm-beast"));
  });
  it("slugs names", () => {
    expect(slugify("Force Power Mastery")).toBe("force-power-mastery");
    expect(slugify("Hold-out Blaster (Stun)")).toBe("hold-out-blaster-stun");
  });
});

describe("converter descriptions", () => {
  it("drop the wiki's book and see-also lines, keep link text, and keep the book name", () => {
    const cleaned = cleanDescription(EXTENDED_MOVE_OBJECT);
    expect(cleaned.html).toBe("<p>The base range of your <i>Move Object</i> Force Power increases to 18 squares (instead of 12 squares). </p>");
    expect(cleaned.sourceBook).toBe("Star Wars Saga Edition Jedi Academy Training Manual");
    expect(cleaned.links).toEqual(["Move Object"]);
  });
  it("drop the book and see-also lines without italics too", () => {
    const cleaned = cleanDescription("<p>Rule.</p><p>Reference Book: Star Wars Saga Edition Knights of the Old Republic Campaign Guide</p><p>See also: Force Powers</p><p>Text.</p>");
    expect(cleaned.html).toBe("<p>Rule.</p><p>Text.</p>");
    expect(cleaned.sourceBook).toBe("Star Wars Saga Edition Knights of the Old Republic Campaign Guide");
  });
  it("drop a see-also line outside a paragraph, as the Visions talent stores it", () => {
    const raw = '<i><sup>See also: <a href="https://swse.fandom.com/wiki/On_the_Force,_Visions,_and_Discretion" title="On the Force, Visions, and Discretion">On the Force, Visions, and Discretion</a></sup></i><br><br>Whenever you use the <i>Farseeing</i> power.';
    expect(cleanDescription(raw).html).toBe("Whenever you use the <i>Farseeing</i> power.");
    expect(cleanDescription('<h4>Block</h4><i>See also: <a href="x">Saber Lock</a></i><br><br>As a Reaction.').html).toBe("<h4>Block</h4>As a Reaction.");
  });
  it("turn en dashes into hyphens and em dashes into spaced hyphens", () => {
    expect(cleanDescription(`<p>Table 3${String.fromCharCode(0x2013)}8, and then${String.fromCharCode(0x2014)}later.</p>`).html)
      .toBe("<p>Table 3-8, and then - later.</p>");
  });
  it("drop the wiki wrapper and styling hooks but keep tables and headings", () => {
    const cleaned = cleanDescription('<div class="mw-parser-output">\n<p>Text</p><table class="wikitable"><tr><td>15</td></tr></table><h2><span class="mw-headline" id="Line">Line</span></h2></div>');
    expect(cleaned.html).toBe("<p>Text</p><table><tr><td>15</td></tr></table><h2>Line</h2>");
  });
  it("drop the fork's label on house content, as a paragraph or inline", () => {
    expect(cleanDescription("<p><i>Homebrew Weapon (tovec.wikidot.com/episode-vii)</i></p><p>Half damage on a miss.</p>").html)
      .toBe("<p>Half damage on a miss.</p>");
    expect(cleanDescription("<p><b>Prerequisite:</b> None. <i>Homebrew (tovec.wikidot.com/episode-vii):</i> anyone can take Force Boon.</p>").html)
      .toBe("<p><b>Prerequisite:</b> None. Anyone can take Force Boon.</p>");
  });
  it("drop a fan section up to the next heading of its level, and keep what follows", () => {
    const page = "<p>Official text.</p><h2>Homebrew Long Haft Strike Data</h2><table><tr><td>This Homebrew Content has not been reviewed in a meaningful manner.</td></tr></table><p>Fan rule.</p><h3>Fan detail</h3><p>More fan.</p><h2>Species Traits</h2><p>Official traits.</p>";
    const cleaned = cleanDescription(page);
    expect(cleaned.html).toBe("<p>Official text.</p><h2>Species Traits</h2><p>Official traits.</p>");
    expect(cleaned.removedSections).toEqual(["Homebrew Long Haft Strike Data"]);
  });
  it("drop a fan section carrying the tested notice, whose wording a link splits", () => {
    const page = '<p>Official.</p><h2>Homebrew Zeltron Species Feats</h2><p>This Homebrew Content has been Tested per the <a href="x">Untested</a> guidelines.</p><p>Fan feats.</p>';
    expect(cleanDescription(page).html).toBe("<p>Official.</p>");
  });
  it("drop a table section headed Homebrew Content, and keep the sections around it", () => {
    // The heading's "Homebrew Content" is a link, as on the Sith Artifacts page.
    const table = '<table><tbody><tr><th>Web Enhancements</th></tr><tr><td>Official</td></tr><tr><th>General <a href="x">Homebrew Content</a></th></tr><tr><td>Fan one</td></tr><tr><td>Fan two</td></tr></tbody></table>';
    const cleaned = cleanDescription(table);
    expect(cleaned.html).toBe("<table><tbody><tr><th>Web Enhancements</th></tr><tr><td>Official</td></tr></tbody></table>");
    expect(cleaned.removedSections).toEqual(["General Homebrew Content"]);
  });
  it("keep a Homebrew heading without the review notice, and report it", () => {
    const cleaned = cleanDescription("<h2>Homebrew Notes</h2><p>Kept.</p>");
    expect(cleaned.html).toBe("<h2>Homebrew Notes</h2><p>Kept.</p>");
    expect(cleaned.unclearSections).toEqual(["Homebrew Notes"]);
  });
  it("drop the notice pointing at a fan page of the same name", () => {
    expect(cleanDescription('<table style="x"><tbody><tr><td><i>This article details the feat. You may be looking for the Homebrew Content Feat of the same name.</i></td></tr></tbody></table><p>Official.</p>').html)
      .toBe("<p>Official.</p>");
  });
});

describe("converter key check", () => {
  const doc = (system: Record<string, unknown>, extra: Partial<SourceDoc> = {}): SourceDoc =>
    ({ _id: "x", name: "Probe", type: "forceTechnique", system, effects: [], folder: null, flags: {}, ...extra });
  const spec = { mapped: ["description"], constant: { cost: "0" } };
  const problems = (d: SourceDoc) => {
    const report = new Report();
    checkKeys("force-techniques", d, spec, report);
    return report.problems.map((p) => p.message);
  };
  it("passes mapped keys, matching constants and empty keys", () => {
    expect(problems(doc({ description: "<p>x</p>", cost: "0", choices: [], payload: "", isSupplied: false }))).toEqual([]);
  });
  it("fails an unmapped key that carries something", () => {
    expect(problems(doc({ description: "", payload: "Rifles" }))).toEqual(['unmapped system.payload: "Rifles"']);
  });
  it("fails a constant with another value, and unmapped effects and flags", () => {
    expect(problems(doc({ cost: "5" }, { effects: [{}], flags: { swse: { x: 1 } } }))).toEqual([
      'cost is "5", expected "0"', "1 embedded effects not mapped", 'unmapped flags: {"swse":{"x":1}}',
    ]);
  });
});

describe("Force power bands", () => {
  it("parse the fork's DC:text checks", () => {
    expect(parseBand("15:The target heals Hit Points equal to 2 x its Character Level."))
      .toEqual({ dc: 15, text: "The target heals Hit Points equal to 2 x its Character Level." });
    expect(parseBand("25:Line one:\nline two")).toEqual({ dc: 25, text: "Line one:\nline two" });
  });
  it("refuse anything else", () => {
    expect(parseBand("DC 15: text")).toBeNull();
    expect(parseBand(true)).toBeNull();
  });
});

describe("feat change keys", () => {
  const run = (key: string, value: unknown) => {
    const ctx = { name: "Probe", changes: [] as ChangeOut[], repeatable: false, maxTimes: 0, dropped: [] as string[], failed: [] as string[],
      drop(reason: string) { this.dropped.push(reason); }, fail(message: string) { this.failed.push(message); } };
    FEAT_KEYS[key]?.(value, ctx);
    return ctx;
  };
  it("map a flat defense bonus, and the fork's ability-swap formula to a swap", () => {
    expect(run("willDefenseBonus", "1").changes).toEqual([{ key: "defense.will", type: "bonus", value: 1, phase: "derived", bonusType: "", condition: "" }]);
    const swap = run("willDefenseBonus", "MAX(@WISMOD, @CHAMOD) - @WISMOD");
    expect(swap.changes).toEqual([{ key: "swap.defense.will", type: "grant", value: "cha", phase: "derived", bonusType: "", condition: "" }]);
  });
  it("fail a value the mapping does not expect", () => {
    expect(run("willDefenseBonus", "1d4").failed).toHaveLength(1);
    expect(run("hitPointFlatBonus", 10).failed).toHaveLength(1);
    expect(run("takeMultipleTimes", "false").failed).toHaveLength(1);
  });
  it("read a text that lets it be taken again as repeatable, and not one about its use", () => {
    const says = ["You can take this Talent multiple times; each time", "You may select this Talent multiple times.", "You can take this Talent up to two times", "This Talent may be selected multiple times.", "You can take this Feat more than once, each time"];
    const use = ["regardless of how many times you choose the Move Object Force Power", "No character can benefit from this Talent more than once per round.", "You are well trained in attacking multiple times in a round.", "You may change it each time you take another talent in the tree."];
    expect([says.map((t) => SAYS_REPEATABLE.test(t)), use.map((t) => SAYS_REPEATABLE.test(t))]).toEqual([says.map(() => true), use.map(() => false)]);
  });

  it("read takeMultipleTimes as repeatable", () => {
    expect(run("takeMultipleTimes", "true").repeatable).toBe(true);
  });
});

describe("a prerequisite that names a removed item", () => {
  const removed = new Map([["Channel Anger", "why"]]);
  const need = (requirement: string): Prerequisite => ({ text: `${requirement} talent`, requirement, type: "TALENT" });
  const both = (...children: Prerequisite[]): Prerequisite => ({ text: children.map((c) => c.text).join(", and "), type: "AND", children });
  it("goes with it, or keeps its other part", () => {
    expect(withoutRemoved(need("Channel Anger"), removed)).toBeNull();
    expect(withoutRemoved(both(need("Channel Aggression"), need("Channel Anger")), removed)).toEqual(need("Channel Aggression"));
  });
  it("stays as it is when it names none", () => {
    const p = both(need("Channel Aggression"), need("Indomitable"));
    expect(withoutRemoved(p, removed)).toBe(p);
    expect(withoutRemoved(null, removed)).toBeNull();
  });
  it("fails with two others left, whose text would still name it", () => {
    expect(() => withoutRemoved(both(need("A"), need("B"), need("Channel Anger")), removed)).toThrow("by hand");
  });
});

describe("talent names and short descriptions", () => {
  it("strip only the talent's own tree suffix", () => {
    expect(plainName("Charm Beast (Beastwarden Talent Tree)", "Beastwarden Talent Tree")).toBe("Charm Beast");
    expect(plainName("Weapon Specialization (Lightsabers)", "Lightsaber Combat Talent Tree")).toBe("Weapon Specialization (Lightsabers)");
    expect(treeName("Lightsaber Combat Talent Tree")).toBe("Lightsaber Combat");
  });
  it("find text a short copy carries that the original lacks, not reflowed text", () => {
    const original = "<p>You move a target up to 6 squares.</p><table><tr><td>15</td><td>Medium size</td></tr></table>";
    expect(textNotIn("You move a target up to 6 squares. 15 Medium size", original)).toEqual([]);
    expect(textNotIn("Damage dealt is always capped to the size of the object. You move a target up to 6 squares.", original))
      .toEqual(["damage dealt is always capped to the size of the object"]);
  });
  it("drop the bare house label and a book line after a line break", () => {
    expect(cleanDescription("<p><i>Homebrew Class</i></p><p>The Smuggler combines two classes.</p><p><br> <i>Reference Book: Star Wars Saga Edition Core Rulebook</i> </p>").html)
      .toBe("<p>The Smuggler combines two classes.</p>");
  });
  it("drop the bold house label and capitalise what follows", () => {
    expect(cleanDescription("<p><b>Homebrew:</b> murderous Arts I and II are one talent.</p>").html).toBe("<p>Murderous Arts I and II are one talent.</p>");
  });
});

describe("house text rewrites", () => {
  it("replace or remove each paragraph by its opening, and report one that is missing", () => {
    const html = "<p>Intro.</p><p><b>Effect:</b> Old effect.</p><p><b>Special:</b> Old special.</p>";
    expect(rewriteParagraphs(html, [["<p><b>Effect:</b> Old", "<p><b>Effect:</b> New.</p>"], ["<p><b>Special:</b>", ""]]))
      .toEqual({ html: "<p>Intro.</p><p><b>Effect:</b> New.</p>", missing: [] });
    expect(rewriteParagraphs(html, [["<p><b>Effect:</b> Different", "x"]]).missing).toEqual(["<p><b>Effect:</b> Different"]);
  });
});

describe("technique powers", () => {
  const powers = ["Move Object", "Vital Transfer", "Mind Trick", "Force Slam"];
  it("take the first link that names a power", () => {
    expect(techniquePower("Cure Disease", ["Use the Force", "Vital Transfer"], powers)).toBe("Vital Transfer");
  });
  it("take the longest power in the name, before any link", () => {
    expect(techniquePower("Improved Move Object", [], ["Move", ...powers])).toBe("Move Object");
    expect(techniquePower("Improved Levitate", ["Force Thrust", "Levitate"], ["Force Thrust", "Levitate"])).toBe("Levitate");
  });
  it("are blank for a technique that improves no power", () => {
    expect(techniquePower("Improved Telepathy", ["Use the Force"], powers)).toBe("");
  });
});

describe("converter errata", () => {
  const doc = (name: string, description: string) => ({ _id: "x", _key: "!items!x", name, type: "forcePower", img: "", system: { description }, effects: [], folder: null, sort: 0, flags: { holocron: {} } });
  const run = (description: string) => {
    const report = new Report();
    const packs = new Map([["force-powers", [doc("Force Grip", description)]]]);
    const grip = ERRATA.filter((e) => e.name === "Force Grip" && !e.field);
    applyErrata(packs, report, grip);
    return { text: packs.get("force-powers")?.[0]?.system.description, problems: report.problems.map((p) => p.message) };
  };
  it("applies an erratum whose phrase appears once", () => {
    expect(run("<b>Targets:</b> One target within 12 squares and within Line of Sight. More.").text).toBe("<b>Targets:</b> One target within 6 squares and within Line of Sight. More.");
  });
  it("fails when the phrase is gone or appears twice, and changes nothing", () => {
    expect(run("<b>Targets:</b> One target within 6 squares.").problems).toEqual([expect.stringMatching(/matches 0 times, expected 1$/)]);
    const twice = "One target within 12 squares and within Line of Sight. One target within 12 squares and within Line of Sight.";
    expect(run(twice)).toEqual({ text: twice, problems: [expect.stringMatching(/matches 2 times, expected 1$/)] });
  });
});

describe("species trait text", () => {
  it("takes the number in the trait's name", () => {
    expect(traitText("Swim Speed (4)", "A being has a swim speed of #payload#.")).toBe("<p>A being has a swim speed of 4.</p>");
    expect(traitText("Fly Speed (6)", "A being has a fly speed of #payload#.")).toBe("<p>A being has a fly speed of 6.</p>");
  });
  it("is kept when there is nothing to fill", () => {
    expect(traitText("Natural Armor (+1)", "<p>Tough hide.</p>")).toBe("<p>Tough hide.</p>");
    expect(traitText("Iron Will", "")).toBe("");
  });
});

describe("converter species traits", () => {
  // Trait sentences as the converted species carry them.
  const species: SourceDoc = { _id: "speciesProbe0001", name: "Probe", type: "species", system: {}, effects: [], folder: null, flags: {} };
  const trait = (changes: { key: string; value: unknown }[]): SourceDoc => ({ ...species, type: "trait", system: { changes } });
  const run = (name: string, text: string, changes: { key: string; value: unknown }[] = []) => {
    const report = new Report();
    const out = traitChanges(name, trait(changes), `<p>${text}</p>`, species, report);
    return { out: out.map((c) => `${c.key} ${c.value} ${c.bonusType}|${c.condition}`), problems: report.problems.map((p) => p.message) };
  };
  it("reads a standing Species bonus, checked against the fork's value", () => {
    expect(run("Iron Will", "Beings gain a +2 Species bonus to their Will Defense.", [{ key: "willDefenseBonus", value: 2 }]))
      .toEqual({ out: ["defense.will 2 species|"], problems: [] });
  });
  it("keeps a condition on the change, and fails when the fork's value disagrees with the text", () => {
    expect(run("Toxic Resistance", "Beings receive a +5 Species bonus to their Fortitude Defense against Poisons and Toxic Atmospheres.", [{ key: "fortitudeDefenseBonus", value: 5 }, { key: "fortitudeDefenseBonus", value: 5 }]).out)
      .toEqual(["defense.fortitude 5 species|against Poisons and Toxic Atmospheres"]);
    expect(run("Toxic Resistance", "Beings receive a +5 Species bonus to their Fortitude Defense against Poisons and Toxic Atmospheres.", [{ key: "fortitudeDefenseBonus", value: 2 }]).problems)
      .toEqual(['trait "Toxic Resistance": text gives Defenses "fortitude 5", the fork\'s changes "fortitude 2"']);
  });
  it("reads penalties, all Defenses, the Damage Threshold, Natural Armor and chained clauses", () => {
    expect(run("Cold-Blooded", "A being takes a -5 penalty to their Fortitude Defense to resist Extreme Cold.").out).toEqual(["defense.fortitude -5 |to resist Extreme Cold"]);
    expect(run("Superior Defenses", "Beings gain a +1 Species bonus to all their Defenses.").out).toEqual(["defense.reflex 1 species|", "defense.fortitude 1 species|", "defense.will 1 species|"]);
    expect(run("Tough", "Beings gain a +5 Species bonus to their Damage Threshold and a +2 Species bonus to their Fortitude Defense.").out).toEqual(["dt 5 species|", "defense.fortitude 2 species|"]);
    expect(run("Carapace", "Beings gain a +1 Natural Armor bonus to their Reflex Defense and a +1 Natural Armor bonus to their Fortitude Defense. A Natural Armor bonus stacks with an Armor bonus.").out)
      .toEqual(["defense.reflex 1 natural|", "defense.fortitude 1 natural|"]);
    expect(run("Repulsive Appearance", "Beings may reroll Persuasion checks to Intimidate, and may keep the better result. They also gain a +5 bonus to their Will Defense when others attempt to use the Persuasion skill against them.").out)
      .toEqual(["defense.will 5 |when others attempt to use the Persuasion skill against them"]);
  });
  it("gives a conditional Skill Focus its text and its grant, by the skill's house name", () => {
    expect(conditionalFocus("Conditional Bonus Feat (Skill Focus (Climb))")).toEqual({ skill: "athletics", feat: "Skill Focus (Athletics)", text: "<p>A being with Athletics as a trained skill gains Skill Focus (Athletics) as a bonus feat.</p>" });
    expect(conditionalFocus("Conditional Bonus Feat (Skill Focus (Knowledge (Life Sciences)))")?.skill).toBe("knowledgeSciences");
    expect(conditionalFocus("Conditional Bonus Feat (Running Attack)")).toBeNull();
    expect(run("Conditional Bonus Feat (Skill Focus (Gather Information))", "").out).toEqual(["skill.focus gatherInformation |"]);
    expect(run("Conditional Bonus Feat (Running Attack)", "")).toEqual({ out: [], problems: [] });
    expect(run("Conditional Bonus Feat (Unknown)", "").problems).toEqual(['trait "Conditional Bonus Feat (Unknown)": a conditional feat with no text']);
  });
  it("reads a bonus feat with no condition as the feat to add or the skill to train", () => {
    expect(bonusFeat("Bonus Feat (Toughness)")).toEqual({ feat: { name: "Toughness", choice: "" }, text: "<p>A being gains Toughness as a bonus feat.</p>" });
    expect(bonusFeat("Bonus Feat (Weapon Proficiency (Advanced Melee))")?.feat).toEqual({ name: "Weapon Proficiency", choice: "advancedMelee" });
    expect(bonusFeat("Bonus Feat (Armor Proficiency (Light))")?.feat).toEqual({ name: "Armor Proficiency", choice: "" });
    expect(bonusFeat("Bonus Feat (Skill Training (Knowledge (Technology)))")).toMatchObject({ skill: "knowledgeTechnology" });
    expect(bonusFeat("Bonus Feat (Skill Training (Knowledge (Technology)))")?.feat).toBeUndefined();
    expect(bonusFeat("Bonus Feat")).toBeNull();
    expect(bonusFeat("Conditional Bonus Feat (Running Attack)")).toBeNull();
    expect(run("Bonus Feat (Skill Training (Knowledge (Technology)))", "").out).toEqual(["skill.trained knowledgeTechnology |"]);
    expect(run("Bonus Feat (Weapon Proficiency (Bows))", "").problems).toEqual(['trait "Bonus Feat (Weapon Proficiency (Bows))": a bonus feat that names no known skill or weapon group']);
  });
  it("leaves an activated bonus alone", () => {
    expect(run("Limited Precognition", "Once per encounter, as a Reaction, a being can grant themself or any Vehicle the being Pilots a +2 Species bonus to Reflex Defense against any single attack.").out).toEqual([]);
  });
  it("takes Natural Armor's amount from the linked name, and Primitive's language penalty from the house rules", () => {
    expect(run("Natural Armor (+2)", "A being gains a Natural Armor bonus to their Reflex Defense. A Natural Armor bonus stacks with an Armor bonus.", [{ key: "naturalArmorReflexDefenseBonus", value: "#payload#" }]).out)
      .toEqual(["defense.reflex 2 natural|"]);
    expect(run("Primitive", "Primitive does not limit starting weapon proficiencies. For understanding and speaking languages, a Primitive character counts their Intelligence as 4 lower.").out)
      .toEqual(["languages.int -4 |"]);
  });
  it("gives Ancient Knowledge its smaller penalty for an unfamiliar weapon", () => {
    expect(run("Ancient Knowledge", "Beings reduce the penalty for not being proficient in a weapon from -5 to -2.").out).toEqual(["flag ancientKnowledge |"]);
  });
  it("fails on a fork change it has no mapping for", () => {
    expect(run("Odd", "Text.", [{ key: "mysteryBonus", value: 1 }]).problems).toEqual(['trait "Odd": unmapped change mysteryBonus: 1']);
  });
});
