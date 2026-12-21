import { armorPost } from "../sheets/armor-info.ts";
import { nameWithChoice } from "../sheets/choice.ts";
import { powerPost } from "./force.ts";

const escape = (s: string) => foundry.utils.escapeHTML(s);

/** Use, or Send to chat: posts an item's name, action and text to chat, spoken by the character. */
export async function postItem(actor: Actor.Implementation, item: Item.Implementation): Promise<ChatMessage.Implementation | null> {
  const data = item.system as { description?: string; action?: string };
  const message = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: actor as Actor.Stored }),
    flavor: `${escape(nameWithChoice(item))}${data.action ? ` (${escape(data.action)})` : ""}`,
    content: `<div class="holocron-item">${item.type === "forcePower" ? powerPost(item, actor) : item.type === "armor" ? armorPost(item) : data.description ?? ""}</div>`,
    flags: { holocron: { item: { uuid: item.uuid } } },
  } as never);
  return (message as ChatMessage.Implementation | undefined) ?? null;
}
