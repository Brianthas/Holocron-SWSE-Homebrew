// The converted classes: the passages the house rules replace are gone, the rest of the text is there, and the
// features that add numbers carry them.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LEVEL_CLASSES, withoutAttackColumn, withoutClassSkills } from "../src/config/classes.ts";

interface ClassDoc { name: string; system: { description: string }; effects: { name: string; system: { changes: { key: string; value: unknown; condition: string }[] } }[] }
const classes = readdirSync("packs/_source/classes").map((f) => JSON.parse(readFileSync(`packs/_source/classes/${f}`, "utf8")) as ClassDoc);
const one = (name: string): ClassDoc => {
  const found = classes.find((c) => c.name === name);
  if (!found) throw new Error(`no class ${name}`);
  return found;
};
const headings = (c: ClassDoc) => [...c.system.description.matchAll(/<h[34]>(.*?)<[/]h[34]>/g)].map((m) => (m[1] ?? "").replace(/<[^>]+>|&nbsp;/g, "").trim());

describe("class text", () => {
  it("has no printed Prerequisites, Force Points, Defense Bonuses or Class Skills, in a section or in a level table", () => {
    for (const c of classes) {
      expect(headings(c).filter((h) => ["Prerequisites", "Force Points", "Defense Bonuses", "Class Skills"].includes(h.trim())), c.name).toEqual([]);
      expect(c.system.description, c.name).not.toMatch(/Defense Bonuses|Class Skill|Intelligence modifier: |To qualify to become|gains? a number of Force Points/);
    }
  });
  it("has no attack column in a level table, and keeps the levels and features", () => {
    const tables = classes.flatMap((c) => c.system.description.match(/<table[^]*?<[/]table>/g) ?? []);
    expect(tables.length).toBe(19);
    for (const table of tables) {
      expect(table).not.toMatch(/ATTACK|<t[hd]>\s*[+]\d+\s*</);
      for (const row of table.match(/<tr[^]*?<[/]tr>/g) ?? []) expect(row.match(/<t[hd]/g)?.length, row).toBe(2);
    }
    expect(one("Noble").system.description).toMatch(/<td>10 <[/]td>\s*<td>Bonus Feat \(Noble\) <[/]td>/);
    expect(one("Bounty Hunter").system.description).toContain("<td>Familiar Foe +1 </td>");
  });
  it("loses the column after an edit in Foundry's editor too, and no other table's bonuses", () => {
    const own = "<table><tr><td>+2</td></tr></table>";
    expect(withoutAttackColumn(`<table><tr><td><p>LEVEL</p></td><td><p>BASE ATTACK BONUS</p></td></tr><tr><td><p>1</p></td><td colspan="1"><p>+0</p></td></tr></table>${own}`))
      .toBe(`<table><tr><td><p>LEVEL</p></td></tr><tr><td><p>1</p></td></tr></table>${own}`);
  });
  it("loses only the cells of that column: a bonus in another, or a note in its own, stays", () => {
    const row = (...cells: string[]) => `<tr>${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`;
    expect(withoutAttackColumn(`<table>${row("LEVEL", "BASE ATTACK BONUS", "DEFENSE")}${row("1", "+1", "+2")}${row("2", "ask the GM", "+3")}</table>`))
      .toBe(`<table>${row("LEVEL", "DEFENSE")}${row("1", "+2")}${row("2", "ask the GM", "+3")}</table>`);
  });
  it("loses its Class Skills section with either bold tag, and nothing after it", () => {
    for (const b of ["b", "strong"]) {
      expect(withoutClassSkills(`<p>Jedi.</p><h4><${b}>Class Skills </${b}></h4><p>Trained in 2 + Int.</p><ul><li>Jump</li></ul><h4><${b}>Talents</${b}></h4><p>Mine.</p>`), b)
        .toBe(`<p>Jedi.</p><h4><${b}>Talents</${b}></h4><p>Mine.</p>`);
    }
    const last = "<h4><b>Class Skills</b></h4><p>My notes.</p>";
    expect(withoutClassSkills(last)).toBe(last);
  });
  it("has none of the features three classes do not gain, and still says they do not", () => {
    for (const [name, gone, line] of [["Force Disciple", ["Indomitable", "Prophet"], /not gain[^.]*Prophet/], ["Jedi Master", ["Fearless", "Serenity"], /not gain[^.]*Serenity/], ["Sith Lord", ["Fearless", "Temptation"], /not gain[^.]*Temptation/]] as const) {
      const c = one(name), cells = [...c.system.description.matchAll(/<td>([^<]*)<[/]td>/g)].map((m) => m[1] ?? "");
      expect([...headings(c), ...cells.flatMap((t) => t.split(",").map((s) => s.trim()))].filter((t) => (gone as readonly string[]).includes(t)), name).toEqual([]);
      expect(c.system.description, name).toMatch(line);
      expect(headings(c), name).toContain("Force Secrets");
    }
  });
  it("keeps the features a class does gain", () => {
    expect(headings(one("Gunslinger"))).toEqual(expect.arrayContaining(["Hit Points", "Talents", "Trusty Sidearm"]));
    expect(headings(one("Jedi"))).toEqual(expect.arrayContaining(["Class Features", "Lightsaber", "Starting Feats", "Talent Trees"]));
    expect(one("Elite Trooper").system.description).toContain("<td>Delay Damage, Talent </td>");
  });
});

describe("class features that add numbers", () => {
  const changes = (name: string) => one(name).effects.flatMap((e) => e.system.changes.map((c) => [e.name, c.key, c.value, c.condition]));
  it("are on the class, by its own level", () => {
    expect(changes("Gunslinger")).toEqual([["Trusty Sidearm", "damage.ranged", "floor(@levelIn.gunslinger / 2)", ""]]);
    expect(changes("Elite Trooper")).toEqual([["Elite Trooper Damage Reduction", "dr", "floor(@levelIn.eliteTrooper / 2)", ""]]);
    expect(changes("Bounty Hunter").map((c) => c.slice(0, 3))).toEqual([["Familiar Foe", "attack.all", "floor(@levelIn.bountyHunter / 2)"], ["Familiar Foe", "defense.reflex", "floor(@levelIn.bountyHunter / 2)"]]);
  });
  it("count a level only in classes that exist", () => {
    for (const name of Object.values(LEVEL_CLASSES)) expect(classes.some((c) => c.name === name), name).toBe(true);
  });
  it("Trusty Sidearm's text says any ranged weapon", () => expect(one("Gunslinger").system.description).toContain("when using a ranged weapon."));
});
