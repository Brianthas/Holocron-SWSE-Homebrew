import { FX_PRESETS, pictureColour } from "../rules/blades.ts";
import { handsFor, handsFree, type Carry, type CarriedItem } from "../rules/inventory.ts";
import { canFloat, FIRST_MOVE, IMPROVED_KINETIC_COMBAT, KINETIC_REACH, LATER_MOVE, sabersAllowed } from "../rules/kinetic-combat.ts";
import { inTurn } from "../sheets/in-turn.ts";

/**
 * The tokens of floating Lightsabers. A saber token has no actor: it is a marker linked to the character
 * and to one Lightsaber the character owns, both read when needed, so damage aimed at it reaches nobody.
 */

type Token = TokenDocument.Implementation;
type Owner = Actor.Implementation;
type OnScene = Scene.Implementation;

/** A saber token's link: the character (uuid), the Lightsaber (item id), and where that was carried before. */
interface SaberLink { actor: string; item: string; carry: Carry }

/**
 * On the character while the power is up: the scene its sabers are on, whether its Force Point was spent, and
 * how many squares each saber may move this turn.
 */
export interface KineticState { scene: string; point: boolean; moves: number }

/** What our own token changes carry, for the hooks here: `own` moves are not answered, `why` is the reason chat gives. */
interface OurOptions { holocron?: { own?: boolean; why?: string } }
const OWN: OurOptions = { holocron: { own: true } };

const carried = (item: Item.Implementation) => item.system as unknown as CarriedItem & { group?: string };

export const linkOf = (token: object): SaberLink | undefined => (token as { flags?: { holocron?: { saber?: SaberLink } } }).flags?.holocron?.saber;

export function ownerOf(token: object): Owner | null {
  const link = linkOf(token);
  return link ? ((fromUuidSync(link.actor, { strict: false }) as Owner | null) ?? null) : null;
}

export const saberOf = (token: object): Item.Implementation | undefined => ownerOf(token)?.items.get(linkOf(token)?.item ?? "") as Item.Implementation | undefined;

export const kineticOf = (actor: Owner): KineticState | undefined => actor.getFlag("holocron", "kinetic") as KineticState | undefined;

/** The sabers the character has up. */
export function sabersOf(actor: Owner): Token[] {
  const scene = game.scenes?.get(kineticOf(actor)?.scene ?? "");
  return (scene?.tokens.filter((t) => linkOf(t)?.actor === actor.uuid) ?? []) as Token[];
}

/** The Lightsabers that can float, and how many may at once. */
export const floatable = (actor: Owner): Item.Implementation[] => actor.items.filter((i) => i.type === "weapon" && canFloat(carried(i as Item.Implementation))) as Item.Implementation[];
export const saberLimit = (actor: Owner): number => sabersAllowed(actor.items.some((i) => i.type === "feature" && i.name === IMPROVED_KINETIC_COMBAT));

/** The character's token on a scene: of several, the selected one. */
export function tokenOf(actor: Owner, scene: OnScene | null | undefined): Token | null {
  const mine = (scene?.tokens.filter((t) => t.actor?.uuid === actor.uuid) ?? []) as Token[];
  return mine.find((t) => t.object?.controlled) ?? mine[0] ?? null;
}

/** The colour a Lightsaber's blade is drawn in. */
export function bladeColour(item: Item.Implementation): string {
  const own = (item.system as { fx?: { color?: unknown } }).fx?.color ?? (item.actor?.system as { fx?: { saberColor?: unknown } } | undefined)?.fx?.saberColor;
  return String(own ?? pictureColour(item._source.img ?? "") ?? FX_PRESETS[0]![0]);
}

// Distances, in squares.

export interface Place { x: number; y: number; elevation: number; width: number; height: number }
/** Where a token stands. Its own `x` and `y` are where it is drawn, part of the way along while it slides. */
export const placeOf = ({ _source: { x, y, elevation, width, height } }: Token): Place => ({ x, y, elevation, width, height });
type Grid = OnScene["grid"];

