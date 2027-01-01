/**
 * Force powers that make a Lightsaber attack, rolled from the power card with a Lightsaber in hands
 * (dice/strike.ts). `bands` holds what a band changes on that attack, keyed by the band's DC, from the
 * band's text; a band not listed changes nothing. The highest band reached applies. A power with no
 * bands (the Ripostes) offers its attack on any result.
 */
export interface StrikeBand {
  /** On the attack roll: Twin Strike's "+1 Force bonus", Saber Swarm's "-5 penalty". */
  attack?: number;
  /** Flat damage: Deflecting Slash's "+1 point of damage", Assured Strike's "-5 penalty on your damage roll". */
  damage?: number;
  /** Extra dice of the weapon's own size: Vornskr's Ferocity's "+1 die of damage". */
  dice?: number;
  /** Tempered Aggression: "If you beat the target's Reflex Defense by 10 or more, the attack is considered a Critical Hit." */
  critical?: number;
}

export interface PowerStrike {
  /** Attacks the power makes: Saber Swarm and Rising Whirlwind make two. */
  attacks?: number;
  /** "You must be wielding two Lightsabers to use this Form Power." */
  twoSabers?: boolean;
  /** Assured Strike: "rolling twice and keeping the higher result". */
  keepHigher?: boolean;
  /** Twin Strike: "add the base damage dice of your other Lightsaber to the damage roll". */
  otherSaber?: boolean;
  /** Makashi Riposte: "You deal half damage to the target on a miss." */
  halfOnMiss?: boolean;
  /** Contentious Opportunity: "Free Action (when you make an Attack of Opportunity)". */
  opportunity?: boolean;
  /** The bonus type of a band's attack bonus; untyped when not set. */
  attackType?: string;
  bands?: Record<number, StrikeBand>;
}

export const POWER_STRIKES: Record<string, PowerStrike> = {
  "Assured Strike": { keepHigher: true, bands: { 15: { damage: -5 }, 20: { damage: -2 }, 25: { damage: -1 } } },
  "Contentious Opportunity": { opportunity: true, bands: { 20: { dice: 1 }, 25: { dice: 2 }, 30: { dice: 3 }, 35: { dice: 4 } } },
  "Deflecting Slash": { bands: { 20: { damage: 1 }, 25: { damage: 3 }, 30: { damage: 5 } } },
  "Disarming Slash": {},
  "Draw Closer": {},
  "Falling Avalanche": {},
  "Fluid Riposte": {},
  "Hawk-Bat Swoop": {},
  "Makashi Riposte": { halfOnMiss: true },
  "Pass the Blade": {},
  "Pushing Slash": {},
  "Rising Whirlwind": { attacks: 2, twoSabers: true },
  "Saber Swarm": { attacks: 2, bands: { 20: { attack: -5 }, 25: { attack: -2 }, 30: { attack: -1 } } },
  "Sarlacc Sweep": {},
  "Shien Deflection": {},
  "Swift Flank": {},
  "Tempered Aggression": { bands: { 30: { critical: 10 }, 35: { critical: 5 }, 40: { critical: 2 } } },
  "Twin Strike": { twoSabers: true, otherSaber: true, attackType: "force", bands: { 25: { attack: 1 }, 30: { attack: 2 } } },
  "Unhindered Charge": {},
  "Vornskr's Ferocity": { bands: { 20: { dice: 1 }, 25: { dice: 2 }, 30: { dice: 3 }, 35: { dice: 4 } } },
};

/** What the band at `dc` changes, or nothing; a power with no entry for that DC changes nothing. */
export const strikeBand = (strike: PowerStrike, dc: number | null): StrikeBand => (dc === null ? {} : strike.bands?.[dc] ?? {});
