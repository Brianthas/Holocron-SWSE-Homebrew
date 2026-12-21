/**
 * What a species' own text says it speaks: the paragraph its description heads "Languages:", without
 * the heading, or "" when there is none. Shown as written, since the system keeps no language lists
 * (rulings.md, Languages). The text editor saves the heading's <b> as <strong>.
 */
export function speciesLanguage(description: string): string {
  const parsed = document.createElement("template");
  parsed.innerHTML = description;
  const heading = [...parsed.content.querySelectorAll("b, strong")].find((h) => h.textContent?.trim() === "Languages:");
  return heading?.closest("p")?.textContent?.replace("Languages:", "").trim() ?? "";
}
