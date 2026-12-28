// The picture each converted item shows, kept in static/icons and named after the item; a talent's after
// its tree, which shares one. A lightsaber has one per sheet colour; the pack names the one shown while
// neither the weapon nor its character has a colour (src/rules/blades.ts).

import { fileURLToPath } from "node:url";
import { slugify } from "./ids.ts";

/** Each item type's folder; a feature's is its category's. */
const FOLDERS: Record<string, string> = {
  weapon: "weapons", armor: "armor", forcePower: "force-powers", feat: "feats", talent: "talents", class: "classes", equipment: "equipment", droidSystem: "droid-systems",
  species: "species", forceTechnique: "force-techniques", forceSecret: "force-secrets", forceRegimen: "force-regimens",
};

/** Red is left for a player to pick: it is the Sith colour (Bryan, 2026-12-22). */
const BLADES: Record<string, string> = { "Lightsaber": "blue", "Lightsaber Staff": "purple", "Shotosaber": "green" };

/** `within` is a talent's tree or a feature's category; the other types have none. */
export function pictureFor(type: string, itemName: string, within = ""): string {
  const name = type === "talent" ? within : itemName;
  const folder = FOLDERS[type === "feature" ? within : type];
  if (!folder) throw new Error(`no picture folder for ${type} ${itemName}`);
  return `systems/holocron/icons/${folder}/${slugify(name)}${name in BLADES ? `-${BLADES[name]}` : ""}.webp`;
}

/** Foundry's own picture for a beast and its natural weapons and qualities, which have none in static/icons. */
export const BEAST_PICTURE = "icons/svg/pawprint.svg";

/** The file in this repo that a pack's `img` names. */
export const pictureFile = (img: string): string => fileURLToPath(new URL(`../../../static/${img.replace(/^systems\/holocron\//, "")}`, import.meta.url));
