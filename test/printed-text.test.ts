// The corrections migration 18 and the converter share, against the compendium they made.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PRINTED_LIMITS, PRINTED_PREREQUISITES, printedPrerequisite } from "../tools/convert/packs/talent-prerequisites.ts";
import { TALENT_TEXT } from "../src/rules/talent-text.ts";
import { plainName } from "../src/rules/prerequisites.ts";
import { FEAT_FIELDS, GAINED_EFFECTS, PRINTED_TEXT_FIXES, printedText, RENAMED_POWERS } from "../src/rules/printed-text.ts";

interface Node { type: string; requirement?: string; children?: Node[] }
interface Doc { name: string; system: Record<string, unknown>; effects: { system: { changes: { key: string; value: unknown; bonusType: string; condition: string }[] } }[] }
const read = (pack: string) => new Map(readdirSync(`packs/_source/${pack}`).map((f) => JSON.parse(readFileSync(`packs/_source/${pack}/${f}`, "utf8")) as Doc).map((d) => [d.name, d]));
const packs = { forcePower: read("force-powers"), feat: read("feats"), talent: read("talents"), equipment: read("equipment") };
const talents = new Map(readdirSync("packs/_source/talents").map((f) => JSON.parse(readFileSync(`packs/_source/talents/${f}`, "utf8")) as Doc).map((d) => [`${String(d.system["tree"])}: ${d.name}`, d]));
const changes = (name: string) => (packs.feat.get(name)?.effects ?? []).flatMap((e) => e.system.changes.map((c) => `${c.key} ${c.value} ${c.bonusType}|${c.condition}`));

