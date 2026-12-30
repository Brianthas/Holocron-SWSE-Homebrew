// The five droid classes, or Degrees, as species a player picks. The class's text and recommended abilities are read
// from the droids page. They change no ability themselves: the size table does, as for every species (episode-vii,
// Species). The traits are the core rulebook's (pages 186 to 188) without what the house rules replace.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** The fork's document each one comes from, by name, and the class it is on the droids page. */
export const DROID_DEGREES: Record<string, { name: string; cls: string }> = {
  "1st-Degree Droid Model": { name: "1st-Degree Droid", cls: "One" },
  "2nd-Degree Droid Model": { name: "2nd-Degree Droid", cls: "Two" },
  "3rd-Degree Droid Model": { name: "3rd-Degree Droid", cls: "Three" },
  "4th-Degree Droid Model": { name: "4th-Degree Droid", cls: "Four" },
  "5th-Degree Droid Model": { name: "5th-Degree Droid", cls: "Five" },
};

/** "You can choose to play a Medium or Small droid. Droids of other sizes exist, but they are controlled by the GM." (core rulebook, page 186) */
export const DROID_SIZES = ["small", "medium"];

export interface DegreePage { role: string; text: string; examples: string; abilities: string }

/** One class's part of the droids page: the heading's role, the paragraph, the examples and the table's abilities. */
export function readDegree(html: string, cls: string): DegreePage {
  const lines = html.replace(/<[^>]+>/g, "\n").split("\n").map((l) => l.trim()).filter(Boolean);
  const at = lines.findLastIndex((l) => l.startsWith(`Class ${cls} - `)), cell = lines.indexOf(cls);
  const [heading = "", text = "", label = "", examples = ""] = at < 0 ? [] : lines.slice(at, at + 4);
  const abilities = cell < 0 ? "" : lines[cell + 1] ?? "";
  if (!text.startsWith(`Class ${cls} Droids`) || label !== "Examples:" || !examples || !/Intelligence|Charisma|Strength/.test(abilities)) throw new Error(`droids page: Class ${cls} does not read as expected`);
  return { role: heading.slice(`Class ${cls} - `.length), text, examples: examples.replace(/\.$/, ""), abilities };
}

const p = (text: string) => `<p>${text}</p>`;

export function droidTraits(cls: string): { name: string; description: string }[] {
  const four = cls === "Four";
  return [
    { name: "Behavioral Inhibitors", description: p(`${four ? "A Class Four droid can harm a sentient." : "A droid cannot harm a sentient unless it gains Sapience. Droid player characters have Sapience by default."} It follows the orders of its rightful owner${four ? "" : ", as long as they do not require it to harm a sentient living being"}.`) },
    { name: "Nonliving", description: p("A droid is immune to Poison, Disease, Radiation, noncorrosive Atmospheric Hazards, Vacuum, Stun damage, and any other effect that works only on living targets. It takes Ion damage, which does nothing to organic targets.") + p("It is not immune to all Mind-Affecting effects. It has partial or full immunity against those that attempt to violate its programming.") },
    { name: "Repair", description: p("A droid benefits from every form of healing an organic character does, with a Tool Kit in place of the Medical Kit and a Mechanics check in place of Treat Injury.") },
    { name: "Maintenance", description: p("A droid does not sleep, eat or breathe. It must shut down and recharge for 1 hour after 100 hours of operation, or make an Endurance check each hour (DC 10, +1 for each hour after the first).") },
    { name: "Memory", description: p("A droid's Trained Skills, Feats and Talents can be reassigned with the Use Computer skill. A droid that does this to itself takes a -5 penalty on the check. A complete memory wipe makes it a basic model of its type, without the levels and abilities it gained.") },
    { name: "Shut Down", description: p("A droid that is shut down can take no actions and is effectively unconscious. Shutting down a willing droid is a Standard Action. An unwilling one must be grabbed, then shut down with a Mechanics check against its Will Defense as a Standard Action. One with Locked Access cannot be shut down unwillingly unless it is Helpless.") },
    { name: "Heuristic Processor", description: p("A droid can use only Acrobatics, Climb, Jump and Perception untrained, unless it has a Heuristic Processor. A droid player character has one.") },
    { name: "Binary", description: p("A droid speaks Binary. With a Vocabulator it speaks another language, set by its manufacturer, in place of Binary, and still understands Binary.") },
  ];
}

export function convertDegree(name: string): { name: string; system: Record<string, unknown> } | null {
  const degree = DROID_DEGREES[name];
  if (!degree) return null;
  const page = readDegree(readFileSync(fileURLToPath(new URL("../../../docs/rules/droids.html", import.meta.url)), "utf8"), degree.cls);
  return {
    name: degree.name,
    system: {
      description: p(`<strong>Class ${degree.cls} - ${page.role}.</strong> ${page.text}`) + p(`<strong>Examples:</strong> ${page.examples}.`) + p(`<strong>Recommended abilities:</strong> ${page.abilities}.`),
      size: "medium", sizeChoices: DROID_SIZES, rarity: "", droid: true, language: "", bonusFeat: [], traits: droidTraits(degree.cls),
    },
  };
}
