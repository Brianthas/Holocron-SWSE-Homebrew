import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bladePicture, FX_PRESETS, nearestPreset, pictureColour } from "../src/rules/blades.ts";
import { pictureFile, pictureFor } from "../tools/convert/lib/pictures.ts";

const STAFF = "systems/holocron/icons/weapons/lightsaber-staff-purple.webp";

describe("saber pictures", () => {
  it("every saber has a picture in every preset colour", () => {
    for (const name of ["Lightsaber", "Lightsaber Staff", "Shotosaber"]) {
      const stock = pictureFor("weapon", name)!;
      const drawn = FX_PRESETS.map(([hex]) => bladePicture(stock, hex));
      expect(new Set(drawn).size).toBe(FX_PRESETS.length);
      for (const img of drawn) expect(existsSync(pictureFile(img)), img).toBe(true);
    }
  });
  it("takes the colour given, and keeps its own with none", () => {
    expect(bladePicture(STAFF, "#35d04f")).toBe("systems/holocron/icons/weapons/lightsaber-staff-green.webp");
    expect(bladePicture(STAFF, null)).toBe(STAFF);
  });
  it("leaves a picture the player picked, and every other weapon's", () => {
    for (const img of ["worlds/mine/lightsaber-blue.webp", "icons/svg/item-bag.svg", "systems/holocron/icons/weapons/vibroblade.webp"]) expect(bladePicture(img, "#ff3b30")).toBe(img);
  });
  it("names the colour it is drawn in", () => {
    expect(pictureColour(STAFF)).toBe("#a259ff");
    expect(pictureColour("systems/holocron/icons/weapons/vibroblade.webp")).toBeNull();
  });
});

describe("the preset nearest a custom colour", () => {
  it("is itself for each preset", () => {
    for (const [hex, name] of FX_PRESETS) expect(nearestPreset(hex)).toBe(name);
  });
  it("goes by hue, around the circle, and White for greys", () => {
    expect(nearestPreset("#00ffff")).toBe("Blue");
    expect(nearestPreset("#800040")).toBe("Red");
    expect(nearestPreset("#ff00ff")).toBe("Purple");
    expect(nearestPreset("#003300")).toBe("Green");
    for (const grey of ["#ffffff", "#808080", "#000000"]) expect(nearestPreset(grey)).toBe("White");
  });
});
