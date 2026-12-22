import { armorPost } from "../sheets/armor-info.ts";
import { nameWithChoice } from "../sheets/choice.ts";
import { equipmentPost } from "../sheets/equipment-info.ts";
import { droidSystemPost } from "../sheets/record-info.ts";
import { powerPost } from "./force.ts";

const escape = (s: string) => foundry.utils.escapeHTML(s);

/** The types whose post is more than their text. */
const POSTS: Record<string, (item: Item.Implementation, actor: Actor.Implementation) => string> = { forcePower: powerPost, armor: armorPost, equipment: equipmentPost, droidSystem: droidSystemPost };

/** Use, or Send to chat: posts an item's name, action and text to chat, spoken by the character. */
export async function postItem(actor: Actor.Implementation, item: Item.Implementation): Promise<ChatMessage.Implementation | null> {
  const data = item.system as { description?: string; action?: string };
  const message = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: actor as Actor.Stored }),
    flavor: `${escape(nameWithChoice(item))}${data.action ? ` (${escape(data.action)})` : ""}`,
    content: `<div class="holocron-item">${POSTS[item.type]?.(item, actor) ?? data.description ?? ""}</div>`,
    flags: { holocron: { item: { uuid: item.uuid } } },
  } as never);
  return (message as ChatMessage.Implementation | undefined) ?? null;
}
