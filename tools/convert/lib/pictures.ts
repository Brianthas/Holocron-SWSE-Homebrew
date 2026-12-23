// The picture each converted item shows, kept in static/icons and named after the item; a talent's after
// its tree, which shares one. A lightsaber has one per sheet colour; the pack names the one shown while
// neither the weapon nor its character has a colour (src/rules/blades.ts).

import { fileURLToPath } from "node:url";
import { slugify } from "./ids.ts";

/** Item types whose every document has a picture, and its folder. */
export const PICTURE_FOLDERS: Record<string, string> = {
  weapon: "weapons", armor: "armor", forcePower: "force-powers", feat: "feats", talent: "talents", class: "classes", equipment: "equipment", droidSystem: "droid-systems",
};

/** Red is left for a player to pick: it is the Sith colour (Bryan, 2026-12-22). */
const BLADES: Record<string, string> = { "Lightsaber": "blue", "Lightsaber Staff": "purple", "Shotosaber": "green" };

export function pictureFor(type: string, itemName: string, tree = ""): string | null {
  const name = type === "talent" ? tree : itemName;
  const folder = PICTURE_FOLDERS[type];
  return folder ? `systems/holocron/icons/${folder}/${slugify(name)}${name in BLADES ? `-${BLADES[name]}` : ""}.webp` : null;
}

/** The file in this repo that a pack's `img` names. */
export const pictureFile = (img: string): string => fileURLToPath(new URL(`../../../static/${img.replace(/^systems\/holocron\//, "")}`, import.meta.url));
