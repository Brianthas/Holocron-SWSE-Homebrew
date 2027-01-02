import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AUTOMATED, doesNothing, idleMark, ignoreNote, systemNote } from "../src/config/automated.ts";
import { describeChange } from "../src/effects/describe.ts";
import { isChoiceSelector, isSelector, isSwap } from "../src/effects/selectors.ts";
import { CHANGE_KINDS, kindOf, NEW_CHANGE, readAmount, swapOptions, targetGroups, targetIsValue, type ChangeKind } from "../src/effects/targets.ts";
import { requirements, requirementState, unmet, withChoice, type PrereqCharacter, type PrereqNode } from "../src/rules/prerequisites.ts";

interface Doc { name: string; type: string; system: { description?: string; tree?: string; prerequisite: { nodes: PrereqNode | null } }; effects: { system: { changes: { key: string; type: string; value: unknown }[] } }[] }
const read = (pack: string): Doc[] => readdirSync(`packs/_source/${pack}`).map((f) => JSON.parse(readFileSync(`packs/_source/${pack}/${f}`, "utf8")) as Doc);
const packs = { feat: read("feats"), talent: read("talents"), forcePower: read("force-powers"), feature: [...read("force-techniques"), ...read("force-secrets"), ...read("force-regimens")] };
const nodes = (type: "feat" | "talent", name: string): PrereqNode => {
  const found = packs[type].find((d) => d.name === name)?.system.prerequisite.nodes;
  if (!found) throw new Error(`no prerequisite on ${name}`);
  return found;
};
const none: PrereqCharacter = {
  talents: [], feats: [], bab: 0, level: 1, species: "", size: "medium", droid: false, trained: new Set(), powers: new Set(), techniques: 0, secrets: 0,
  scores: { Strength: 10, Dexterity: 10, Constitution: 10, Intelligence: 10, Wisdom: 10, Charisma: 10 },
  unlockedTrees: new Set(), sith: false, weaponGroups: new Set(), traditionTrees: new Map(),
};
const talents = (...list: [string, string][]) => ({ ...none, talents: list.map(([name, tree]) => ({ name, tree })) });

describe("prerequisites that ask for two", () => {
  it("one Autonomy talent does not meet 'Any two Talents from the Autonomy Talent Tree'; two do", () => {
    const two = nodes("talent", "Swift Droid");
    expect(unmet(two, none)).toEqual(["Any two Talents from the Autonomy Talent Tree"]);
    expect(unmet(two, talents(["A", "Autonomy"])).length).toBe(1);
    expect(unmet(two, talents(["A", "Autonomy"], ["B", "Slicer"])).length).toBe(1);
    expect(unmet(two, talents(["A", "Autonomy"], ["B", "Autonomy"]))).toEqual([]);
  });
  it("Burst Transfer is one of the two for Scomp Link Slicer, and counts once", () => {
    const two = nodes("talent", "Scomp Link Slicer");
    expect(unmet(two, talents(["Burst Transfer", "Slicer"])).length).toBe(1);
    expect(unmet(two, talents(["Burst Transfer", "Slicer"], ["Gimmick", "Slicer"]))).toEqual([]);
  });
  it("SpyNet Agent is met by a Bothan, or by two Infiltration talents", () => {
    const agent = nodes("talent", "SpyNet Agent");
    expect([requirementState(agent, none), requirementState(agent, { ...none, species: "Bothan" }), requirementState(agent, { ...none, species: "Human" })]).toEqual(["unmet", "met", "unmet"]);
    expect(requirementState(agent, talents(["A", "Infiltration"], ["B", "Infiltration"]))).toBe("met");
  });
});