/** The centre of each grid space a token covers there; one point in a gridless scene. */
function spaces(grid: Grid, p: Place): [{ x: number; y: number; elevation: number }, ...{ x: number; y: number; elevation: number }[]] {
  const across = grid.isGridless ? 1 : Math.max(1, Math.round(p.width));
  const down = grid.isGridless ? 1 : Math.max(1, Math.round(p.height));
  return Array.from({ length: across * down }, (_, i) => ({
    x: p.x + (((i % across) + 0.5) * p.width * grid.sizeX) / across,
    y: p.y + ((Math.floor(i / across) + 0.5) * p.height * grid.sizeY) / down,
    elevation: p.elevation,
  })) as never;
}

/** The distance between two places, counted the way the scene counts its diagonals. */
export function squaresBetween(grid: Grid, a: Place, b: Place): number {
  const all = spaces(grid, a).flatMap((from) => spaces(grid, b).map((to) => grid.measurePath([from, to] as never, {} as never).distance / grid.distance));
  return Math.round(Math.min(...all) * 10) / 10;
}

/** Next to each other, or in the same space. A diagonal counts, whatever the scene charges for one. */
export function nextTo(grid: Grid, a: Place, b: Place): boolean {
  if (grid.isGridless) return squaresBetween(grid, a, b) <= (a.width + b.width) / 2 + 0.5;
  const level = (p: Place) => Math.floor(p.elevation / grid.distance + 1e-8);
  if (Math.abs(level(a) - level(b)) > 1) return false;
  return spaces(grid, a).some((from) => spaces(grid, b).some((to) => {
    const o = grid.getOffset({ x: from.x, y: from.y });
    const p = grid.getOffset({ x: to.x, y: to.y });
    return (o.i === p.i && o.j === p.j) || grid.testAdjacency(o, p);
  }));
}

const gridOf = (token: Token): Grid => (token.parent as OnScene).grid;
export const distanceBetween = (a: Token, b: Token): number => squaresBetween(gridOf(a), placeOf(a), placeOf(b));

export const isFoe = (token: Token, owner: Token | null): boolean => token.disposition !== (owner?.disposition ?? CONST.TOKEN_DISPOSITIONS.FRIENDLY);

/** The creatures next to a saber that this user can see, without its owner: those on another side first, then by name. */
export function besides(saber: Token, owner: Token | null): Token[] {
  const seen = (t: Token) => game.user.isGM || (!t.hidden && t.object?.visible !== false);
  const near = (saber.parent as OnScene).tokens.filter((t) => Boolean(t.actor) && t.id !== owner?.id && seen(t as Token) && nextTo(gridOf(saber), placeOf(saber), placeOf(t))) as Token[];
  return near.sort((a, b) => Number(isFoe(b, owner)) - Number(isFoe(a, owner)) || a.name.localeCompare(b.name));
}

// Raising them.

/** Spaces around a token to put sabers in: open ones, those another token stands in last. */
function spots(token: Token, count: number): { x: number; y: number }[] {
  const scene = token.parent as OnScene;
  const { grid } = scene;
  const at = placeOf(token);
  if (grid.isGridless) {
    const step = ((at.width + 1) / 2) * grid.size;
    const middle = { x: at.x + ((at.width - 1) / 2) * grid.size, y: at.y + ((at.height - 1) / 2) * grid.size };
    return Array.from({ length: count }, (_, i) => ({ x: middle.x + step * Math.cos((i * 2 * Math.PI) / count), y: middle.y + step * Math.sin((i * 2 * Math.PI) / count) }));
  }
  const key = (o: { i: number; j: number }) => `${o.i}.${o.j}`;
  const covered = (t: Token) => spaces(grid, placeOf(t)).map(({ x, y }) => grid.getOffset({ x, y }));
  const own = covered(token);
  const taken = new Set(scene.tokens.filter((t) => t.id !== token.id).flatMap((t) => covered(t as Token)).map(key));
  const ring = new Map(own.flatMap((o) => grid.getAdjacentOffsets(o)).map((o) => [key(o), o]));
  for (const o of own) ring.delete(key(o));
  const inside = [...ring.values()].filter((o) => { const { x, y } = grid.getCenterPoint(o); return scene.dimensions.sceneRect.contains(x, y); });
  // A space behind a wall is no place to start; with nothing else around, any will do.
  const open = inside.filter((o) => !token.object?.checkCollision(grid.getCenterPoint(o)));
  const sorted = [...(open.length ? open : inside)].sort((a, b) => Number(taken.has(key(a))) - Number(taken.has(key(b))));
  return Array.from({ length: count }, (_, i) => (sorted.length ? grid.getTopLeftPoint(sorted[i % sorted.length]!) : { x: at.x, y: at.y }));
}

