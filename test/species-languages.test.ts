import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SPECIES_LANGUAGES } from "../tools/convert/species-languages.ts";

const dir = new URL("../packs/_source/species/", import.meta.url);
const species = readdirSync(dir).map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8")) as { name: string; system: { description: string; language: string } });
/** The species' "Languages:" paragraph, without its tags. */
const said = (name: string) => (species.find((s) => s.name === name)?.system.description.split("<b>Languages:</b>")[1] ?? "").split("</p>")[0]?.replace(/<[^>]*>/g, "").toLowerCase() ?? "";

describe("species languages", () => {
  it("reads 132 species, and every entry names one", () => {
    expect(species.length).toBe(132);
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