describe("a requirement's state", () => {
  const node = (type: string, requirement = "", text = requirement) => ({ type, requirement, text });
  it("is met, unmet, or unread for what no rule here reads", () => {
    expect(requirementState(node("BASE ATTACK BONUS", "5"), { ...none, bab: 5 })).toBe("met");
    expect(requirementState(node("BASE ATTACK BONUS", "5"), { ...none, bab: 4 })).toBe("unmet");
    for (const type of ["SPECIAL", "TRAIT", "EQUIPPED", "PROFICIENCY", "LANGUAGE", "DARK SIDE SCORE", "TEXT"]) expect(requirementState(node(type, "x"), none)).toBe("unread");
  });
  it("in a group: one unmet part settles an AND, one met part settles an OR", () => {
    const bab = node("BASE ATTACK BONUS", "5"), species = node("TRAIT", "Rage");
    const state = (type: string, children: PrereqNode[], c = none) => requirementState({ type, text: "", children }, c);
    expect([state("AND", [bab, species]), state("AND", [bab, species], { ...none, bab: 5 })]).toEqual(["unmet", "unread"]);
    expect([state("OR", [bab, species]), state("OR", [bab, species], { ...none, bab: 5 }), state("OR", [bab, bab])]).toEqual(["unread", "met", "unmet"]);
    // Two are wanted and one is met: the other, which cannot be read, decides.
    expect(requirementState({ type: "OR", text: "", count: 2, children: [bab, species] }, { ...none, bab: 5 })).toBe("unread");
  });
  it("every requirement type in the packs is either read by a rule or listed as unread", () => {
    const types = new Set<string>();
    const walk = (n: PrereqNode) => { if (n.children?.length) n.children.forEach(walk); else types.add(n.type); };
    for (const d of [...packs.feat, ...packs.talent]) if (d.system.prerequisite.nodes) walk(d.system.prerequisite.nodes);
    const unread = [...types].filter((type) => requirementState(node(type, type === "ATTRIBUTE" ? "Wisdom 13" : "1"), none) === "unread");
    expect(unread.sort()).toEqual(["DARK SIDE SCORE", "EQUIPPED", "LANGUAGE", "PROFICIENCY", "SPECIAL", "TRAIT"]);
  });
  it("lists an AND inside an AND line by line, and an OR as one line", () => {
    expect(requirements(nodes("talent", "Single Weapon Flourish II")).map((n) => n.type)).not.toContain("AND");
    expect(requirements(nodes("feat", "Dual Weapon Mastery III")).map((n) => n.text)).toEqual(["Dexterity 17", "Dual Weapon Mastery I feat", "Dual Weapon Mastery II feat", "Base Attack Bonus 11"]);
    expect(requirements(nodes("talent", "Supervising Droid")).map((n) => n.type)).toEqual(["TALENT", "OR"]);
    expect(requirements(null)).toEqual([]);
  });
  it("a choice is filled in, so Weapon Specialization for rifles wants Weapon Focus for rifles", () => {
    const pistols = { ...none, feats: [{ name: "Weapon Focus", choice: "pistols" }] };
    const open = nodes("feat", "Weapon Specialization");
    expect([requirementState(open, pistols), requirementState(withChoice(open, "Rifles"), pistols), requirementState(withChoice(open, "Pistols"), pistols)]).toEqual(["met", "unmet", "met"]);
    expect(requirements(withChoice(nodes("feat", "Critical Strike"), "Rifles")).map((n) => n.text).join()).toContain("Weapon Focus (Rifles)");
  });
});

