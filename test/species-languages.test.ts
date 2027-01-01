import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STOCK_TRAIT_TEXT } from "../src/rules/stock-traits.ts";
import { bonusFeatTraits, DROPPED_TRAITS, missingSkillEffects, printedTraits, traitPlan, type EffectData } from "../src/rules/trait-text.ts";
import { SPECIES_LANGUAGES } from "../tools/convert/species-languages.ts";

const dir = new URL("../packs/_source/species/", import.meta.url);
const species = readdirSync(dir).map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8")) as { name: string; system: { description: string; language: string } });
/** The species' "Languages:" paragraph, without its tags. */
const said = (name: string) => (species.find((s) => s.name === name)?.system.description.split("<b>Languages:</b>")[1] ?? "").split("</p>")[0]?.replace(/<[^>]*>/g, "").toLowerCase() ?? "";

describe("species languages", () => {
  it("reads 137 species, and every entry names one", () => {
    expect(species.length).toBe(137);
    expect(Object.keys(SPECIES_LANGUAGES).filter((name) => !species.some((s) => s.name === name))).toEqual([]);
  });
  it("each language is in its species' own text; Ithorian's text has none", () => {
    expect(Object.entries(SPECIES_LANGUAGES).filter(([name, language]) => !said(name).includes(language.replace("Galactic ", "").toLowerCase())).map(([name]) => name)).toEqual(["Ithorian"]);
  });
  it("a species whose text gives its language another name has an entry", () => {
    // "speak Bothese", "language of Altirish", "known as Felucianese": a name that is not the species'.
    const other = /(?:speaks?|languages? of|tongue of|known as|called) ([A-Z][\w'-]+)/g;
    const known = new Set(["Basic"]);
    const missing = species.filter((s) => !s.system.language).flatMap((s) => [...(s.system.description.split("<b>Languages:</b>")[1] ?? "").split("</p>")[0]?.replace(/<[^>]*>/g, "").matchAll(other) ?? []]
      .map((m) => m[1] ?? "").filter((l) => !known.has(l) && !s.name.startsWith(l)).map((l) => `${s.name}: ${l}`));
    // "Clawdite (a modified version of the world's native tongue of Zolanese)": theirs is Clawdite.
    expect(missing).toEqual(["Clawdite: Zolanese"]);
  });
  it("the compendium carries them, blank for a language named after the species", () => {
    const language = (name: string) => species.find((s) => s.name === name)?.system.language;
    expect(["Human", "Bothan", "Umbaran (Alternate Species Traits)", "Talz"].map(language)).toEqual(["Galactic Basic", "Bothese", "Umbarese", ""]);
  });
});

describe("species traits", () => {
  it("an Arkanian Offshoot rerolls any failed check with a trained skill, not only a natural 1", () => {
    const { traits } = species.find((s) => s.name === "Arkanian Offshoot")!.system as unknown as { traits: { name: string; description: string }[] };
    expect(traits.find((x) => x.name === "Determination")?.description).toMatch(/reroll one failed Skill Check with a Trained Skill/);
    expect(species.filter((s) => /after rolling a natural 1\b/i.test(JSON.stringify(s.system))).map((s) => s.name)).toEqual([]);
  });
  type Full = { name: string; system: { traits: { name: string; description: string }[] }; effects: { name: string; system: { changes: { type: string; key: string; value: unknown; bonusType: string; condition: string }[] } }[] };
  const full = (name: string) => species.find((s) => s.name === name) as unknown as Full;
  const changes = (name: string) => full(name).effects.flatMap((e) => e.system.changes.map((c) => `${e.name}: ${c.key} ${c.value} ${c.bonusType}|${c.condition}`));
  const stock = (name: string) => ({ name, description: `<p>${STOCK_TRAIT_TEXT[name]}</p>` });
  const effects = (name: string) => full(name).effects as unknown as EffectData[];
  it("the book's Defense bonuses stand over the fork's", () => {
    expect(changes("Kaminoan").filter((c) => c.includes("defense."))).toEqual(["Resilient: defense.fortitude 2 species|"]);
    expect(changes("Amani")).toContain("Resilient: defense.fortitude 1 species|");
    expect(changes("Dashade").filter((c) => c.includes("defense."))).toEqual([...["fortitude", "will"].map((d) => `Force Resistance: defense.${d} 5 species|against any Use the Force check`), "Environmental Adaptation: defense.fortitude 5 species|against the effects of Extreme Temperatures and Radiation"]);
    expect(changes("Hutt")).toEqual(["Force Resistance: defense.will 5 species|against any Use the Force check"]);
    expect(changes("Toydarian").filter((c) => c.includes("defense."))).toEqual(["Force Resistance: defense.will 5 species|against any Use the Force check with the Mind-Affecting descriptor"]);
  });
  it("Stereb's Skill Focus counts only with stone, and every other species' counts always", () => {
    expect(changes("Stereb").filter((c) => c.includes("skill."))).toEqual(["Skill Focus (Mechanics): skill.mechanics 5 competence|when working with stone, if trained in it"]);
    expect(changes("Talz")).toEqual(["Skill Focus (Mechanics): skill.focus mechanics |"]);
  });
  it("Shard is trained in Use Computer, and Vultan carries a Skill Focus for each Knowledge skill to pick from", () => {
    expect(changes("Shard")).toEqual(["Bonus Trained Skill (Use Computer): skill.trained useComputer |"]);
    expect(full("Vultan").effects.map((e) => e.name)).toEqual(["Bureaucracy", "Galactic Lore", "Sciences", "Tactics", "Technology"].map((k) => `Skill Focus (Knowledge (${k}))`));
  });
  it("no species' natural weapons name every damage type", () => {
    const natural = species.flatMap((s) => (s as unknown as Full).system.traits.filter((t) => t.name === "Natural Weapons").map((t) => t.description));
    expect(natural.length).toBe(13);
    expect(natural.filter((d) => d.includes("Bludgeoning/Piercing"))).toEqual([]);
  });
  it("an old copy takes the book's text and a trait it lacked; one rewritten by hand, and one the book agrees with, stay", () => {
    const was = stock("Resilient");
    const own = { name: "Resilient", description: "<p>Ours: beings gain a +1 Species bonus to their Fortitude Defense, and +2 more in the cold.</p>" };
    const traits = (name: string) => full(name).system.traits;
    const now = [traits("Kaminoan").find((t) => t.name === "Resilient")];
    expect(printedTraits("Kaminoan", [was], traits("Kaminoan"))).toEqual({ traits: now, changed: ["Resilient"], current: [], dropped: [] });
    expect(printedTraits("Kaminoan", [{ name: "Resilient", description: "" }], traits("Kaminoan"))).toEqual({ traits: now, changed: ["Resilient"], current: [], dropped: [] });
    expect(printedTraits("Kaminoan", [own], traits("Kaminoan"))).toEqual({ traits: [own], changed: [], current: [], dropped: [] });
    expect(printedTraits("Amani", [was], traits("Amani"))).toEqual({ traits: [was], changed: [], current: [], dropped: [] });
    const gained = printedTraits("Rakata", traits("Rakata").slice(0, -1), traits("Rakata"));
    expect([gained.traits, gained.changed]).toEqual([traits("Rakata"), ["Conditional Bonus Feat (Weapon Focus)"]]);
    expect(printedTraits("Rakata", traits("Rakata"), traits("Rakata")).changed).toEqual([]);
  });
  it("no species is barred from Force Sensitivity, Use the Force or Force Points, and a Yuuzhan Vong stays immune", () => {
    const said = (name: string, trait: string) => full(name).system.traits.find((t) => t.name === trait)?.description;
    expect(species.filter((s) => /(?:cannot|can't) take the Force Sensitivity|never gain Force Points/i.test(JSON.stringify(s.system))).map((s) => s.name)).toEqual([]);
    expect(["Rakata", "Ssi-Ruuk"].map((name) => said(name, "Force Blind"))).toEqual(Array(2).fill("<p>Does nothing: anyone can take Force Sensitivity.</p>"));
    expect(said("Yuuzhan Vong", "Force Immunity")).toMatch(/^<p>Beings are immune to any Force effect that targets their Will Defense/);
  });
  it("a Republic Clone is built with point buy, not a set array", () => {
    expect(full("Republic Clone").system.traits.find((t) => t.name === "Disable Attribute Modification")?.description).toBe("<p>Does nothing: every character is built with 25 point buy.</p>");
    expect(species.filter((s) => /have set Attribute Arrays/.test(JSON.stringify(s.system))).map((s) => s.name)).toEqual([]);
  });
  it("an Ithorian's Bellow has no cost and no extra dice, on an old copy too", () => {
    const now = full("Ithorian").system.traits;
    expect(now.find((t) => t.name === "Bellow")?.description).toMatch(/3d6 points of Sonic damage; if the attack misses, the target takes half damage instead\.<\/p>$/);
    const old = printedTraits("Ithorian", now.map((t) => (t.name === "Bellow" ? stock("Bellow") : t)), now);
    expect([old.traits, old.changed]).toEqual([now, ["Bellow"]]);
  });
  it("ten traits no book gives, or that repeat another, are gone, and what the book gives in their place stays", () => {
    const names = (name: string) => full(name).system.traits.map((t) => t.name);
    expect(Object.entries(DROPPED_TRAITS).filter(([name, trait]) => names(name).includes(trait))).toEqual([]);
    expect(Object.keys(DROPPED_TRAITS).length).toBe(10);
    expect(names("Mrlssi")).toContain("Scholarly Inclination");
    expect(names("Shard")).toContain("Bonus Trained Skill (Use Computer)");
    expect(names("Codru-Ji")).toContain("Extra Arms");
    expect(names("Human")).toContain("Bonus Trained Skill");
    expect(changes("Krevaaki").filter((c) => c.includes("defense."))).toEqual(["Carapace: defense.reflex 1 natural|", "Carapace: defense.fortitude 1 natural|"]);
  });
  it("an old copy loses its dropped trait, one rewritten by hand keeps it, and another species' of that name stays", () => {
    const was = stock("Bonus Trained Skill");
    const own = { name: "Bonus Trained Skill", description: `<p>${STOCK_TRAIT_TEXT["Bonus Trained Skill"]} Ours: any skill.</p>` };
    const printed = full("Mrlssi").system.traits;
    expect(printedTraits("Mrlssi", [was, ...printed], printed)).toMatchObject({ traits: printed, changed: [], dropped: ["Bonus Trained Skill"] });
    expect(printedTraits("Mrlssi", [own, ...printed], printed)).toMatchObject({ traits: [own, ...printed], changed: [], dropped: [] });
    expect(printedTraits("Human", [was], full("Human").system.traits).dropped).toEqual([]);
  });
  it("every stock text is replaced or dropped somewhere, and one with a word added is never touched", () => {
    const used = new Set<string>();
    for (const s of species) {
      const now = full(s.name).system.traits, dropped = DROPPED_TRAITS[s.name];
      const old = [...now.map((t) => (STOCK_TRAIT_TEXT[t.name] ? stock(t.name) : t)), ...(dropped ? [stock(dropped)] : [])];
      const r = printedTraits(s.name, old, now);
      for (const n of [...r.changed, ...r.dropped]) used.add(n);
      const own = old.map((t) => ({ ...t, description: t.description.replace("</p>", " Ours.</p>") }));
      expect(printedTraits(s.name, own, now), s.name).toEqual({ traits: own, changed: [], current: [], dropped: [] });
      expect([printedTraits(s.name, now, now).changed, printedTraits(s.name, now, now).dropped], s.name).toEqual([[], []]);
    }
    expect(Object.keys(STOCK_TRAIT_TEXT).filter((n) => !used.has(n))).toEqual([]);
  });
  it("a copy's effects follow its traits, and a run cut short before the text is written is done again", () => {
    const now = { traits: full("Kaminoan").system.traits, effects: effects("Kaminoan") };
    const resilient = now.effects.find((e) => e.name === "Resilient")!;
    const own = { ...resilient, _id: "ownEffect", system: { changes: [{ ...resilient.system.changes[0]!, value: 1 }] } };
    const old = { traits: now.traits.map((t) => (t.name === "Resilient" ? stock("Resilient") : t)), effects: [own, ...now.effects.filter((e) => e !== resilient)] };
    const plan = { traits: now.traits, remove: [], update: [{ _id: "ownEffect", system: { changes: resilient.system.changes } }], create: [] };
    expect(traitPlan("Kaminoan", old, now)).toEqual(plan);
    const halfway = { ...old, effects: [{ ...own, system: { changes: resilient.system.changes } }, ...old.effects.slice(1)] };
    expect(traitPlan("Kaminoan", halfway, now)).toEqual(plan);
    expect(traitPlan("Kaminoan", now, now)).toBeNull();
    const krevaaki = { traits: full("Krevaaki").system.traits, effects: effects("Krevaaki") };
    const natural = { _id: "natural", name: "Natural Armor (+1)", system: { changes: [] } };
    expect(traitPlan("Krevaaki", { traits: [...krevaaki.traits, stock("Natural Armor (+1)")], effects: [...krevaaki.effects, natural] }, krevaaki))
      .toEqual({ traits: krevaaki.traits, remove: ["natural"], update: [], create: [] });
  });
  it("a copy from 0.0.1 goes through migrations 13 and 18: Stereb gains its bonus with stone, and a Vultan no Skill Focus until the player picks", () => {
    const through = (name: string, traits: { name: string; description: string }[]) => {
      const now = { traits: full(name).system.traits, effects: effects(name) };
      const after = { traits: bonusFeatTraits(traits, now.traits), effects: missingSkillEffects([], now.effects) };
      const plan = traitPlan(name, after, now);
      return { traits: plan?.traits ?? after.traits, effects: [...after.effects, ...plan?.create ?? []].map((e) => e.name) };
    };
    const blank = (name: string) => full(name).system.traits.map((t) => (/Bonus Feat \(/.test(t.name) ? { ...t, description: "" } : t));
    expect(through("Stereb", blank("Stereb"))).toEqual({ traits: full("Stereb").system.traits, effects: ["Skill Focus (Mechanics)"] });
    expect(through("Talz", blank("Talz"))).toEqual({ traits: full("Talz").system.traits, effects: ["Skill Focus (Mechanics)"] });
    const vultan = full("Vultan").system.traits;
    expect(through("Vultan", vultan.filter((t) => !/Bonus Feat/.test(t.name)))).toEqual({ traits: vultan, effects: [] });
    const offshoot = full("Arkanian Offshoot").system.traits;
    expect(through("Arkanian Offshoot", [stock("Determination")])).toEqual({ traits: offshoot, effects: [] });
  });
  it("migration 13 pairs traits by name, and by place only for one with a new name", () => {
    const now = [{ name: "A", description: "a" }, { name: "Bonus Feat (New)", description: "new" }, { name: "C", description: "c" }];
    expect(bonusFeatTraits([{ name: "C", description: "" }, { name: "Bonus Feat (Old)", description: "free" }, { name: "A", description: "mine" }], now))
      .toEqual([now[2], now[1], { name: "A", description: "mine" }]);
    expect(bonusFeatTraits([{ name: "Bonus Feat (Old)", description: "free" }], now)).toEqual([{ name: "Bonus Feat (Old)", description: "free" }]);
    expect(bonusFeatTraits([{ name: "C", description: "" }], now)).toEqual([now[2]]);
  });
});
