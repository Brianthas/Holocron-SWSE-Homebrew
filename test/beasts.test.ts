// The beasts pack against numbers worked out by hand from episode-vii (Non-Player Characters) and the
// printed blocks. tools/checks/beasts.page.js reads the same numbers off the running system.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TOKEN_SQUARES } from "../src/config/sizes.ts";
import { BLOCKS, beastHp, beastReflex, type Beast } from "../tools/convert/packs/beasts.ts";

const DIR = new URL("../packs/_source/beasts/", import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- fixtures reach into parsed JSON
type Doc = any;
const docs: Doc[] = readdirSync(DIR).map((f) => JSON.parse(readFileSync(new URL(f, DIR), "utf8")));
const doc = (name: string): Doc => docs.find((d) => d.name === name);
const block = (name: string): Beast => BLOCKS.beasts.find((b) => b.name === name)!;
const items = (name: string, type: string): Doc[] => doc(name).items.filter((i: Doc) => i.type === type);

describe("a beast's numbers", () => {
  it("has 24 hit points at level 1 and its size's average after", () => {
    // Nexu, medium 6, CON 17: 24 + 5 x 5 + 6 x 3. Acklay, huge 11, CON 29: 24 + 10 x 7 + 11 x 9.
    expect(beastHp(block("Nexu"))).toBe(67);
    expect(beastHp(block("Acklay"))).toBe(193);
    // Rancor, huge 12, CON 23, Toughness: 24 + 11 x 7 + 12 x 6 + 5 + 12.
    expect(beastHp(block("Rancor"))).toBe(190);
    // Bantha, huge 3, CON 26: 24 + 2 x 7 + 3 x 8. Kybuck, medium 2, CON 8: 24 + 5 - 2. Akk Dog, level 1, CON 12.
    expect(["Bantha", "Kybuck", "Akk Dog"].map((n) => beastHp(block(n)))).toEqual([62, 27, 25]);
  });
  it("doubles a pack's or swarm's from the beast it is made of", () => {
    // Womp Rat, medium 3, CON 14, Toughness: 24 + 2 x 5 + 3 x 2 + 5 + 3 = 48.
    expect(beastHp(block("Womp Rat Pack"))).toBe(96);
    expect(doc("Womp Rat Pack").system.npc.typed.hp).toBe(96);
    expect(doc("Womp Rat").system.npc.typed).toEqual({});
  });
  it("has 3/4 of its level in Reflex, and no natural armor", () => {
    // Nexu: 10 + 4 + DEX 4. Avka Mother, huge 10, DEX 8, Improved Defenses: 10 + 7 - 1 - 2 + 1.
    expect(beastReflex(block("Nexu"))).toBe(18);
    expect(beastReflex(block("Avka Mother"))).toBe(15);
  });
});

describe("a converted beast", () => {
  it("names the fork's document it came from only when there is one", () => {
    const own = docs.filter((d) => !("sourceId" in d.flags.holocron)).map((d) => d.name);
    expect(own.length).toBe(24);
    for (const name of ["Akk Dog", "Bantha", "Dewback", "Narglatch", "Tauntaun", "Varactyl"]) expect(own).toContain(name);
    expect(doc("Akk Dog").system.details.biography).toContain("it is level 1 here");
  });
  it("is every printed block, once, at full hit points and its size's token", () => {
    expect(docs.length).toBe(122);
    expect(docs.map((d) => d.name).sort()).toEqual(BLOCKS.beasts.map((b) => b.name).sort());
    for (const d of docs) {
      const b = block(d.name);
      expect([d.name, d.system.hp.value, d.prototypeToken.width, d.prototypeToken.actorLink]).toEqual([d.name, beastHp(b), TOKEN_SQUARES[b.size], false]);
    }
  });
  it("has INT 1 or 2, and its other printed scores", () => {
    // Printed with 6 and 1 (the Wampa and the Ronto stand for the fourteen above 2 and the ones at 1).
    expect(block("Wampa").abilities.int).toBe(6);
    expect(doc("Wampa").system.abilities.int.base).toBe(2);
    for (const d of docs) {
      const { int, ...printed } = block(d.name).abilities, { int: own, ...others } = d.system.abilities;
      expect([d.name, own.base]).toEqual([d.name, int === 1 ? 1 : 2]);
      expect(others).toEqual(Object.fromEntries(Object.entries(printed).map(([key, base]) => [key, { base }])));
    }
  });
  it("takes a natural weapon's dice from its size, and keeps printed ones that differ", () => {
    const weapons = (name: string) => items(name, "weapon").map((w) => [w.name, w.system.natural, w.system.damage, w.system.count]);
    expect(weapons("Nexu")).toEqual([["Bite", "bite", "1d6", 1], ["Claw", "claw", "1d4", 2]]);
    // Medium, but printed 1d4, 1d10 and 2d4 (Threats of the Galaxy, page 110).
    expect(weapons("Katarn")).toEqual([["Bite", "other", "1d4", 1], ["Claw", "other", "1d10", 2], ["Horns", "other", "2d4", 1]]);
  });
  it("makes a pack's attacks area attacks, and raises its Damage Threshold by 10", () => {
    expect(items("Womp Rat Pack", "weapon").map((w) => w.system.area)).toEqual([true]);
    expect(items("Womp Rat", "weapon").map((w) => w.system.area)).toEqual([false]);
    const [traits] = items("Womp Rat Pack", "feature").filter((i) => i.name === "Pack Traits");
    expect(traits.effects[0].system.changes).toMatchObject([{ key: "dt", type: "bonus", value: 10 }]);
  });
  it("has its feats with their choice, its powers with their copies, and its own Damage Reduction", () => {
    expect(items("Shyrack", "feat").map((f) => [f.name, f.system.choice])).toEqual([["Skill Focus", "perception"]]);
    expect(items("Beck-tori", "forcePower").map((p) => [p.name, p.system.copies, p.system.ready])).toEqual([["Battle Strike", 2, 2]]);
    expect([doc("Bull Rancor").system.npc.typed.dr, doc("Bull Rancor").system.npc.drAll]).toEqual([15, true]);
    expect(items("Nashtah", "feat").filter((f) => f.name === "Improved Damage Threshold").length).toBe(2);
  });
  it("has none of the feats the house rules remove", () => {
    const feats = new Set(docs.flatMap((d) => d.items.filter((i: Doc) => i.type === "feat").map((i: Doc) => i.name)));
    expect(feats.has("Cleave")).toBe(true);
    for (const gone of ["Power Attack", "Weapon Finesse", "Dodge"]) expect(feats.has(gone)).toBe(false);
  });
  it("prints a spray's damage as the book has it, under the id of its weapon", () => {
    const [spray] = items("Silooth", "weapon").filter((w) => w.name === "Acid Spray");
    expect(doc("Silooth").system.npc.typedDamage).toEqual({ [spray._id]: "1d8 + 6" });
  });
});