describe("printed text", () => {
  it("the compendium has every correction, and a second pass changes nothing", () => {
    for (const f of PRINTED_TEXT_FIXES) {
      const doc = f.type === "talent" ? talents.get(`${f.tree}: ${f.name}`) : packs[f.type].get(f.name);
      expect(JSON.stringify(doc?.system), `${f.name}: ${f.find}`).toContain(JSON.stringify(f.replace).slice(1, -1));
      expect(printedText(f.type, f.name, doc?.system ?? {}), f.name).toBeNull();
    }
  });
  it("no power keeps a name two books share, each has its book's, and the technique names the one it improves", () => {
    for (const [was, now] of Object.entries(RENAMED_POWERS)) expect([packs.forcePower.has(was), packs.forcePower.has(now)], was).toEqual([false, true]);
    const technique = read("force-techniques").get("Improved Force Storm");
    expect(technique?.system["power"]).toBe("Force Storm (Jedi Academy)");
    const unleashed = packs.forcePower.get("Force Storm (Force Unleashed)")?.system as { bands: { dc: number; text: string }[]; descriptors: string[] };
    expect(unleashed.descriptors).toEqual(["darkSide", "telekinetic"]);
    expect(unleashed.bands.map((b) => [b.dc, /2d6 points of damage .* for (\d) rounds\.$/.exec(b.text)?.[1]])).toEqual([[20, "2"], [25, "4"], [30, "6"], [35, "8"]]);
  });
  it("corrects an old copy's text, target and bands, and keeps a note", () => {
    const light = packs.forcePower.get("Force Light")!.system;
    const old = JSON.parse(JSON.stringify(light).replaceAll("Until the end of your next turn", "Until the start of your next turn").replace("is a Standard Action, and", "is a Swift Action, and")) as Record<string, unknown>;
    expect(old["bands"]).not.toEqual(light["bands"]);
    old["description"] = `${String(old["description"])}<p>Mine.</p>`;
    expect(printedText("forcePower", "Force Light", old)).toEqual({ description: `${String(light["description"])}<p>Mine.</p>`, bands: light["bands"] });
    expect(printedText("forcePower", "Stagger", { description: "x", target: "One target adjacent to you." })).toEqual({ target: "One enemy adjacent to you." });
    const aid = packs.talent.get("Extra First Aid")!.system;
    expect(printedText("talent", "Extra First Aid", { tree: "Advanced Medicine", description: `${String(aid["description"]).replace("time on a target", "time per day on a target").replace("for the same injury", "for the day")} Mine.` })).toEqual({ description: `${String(aid["description"])} Mine.` });
    const kit = String(packs.equipment.get("Medical Kit")!.system["description"]);
    expect(printedText("equipment", "Medical Kit", { description: `${kit.replace("supplies.", "supplies, such as Medpacs.").replace("perform First Aid, Revive", "Revive")}<p>Mine.</p>` })).toEqual({ description: `${kit}<p>Mine.</p>` });
    expect(printedText("talent", "Stagger", { target: "One target adjacent to you." })).toBeNull();
  });
  it("adds what a talent's text lost once, in its own tree only", () => {
    const added = TALENT_TEXT.filter((t) => t.replace.includes(t.find));
    expect(added.length).toBeGreaterThan(40);
    for (const t of added) {
      const now = String(talents.get(`${t.tree}: ${t.name}`)!.system["description"]), old = now.replace(t.replace, () => t.find);
      expect(old, t.name).not.toBe(now);
      expect(printedText("talent", t.name, { tree: t.tree, description: `${old} Mine.` }), t.name).toEqual({ description: `${now} Mine.` });
      expect(printedText("talent", t.name, { tree: "Another", description: old }), t.name).toBeNull();
    }
    const alchemy = ["Sith: Sith Alchemy", "Sith Alchemy: Sith Alchemy"].map((n) => String(talents.get(n)?.system["description"]).match(/<li>/g)?.length);
    expect(alchemy).toEqual([2, 4]);
  });
  it("no document names a Medpac or credits a wiki user", () => {
    const named = readdirSync("packs/_source", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".json") && /medpac|healing stim|created by \w+ user/i.test(readFileSync(`packs/_source/${f}`, "utf8")));
    expect(named).toEqual([]);
  });
  it("what is taken for a weapon group names no exotic or single weapon, and Greater Weapon Specialization names all six groups", () => {
    const groups = [...packs.feat.values(), ...talents.values()].filter((d) => d.system["choiceList"] && !/^(?:skill|exceptional|lightsaberForms|exotic|weaponProficiency)/.test(String(d.system["choiceList"])));
    expect(groups.length).toBeGreaterThan(25);
    expect(groups.filter((d) => /Exotic Weapon|chosen weapon(?! group)|same weapon(?! group)/i.test(JSON.stringify([d.system["description"], d.system["prerequisite"]]))).map((d) => d.name)).toEqual([]);
    for (const d of [packs.feat.get("Greater Weapon Specialization"), talents.get("Weapon Master: Greater Weapon Specialization")]) {
      expect(String(d?.system["description"])).toContain("weapon groups: Advanced Melee, Heavy Weapons, Lightsabers, Pistols, Rifles, or Simple Weapons.");
    }
  });
  it("no talent's text stops where a list should start", () => {
    const cut = [...talents].filter(([, d]) => /(?::|following (?:actions?|options|benefits|effects|list|pieces)[^.<]*\.|\(the \w+ [^)]*effect\):?)(?:<br>|<\/p>|\s)*$/i.test(String(d.system["description"]))).map(([n]) => n);
    expect(cut).toEqual([]);
  });
  it("every printed prerequisite names something the packs have", () => {
    const named = (n: Node): Node[] => n.type === "AND" || n.type === "OR" ? (n.children ?? []).flatMap(named) : [n];
    const bare = (s: string) => plainName(s), missing: string[] = [], names = new Set([...talents.values()].map((d) => d.name)), trees = new Set([...talents.values()].map((d) => d.system["tree"]));
    for (const place of Object.keys(PRINTED_PREREQUISITES)) {
      const { nodes } = talents.get(place)!.system["prerequisite"] as { nodes: Node | null };
      for (const n of nodes ? named(nodes) : []) {
        const tree = /^([^()]*) Talent Tree$/.exec(n.requirement ?? "")?.[1], feat = (n.requirement ?? "").replace(/ \(.*$/, "");
        const ok = n.type === "TALENT" ? (tree ? trees.has(tree) : names.has(bare(n.requirement ?? ""))) : n.type === "FEAT" ? packs.feat.has(feat) : n.type === "FORCE POWER" ? packs.forcePower.has(n.requirement ?? "") : true;
        if (!ok) missing.push(`${place}: ${n.type} ${n.requirement}`);
      }
    }
    expect(missing).toEqual([]);
  });
  it("keeps a tradition and adds the printed prerequisites, and replaces the ones that were wrong", () => {
    const text = (n: string) => (talents.get(n)?.system["prerequisite"] as { text: string }).text;
    expect(text("Matukai Adept: Wan-Shen Mastery")).toBe("a member of The Matukai, and Proficient with the Wan-Shen, and Wan-Shen Kata talent, and Base Attack Bonus 5");
    expect(text("Sense: Motion of the Future")).toBe("Force Perception talent");
    expect(printedPrerequisite({ text: "x", requirement: "x", type: "TALENT" }, { source: "", is: [] })).toBeNull();
    for (const [n, { times }] of Object.entries(PRINTED_LIMITS)) expect([talents.get(n)?.system["repeatable"], talents.get(n)?.system["maxTimes"]], n).toEqual([true, times]);
  });
  it("corrects a prerequisite's text and its parts", () => {
    const old = { description: "", prerequisite: { text: "Droid or Cyborg Hybrid", nodes: { type: "OR", children: [{ text: "Droid" }, { text: "Cyborg Hybrid" }] } } };
    expect(printedText("feat", "Shield Surge", old)).toEqual({ prerequisite: { text: "Droid or Cyborg", nodes: { type: "OR", children: [{ text: "Droid" }, { text: "Cyborg" }] } } });
  });
  it("every feat the migration adds an effect to has one, and the fields it copies are right", () => {
    expect(GAINED_EFFECTS.filter((n) => !changes(n).length)).toEqual([]);
    const field = (n: string) => packs.feat.get(n)?.system[FEAT_FIELDS[n] ?? ""];
    expect([field("Critical Strike"), field("Deft Charge"), field("Echani Training"), field("Rapport")]).toEqual(["", "", "Free Action", { text: "", nodes: null }]);
  });
  it("the bonuses are the ones the texts give", () => {
    expect(changes("Thick Skin")).toEqual(["defense.fortitude 2 species|"]);
    expect(changes("Mind of Reason")).toEqual(["knowledgeBureaucracy", "knowledgeGalacticLore", "knowledgeSciences", "knowledgeTactics", "knowledgeTechnology", "mechanics", "useComputer"].map((k) => `swap.skill.${k} wis |`));
    expect(changes("Critical Strike")).toEqual(["critical.range.melee 1 |with a weapon you have Weapon Focus in, after two Swift Actions"]);
    expect(changes("Aquatic Specialists")).toEqual(["skill.athletics 3 competence|to Swim"]);
    const team = [...packs.feat.values()].filter((d) => /You gain a \+3 competence bonus on/.test(String(d.system["description"]))).map((d) => d.name);
    expect(team.length).toBe(13);
    expect(team.filter((n) => !/^skill\.\w+ 3 competence\|/.test(changes(n).join()))).toEqual([]);
  });
});
