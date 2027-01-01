// The corrections migration 18 and the converter share, against the compendium they made.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FEAT_FIELDS, GAINED_EFFECTS, PRINTED_TEXT_FIXES, printedText, RENAMED_POWERS } from "../src/rules/printed-text.ts";

interface Doc { name: string; system: Record<string, unknown>; effects: { system: { changes: { key: string; value: unknown; bonusType: string; condition: string }[] } }[] }
const read = (pack: string) => new Map(readdirSync(`packs/_source/${pack}`).map((f) => JSON.parse(readFileSync(`packs/_source/${pack}/${f}`, "utf8")) as Doc).map((d) => [d.name, d]));
const packs = { forcePower: read("force-powers"), feat: read("feats"), talent: read("talents") };
const changes = (name: string) => (packs.feat.get(name)?.effects ?? []).flatMap((e) => e.system.changes.map((c) => `${c.key} ${c.value} ${c.bonusType}|${c.condition}`));

describe("printed text", () => {
  it("the compendium has every correction, and a second pass changes nothing", () => {
    for (const f of PRINTED_TEXT_FIXES) {
      const doc = packs[f.type].get(f.name);
      expect(JSON.stringify(doc?.system), `${f.name}: ${f.find}`).toContain(JSON.stringify(f.replace).slice(1, -1));
      expect(f.replace.includes(f.find), f.name).toBe(false);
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
    expect(printedText("talent", "Extra First Aid", { description: `${String(aid["description"]).replace("time on a target", "time per day on a target").replace("for the same injury", "for the day")} Mine.` })).toEqual({ description: `${String(aid["description"])} Mine.` });
    expect(printedText("talent", "Stagger", { target: "One target adjacent to you." })).toBeNull();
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
