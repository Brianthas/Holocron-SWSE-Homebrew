import type { GrantFlag } from "../effects/selectors.ts";

/**
 * Force powers that put a bonus on the caster instead of rolling damage (rulings.md, The Force). The
 * bonus is read from the highest band reached by `pattern`. A plain buff lasts until the end of the
 * caster's turn (core expiry "turnEnd"), until the start or end of the next with `expiry`, or until the
 * end of the combat when `extend` is spent. An `against` buff counts only against the creatures the
 * power was used on. A `next` buff lasts until the caster's next attack uses it; an `unarmed` buff adds dice to every
 * unarmed attack until the start of the caster's next turn (src/dice/buffs.ts).
 * test/power-buffs.test.ts checks each entry against the power's bands.
 */
export interface PowerBuff {
  /** The selectors the bonus applies to. */
  selectors: string[];
  /** The bonus type, lowercase as the packs write it; bonuses of one type do not stack. */
  bonusType: string;
  /** Reads the bonus from a band's text; its first group is the number. None when only the `form` rider gives one. */
  pattern?: RegExp;
  /** Lasts until the start, or the end, of the caster's next turn, not the end of this one. */
  expiry?: "turnStart" | "nextTurnEnd";
  /** The bonus counts only against the creatures the power was used on: one, and a second for a Force Point. */
  against?: boolean;
  /**
   * A Lightsaber Form rider: with this talent, at any band, the selector gets this many dice or this
   * bonus of the buff's type, or the character gets this flag.
   */
  form?: { talent: string } & ({ selector: string; dice?: number; bonus?: number; grant?: undefined } | { grant: GrantFlag; selector?: undefined; dice?: undefined; bonus?: undefined });
  /** The text's Force Point option that lasts the encounter. */
  extend?: boolean;
  /**
   * A next-attack buff: used up by the caster's next attack roll, unused for `rounds` rounds at most
   * (1: "before the end of your next turn"). `dice` reads the band's extra damage dice; `forceDice`
   * is the Force Point option's; `trance` names the talent that repeats the attack bonus each round, and
   * `technique` the one that keeps bonus and dice for a whole full attack.
   */
  next?: { rounds: number; dice: RegExp; forceDice: string; trance: string; technique: string };
  /**
   * Extra dice on every unarmed attack while it lasts. `dice` reads them from the band; `type` names
   * them on the effect.
   */
  unarmed?: { dice: RegExp; type: string };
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
  // encounter. If you do not attack in a round, this effect ends." Improved Battle Strike: "you can apply
  // the bonus to attack rolls and damage rolls for all attacks made during a full attack action."
  "Battle Strike": {
    selectors: ["attack.all"], bonusType: "force", pattern: /\+(\d+) Force bonus on your next attack roll/,
    next: { rounds: 1, dice: /additional (\d+d6) points of damage/, forceDice: "2d6", trance: "Combat Trance", technique: "Improved Battle Strike" },
  },
  // "Until the start of your next turn, all your Unarmed melee attacks deal +1d6 points of fire
  // damage." Worn gloves leave an attack unarmed (Bryan, 2026-12-10: "unarmed and gloves both count
  // for convection"). No bonus: the dice join each unarmed attack's damage roll.
  "Convection": { selectors: [], bonusType: "", expiry: "turnStart", pattern: /\+(\d+)d6 points of fire damage/, unarmed: { dice: /\+(\d+d6) points of fire damage/, type: "fire" } },
  // DC 20, 25, 30: "you gain a +1 Force bonus on Attacks of Opportunity (including this one) until the
  // start of your next turn" (+2, +5). DC 15 gives no bonus. "Lightsaber Form (Sokan): If you have the
  // Sokan Talent, you deal +1 die of damage on Attacks of Opportunity until the start of your next turn."
  "High Ground Defense": {
    selectors: ["attack.opportunity.all"], bonusType: "force", pattern: /\+(\d+) Force bonus on Attacks of Opportunity/, expiry: "turnStart",
    form: { talent: "Sokan", selector: "damage.opportunity.all", dice: 1 },
  },
  // "Lightsaber Form (Makashi): If you have the Makashi Talent, you gain a +2 Force bonus on Attacks of
  // Opportunity (including this one) until the end of your next turn." Its bands' dice are the attack's
  // own (config/power-strikes.ts), which is rolled from the card, after this bonus is on.
  "Contentious Opportunity": {
    selectors: [], bonusType: "force", expiry: "nextTurnEnd", form: { talent: "Makashi", selector: "attack.opportunity.all", bonus: 2 },
  },
  // "Lightsaber Form (Jar'Kai): If you have the Jar'Kai Talent, you triple your deflection bonus from the
  // Lightsaber Defense Talent instead of doubling it until the end of your next turn." Its bands are the
  // attack's own (config/power-strikes.ts).
  "Twin Strike": { selectors: [], bonusType: "", expiry: "nextTurnEnd", form: { talent: "Jar'Kai", grant: "jarKaiTriple" } },
  // "Until the end of your next turn, you gain a +1 insight bonus to all Defenses against attacks or
  // effects originating from the target, as well as a +1 insight bonus on attack rolls made against the
  // target." "You can spend a Force Point when you activate this Force Power to affect one additional
  // target in your line of sight."
  "Prescience": {
    selectors: ["attack.all", "defense.reflex", "defense.fortitude", "defense.will"], bonusType: "insight",
    pattern: /\+(\d+) insight bonus on attack rolls/, expiry: "nextTurnEnd", against: true,
  },
};

/** The extra damage dice a next-attack or unarmed buff's band gives ("1d6"), or null. */
export function buffDice(buff: PowerBuff, bandText: string): string | null {
  return (buff.next?.dice ?? buff.unarmed?.dice)?.exec(bandText)?.[1] ?? null;
}

/** The bonus a band's text gives, or null when the pattern finds none. */
export function buffValue(buff: PowerBuff, bandText: string): number | null {
  const m = buff.pattern?.exec(bandText);
  return m ? Number(m[1]) : null;
}