/** Puts the Lightsabers on the scene beside the character's token, and out of its hands or pack. */
export async function raiseSabers(actor: Owner, items: Item.Implementation[], point: boolean): Promise<void> {
  const token = tokenOf(actor, canvas?.scene);
  const scene = token?.parent as OnScene | undefined;
  if (!token || !scene) return;
  const places = spots(token, items.length);
  await scene.createEmbeddedDocuments("Token", items.map((item, i) => {
    const { carry } = carried(item);
    const saber: SaberLink = { actor: actor.uuid ?? "", item: item.id ?? "", carry: carry === "floating" ? "carried" : carry };
    return {
      name: item.name, texture: { src: item.img }, ...places[i], elevation: placeOf(token).elevation, level: (token as unknown as { level: string }).level, width: 1, height: 1,
      hidden: token.hidden, disposition: token.disposition, displayName: CONST.TOKEN_DISPLAY_MODES.HOVER, displayBars: CONST.TOKEN_DISPLAY_MODES.NONE,
      lockRotation: true, sight: { enabled: false }, flags: { holocron: { saber } },
    };
  }) as never);
  await actor.setFlag("holocron", "kinetic", { scene: scene.id, point, moves: FIRST_MOVE } as never);
  await actor.updateEmbeddedDocuments("Item", items.map((i) => ({ _id: i.id, "system.carry": "floating" })) as never);
}

// Taking them down. Deleting a token puts its Lightsaber back, and the last one ends the power.

/** Ends the power: every saber's token goes, and chat says why. */
export async function endKinetic(actor: Owner, why: string): Promise<void> {
  if (!kineticOf(actor)) return;
  const tokens = sabersOf(actor);
  if (tokens.length) await removeTokens(tokens, why);
  else await finish(actor, why);
}

export async function removeTokens(tokens: Token[], why?: string): Promise<void> {
  await tokens[0]?.parent?.deleteEmbeddedDocuments("Token", tokens.map((t) => t.id ?? ""), (why ? { holocron: { why } } : {}) as never);
}

async function finish(actor: Owner, why: string): Promise<void> {
  if (!kineticOf(actor)) return;
  await actor.unsetFlag("holocron", "kinetic");
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: actor as Actor.Stored }),
    content: `<div class="holocron holocron-card"><div class="card-title"><h4>Kinetic Combat ends</h4></div><div>${foundry.utils.escapeHTML(why)}</div><div class="hc-live"></div></div>`,
  } as never);
}

/** A saber's token was deleted: its Lightsaber goes back where it was carried, or to the pack when no hand is free. */
async function putBack(token: Token, options: OurOptions): Promise<void> {
  const actor = ownerOf(token);
  const link = linkOf(token);
  if (!actor || !link) return;
  await inTurn(actor, async () => {
    const item = actor.items.get(link.item) as Item.Implementation | undefined;
    if (item && carried(item).carry === "floating") {
      const held = actor.items.filter((i) => i.id !== item.id && ["weapon", "equipment"].includes(i.type)).map((i) => carried(i as Item.Implementation));
      const carry = link.carry === "hands" && handsFor(carried(item)) > handsFree(held) ? "carried" : link.carry;
      await item.update({ "system.carry": carry } as never);
    }
    if (!sabersOf(actor).length) await finish(actor, options.holocron?.why ?? `${token.name} was the last saber up.`);
  });
}

// Moving.

interface Way { x: number; y: number; elevation: number; action?: string; intermediate?: boolean }
interface Movement { origin: Place; destination: Place; passed: { waypoints: Way[] }; pending: { waypoints: Way[] }; constrainOptions?: object }
interface MoveOptions extends OurOptions { movement?: object; _movement?: object; isUndo?: boolean }
interface Shift { x: number; y: number; elevation: number }