describe("the bonus editor", () => {
  const kinds = Object.keys(CHANGE_KINDS) as ChangeKind[];
  const options = (kind: ChangeKind, choice: "group" | "skill" | null = null) => targetGroups(kind, choice).flatMap((g) => g.options);
  it("offers only keys the engine reads, each named in words", () => {
    for (const choice of [null, "group", "skill"] as const) {
      for (const kind of ["bonus", "dice"] as const) {
        const list = options(kind, choice);
        expect(list.filter((o) => !isSelector(o.value) && !isChoiceSelector(o.value))).toEqual([]);
        expect(list.filter((o) => o.label === o.value)).toEqual([]);
        expect(new Set(list.map((o) => o.value)).size).toBe(list.length);
      }
    }
    expect(options("rule").map((o) => o.value)).toEqual(["extendedCapacity", "ancientKnowledge", "ataru", "taeJitsu"]);
    expect(options("dice").every((o) => o.value.startsWith("damage."))).toBe(true);
  });
  it("offers the item's own choice only where it has one, and speed", () => {
    const tokens = (choice: "group" | "skill" | null) => options("bonus", choice).map((o) => o.value).filter((v) => v.includes("{choice}"));
    expect([tokens(null), tokens("skill")]).toEqual([[], ["skill.{choice}"]]);
    expect(tokens("group")).toContain("attack.group.{choice}");
    expect(options("bonus").map((o) => o.value)).toContain("speed");
  });
  it("starts each kind as a change of that kind, on something it offers", () => {
    for (const kind of kinds) {
      const change = NEW_CHANGE[kind];
      expect(kindOf(change)).toBe(kind);
      expect(options(kind).map((o) => o.value)).toContain(String(targetIsValue(kind) ? change.value : change.key));
      expect(describeChange(change)).not.toContain(change.key + " ");
    }
  });
  it("every change on a feat or talent in the packs is one it can show and offer", () => {
    for (const d of [...packs.feat, ...packs.talent]) for (const c of d.effects.flatMap((e) => e.system.changes)) {
      const kind = kindOf(c);
      expect(kind, d.name).not.toBeNull();
      const choice = c.key.includes("{choice}") ? (c.key.startsWith("skill") ? "skill" : "group") : null;
      expect(options(kind ?? "bonus", choice).map((o) => o.value), d.name).toContain(String(targetIsValue(kind ?? "bonus") ? c.value : c.key));
      if (kind === "swap") expect(swapOptions(c.key).map((o) => o.value), d.name).toContain(c.value);
    }
  });
  it("every formula in the packs is a whole number at every level and score, and reads in words", () => {
    const run = (s: string) => new Function("floor", "max", "min", `return ${s}`)(Math.floor, Math.max, Math.min) as unknown;
    const found = [...packs.feat, ...packs.talent].flatMap((d) => d.effects.flatMap((e) => e.system.changes.filter((c) => ["bonus", "dice"].includes(c.type) && String(c.value).includes("@")).map((c) => ({ name: d.name, change: c, value: String(c.value) }))));
    expect(found.length).toBeGreaterThan(5);
    for (const { name, change, value } of found) {
      for (let level = 1; level <= 20; level++) for (let score = 1; score <= 40; score++) {
        const text = value.replace(/@level(?:In\.\w+)?\b/g, String(level)).replace(/@scores\.\w+\.value/g, String(score)).replace(/@scores\.\w+\.mod/g, `(${Math.floor((score - 10) / 2)})`);
        expect(Number.isInteger(run(text)), `${name}: ${text}`).toBe(true);
      }
      expect(describeChange(change), name).not.toContain("@");
    }
    // "At 6th level the extra damage increases to +2 dice, and at 10th level to +3 dice", from +1 at 2nd.
    const stun = found.find((f) => f.name === "Unarmed Stun")?.value ?? "";
    expect([1, 2, 5, 6, 9, 10].map((n) => run(stun.replace("@levelIn.operative", String(n))))).toEqual([0, 1, 1, 2, 2, 3]);
  });
  it("offers for every swap only what may stand in, and not the ability it already uses", () => {
    for (const { value } of options("swap")) {
      expect(swapOptions(value).length, value).toBeGreaterThan(0);
      expect(swapOptions(value).filter((o) => !isSwap(value, o.value)), value).toEqual([]);
    }
    expect(swapOptions("swap.dt")).toEqual([{ value: "will", label: "Will Defense" }]);
    expect(swapOptions("swap.defense.will").map((o) => o.value)).toEqual(["str", "dex", "con", "int", "cha"]);
    expect(swapOptions("swap.skill.stealth").map((o) => o.value).filter((v) => ["dex", "stealth"].includes(v))).toEqual([]);
  });
  it("takes whole numbers, and formulas that give one at every level", () => {
    const evaluate = (s: string) => new Function("floor", `return ${s}`)(Math.floor) as unknown;
    const bonus = (text: string) => readAmount("bonus", text, evaluate);
    expect([bonus("2"), bonus("+2"), bonus(" -1 "), bonus("@level"), bonus("floor(@level / 2)"), bonus("5 + @level")]).toEqual([2, 2, -1, "@level", "floor(@level / 2)", "5 + @level"]);
    expect([bonus(""), bonus("0"), bonus("lots"), bonus("1.5"), bonus("@level / 2"), bonus("@levels"), bonus("@level +"), bonus("@cha")]).toEqual(Array(8).fill(null));
    expect(["2", "1d6", "2D8", "@level", "d6", "0", "1.5"].map((t) => readAmount("dice", t, evaluate))).toEqual([2, "1d6", "2d8", null, null, null, null]);
  });
});

