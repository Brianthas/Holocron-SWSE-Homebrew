/** "Defensive Stance is a Full-Round Action which provides a +5 bonus to Defenses" (episode-vii, Combat); untyped. */
export const STANCE_BONUS = 5;

export const STANCE = "defensiveStance";
export const FLAT_FOOTED = "flatFooted";

/**
 * The conditions set by hand, from the token's status menu or the sheet's Effects tab. Each lasts until
 * it is turned off. `text` is its row on the Effects tab; what it does is in rules/conditions.ts, except
 * the stance's bonus, which its effect carries (effects/conditions.ts).
 */
export const CONDITIONS = [
  { id: STANCE, name: "Defensive Stance", img: "icons/svg/shield.svg", text: `+${STANCE_BONUS} to all Defenses; no actions, reactions or attacks` },
  { id: FLAT_FOOTED, name: "Flat-footed", img: "systems/holocron/icons/flat-footed.svg", text: "No Dexterity bonus to Reflex, no Block or Deflect" },
  { id: "grabbed", name: "Grabbed", img: "icons/svg/net.svg", text: "Speed 0; -2 to attacks, except unarmed and with Light weapons" },
  { id: "helpless", name: "Helpless", img: "icons/svg/paralysis.svg", text: "Dexterity counts as 0 for Reflex; melee attacks against you +5; no actions" },
  { id: "immobilized", name: "Immobilized", img: "icons/svg/trap.svg", text: "Speed 0; no Dexterity bonus to Reflex" },
  { id: "pinned", name: "Pinned", img: "icons/svg/padlock.svg", text: "Speed 0; no Dexterity bonus to Reflex; no actions" },
  { id: "prone", name: "Prone", img: "icons/svg/falling.svg", text: "-5 to melee attacks; melee attacks against you +5, ranged -5" },
  { id: "unconscious", name: "Unconscious", img: "icons/svg/unconscious.svg", text: "Prone and Helpless; Wisdom counts as 0 for Will" },
] as const;
