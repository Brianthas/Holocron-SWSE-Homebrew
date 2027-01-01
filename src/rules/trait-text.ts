// The species traits migration 18 puts as their books print them (migrations.ts).

/**
 * What 0.1.1's text said, for each trait one species or more now has as its book prints it. A copy whose text was
 * rewritten by hand no longer says it and is left alone, as is a species the compendium still has with that text.
 */
const OLD_TRAIT_TEXT: Record<string, RegExp> = {
  "Able Healers": /\bOR Once per encounter/,
  "Bellow": /along the Condition Track/,
  "Beastly Traits": /gains two Beastly Traits/,
  "Bonus Trained Skill (Use Computer)": /chooses one additional Trained Skill/,
  "Conditional Bonus Feat (Skill Focus (Mechanics))": /as a bonus feat\.$/,
  "Connections": /can fogo the credit cost/,
  "Determination": /after rolling a Natural 1/,
  "Disable Attribute Modification": /^Some Species have set Attribute Arrays/,
  "Droid Shell": /immune to Poison, Radiation/,
  "Energy Surge": /doubles its base speed/,
  "Expert Climber": /Take 10 on Climb checks/,
  "Fearless": /to resist Fear effects/,
  "Flight": /capable of flight, but cannot/,
  "Force Blind": /cannot take the Force Sensitivity feat/,
  "Force Immunity": /never gain Force Points/,
  "Force Resistance": /any use of the Use the Force skill/,
  "Frightening Visage": /reroll any Persuasion check/,
  "Heightened Awareness": /reroll any Perception check/,
  "Mental Instability": /takes a loss of -1/,
  "Musical Obfuscation": /a being Create a Diversion/,
  "Natural Weapons": /Bludgeoning[/]Piercing[/]Slashing/,
  "Pacifism": /immune to the being's Pacifism/,
  "Pheromonal Sensor": /even if it is worse\.$/,
  "Radiation Resistance": /never gain a Persistent Condition/,
  "Resilient": /\+1 Species bonus to their Fortitude/,
  "Silver Tongued": /reroll any Persuasion check/,
  "Skilled Grappler": /both Grab and Grapple/,
  "Sneaky": /A beings can/,
  "Stronger by Age": /Strength and Constitution scores/,
  "Supreme Stability": /completely immune/,
  "Toxic Resistance": /and Toxic Atmospheres/,
  "Vacuum Immunity": /effects of a Vacuum/,
};
/** Species with a trait 0.1.1 did not have. */
const GAINED_TRAIT = ["Rakata", "Vultan"];

/**
 * Traits no book gives the species, or that repeat another of its traits (rulings.md, Character creation), each with
 * 0.1.1's text. The converter leaves them out, and migration 18 takes them off copies still saying it.
 */
export const DROPPED_TRAITS: Record<string, { trait: string; says: RegExp }> = {
  "Advozse": { trait: "Advozsec", says: /^The Advozsec come from/ },
  "Amani": { trait: "Amanin", says: /^These arboreal humanoids/ },
  "Codru-Ji": { trait: "Extra Arms 2", says: /^Beings can hold up to four items/ },
  "Jawa": { trait: "Bonus Class Skill (Mechanics)", says: /^A particular Skill is always/ },
  "Krevaaki": { trait: "Natural Armor (+1)", says: /^A being gains a Natural Armor bonus/ },
  "Mrlssi": { trait: "Bonus Trained Skill", says: /^A being chooses one additional Trained Skill/ },
  "Shard": { trait: "Bonus Trained Skill", says: /^A being chooses one additional Trained Skill/ },
  "Sorcerer of Rhand": { trait: "Sorcerers of Rhand", says: /^The Sorcerers of Rhand live/ },
  "Squib": { trait: "Bonus Class Skill (Persuasion)", says: /^A particular Skill is always/ },
  "Umbaran (Alternate Species Traits)": { trait: "Umbarans", says: /^The Umbarans hail from/ },
};

export type Trait = { name: string; description: string };
const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/** A species copy's traits as the compendium's `printed` have them, and the names of those that changed or went. */
export function printedTraits(name: string, old: readonly Trait[], printed: readonly Trait[]): { traits: Trait[]; changed: string[]; dropped: string[] } {
  const changed: string[] = [];
  const drop = DROPPED_TRAITS[name];
  const goes = (t: Trait) => t.name === drop?.trait && drop.says.test(plain(t.description));
  const traits = old.filter((t) => !goes(t)).map((t) => {
    const says = OLD_TRAIT_TEXT[t.name], now = printed.find((p) => p.name === t.name);
    if (!says || !now || !says.test(plain(t.description)) || says.test(plain(now.description))) return t;
    changed.push(t.name);
    return { ...t, description: now.description };
  });
  const gained = GAINED_TRAIT.includes(name) ? printed.filter((p) => !old.some((t) => t.name === p.name)) : [];
  return { traits: [...traits, ...gained], changed: [...changed, ...gained.map((t) => t.name)], dropped: old.filter(goes).map((t) => t.name) };
}
