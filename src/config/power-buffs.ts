/**
 * Force powers that put a bonus on the caster instead of rolling damage (rulings.md, The Force). The
 * bonus is read from the highest band reached by `pattern`, and lasts until the end of the caster's
 * turn (core expiry "turnEnd"), or until the end of the combat when `extend` is spent.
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
  extend: boolean;
}

export const POWER_BUFFS: Record<string, PowerBuff> = {
  // "You gain a +2 Rage bonus on melee attack rolls and melee damage rolls until the end of your turn."
  // "You can spend a Force Point to extend the duration of your Dark Rage until the end of the encounter."
  // Every melee attack, unarmed included (Bryan, 2026-12-09).
  "Dark Rage": { selectors: ["attack.melee", "damage.melee"], bonusType: "rage", pattern: /\+(\d+) Rage bonus/, extend: true },
};

/** The bonus a band's text gives, or null when the pattern finds none. */
export function buffValue(buff: PowerBuff, bandText: string): number | null {
  const m = buff.pattern.exec(bandText);
  return m ? Number(m[1]) : null;
}
