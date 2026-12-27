/**
 * Flat-footed, a status set by hand from the token's status menu or the sheet's Effects tab: "You can't
 * apply your Dexterity bonus (if any) to your Reflex Defense while flat-footed" (core rulebook, page
 * 149). It also stops Lightsaber Defense's bonus, Dueling Stance's Block and Deflect, and, without
 * Combat Reflexes, Attacks of Opportunity.
 *
 * It lasts until it is turned off. After a surprise round it ends at the first regular turn, and
 * Foundry does not record which round was the surprise round.
 */
export const FLAT_FOOTED = "flatFooted";

export const isFlatFooted = (actor: { statuses: ReadonlySet<string> }): boolean => actor.statuses.has(FLAT_FOOTED);

export function registerFlatFooted(): void {
  CONFIG.statusEffects.push({ id: FLAT_FOOTED, name: "Flat-footed", img: "systems/holocron/icons/flat-footed.svg" } as never);
}
