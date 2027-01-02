import { dialogWindow } from "./apps/window.ts";
import { actionTag } from "./config/actions.ts";
import type { CharacterModel } from "./data/actor/character.ts";
import { abilityText, afterClick, USE_ITEMS, usesLeft, useTotal, type Per, type Use, type UseData } from "./rules/uses.ts";
import { inTurn } from "./sheets/in-turn.ts";

type Item_ = Item.Implementation;
type Actor_ = Actor.Implementation;

/** Using one also takes one of another: Channel Rage "counts as using your Rage ability for that day". */
const ALSO_TAKES: Record<string, string> = { "Channel Rage": "Rage" };

const storedUses = (item: Item_): Use[] => (item.system as { uses?: Use[] }).uses ?? [];

function useData(actor: Actor_): UseData {
  const s = actor.system as CharacterModel;
  const taken = (name: string) => actor.items.filter((i) => (i.type === "feat" || i.type === "talent") && i.name === name).length;
  return { level: s.level, levelIn: s.levelIn, dex: s.scores.dex.mod, has: Object.fromEntries(Object.entries(USE_ITEMS).map(([key, name]) => [key, taken(name)])) };
}

/** One limited use of an item as `actor` has it. `index` is its place in the item's list. */
export interface UseNow extends Use { index: number; total: number; left: number }

/** An item's limited uses. One whose count is 0 for this character (half of one Agent level) is left out. */
export function usesOf(actor: Actor_, item: Item_): UseNow[] {
  const stored = storedUses(item);
  if (!stored.length) return [];
  const data = useData(actor);
  return stored.map((u, index) => {
    const total = useTotal(u.max, data, (expression) => Roll.safeEval(expression));
    return { ...u, index, total, left: usesLeft(total, u.spent) };
  }).filter((u) => u.total > 0);
}

const PER_LABELS: Record<Per, string> = { encounter: "per encounter", day: "per day" };

/** The marks beside a name (templates/sheet/uses.hbs): dots for per encounter, triangles for per day. */
export function marksOf(actor: Actor_, item: Item_, uses = usesOf(actor, item)) {
  return (Object.keys(PER_LABELS) as Per[]).flatMap((per) => {
    const marks = uses.filter((u) => u.per === per).flatMap((u) => Array.from({ length: u.total }, (_, mark) => {
      const on = mark < u.left;
      return { itemId: item.id, use: u.index, mark, on, label: `${u.name || item.name}${u.total > 1 ? ` ${mark + 1}` : ""}: ${on ? "ready" : "used"}` };
    }));
    return marks.length ? [{ day: per === "day", label: PER_LABELS[per], marks }] : [];
  });
}

async function writeSpent(item: Item_, index: number, next: (spent: number) => number): Promise<void> {
  await inTurn(item, async () => {
    const stored = item.toObject().system as unknown as { uses: Use[] }, now = stored.uses[index];
    if (!now) return;
    const spent = next(now.spent);
    if (spent !== now.spent) await item.update({ "system.uses": stored.uses.map((u, i) => (i === index ? { ...u, spent } : u)) } as never);
  });
}

/** A click on a mark: a lit one is used up, a dark one is given back (a Force Point can recover one; rulings.md, The Force). */
export async function clickMark(actor: Actor_, target: HTMLElement): Promise<void> {
  const { itemId = "", use = "", mark = "" } = target.dataset;
  const item = actor.items.get(itemId) as Item_ | undefined;
  const now = item && usesOf(actor, item).find((u) => u.index === Number(use));
  // Lit as it is shown when clicked: a second quick click is read before the first is saved.
  if (item && now) await writeSpent(item, now.index, (spent) => afterClick(now.total, spent, Number(mark) < now.left));
}

/** Takes one use, and one of what it counts as. */
export async function spendUse(actor: Actor_, item: Item_, use: UseNow): Promise<void> {
  await writeSpent(item, use.index, (spent) => Math.min(use.total, spent + 1));
  const also = ALSO_TAKES[item.name];
  if (!also) return;
  for (const other of actor.items.contents as Item_[]) {
    const now = usesOf(actor, other).find((u) => (u.name || other.name) === also);
    if (now) return writeSpent(other, now.index, (spent) => Math.min(now.total, spent + 1));
  }
}

/**
 * Which use a click on Use takes: the only one, or the player's pick of those with one left. Null when none is left, which
 * a notice says, or when the pick was called off.
 */
export async function pickUse(item: Item_, uses: UseNow[]): Promise<UseNow | null> {
  const ready = uses.filter((u) => u.left > 0);
  if (!ready.length) {
    const back = uses.every((u) => u.per === "day") ? "a rest" : "the end of the combat, or a rest,";
    ui.notifications?.warn(`${uses.length === 1 && uses[0]?.name || item.name} has no uses left. They come back with ${back} or by clicking a mark.`);
    return null;
  }
  if (uses.length === 1) return ready[0] ?? null;
  const picked = await foundry.applications.api.DialogV2.wait({
    renderOptions: dialogWindow(), window: { title: item.name }, content: "<p>Which one do you use?</p>", rejectClose: false,
    buttons: ready.map((u, i) => ({ action: `use-${u.index}`, label: u.name || item.name, default: i === 0, callback: () => u.index })),
  } as never) as unknown;
  return ready.find((u) => u.index === picked) ?? null;
}

/** Every use limited by `pers` is ready again. Returns what came back, by name. */
export async function restoreUses(actor: Actor_, pers: readonly Per[]): Promise<string[]> {
  const back: string[] = [], updates: object[] = [];
  for (const item of actor.items.contents as Item_[]) {
    const stored = (item.toObject().system as unknown as { uses?: Use[] }).uses ?? [];
    const spent = stored.filter((u) => u.spent > 0 && pers.includes(u.per));
    if (!spent.length) continue;
    back.push(...(["species", "class"].includes(item.type) ? spent.map((u) => u.name) : [item.name]));
    updates.push({ _id: item.id, "system.uses": stored.map((u) => (spent.includes(u) ? { ...u, spent: 0 } : u)) });
  }
  if (updates.length) await actor.updateEmbeddedDocuments("Item", updates as never);
  return back;
}

/** The text of a species trait or class ability, from its item. */
export function textOf(item: Item_, name: string): string {
  const s = item.system as { description?: string; traits?: { name: string; description: string }[] };
  return s.traits?.find((t) => t.name === name)?.description ?? abilityText(s.description ?? "", name);
}

/**
 * The species traits and class abilities with limited uses, which are no items of their own. `id` names one among a sheet's
 * rows and pins, where the others have their item's id.
 */
export const abilitiesOf = (actor: Actor_): { id: string; name: string; item: Item_; use: UseNow }[] =>
  (actor.items.contents as Item_[]).filter((i) => i.type === "species" || i.type === "class").flatMap((item) =>
    usesOf(actor, item).map((use) => ({ id: `${item.id}:${use.name}`, name: `${use.name} (${item.name})`, item, use })));

export const abilityOf = (actor: Actor_, id: string) => abilitiesOf(actor).find((a) => a.id === id);

/** One as a row of a sheet, with its text when it is `open`. */
export async function abilityRow(actor: Actor_, { id, name, item, use }: ReturnType<typeof abilitiesOf>[number], open: boolean) {
  return {
    id, name, action: actionTag(use.action), does: true, uses: marksOf(actor, item, [use]),
    text: open ? await foundry.applications.ux.TextEditor.implementation.enrichHTML(textOf(item, use.name), { relativeTo: item } as never) : null,
  };
}
