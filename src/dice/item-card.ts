import { idleMark, ignoreNote } from "../config/automated.ts";
import { LIGHTSABER_DEFENSE, useLightsaberDefense } from "../effects/lightsaber-defense.ts";
import { armorPost } from "../sheets/armor-info.ts";
import { nameWithChoice } from "../sheets/choice.ts";
import { equipmentPost } from "../sheets/equipment-info.ts";
import { droidSystemPost } from "../sheets/record-info.ts";
import { unlessBusy } from "../sheets/in-turn.ts";
import { pickUse, spendUse, textOf, usesOf, type UseNow } from "../uses.ts";
import { chatMode, tagHtml } from "./attack.ts";
import { powerPost } from "./force.ts";

const escape = (s: string) => foundry.utils.escapeHTML(s);

/** The types whose post is more than their text. */
const POSTS: Record<string, (item: Item.Implementation, actor: Actor.Implementation) => string> = { forcePower: powerPost, armor: armorPost, equipment: equipmentPost, droidSystem: droidSystemPost };

const activates = (item: Item.Implementation): boolean => item.type === "talent" && item.name === LIGHTSABER_DEFENSE;

/** Whether using it does more than send its text to chat: it switches something on, or takes one of its limited uses. */
export const hasUse = (actor: Actor.Implementation, item: Item.Implementation): boolean => activates(item) || usesOf(actor, item).length > 0;

/**
 * Use: takes one of its limited uses, does what the system does for it, then posts its card. One that cannot be used posts
 * nothing. `uses`: the one use of a species trait or class ability, whose item has others.
 */
export async function useAbility(actor: Actor.Implementation, item: Item.Implementation, uses: UseNow[] = usesOf(actor, item)): Promise<void> {
  await unlessBusy(item, async () => {
    const use = uses.length ? await pickUse(item, uses) : null;
    if (uses.length && !use) return;
    if (activates(item) && !(await useLightsaberDefense(actor, item))) return;
    if (use) await spendUse(actor, item, use);
    await postItem(actor, item, use);
  });
}

/**
 * Send to chat, and the card of a Use: posts an item's name, action and text to chat, spoken by the character. With `use`,
 * a species trait or class ability posts its own text and not its item's, and one action of several is named.
 */
export async function postItem(actor: Actor.Implementation, item: Item.Implementation, use: UseNow | null = null): Promise<ChatMessage.Implementation | null> {
  const part = use && (item.type === "species" || item.type === "class");
  const data = part ? { description: textOf(item, use.name), action: use.action } : item.system as { description?: string; action?: string };
  const name = part ? use.name : `${nameWithChoice(item)}${use?.name && use.name !== item.name ? `: ${use.name}` : ""}`;
  const idle = idleMark(item.type, item.name);
  const note = ignoreNote(item.type, item.name, data.description ?? "");
  const message = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: actor as Actor.Stored }),
    flavor: `${escape(name)}${data.action ? ` (${escape(data.action)})` : ""}`,
    content: `<div class="card-title"><h4>${escape(name)}${idle && ` ${idle}`}</h4><div class="tags">${data.action ? tagHtml(data.action) : ""}</div></div><div class="holocron-item">${POSTS[item.type]?.(item, actor) ?? data.description ?? ""}${note ? `<p class="hint">${note}</p>` : ""}</div>`,
    flags: { holocron: { item: { uuid: item.uuid }, art: item.img } },
  } as never, chatMode());
  return (message as ChatMessage.Implementation | undefined) ?? null;
}
