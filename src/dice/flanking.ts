import { untyped, type Modifier } from "../rules/modifiers.ts";
import { opportunities } from "./opportunity.ts";

/**
 * Flanking: +2 on melee attacks with an ally directly opposite, never on ranged ones (core rulebook, page 159). The
 * player sets it with a switch; nothing reads positions. A world setting takes the switch away.
 */
const SETTING = "flanking";
export const FLANKING: Modifier = untyped("Flanking", 2);

export const flankingUsed = (): boolean => game.settings.get("holocron", SETTING);

export function registerFlanking(redraw: () => void): void {
  game.settings.register("holocron", SETTING, {
    name: "Flanking",
    hint: "Shows the Flanking switch on attacks: +2 to a melee attack. Off, no attack offers it.",
    scope: "world",
    config: true,
    type: new foundry.data.fields.BooleanField({ initial: true }),
    default: true,
    onChange: redraw,
  } as never);
}

/** Switched on on this client, by actor uuid, with the turn it was switched on in. It holds until that turn ends or it is switched off. */
const switched = new Map<string, string>();

export const flankingSwitch = (actor: Actor.Implementation): boolean =>
  flankingUsed() && switched.get(actor.uuid ?? "") === opportunities(actor).moment;

export function clickFlanking(actor: Actor.Implementation): void {
  const key = actor.uuid ?? "";
  if (flankingSwitch(actor)) switched.delete(key);
  else switched.set(key, opportunities(actor).moment);
}

/** What the switch adds to an attack of this category now. */
export const flankingTerms = (actor: Actor.Implementation, category: string): Modifier[] =>
  (category === "melee" && flankingSwitch(actor) ? [FLANKING] : []);

/** What a floating saber's own switch adds (apps/direct-sabers.ts). */
export const saberFlanking = (flanks: boolean): Modifier[] => (flanks && flankingUsed() ? [FLANKING] : []);
