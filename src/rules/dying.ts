/**
 * Dying (episode-vii, Healing). "Every round, a Dying Character can roll a d20 and on a Natural 20 are no longer
 * dying and have 1 HP. If the character was successfully healed since the end of their last turn by any method
 * (and return to negative HP), they roll with Advantage. If damaged, they also roll with Disadvantage." They
 * "must be healed within a number of rounds equal to their level or else they die", and Treat Injury at DC 15
 * has them "considered healed" with no hit points: "an attempt to rise now", then "advantage for all future
 * rolls (unless damaged again)". The readings behind the rest are in docs/rulings.md, Dying.
 */
export interface Dying {
  /** Rounds passed without healing, one for each round's roll. */
  rounds: number;
  /** Healed, or damaged, since the last roll. */
  healed: boolean;
  damaged: boolean;
  /** Treat Injury at DC 15: advantage on every roll until damaged again. */
  treated: boolean;
  /** The combat in which healing last ended it, so dropping again before the end of the next turn rolls with advantage. */
  combat: string;
}

export const NOT_DYING: Dying = { rounds: 0, healed: false, damaged: false, treated: false, combat: "" };
export const TREAT_DYING_DC = 15;

const down = (hp: number) => hp < 0;

/**
 * What a change of hit points makes of it, or null when it changes nothing. The blow that drops a character is
 * not damage taken while Dying. Any healing starts the rounds again. `combat`: the running combat's id, or "".
 */
export function dyingAfter(now: Dying, before: number, after: number, combat: string): Dying | null {
  if (!down(before)) return down(after) ? { ...NOT_DYING, healed: now.healed && combat !== "" && now.combat === combat } : null;
  if (!down(after)) return { ...NOT_DYING, healed: true, combat };
  if (after > before) return { ...now, rounds: 0, healed: true };
  return after < before ? { ...now, damaged: true, treated: false } : null;
}

/** Both cancel, as nothing says one outweighs the other. */
export function dyingRoll({ healed, damaged, treated }: Dying): { formula: string; how: "advantage" | "disadvantage" | "" } {
  const how = (healed || treated) === damaged ? "" : damaged ? "disadvantage" : "advantage";
  return { formula: how === "" ? "1d20" : how === "advantage" ? "2d20kh" : "2d20kl", how };
}

/** Treat Injury at DC 15, before its roll. */
export const treatedDying = (): Dying => ({ ...NOT_DYING, treated: true });
/** One of the card's switches clicked. Healed is on for Treat Injury too, so off ends both; Damaged on ends the treatment, as lost hit points do. */
export const dyingSwitched = (now: Dying, part: "healed" | "damaged"): Dying =>
  part === "healed" ? { ...now, healed: !(now.healed || now.treated), treated: false } : { ...now, damaged: !now.damaged, treated: now.treated && now.damaged };
/** A round's roll that was no natural 20. */
export const roundPassed = (now: Dying): Dying => ({ ...now, rounds: now.rounds + 1, healed: false, damaged: false });
/** Not healed within "a number of rounds equal to their level". */
export const outOfRounds = (now: Dying, level: number): boolean => now.rounds >= level;