/** A path's own waypoints, for something that stands `by` away from what walked it. */
const shifted = (ways: readonly Way[], by: Shift) => ways.filter((w) => !w.intermediate)
  .map((w) => ({ x: w.x + by.x, y: w.y + by.y, elevation: w.elevation + by.elevation, ...(w.action ? { action: w.action } : {}) }));
const between = (a: Shift, b: Shift): Shift => ({ x: a.x - b.x, y: a.y - b.y, elevation: a.elevation - b.elevation });

/** Sabers being taken along by their owner's move, which is not their own movement. */
const following = new Set<string>();

/** Moves saber tokens through walls, along paths by token id. */
async function moveSabers(scene: OnScene, paths: Record<string, object[]>): Promise<void> {
  const ids = Object.keys(paths);
  const movement = Object.fromEntries(ids.map((id) => [id, { waypoints: paths[id], constrainOptions: { ignoreWalls: true, ignoreCost: true } }]));
  for (const id of ids) following.add(id);
  try {
    await scene.updateEmbeddedDocuments("Token", ids.map((_id) => ({ _id })) as never, { movement, ...OWN } as never);
  } finally {
    for (const id of ids) following.delete(id);
  }
}

/** Whether a saber's movement is being counted: its character is in a combat that has started. */
function counted(saber: Token): boolean {
  const actor = ownerOf(saber);
  const id = actor && tokenOf(actor, saber.parent as OnScene)?.id;
  // Every combat, not `token.combatant`: that reads the one open in this user's tracker.
  return Boolean(id) && game.combats!.some((c) => c.started && c.combatants.some((k) => k.tokenId === id));
}

/** The squares a saber may still move this turn, below 0 once it has gone too far. Null out of combat, where nothing is counted. */
export function movesLeft(saber: Token): number | null {
  const state = kineticOf(ownerOf(saber)!);
  if (!state || !counted(saber)) return null;
  const path = saber.movementHistory;
  return left(state, path.length ? saber.measureMovementPath(path as never).distance : 0, gridOf(saber));
}
const left = (state: KineticState, distance: number, grid: Grid) => Math.round((state.moves - distance / grid.distance) * 10) / 10;

/** The character's turn starts: each saber has its movement again. */
export async function renewMoves(actor: Owner): Promise<void> {
  const moved = sabersOf(actor).filter((t) => t._source._movementHistory.length);
  if (moved.length) await moved[0]!.parent!.updateEmbeddedDocuments("Token", moved.map((t) => ({ _id: t.id })) as never, { diff: false, noHook: true, _clearMovementHistory: true } as never);
  await actor.setFlag("holocron", "kinetic", { ...kineticOf(actor)!, moves: LATER_MOVE } as never);
}

/** The tokens moved by the same change. */
const together = (options: MoveOptions) => new Set([...Object.keys(options.movement ?? {}), ...Object.keys(options._movement ?? {})]);

const names = (tokens: Token[]) => tokens.map((t) => t.name).join(" and ");
const tooFar = (far: Token[], actor: Owner) => `${names(far)} went more than ${KINETIC_REACH} squares from ${actor.name}.`;

/** Who a move concerns: the character whose power is up on that scene, and its token. Null for any other token. */
function concerned(token: Token): { actor: Owner; scene: OnScene; owner: Token } | null {
  const saber = Boolean(linkOf(token));
  const actor = saber ? ownerOf(token) : (token.actor as Owner | null);
  const scene = token.parent as OnScene | null;
  if (!actor || !scene || kineticOf(actor)?.scene !== scene.id) return null;
  const owner = tokenOf(actor, scene);
  return owner && (saber || owner.id === token.id) ? { actor, scene, owner } : null;
}

/**
 * After a move, on the client that made it: sabers next to the character go with it, and one more than the
 * power's reach away ends the power. One move after another, so quick steps leave no saber behind.
 */
