import { accentOf, applyAccent } from "../appearance.ts";
import type { CharacterModel, WeaponData } from "../data/actor/character.ts";
import { rollAttack } from "../dice/attack.ts";
import { flankingUsed, saberFlanking } from "../dice/flanking.ts";
import { opportunities } from "../dice/opportunity.ts";
import { forceLeft } from "../dice/points.ts";
import { unlessBusy } from "../sheets/in-turn.ts";
import { crystalTerms } from "../rules/crystals.ts";
import { KINETIC_REACH, kineticPoint } from "../rules/kinetic-combat.ts";
import { redrawAttacks } from "../sheets/attack-buttons.ts";
import { breakdownHtml, signed } from "../sheets/breakdown.ts";
import { besides, bladeColour, distanceBetween, endKinetic, isFoe, kineticOf, leftText, movesLeft, removeTokens, saberOf, sabersOf, tokenOf } from "./sabers.ts";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

type Token = TokenDocument.Implementation;
type Owner = Actor.Implementation;

/** What is picked for a character's sabers on this client. `met`: the target is one the saber's crystal is against. `twice` is the one saber whose attack rolls 2d20 for a Force Point. */
interface Picks { target: Map<string, string>; flanks: Set<string>; met: Set<string>; twice: string | null }
const picks = new Map<string, Picks>();
const picksOf = (actor: Owner): Picks => {
  const key = actor.uuid ?? "";
  if (!picks.has(key)) picks.set(key, { target: new Map(), flanks: new Set(), met: new Set(), twice: null });
  return picks.get(key)!;
};
const NOBODY = "none";

const idOf = (actor: Owner) => `holocron-sabers-${(actor.uuid ?? "").replaceAll(".", "-")}`;

/** Opens the character's Floating Sabers window. */
export function openSabers(actor: Owner): void {
  const open = foundry.applications.instances.get(idOf(actor)) as SabersWindow | undefined;
  void (open ?? new SabersWindow(actor)).render({ force: true });
}

/** The window for a character's floating sabers (mockup 9). Their tokens are moved on the map, like any other. */
class SabersWindow extends HandlebarsApplicationMixin(ApplicationV2) {
  static override DEFAULT_OPTIONS = {
    classes: ["holocron", "hc-sabers"],
    position: { width: 440 },
    window: { title: "Floating Sabers", resizable: true },
    actions: {
      attack: SabersWindow.#attack, dismiss: SabersWindow.#dismiss, remove: SabersWindow.#remove, opportunity: SabersWindow.#opportunity,
    },
  };

  static override PARTS = {
    list: { template: "systems/holocron/templates/kinetic/sabers.hbs", scrollable: [""] },
    foot: { template: "systems/holocron/templates/kinetic/foot.hbs" },
  };

  readonly actor: Owner;

  constructor(actor: Owner) {
    super({ id: idOf(actor) } as never);
    this.actor = actor;
  }

