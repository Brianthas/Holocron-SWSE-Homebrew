import { TOKEN_SQUARES, type SizeKey } from "./config/sizes.ts";
import type { CharacterModel } from "./data/actor/character.ts";
import { isStatted } from "./data/actor/kinds.ts";

/** What a prototype token and a placed token share here. */
interface Sized { width: number; height: number; depth: number; flags: Record<string, unknown> }

/** A token takes its size from its actor unless its own config says otherwise. */
export const sizeLinked = (token: unknown): boolean =>
  ((token as Sized).flags["holocron"] as { linkToActorSize?: boolean } | undefined)?.linkToActorSize !== false;

/** The actor's size in squares, on each axis; null for an actor with no size. */
export function squaresOf(actor: Actor.Implementation | null | undefined): number | null {
  const size = (actor?.system as { size?: SizeKey } | undefined)?.size;
  return size ? TOKEN_SQUARES[size] : null;
}

const needs = (token: unknown, squares: number): boolean => {
  const t = token as Sized;
  return sizeLinked(token) && (t.width !== squares || t.height !== squares || t.depth !== squares);
};

/**
 * Brings an actor's prototype token and its tokens on every scene to the actor's size. The size is
 * stored on them, so what Foundry places, previews and shows in the config is the same number.
 * Nothing is written when they already match.
 */
export async function syncTokenSize(actor: Actor.Implementation): Promise<void> {
  if (actor.pack) return;
  const own = squaresOf(actor);
  if (own === null) return;
  if (!actor.isToken && needs(actor.prototypeToken, own)) {
    // The update calls this again through its hook, for the placed tokens.
    await actor.update({ prototypeToken: { width: own, height: own, depth: own } } as never);
    return;
  }
  for (const scene of game.scenes ?? []) {
    const moves: Record<string, unknown> = {};
    for (const token of scene.tokens) {
      if (actor.isToken ? token !== actor.token : token.actorId !== actor.id) continue;
      // An unlinked token's own actor can be another size than the one it came from.
      const squares = squaresOf(token.actor as Actor.Implementation | null);
      if (squares !== null && needs(token, squares) && token.id) moves[token.id] = { dimensions: { width: squares, height: squares, depth: squares } };
    }
    // Core's resize: the centre stays where it was, and walls do not stop it.
    if (Object.keys(moves).length) await scene.moveTokens(moves as never, { animate: false } as never);
  }
}

/** One client writes: the active GM's, or without one the client that made the change. */
export const isWriter = (userId: string): boolean => (game.users.activeGM?.id ?? userId) === game.user.id;

/** A new character's token: linked, friendly, sighted, with its name and bars shown to its owners. */
const characterToken = (): Record<string, unknown> => ({
  actorLink: true,
  disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY,
  "sight.enabled": true,
  displayName: CONST.TOKEN_DISPLAY_MODES.OWNER,
  displayBars: CONST.TOKEN_DISPLAY_MODES.OWNER,
});
/** A companion's token is a character's: one creature, with one set of hit points. */
export const companionToken = (): Record<string, unknown> => ({ ...characterToken(), appendNumber: false });
/** An NPC's: each one placed is its own creature, hostile and numbered. */
export const npcToken = (): Record<string, unknown> => ({
  ...characterToken(), actorLink: false, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE, "sight.enabled": false, appendNumber: true,
});

/** Adds "Size from the actor" to core's token config windows, under their size fields. */
function renderSizeLink(app: { actor?: Actor.Implementation | null; token?: unknown }, html: HTMLElement): void {
  const squares = squaresOf(app.actor);
  const width = html.querySelector<HTMLInputElement>('input[name="width"]');
  const group = width?.closest(".form-group");
  // The appearance part is redrawn on its own, so ours is still there when another part was.
  if (squares === null || !group || !app.token || html.querySelector(".hc-token-size")) return;
  const fields = ["width", "height", "depth"].map((name) => html.querySelector<HTMLInputElement>(`input[name="${name}"]`)).filter((i) => i !== null);
  const row = document.createElement("div");
  row.className = "form-group hc-token-size";
  row.innerHTML = `
    <label for="${width!.id}-link">Size from the actor</label>
    <div class="form-fields"><input type="checkbox" id="${width!.id}-link" name="flags.holocron.linkToActorSize" ${sizeLinked(app.token) ? "checked" : ""}></div>
    <p class="hint">${foundry.utils.escapeHTML(app.actor?.name ?? "")} is ${(app.actor?.system as { size: string }).size}: ${squares} by ${squares}. Off, the size is set by hand.</p>`;
  const box = row.querySelector("input")!;
  const lock = () => {
    for (const field of fields) {
      field.disabled = box.checked;
      if (box.checked) field.value = String(squares);
    }
  };
  box.addEventListener("change", lock);
  lock();
  group.after(row);
}

/**
 * A number typed on a token's hit point bar: like the sheet's box, it can take hit points below 0,
 * which core stops at 0. Hooked to modifyTokenAttribute, whose updates it changes.
 */