describe("what the system does", () => {
  const types = ["feat", "talent", "forcePower", "feature"] as const;
  it("names only what the compendiums hold, under the right type", () => {
    for (const type of types) {
      const names = new Set(packs[type].map((d) => d.name));
      expect(Object.keys(AUTOMATED[type]).filter((n) => !names.has(n))).toEqual([]);
    }
  });
  it("says there is no Condition Track only of what is about it, every item of that name included, and of none that carries a bonus", () => {
    const about = /Condition Track|Recover Action|Damage Threshold/i, bases = /Resilience|Debilitating Shot|Adept Negotiator/;
    const said = types.flatMap((type) => packs[type].filter((d) => AUTOMATED[type][d.name]?.includes("Condition Track")));
    expect(said.length).toBeGreaterThan(60);
    expect(said.filter((d) => d.effects.length || !(about.test(d.system.description ?? "") || bases.test(d.system.description ?? ""))).map((d) => d.name)).toEqual([]);
  });
  it("every text that names the Condition Track, a Persistent Condition, a Class Skill or Autofire has a note, and no other text has one", () => {
    const TYPES = ["feats", "talents", "force-powers", "force-techniques", "force-secrets", "force-regimens", "droid-systems", "equipment", "armor", "weapons", "classes"];
    const texts = [
      ...TYPES.flatMap((p) => read(p) as unknown as { name: string; type: string; system: { description?: string } }[]).map((d) => ({ type: d.type, name: d.name, text: d.system.description ?? "" })),
      ...(read("species") as unknown as { system: { traits: { name: string; description: string }[] } }[]).flatMap((d) => d.system.traits.map((t) => ({ type: "trait", name: t.name, text: t.description }))),
    ];
    const about = texts.filter((t) => /Condition Track|Persistent Condition|Class Skill|Autofire/i.test(t.text));
    const notes = about.map((t) => ignoreNote(t.type, t.name, t.text));
    expect(notes.filter((n) => !n)).toEqual([]);
    expect(notes.filter((n) => n.startsWith("There is no")).length).toBeGreaterThan(55);
    expect(texts.filter((t) => !about.includes(t) && /^There (?:is|are) no/.test(ignoreNote(t.type, t.name, t.text)))).toEqual([]);
    expect([...new Set(about.filter((t) => t.type === "trait" && doesNothing("trait", t.name)).map((t) => t.name))].sort()).toEqual(Object.keys(AUTOMATED.trait).filter((n) => !["Biotech Proficiency", "Partial Invisibility"].includes(n)).sort());
    expect(about.filter((t) => t.type === "droidSystem" && doesNothing("droidSystem", t.name)).map((t) => t.name)).toEqual(Object.keys(AUTOMATED.droidSystem));
  });
  it("words each note once", () => {
    const track = "<p>moves -1 step along the Condition Track and gains a Persistent Condition.</p>";
    expect(systemNote("talent", "Bolster Ally", track)).toBe("There is no Condition Track: ignore that part.");
    expect(systemNote("feat", "Slammer", "<p>it has a Persistent Condition</p>")).toBe("There are no Persistent Conditions: ignore that part.");
    expect(systemNote("forcePower", "Morichro", track)).toBe("Does nothing: there is no Condition Track.");
    expect(systemNote("talent", "Regimen Mastery", "<p>Half.</p>")).toBe("Does nothing: there are no Force regimens.");
    expect(systemNote("feat", "Skill Training", "<p>One skill.</p>")).toBe("Adds one trained skill to mark, each time you take it.");
    expect(systemNote("feat", "Skill Training", track)).toBe("Adds one trained skill to mark, each time you take it. There is no Condition Track: ignore that part.");
    expect(ignoreNote("trait", "Bonus Trained Skill", "<p>from the character's list of Class Skills.</p>")).toBe("There are no Class Skills: any skill can be trained.");
    expect(ignoreNote("trait", "Bonus Class Skill (Stealth)", "<p>always a Class Skill</p>")).toBe("Does nothing: there are no Class Skills.");
    expect(packs.talent.find((d) => d.name === "Attune Armor")?.system.description).toMatch(/increasing the Dexterity bonus it gives by \+2 \(the Strength modifier, for Assault Armor\)\. Only you/);
    expect(systemNote("feat", "Toughness", "<p>Hit points.</p>")).toBe("");
  });
  it("marks what only makes a full attack a Standard Action, or only uses a Force Point's die", () => {
    const packs = [...read("feats"), ...read("talents")] as unknown as { name: string; type: string; system: { description: string } }[];
    const said = (note: string) => packs.filter((d) => systemNote(d.type, d.name, "") === note);
    const attacks = said("Does nothing: a full attack already takes only a Standard Action."), dice = said("Does nothing: a Force Point does not roll a die to add.");
    expect(attacks.map((d) => d.name).sort()).toEqual(["Accelerated Strike", "Blaster and Blade III", "Dual Weapon Flourish II", "Fast Attack Specialist", "Flanking Fire", "Single Weapon Flourish II", "Teräs Käsi Mastery"]);
    expect(dice.map((d) => d.name).sort()).toEqual(["Bowcaster Marksman", "Dark Side Manipulation", "Defensive Protection", "Force Direction", "Force Fighter", "Force Momentum", "Gungan Weapon Master", "Imperceptible Liar",
      "Master Tracker", "Nature Specialist", "Perfect Attunement", "Power of the Dark Side", "Reliable Boon", "Sharp Senses", "Skill Boon", "Strong in the Force", "Tactical Savvy", "Telekinetic Strike"]);
    const plain = (d: { system: { description: string } }) => d.system.description.replace(/<[^>]+>|&nbsp;/g, " ").replace(/\s+/g, " ");
    for (const d of attacks) expect(plain(d), d.name).toMatch(/full attack( action)? as a standard action/i);
    for (const d of dice) expect(plain(d), d.name).toMatch(/die type|d8s|bonus die|Force Point dice|maximum on the die|(results?|amount) .{0,45}(Force Point|added|roll)|Force Point('s)? (result|roll)|add(ed)? .{0,10}same amount/i);
    const part = said("A Force Point does not roll a die to add: ignore that part.");
    expect(part.map((d) => d.name).sort()).toEqual(["Apprentice Boon", "Infuse Weapon", "Instinctive Attack", "Risk Taker"]);
    expect(part.map((d) => idleMark(d.type, d.name))).toEqual(["", "", "", ""]);
  });
  it("marks what only acts on Autofire, and not what does something without it", () => {
    const packs = [...read("feats"), ...read("talents")] as unknown as { name: string; type: string; system: { description: string } }[];
    const idle = packs.filter((d) => systemNote(d.type, d.name, "") === "Does nothing: there is no Autofire.");
    expect([...new Set(idle.map((d) => d.name))].sort()).toEqual(["Autofire Assault", "Autofire Sweep", "Blaster Barrage", "Burst Fire", "Controlled Burst", "Cover Bracing", "Ferocious Assault", "Flood of Fire", "Hailfire", "Heavy Gunner", "Spray Shot", "Strafe"]);
    for (const d of idle) expect(d.system.description, d.name).toMatch(/autofire/i);
    const part = packs.filter((d) => ignoreNote(d.type, d.name, d.system.description) === "There is no Autofire: ignore that part.").map((d) => d.name);
    expect(part).toEqual(expect.arrayContaining(["Improved Suppression Fire", "Squad Actions", "Tech Specialist"]));
    const powers = (read("force-powers") as unknown as { name: string; type: string; system: { description: string } }[]).filter((d) => /autofire/i.test(d.system.description));
    expect(powers.map((d) => d.name).sort()).toEqual(["Barrier of Blades", "Intercept"]);
    for (const d of powers) expect(ignoreNote(d.type, d.name, d.system.description), d.name).toBe("There is no Autofire: spend the Force Point against a Repeating Cannon's burst instead.");
  });
  it("marks what only acts on Biotech weapons, armor, devices or ships, and not what works on an implant", () => {
    const packs = [...read("feats"), ...read("talents")] as unknown as { name: string; type: string; system: { description: string; tree?: string } }[];
    const about = packs.filter((d) => /biotech|razor bug|thud bug|bio-implant/i.test(d.name + d.system.description));
    const note = "Does nothing: there are no Biotech weapons, armor, devices or ships.";
    expect(about.filter((d) => systemNote(d.type, d.name, "") === note).map((d) => d.name).sort()).toEqual(["Biotech Adept", "Biotech Mastery", "Biotech Specialist", "Bugbite", "Curved Throw", "Expedient Mending", "Expert Shaper", "Returning Bug", "Surprising Weapons"]);
    expect(about.filter((d) => !doesNothing(d.type, d.name)).map((d) => d.name).sort()).toEqual(["Biotech Surgery", "Skilled Implanter", "Veiled Biotech"]);
    expect(packs.filter((d) => systemNote(d.type, d.name, "") === note && !about.includes(d))).toEqual([]);
    expect(ignoreNote("trait", "Biotech Proficiency", "<p>Beings suffer no penalties while wielding Biotechnology.</p>")).toBe(note);
    const gear = (read("equipment") as unknown as { name: string; type: string; system: { description: string } }[]).filter((d) => doesNothing(d.type, d.name));
    expect(gear.map((d) => d.name).sort()).toEqual(Object.keys(AUTOMATED.equipment).sort());
    expect(gear.map((d) => systemNote(d.type, d.name, d.system.description))).toEqual([note, note]);
  });
  it("marks the Cloak power, not the talent Force Cloak, and what makes someone invisible, not Concealment", () => {
    const every = ["feats", "talents", "force-powers", "force-techniques", "force-secrets"].flatMap((p) => read(p) as unknown as { name: string; type: string; system: { description: string; prerequisite?: { text: string } } }[]);
    const said = (note: string) => every.filter((d) => systemNote(d.type, d.name, "") === note).map((d) => d.name).sort();
    expect(said("Does nothing: the Cloak power is banned.")).toEqual(["Cloak", "Improved Cloak"]);
    expect(said("Does nothing: there is no invisibility.")).toEqual(["Force Haze", "Persistent Haze", "Unseen Eyes", "Vanish"]);
    expect(ignoreNote("trait", "Partial Invisibility", "<p>Total Concealment.</p>")).toBe("Does nothing: there is no invisibility.");
    expect(every.find((d) => d.name === "Force Cloak Mastery")?.system.prerequisite?.text).toBe("a member of The Jensaarai, and Force Cloak talent");
    for (const [type, name] of [["talent", "Force Cloak"], ["talent", "Force Cloak Mastery"], ["talent", "Cloak of Shadows"], ["talent", "Ride the Current"], ["talent", "Blend In"], ["talent", "Invisible Attacker"], ["talent", "Aversion"], ["equipment", "Stealth Field Generator"]] as const) expect(doesNothing(type, name), name).toBe(false);
  });
  it("marks a name in red only when nothing is left", () => {
    const mark = '<span class="does-nothing">(does nothing)</span>';
    expect([idleMark("feat", "Master Tracker"), idleMark("trait", "Pheromones"), idleMark("trait", "Force Blind", "<p>Does nothing: anyone can take Force Sensitivity.</p>")]).toEqual([mark, mark, mark]);
    expect([idleMark("feat", "Skill Training"), idleMark("talent", "Master Tracker"), idleMark("trait", "Darkvision", "<p>Sees in the dark. Does nothing in light.</p>")]).toEqual(["", "", ""]);
  });
  it("does not say it of what still works without the track", () => {
    const works: [string, string][] = [["forcePower", "Force Lightning"], ["forcePower", "Vital Transfer"], ["talent", "Weakening Strike"], ["talent", "Jedi Healer"], ["talent", "Bolster Ally"], ["talent", "Ruthless"], ["talent", "Power Surge"], ["feat", "Burst of Speed"], ["feat", "Stay Up"]];
    expect(works.filter(([type, name]) => doesNothing(type, name))).toEqual([]);
    expect([doesNothing("talent", "Stunning Strike"), doesNothing("talent", "Counterpunch"), doesNothing("talent", "Soresu"), doesNothing("feat", "Stunning Strike")]).toEqual([true, true, false, false]);
  });
});