async function afterMove(token: Token, movement: Movement, options: MoveOptions): Promise<void> {
  const it = options.holocron?.own ? null : concerned(token);
  if (!it) return;
  const { actor, scene, owner } = it;
  const others = together(options);
  await inTurn(token, async () => {
    if (owner.id === token.id) {
      const going = sabersOf(actor).filter((s) => !others.has(s.id ?? "") && nextTo(scene.grid, placeOf(s), movement.origin));
      if (going.length) await moveSabers(scene, Object.fromEntries(going.map((s) => [s.id, shifted(movement.passed.waypoints, between(placeOf(s), movement.origin))])));
    }
    const far = sabersOf(actor).filter((s) => distanceBetween(owner, s) > KINETIC_REACH);
    if (far.length) await endKinetic(actor, tooFar(far, actor));
  });
}

/** Before a move that would end the power: stops it and asks, and makes the move once told to. */
function beforeMove(token: Token, movement: Movement, options: MoveOptions): boolean | undefined {
  const it = options.holocron?.own || options.isUndo ? null : concerned(token);
  if (!it) return undefined;
  const { actor, scene, owner } = it;
  const others = together(options);
  const to = { ...placeOf(token), x: movement.destination.x, y: movement.destination.y, elevation: movement.destination.elevation };
  const past = (other: Token) => !others.has(other.id ?? "") && squaresBetween(scene.grid, to, placeOf(other)) > KINETIC_REACH;
  const far = owner.id !== token.id ? (past(owner) ? [token] : []) : sabersOf(actor).filter((s) => past(s) && !nextTo(scene.grid, placeOf(s), movement.origin));
  if (!far.length) return undefined;
  void askToEnd(token, far, actor, movement);
  return false;
}

async function askToEnd(token: Token, far: Token[], actor: Owner, movement: Movement): Promise<void> {
  const go = await foundry.applications.api.DialogV2.confirm({
    window: { title: "Kinetic Combat would end" },
    content: `<p>${foundry.utils.escapeHTML(`That puts more than ${KINETIC_REACH} squares between ${actor.name} and ${names(far)}, so Kinetic Combat would end.`)}</p>`,
    yes: { label: "Move and end it" }, no: { label: "Stay here", default: true }, rejectClose: false,
  } as never) as unknown;
  if (go !== true || !token.parent?.tokens.has(token.id ?? "")) return;
  const waypoints = shifted([...movement.passed.waypoints, ...movement.pending.waypoints], { x: 0, y: 0, elevation: 0 });
  await endKinetic(actor, tooFar(far, actor));
  // A saber is gone now; the character still makes its move.
  if (!linkOf(token)) await token.parent.updateEmbeddedDocuments("Token", [{ _id: token.id }] as never, { movement: { [token.id ?? ""]: { waypoints, constrainOptions: movement.constrainOptions } } } as never);
}

/** A saber token's name and picture follow its Lightsaber's. */
async function syncLook(actor: Owner): Promise<void> {
  const updates = sabersOf(actor).flatMap((t) => {
    const item = saberOf(t);
    return item && (item.name !== t.name || item.img !== t.texture.src) ? [{ _id: t.id, name: item.name, "texture.src": item.img }] : [];
  });
  if (updates.length) await game.scenes?.get(kineticOf(actor)?.scene ?? "")?.updateEmbeddedDocuments("Token", updates as never);
}

/**
 * Core gives a token with no actor to everyone (common/documents/token.mjs, getUserLevel). A saber's token
 * belongs to its character's owners.
 */
function saberTokenDocument() {
  const Base = foundry.documents.TokenDocument as unknown as new (...args: never[]) => TokenDocument.Implementation;
  const { OWNER, NONE } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
  return class HolocronTokenDocument extends Base {
    override getUserLevel(user: User.Implementation = game.user as User.Implementation) {
      if (!linkOf(this)) return super.getUserLevel(user);
      return user.isGM ? OWNER : (ownerOf(this)?.getUserLevel(user) ?? NONE);
    }
    override get isOwner(): boolean {
      return linkOf(this) ? this.getUserLevel() >= OWNER : super.isOwner;
    }
    /** Core records the movement of combatants only. A saber's counts while its character is one. */
    override _shouldRecordMovementHistory(): boolean {
      return linkOf(this) ? !following.has(this.id ?? "") && counted(this as unknown as Token) : super._shouldRecordMovementHistory();
    }
  };
}

