/**
 * Force powers that put a bonus on the caster instead of rolling damage (rulings.md, The Force). The
 * bonus is read from the highest band reached by `pattern`. A plain buff lasts until the end of the
 * caster's turn (core expiry "turnEnd"), or until the end of the combat when `extend` is spent. A
 * `next` buff lasts until the caster's next attack uses it (src/dice/buffs.ts).
 * test/power-buffs.test.ts checks each entry against the power's bands.
 */
export interface PowerBuff {
  /** The selectors the bonus applies to. */
  selectors: string[];
  /** The bonus type, lowercase as the packs write it; bonuses of one type do not stack. */
  bonusType: string;
  /** Reads the bonus from a band's text; its first group is the number. */
  pattern: RegExp;
  /** The text's Force Point option that lasts the encounter. */
  extend?: boolean;
  /**
   * A next-attack buff: used up by the caster's next attack roll, unused for `rounds` rounds at most
   * (1: "before the end of your next turn"). `dice` reads the band's extra damage dice; `forceDice`
   * is the Force Point option's; `trance` names the talent that repeats the attack bonus each round.
   */
  next?: { rounds: number; dice: RegExp; forceDice: string; trance: string };
}

export const POWER_BUFFS: Record<string, PowerBuff> = {
  // "You gain a +2 Rage bonus on melee attack rolls and melee damage rolls until the end of your turn."
  // "You can spend a Force Point to extend the duration of your Dark Rage until the end of the encounter."
  // Every melee attack, unarmed included (Bryan, 2026-12-09).
  "Dark Rage": { selectors: ["attack.melee", "damage.melee"], bonusType: "rage", pattern: /\+(\d+) Rage bonus/, extend: true },
  // "Gain a +1 Force bonus on your next attack roll made before the end of your next turn and deal an
  // additional 1d6 points of damage if the attack hits." "Special: You can spend a Force Point to deal
  // an additional 2d6 points of damage on your next attack." Combat Trance: "you gain the Force
  // Power's bonus on attack rolls on your first melee attack made each round until the end of the
  // encounter. If you do not attack in a round, this effect ends."
  "Battle Strike": {
    selectors: ["attack.all"], bonusType: "force", pattern: /\+(\d+) Force bonus on your next attack roll/,
    next: { rounds: 1, dice: /additional (\d+d6) points of damage/, forceDice: "2d6", trance: "Combat Trance" },
  },
};

/** The extra damage dice a next-attack buff's band gives ("1d6"), or null. */
export function buffDice(buff: PowerBuff, bandText: string): string | null {
  return buff.next?.dice.exec(bandText)?.[1] ?? null;
}

/** The bonus a band's text gives, or null when the pattern finds none. */
export function buffValue(buff: PowerBuff, bandText: string): number | null {
  const m = buff.pattern.exec(bandText);
  return m ? Number(m[1]) : null;
}
