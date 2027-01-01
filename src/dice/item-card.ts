import { idleMark, ignoreNote } from "../config/automated.ts";
import { LIGHTSABER_DEFENSE, useLightsaberDefense } from "../effects/lightsaber-defense.ts";
import { armorPost } from "../sheets/armor-info.ts";
import { nameWithChoice } from "../sheets/choice.ts";
import { equipmentPost } from "../sheets/equipment-info.ts";
import { droidSystemPost } from "../sheets/record-info.ts";
import { chatMode, tagHtml } from "./attack.ts";
import { powerPost } from "./force.ts";

const escape = (s: string) => foundry.utils.escapeHTML(s);

/** The types whose post is more than their text. */
const POSTS: Record<string, (item: Item.Implementation, actor: Actor.Implementation) => string> = { forcePower: powerPost, armor: armorPost, equipment: equipmentPost, droidSystem: droidSystemPost };

/** Whether using it does more than send its text to chat. */
export const hasUse = (item: { type: string; name: string | null }): boolean => item.type === "talent" && item.name === LIGHTSABER_DEFENSE;

/** A talent or feat's Use: what the system does for it, then its card. One that cannot be used posts nothing. */
export async function useAbility(actor: Actor.Implementation, item: Item.Implementation): Promise<void> {
  if (hasUse(item) && !(await useLightsaberDefense(actor, item))) return;
  await postItem(actor, item);
}

/** Send to chat, and the card of a Use: posts an item's name, action and text to chat, spoken by the character. */
export async function postItem(actor: Actor.Implementation, item: Item.Implementation): Promise<ChatMessage.Implementation | null> {
  const data = item.system as { description?: string; action?: string };
  const idle = idleMark(item.type, item.name);
  const note = ignoreNote(item.type, item.name, data.description ?? "");
  const message = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: actor as Actor.Stored }),
    flavor: `${escape(nameWithChoice(item))}${data.action ? ` (${escape(data.action)})` : ""}`,
    content: `<div class="card-title"><h4>${escape(nameWithChoice(item))}${idle && ` ${idle}`}</h4><div class="tags">${data.action ? tagHtml(data.action) : ""}</div></div><div class="holocron-item">${POSTS[item.type]?.(item, actor) ?? data.description ?? ""}${note ? `<p class="hint">${note}</p>` : ""}</div>`,
    flags: { holocron: { item: { uuid: item.uuid }, art: item.img } },
  } as never, chatMode());
  return (message as ChatMessage.Implementation | undefined) ?? null;
}