/** The drag ruler of a saber: the squares it has left, red past them. */
function saberRuler() {
  const Base = foundry.canvas.placeables.tokens.TokenRuler;
  type Waypoint = Parameters<InstanceType<typeof Base>["_getSegmentStyle"]>[0];
  const OVER = 0xd03030;
  return class HolocronTokenRuler extends Base {
    #left(waypoint: Waypoint): number | null {
      const owner = ownerOf(this.token.document);
      const state = owner && kineticOf(owner);
      return state ? left(state, waypoint.measurement.distance, gridOf(this.token.document as Token)) : null;
    }
    #red<Style extends object>(waypoint: Waypoint, style: Style): Style {
      return (this.#left(waypoint) ?? 0) < 0 ? { ...style, color: OVER } : style;
    }
    override _getSegmentStyle(waypoint: Waypoint) {
      return this.#red(waypoint, super._getSegmentStyle(waypoint));
    }
    override _getGridHighlightStyle(waypoint: Waypoint, offset: Parameters<InstanceType<typeof Base>["_getGridHighlightStyle"]>[1]) {
      return this.#red(waypoint, super._getGridHighlightStyle(waypoint, offset));
    }
    override _getWaypointLabelContext(...args: Parameters<InstanceType<typeof Base>["_getWaypointLabelContext"]>) {
      const context = super._getWaypointLabelContext(...args);
      const squares = this.#left(args[0]);
      if (context && squares !== null) context.cost = leftText(squares) as never;
      return context;
    }
  };
}

/** Movement left, in words: the number and what it counts. */
export const leftText = (squares: number): { total: string; units: string } =>
  ({ total: String(Math.abs(squares)), units: `${Math.abs(squares) === 1 ? "square" : "squares"} ${squares < 0 ? "too far" : "left"}` });

export function registerSabers(): void {
  CONFIG.Token.documentClass = saberTokenDocument() as never;
  CONFIG.Token.rulerClass = saberRuler() as never;
  const on = (name: string, step: (...args: never[]) => unknown) => Hooks.on(name as never, step as never);
  // The client that made a change answers it, so each is answered once.
  const mine = (userId: string) => userId === game.user.id;

  on("preMoveToken", beforeMove);
  on("moveToken", (token: Token, movement: Movement, options: MoveOptions, user: User.Implementation) => {
    if (user.isSelf) void afterMove(token, movement, options);
  });
  on("deleteToken", (token: Token, options: OurOptions, userId: string) => {
    if (!mine(userId)) return;
    if (linkOf(token)) void putBack(token, options);
    const actor = token.actor as Owner | null;
    const scene = token.parent as OnScene | null;
    if (actor && scene && kineticOf(actor)?.scene === scene.id && !tokenOf(actor, scene)) void endKinetic(actor, `${actor.name} left the scene.`);
  });
  on("deleteScene", (scene: OnScene, _options: unknown, userId: string) => {
    if (mine(userId)) for (const token of scene.tokens) void putBack(token as Token, { holocron: { why: "The scene is gone." } });
  });
  on("deleteItem", (item: Item.Implementation, _options: unknown, userId: string) => {
    const actor = item.actor as Owner | null;
    if (mine(userId) && actor) void removeTokens(sabersOf(actor).filter((t) => linkOf(t)?.item === item.id), `${actor.name} no longer has ${item.name}.`);
  });
  on("deleteActor", (actor: Owner, _options: unknown, userId: string) => {
    if (mine(userId)) void removeTokens(sabersOf(actor));
  });
  on("updateItem", (item: Item.Implementation, _changed: unknown, _options: unknown, userId: string) => {
    if (mine(userId) && item.actor && item.type === "weapon") void syncLook(item.actor as Owner);
  });
  on("updateActor", (actor: Owner, changed: { system?: { fx?: unknown } }, _options: unknown, userId: string) => {
    if (mine(userId) && changed.system?.fx) void syncLook(actor);
  });
}
