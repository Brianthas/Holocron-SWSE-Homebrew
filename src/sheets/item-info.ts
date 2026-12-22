import { armorInfo } from "./armor-info.ts";
import { equipmentInfo } from "./equipment-info.ts";
import { featInfo } from "./feat-info.ts";
import { ITEM_TEMPLATES } from "./item-sheet.ts";
import { powerInfo } from "./power-info.ts";
import { recordInfo } from "./record-info.ts";

type Info = [template: string, context: (item: Item.Implementation, owner: null) => Promise<object>];
const RECORD: Info = ["gear-info", recordInfo];
const INFO: Record<string, Info> = {
  feat: ["feat-info", featInfo], talent: ["feat-info", featInfo], forcePower: ["power-info", powerInfo], armor: ["gear-info", armorInfo], equipment: ["gear-info", equipmentInfo],
};

/** What an item no character has says about itself, as its window shows it: a compendium browser row opened. */
export async function infoHtml(item: Item.Implementation): Promise<string> {
  const [template, context] = INFO[item.type] ?? RECORD;
  return foundry.applications.handlebars.renderTemplate(`${ITEM_TEMPLATES}/${template}.hbs`, await context(item, null) as never);
}
