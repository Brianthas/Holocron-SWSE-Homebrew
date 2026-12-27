import { total, untyped, type Breakdown } from "./modifiers.ts";

/**
 * Attacks of Opportunity a character can make each round: one, plus the Dexterity modifier with
 * Combat Reflexes. Core rulebook p. 83: "you may make a number of additional attacks of opportunity
 * equal to your Dexterity modifier"; "A character without the Combat Reflexes feat can make only one
 * attack of opportunity per round". A negative modifier takes none away. The count starts again at
 * the start of the character's own turn (rulings.md, Combat). Without the feat you "can't make attacks of
 * opportunity while flat-footed". `barred` names a condition that allows none (rules/conditions.ts).
 */
export const opportunitiesPerRound = (dexMod: number, combatReflexes: boolean, { flatFooted = false, barred = null }: { flatFooted?: boolean; barred?: string | null } = {}): Breakdown =>
  barred ? total([untyped(barred, 0)]) : flatFooted && !combatReflexes ? total([untyped("Flat-footed", 0)]) : total([untyped("Everyone", 1), ...(combatReflexes ? [untyped("Combat Reflexes (DEX)", Math.max(0, dexMod))] : [])]);

/**
 * Whether the sheet's Attack of Opportunity switch is on. It sets itself on another combatant's turn
 * while one is left this round, and off otherwise; `clicked` is the player's own setting, which wins.
 */
export const opportunityOn = ({ clicked, othersTurn, left }: { clicked: boolean | null; othersTurn: boolean; left: number }): boolean =>
  clicked ?? (othersTurn && left > 0);
