import { FLAT_FOOTED, STANCE } from "../config/conditions.ts";
import { untyped, type Modifier } from "./modifiers.ts";

/** The modifier of an ability score of 0, which Helpless gives Dexterity and Unconscious gives Wisdom. */
export const SCORE_ZERO = -5;

/**
 * A creature's statuses with the ones they bring: an unconscious creature falls prone and is helpless
 * (core rulebook, pages 146 and 159), and "a Dying character is Helpless" (episode-vii, Combat).
 */
export function conditionsOf(statuses: Iterable<string>): ReadonlySet<string> {
  const all = new Set(statuses);
  if (all.has("unconscious")) all.add("helpless").add("prone");
  if (all.has("dying")) all.add("helpless");
  return all;
}

const first = (all: ReadonlySet<string>, names: Record<string, string>): string | null =>
  Object.entries(names).find(([id]) => all.has(id))?.[1] ?? null;

/**
 * What takes the Dexterity bonus off Reflex Defense, or null. Pinned: the Pin feat. Immobilized and
 * Flat-footed: Uncanny Dodge I keeps the bonus while flat-footed, "You still lose your Dexterity bonus
 * ... if you are Immobilized". Helpless replaces the whole term instead (SCORE_ZERO).
 */
export const dexterityDenied = (all: ReadonlySet<string>, uncannyDodge: boolean): string | null =>
  first(all, { pinned: "Pinned", immobilized: "Immobilized", ...(uncannyDodge ? {} : { [FLAT_FOOTED]: "Flat-footed" }) });

/** What stops the creature moving, or null. Grabbed: "it cannot move until it breaks the grab" (core rulebook, page 153). */
export const stopped = (all: ReadonlySet<string>): string | null =>
  first(all, { dead: "Dead", unconscious: "Unconscious", helpless: "Helpless", pinned: "Pinned", immobilized: "Immobilized", grabbed: "Grabbed" });

/**
 * What stops reactions and Attacks of Opportunity, or null. Defensive Stance: "you cannot take Actions,
 * Reactions, or Attack, including making Attacks of Opportunity" (episode-vii, Combat). Flat-footed is
 * not here: Combat Reflexes lets it make them (rules/opportunity.ts).
 */
export const cannotReact = (all: ReadonlySet<string>): string | null =>
  first(all, { dead: "Dead", unconscious: "Unconscious", helpless: "Helpless", pinned: "Pinned", [STANCE]: "Defensive Stance" });

/** What keeps a character from Second Wind, or null: "You must be conscious and not helpless in order to Second Wind" (episode-vii, Healing). */
export const cannotWind = (all: ReadonlySet<string>): string | null =>
  first(all, { dead: "Dead", dying: "Dying", unconscious: "Unconscious", helpless: "Helpless" });

/**
 * The attacker's own penalties. Prone: "-5 penalty on melee attack rolls" (core rulebook, page 161).
 * Grabbed: "-2 penalty on attack rolls unless it uses a natural weapon or a light weapon" (page 153);
 * it is on weapons used in both hands (rulings.md, Combat). `hands`: how many the attack takes.
 */
export const attackPenalties = (all: ReadonlySet<string>, category: string, hands: number): Modifier[] => [
  ...(all.has("prone") && category === "melee" ? [untyped("Prone", -5)] : []),
  ...(all.has("grabbed") && hands > 1 ? [untyped("Grabbed", -2)] : []),
];

/**
 * What an attack gains or loses against this target. Prone: melee +5, ranged -5 (core rulebook, page
 * 161). Helpless: melee +5, "equivalent to attacking a prone target", so the two do not add up; "A
 * ranged attack gets no special bonus" (page 159).
 */
export function attackOn(all: ReadonlySet<string>, category: string): Modifier | null {
  if (category === "melee") return all.has("prone") ? untyped("Prone", 5) : all.has("helpless") ? untyped("Helpless", 5) : null;
  return all.has("prone") ? untyped("Prone", -5) : null;
}
