// The converted classes: the passages the house rules replace are gone, the rest of the text is there, and the
// features that add numbers carry them.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LEVEL_CLASSES } from "../src/config/classes.ts";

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