  /** The creature picked for a saber: the one chosen while it is still beside it, else the first enemy there. */
  #target(saber: Token, near: Token[], owner: Token | null): Token | null {
    const chosen = picksOf(this.actor).target.get(saber.id ?? "");
    if (chosen === NOBODY) return null;
    return near.find((t) => t.id === chosen) ?? near.find((t) => isFoe(t, owner)) ?? null;
  }

  /** Each saber with its Lightsaber and target, as things stand now. */
  #sabers() {
    const owner = tokenOf(this.actor, game.scenes?.get(kineticOf(this.actor)?.scene ?? ""));
    return sabersOf(this.actor).flatMap((token) => {
      const item = saberOf(token);
      const near = besides(token, owner);
      return item ? [{ token, item, near, owner, target: this.#target(token, near, owner) }] : [];
    });
  }

  override async _prepareContext() {
    const { actor } = this;
    const s = actor.system as CharacterModel;
    const p = picksOf(actor);
    const state = kineticOf(actor);
    const point = state?.point === true;
    const { left } = opportunities(actor);
    const sabers = this.#sabers().map(({ token, item, near, owner, target }) => {
      const id = token.id ?? "";
      const data = item.system as unknown as WeaponData;
      const flanks = p.flanks.has(id);
      const against = crystalTerms(data, "attack").find((m) => m.condition), met = p.met.has(id);
      const attack = s.floatingAttackFor(data, [...saberFlanking(flanks), ...kineticPoint(point)], met);
      const damage = s.floatingDamageFor(data);
      const squares = movesLeft(token);
      const moves = squares === null ? null : leftText(squares);
      const away = owner ? distanceBetween(owner, token) : null;
      return {
        id, name: item.name, img: item.img, colour: bladeColour(item), away, moves: moves && `${moves.total} ${moves.units}`, tooFar: squares !== null && squares < 0,
        targets: near.map((t) => ({ id: t.id, name: t.name, selected: t === target })), nobody: !target, attacks: target !== null,
        attack: `1d20 ${signed(attack.total).replace(/^([+-])/, "$1 ")}`, attackTooltip: breakdownHtml("Attack", attack), damage: damage.formula, damageTooltip: breakdownHtml("Damage", damage.flat),
        flanks, twice: p.twice === id, against: against ? { label: against.label, value: signed(against.value), condition: against.condition, on: met } : null,
      };
    });
    return {
      rootId: this.id, owner: actor.name, sabers, limit: state?.moves, reach: KINETIC_REACH, flanking: flankingUsed(),
      attacks: sabers.filter((x) => x.attacks).length, spends: sabers.some((x) => x.twice && x.attacks), left, points: forceLeft(this.actor) > 0,
    } as never;
  }

  override async _onFirstRender(context: object, options: object): Promise<void> {
    await super._onFirstRender(context as never, options as never);
    this.element.addEventListener("change", (event) => {
      const { dataset, value, checked } = event.target as HTMLInputElement;
      const { saber = "", pick } = dataset;
      const p = picksOf(this.actor);
      if (pick === "target") p.target.set(saber, value);
      else if (pick === "flanks" || pick === "met") p[pick][checked ? "add" : "delete"](saber);
      else if (pick === "twice") p.twice = checked ? saber : null;
      else return;
      void this.render();
    });
  }

  override async _onRender(context: object, options: object): Promise<void> {
    await super._onRender(context as never, options as never);
    applyAccent(this.element, accentOf(this.actor));
  }

  /** Redrawn as tokens, turns and the character change; closed once no saber is up, or the character is gone. */
  redrawAttacks(): void {
    if (!sabersOf(this.actor).length) {
      picks.delete(this.actor.uuid ?? "");
      void this.close({ animate: false } as never);
    } else if (this.rendered) void this.render();
  }

  /** One attack for each saber with a target, one after another; the others have only moved. */
  static async #attack(this: SabersWindow): Promise<void> {
    await unlessBusy(this, async () => {
      const p = picksOf(this.actor);
      for (const { token, item, target } of this.#sabers()) {
        const id = token.id ?? "";
        if (target) await rollAttack(this.actor, item, { targets: [target], floating: { flanks: p.flanks.has(id), met: p.met.has(id), twice: p.twice === id } });
      }
      picks.delete(this.actor.uuid ?? "");
      redrawAttacks();
    });
  }

  static async #opportunity(this: SabersWindow, _event: PointerEvent, button: HTMLElement): Promise<void> {
    await unlessBusy(this, async () => {
      const id = button.dataset["saber"];
      const it = this.#sabers().find(({ token }) => token.id === id);
      if (!it?.target) return;
      const p = picksOf(this.actor);
      const made = await rollAttack(this.actor, it.item, { targets: [it.target], opportunity: true, floating: { flanks: p.flanks.has(id ?? ""), met: p.met.has(id ?? ""), twice: p.twice === id } });
      if (made) {
        p.flanks.delete(id ?? "");
        p.met.delete(id ?? "");
        if (p.twice === id) p.twice = null;
      }
      redrawAttacks();
    });
  }

  static async #remove(this: SabersWindow, _event: PointerEvent, button: HTMLElement): Promise<void> {
    await removeTokens(sabersOf(this.actor).filter((t) => t.id === button.dataset["saber"]));
  }

  static async #dismiss(this: SabersWindow): Promise<void> {
    await endKinetic(this.actor, "Dismissed.");
  }
}

/** The open window follows what it shows: tokens moving or going, the character, its items and effects. */
export function registerSabersWindow(): void {
  const redraw = foundry.utils.debounce(() => {
    for (const app of foundry.applications.instances.values()) if (app instanceof SabersWindow) app.redrawAttacks();
  }, 50);
  for (const name of ["moveToken", "createToken", "updateToken", "deleteToken", "updateActor", "updateItem", "createActiveEffect", "deleteActiveEffect"]) Hooks.on(name as never, (() => redraw()) as never);
}
