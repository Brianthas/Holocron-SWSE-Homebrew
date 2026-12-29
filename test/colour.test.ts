import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DARK_TEXT, LIGHT_TEXT, contrast, luminance, parseHex, textOn } from "../src/rules/colour.ts";

const ratio = (accent: string) => contrast(luminance(parseHex(accent)!), luminance(parseHex(textOn(accent))!));

describe("text on an accent (mockup 1)", () => {
  it("white on the default purple, dark on pale yellow and near-white", () => {
    expect(textOn("#7b4fd6")).toBe(LIGHT_TEXT);
    expect(textOn("#f2d15c")).toBe(DARK_TEXT);
    expect(textOn("#fafafa")).toBe(DARK_TEXT);
  });
  it("keeps 4.5:1 or better for every preset and for greys across the range", () => {
    const presets = ["#7b4fd6", "#1fa39a", "#c23b4e", "#e0a526", "#3a7bd5", "#f2d15c"];
    const greys = Array.from({ length: 52 }, (_, i) => `#${(i * 5).toString(16).padStart(2, "0").repeat(3)}`);
    for (const c of [...presets, ...greys, "#ffffff", "#000000"]) expect(ratio(c)).toBeGreaterThanOrEqual(4.5);
  });
  it("reads only six-digit hex", () => {
    expect(parseHex("#7B4FD6")).toEqual([123, 79, 214]);
    expect(parseHex("purple")).toBeNull();
    expect(textOn("purple")).toBe(LIGHT_TEXT);
  });
});

// The stylesheet's own values. A chat card's tinted rows and the accent as text need a browser: tools/checks/colours.page.js.
describe("text colours in the stylesheet", () => {
  const dir = new URL("../src/styles/", import.meta.url);
  const css = readFileSync(new URL("holocron.scss", dir), "utf8");
  const block = (start: string) => {
    const from = css.indexOf(start);
    if (from < 0) throw new Error(`no "${start}" in holocron.scss`);
    return Object.fromEntries([...css.slice(from, css.indexOf("\n}", from)).matchAll(/--hc-([a-z-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1]!, m[2]!]));
  };
  const light = block("\n@mixin light {");
  const themes = { light, dark: block("\n@mixin dark {"), "light card": { ...light, ...block("\n@mixin light-card {") } };
  const texts = ["text", "muted", "success", "failure", "critical", "warn", "tag-energy", "tag-stun", "tag-physical"];

  it.each(Object.entries(themes))("%s: every status and tag colour keeps 4.5:1 on every background", (_name, t) => {
    const low = texts.flatMap((c) => ["bg", "surface", "raised"].map((b) => ({ c, b, r: contrast(luminance(parseHex(t[c]!)!), luminance(parseHex(t[b]!)!)) })))
      .filter(({ r }) => r < 4.5);
    expect(low).toEqual([]);
  });
  it("text takes --hc-accent-text, and the raw accent only on --hc-on-accent", () => {
    const raw = readdirSync(dir).flatMap((f) => readFileSync(new URL(f, dir), "utf8").split("\n").map((line, i) => ({ at: `${f}:${i + 1}`, line })))
      .filter(({ line }) => /(^|[^-])color: var\(--hc-accent\)/.test(line));
    expect(raw.length).toBeGreaterThan(0);
    expect(raw.filter(({ line }) => !line.includes("background: var(--hc-on-accent)")).map(({ at }) => at)).toEqual([]);
  });
});