function onBarEntry(
  { attribute, value, isDelta, isBar }: { attribute: string; value: number; isDelta: boolean; isBar: boolean }, updates: Record<string, unknown>, actor: Actor.Implementation,
): void {
  if (!isBar || attribute !== "hp" || !isStatted(actor)) return;
  const { hp, hpMax } = actor.system as CharacterModel;
  updates["system.hp.value"] = Math.min(isDelta ? hp.value + value : value, hpMax.total);
}

export function registerTokens(): void {
  CONFIG.Actor.trackableAttributes = { character: { bar: ["hp", "forcePoints"], value: [] }, npc: { bar: ["hp", "forcePoints"], value: [] } } as never;
  Hooks.on("modifyTokenAttribute", onBarEntry as never);

  // Only what the creation data leaves out: a duplicate or an import keeps its own token.
  Hooks.on("preCreateActor", (actor: Actor.Implementation, data: { prototypeToken?: object | null }) => {
    if (!isStatted(actor)) return;
    const npc = actor.type !== "character";
    // An NPC starts at full hit points: it has a maximum before it has a class.
    if (npc && !foundry.utils.hasProperty(data, "system.hp.value")) actor.updateSource({ system: { hp: { value: (actor.system as CharacterModel).hpMax.total } } } as never);
    const missing = Object.entries(npc ? npcToken() : characterToken()).filter(([key]) => !foundry.utils.hasProperty(data.prototypeToken ?? {}, key));
    if (missing.length) actor.updateSource({ prototypeToken: foundry.utils.expandObject(Object.fromEntries(missing)) } as never);
  });

  // A token named after its actor follows a new name, where core keeps the old one. A name of its own stays.
  Hooks.on("preUpdateActor", ((actor: Actor.Implementation, changed: { name?: string }, options: { holocronRenamed?: string }) => {
    const old = actor._source.name;
    if (!isStatted(actor) || !changed.name || changed.name === old) return;
    options.holocronRenamed = old;
    if (actor.prototypeToken.name === old && !foundry.utils.hasProperty(changed, "prototypeToken.name")) foundry.utils.setProperty(changed, "prototypeToken.name", changed.name);
  }) as never);
  Hooks.on("updateActor", ((actor: Actor.Implementation, _changed: unknown, { holocronRenamed: old }: { holocronRenamed?: string }, userId: string) => {
    if (old === undefined || actor.isToken || !isWriter(userId)) return;
    for (const scene of game.scenes ?? []) {
      const renamed = scene.tokens.filter((t) => t.actorLink && t.actorId === actor.id && t.name === old).map((t) => ({ _id: t.id, name: actor.name }));
      if (renamed.length) void scene.updateEmbeddedDocuments("Token", renamed as never);
    }
  }) as never);

  const sync = (actor: Actor.Implementation | null | undefined, userId: string) => {
    if (actor && isWriter(userId)) void syncTokenSize(actor);
  };
  Hooks.on("createActor", ((actor: Actor.Implementation, _options: unknown, userId: string) => sync(actor, userId)) as never);
  Hooks.on("updateActor", ((actor: Actor.Implementation, _changed: unknown, _options: unknown, userId: string) => sync(actor, userId)) as never);
  // The size comes from the species.
  const onItem = (item: Item.Implementation, userId: string) => {
    if (item.type === "species") sync(item.actor as Actor.Implementation | null, userId);
  };
  Hooks.on("createItem", ((item: Item.Implementation, _options: unknown, userId: string) => onItem(item, userId)) as never);
  Hooks.on("deleteItem", ((item: Item.Implementation, _options: unknown, userId: string) => onItem(item, userId)) as never);
  Hooks.on("updateItem", ((item: Item.Implementation, _changed: unknown, _options: unknown, userId: string) => onItem(item, userId)) as never);
  // A placed token linked again in its config.
  Hooks.on("updateToken", ((token: TokenDocument.Implementation, changed: { flags?: { holocron?: unknown } }, _options: unknown, userId: string) => {
    if (changed.flags?.holocron) sync(token.actor as Actor.Implementation | null, userId);
  }) as never);

  for (const name of ["renderTokenConfig", "renderPrototypeTokenConfig"]) Hooks.on(name as never, renderSizeLink as never);
}

/** The bar path system.json gave tokens up to v0.0.1, which names no field of the character. */
const OLD_BAR = "resources.forcePoints";

/** Migration 1: tokens made by v0.0.1 get the Force Point bar's real path, and their actor's size. */
export async function migrateTokens(): Promise<void> {
  for (const actor of game.actors ?? []) {
    if (actor.type !== "character") continue;
    if (actor.prototypeToken.bar2.attribute === OLD_BAR) await actor.update({ prototypeToken: { bar2: { attribute: "forcePoints" } } } as never);
    await syncTokenSize(actor as Actor.Implementation);
  }
  for (const scene of game.scenes ?? []) {
    const updates = scene.tokens.filter((t) => t.bar2.attribute === OLD_BAR).map((t) => ({ _id: t.id, bar2: { attribute: "forcePoints" } }));
    if (updates.length) await scene.updateEmbeddedDocuments("Token", updates as never);
  }
}
