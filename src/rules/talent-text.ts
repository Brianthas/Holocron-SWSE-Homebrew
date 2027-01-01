// Talent text that differed from its book: lists, options and tables the source of the packs had lost, and words it had
// changed. Part of PRINTED_TEXT_FIXES (printed-text.ts), which says how each entry is applied.

/** `tree` tells apart two talents of one name. */
export const TALENT_TEXT: readonly { tree: string; name: string; source: string; find: string; replace: string }[] = [
  {
    tree: "2nd-Degree Droid", name: "Scomp Link Slicer", source: "Scavenger's Guide to Droids, page 26",
    find: "following actions once per encounter:",
    replace: "following actions once per encounter:<ul><li><b>Lockout:</b> If you succeed on an opposed Use Computer check when you Issue a Routine Command to counteract another programmer's actions, you automatically lock the other programmer out of the system. He or she must succeed in an opposed Use Computer check against you to regain access to the system. You resist the attempt as a Reaction.</li><li><b>Untraceable:</b> As a Reaction, you automatically keep a hostile computer from tracing your location if you fail a Use Computer check by 10 or less.</li></ul>",
  },
  {
    tree: "3rd-Degree Droid", name: "Supervising Droid", source: "Scavenger's Guide to Droids, page 26",
    find: "following actions once per encounter:",
    replace: "following actions once per encounter:<ul><li><b>Combat Support:</b> As a Standard Action, you automatically Aid Another on an allied droid's attack roll, provided you are capable of using the Aid Another action to assist that ally. If you also have Weapon Focus with this weapon, you increase the bonus provided by the Aid Another action from +2 to +3.</li><li><b>Director:</b> As a Standard Action, you automatically Aid Another droid with a skill you are trained in. If you also have Skill Focus in the skill, you increase the Aid Another bonus from +2 to +5.</li><li><b>Instant Action:</b> As a Swift Action, you grant one ally a Swift Action that it can use immediately as a Free Action.</li></ul>",
  },
  {
    tree: "Autonomy", name: "Just a Droid", source: "Scavenger's Guide to Droids, page 28",
    find: "following Actions once per encounter.",
    replace: "following Actions once per encounter.<ul><li><b>Just Another Droid:</b> You are skilled at using Stealth to sneak past unwary enemies when moving in plain sight. You can use the Sneak application of the Stealth skill when in plain sight of an enemy, if the enemy has no reason to doubt that you are just another droid. You are considered trained in Stealth for this action.</li><li><b>Just a Normal Droid:</b> You can reroll Deception checks for deceptive appearance to make observers believe that you are carrying out a standard function when attempting to do something atypical for your droid model or function. You may keep either result.</li></ul>",
  },
  {
    tree: "Elite Droid", name: "Scripted Routines", source: "Scavenger's Guide to Droids, page 29",
    find: "can use each of the following Actions:",
    replace: "can use each of the following Actions:<ul><li><b>Attack Script:</b> You can use a feat or a talent that modifies your attack roll as one action less (for example, a Full-Round Action becomes a Standard Action, a Standard Action becomes a Move Action, a Move Action becomes a Swift Action, a Swift Action becomes a Free Action).</li><li><b>Defense Script:</b> You can apply your Independent Spirit bonus a second time during a single encounter.</li><li><b>Skill Script:</b> While in combat, you can apply a bonus equal to one-half of your class level to any single skill that requires a Standard Action or less to use. You must be trained in the skill.</li></ul>",
  },
  {
    tree: "Expert Pilot", name: "Vehicle Focus", source: "Starships of the Galaxy, page 17",
    find: "from the following list:<br><br>When",
    replace: "from the following list: airspeeder, capital ship, space transport, speeder, starfighter, or walker.<br><br>When",
  },
  {
    tree: "Sith", name: "Sith Alchemy", source: "Knights of the Old Republic Campaign Guide, page 41",
    find: "with the power of the Dark Side.",
    replace: "with the power of the Dark Side.<ul><li><b>Create Sith Talisman:</b> You can spend one Force Point to imbue a portable object with the Dark Side, creating a Sith talisman that provides offensive strength to a Force Power or lightsaber attack. Creating the talisman takes a Full-Round Action. While you wear or carry the talisman on your person, add 1d6 to your damage with Force Powers. You gain a Dark Side point when you first put on or carry a Sith talisman. You can have only one Sith talisman active at any given time, and if it is destroyed, you cannot create another one for 24 hours.</li><li><b>Create Sith Weapon:</b> You can alchemically treat a properly prepared weapon to become a Sith weapon. You may spend a Force Point to imbue the weapon with the properties of the Sith alchemical weapon template (this process takes one hour to complete).</li></ul>",
  },
  {
    tree: "Ideologue", name: "Know Your Enemy", source: "Force Unleashed Campaign Guide, page 25",
    find: "of the following pieces of information:",
    replace: "of the following pieces of information:<ul><li>The target's base attack bonus, or its attack bonus with a particular weapon.</li><li>Any one Defense score.</li><li>Any one skill modifier.</li><li>The presence of any one Talent or feat. You choose the Talent or feat, and the Gamemaster reveals whether or not it is present.</li></ul>",
  },
  {
    tree: "Disgrace", name: "Two-Faced", source: "Scum and Villainy, page 14",
    find: "per encounter as a Standard Action:",
    replace: "per encounter as a Standard Action:<ul><li><b>False Security:</b> Make a single melee or ranged attack against a target within your range. At any time before the beginning of your next turn, you can make a single attack against that target as a Reaction if that target attacks you.</li><li><b>Nonthreatening:</b> Making a single melee or ranged attack against a target within your range. Until the beginning of your next turn, that opponent cannot make any attacks against you except for Attacks of Opportunity. This is a Mind-Affecting effect.</li><li><b>Tricky Target:</b> Make a single melee or ranged attack against a target within your range that has not attacked you since the end of your last turn. You gain a +2 bonus on your attack roll and damage roll for this attack.</li></ul>",
  },
  {
    tree: "Inspiration", name: "Beloved", source: "Scum and Villainy, page 14",
    find: "following actions once per encounter:",
    replace: "following actions once per encounter:<ul><li><b>Guardian:</b> Choose one ally as a Swift Action. As long as you remain within 6 squares of the ally, you gain a +2 bonus to your Reflex Defense until the start of your next turn.</li><li><b>Reprisal:</b> Make a single melee or ranged attack against any target within your range as a Standard Action. If your attack roll succeeds and if that target attacks you before the end of your next turn, one ally within 6 squares can make an attack against that target as a Reaction.</li><li><b>To Me!:</b> Spend a Swift Action. Whenever you take any damage before the beginning of your next turn, each ally within line of sight can move 2 squares as a Reaction. This movement does not provoke Attacks of Opportunity.</li></ul>",
  },
  {
    tree: "Fortune", name: "Dumb Luck", source: "Scum and Villainy, page 14",
    find: "per encounter as a Standard Action:",
    replace: "per encounter as a Standard Action:<ul><li><b>Elude Enemy:</b> Make a single melee or ranged attack against any target within your range. If you damage the target, you gain a +2 bonus to your Reflex Defense against this target until the beginning of your next turn.</li><li><b>Escape:</b> Make a single melee or ranged attack against any target within your range. If that target successfully damages you before the start of your next turn, you can immediately move 2 squares as a Reaction. This movement does not provoke Attacks of Opportunity.</li><li><b>Make your Own Luck:</b> Make a single melee or ranged attack against a target within range. If you miss this target, you gain a +2 bonus on your next attack roll.</li></ul>",
  },
  {
    tree: "Misfortune", name: "Cunning Strategist", source: "Scum and Villainy, page 15",
    find: "per encounter as a Standard Action:",
    replace: "per encounter as a Standard Action:<ul><li><b>Create Opening:</b> Make a single melee or ranged attack against any target within your range. If you damage the target, the target takes a -5 penalty to its Reflex Defense until the start of your next turn.</li><li><b>Crippling Attack:</b> Make a single melee or ranged attack against an opponent within your range. Until the start of your next turn, the target takes a -2 penalty to its base speed.</li><li><b>Vicious Attack:</b> Make a melee or ranged attack within your range against two opponents that are within 2 squares of each other. Make a separate attack roll at a -5 penalty against each target, but roll damage once only.</li></ul>",
  },
  {
    tree: "Camouflage", name: "Shadow Striker", source: "Scum and Villainy, pages 16 and 17",
    find: "per encounter as a Standard Action:",
    replace: "per encounter as a Standard Action:<ul><li><b>Blinding Strike:</b> Make a single melee or ranged attack against an opponent within range. If you damage the target, you gain total concealment against that target until the beginning of your next turn.</li><li><b>Confusing Strike:</b> You can make a single melee or ranged attack against an opponent within range. If this opponent is denied its Dexterity bonus to Reflex Defense or if you have concealment from this opponent, a successful attack also causes the opponent to be able to take only a Swift Action on its next turn.</li><li><b>Unexpected Attack:</b> Make a melee or ranged attack within your range against an opponent from whom you have concealment. You gain a +2 bonus on this attack roll if you have concealment or a +5 bonus if you have total concealment.</li></ul>",
  },
  {
    tree: "Fringer", name: "Swift Strider", source: "Scum and Villainy, page 17",
    find: "following actions once per encounter:",
    replace: "following actions once per encounter:<ul><li><b>Blurring Burst:</b> As a Move Action move up to your speed, and gain a +2 bonus to your Reflex Defense until the end of the encounter.</li><li><b>Sudden Assault:</b> Make a charge attack against an enemy within range as a Standard Action. You take no penalty to your Reflex Defense for this attack.</li><li><b>Weaving Stride:</b> Move up to your speed as a Move Action. You gain a cumulative +2 dodge bonus to Reflex Defense for each Attack of Opportunity made against you during this movement. This bonus lasts until the beginning of your next turn.</li></ul>",
  },
  {
    tree: "Brawler", name: "Experienced Brawler", source: "Scum and Villainy, page 18",
    find: "a Standard Action once per encounter:",
    replace: "a Standard Action once per encounter:<ul><li><b>Avoid Attack:</b> Make a single melee attack against an opponent within your reach. Until the beginning of your next turn, you gain a +5 dodge bonus to Reflex Defense against a single attack as a Reaction.</li><li><b>Fortified Mind:</b> Make a single melee attack against an opponent within your reach. Until the beginning of your next turn, you gain a +5 bonus to Fortitude or Will Defense against a single attack as a Reaction.</li><li><b>Focused Stance:</b> Make a single melee attack against an opponent within your reach. At any time until the beginning of your next turn, as a Reaction, you can move up to 2 squares. This movement does not provoke Attacks of Opportunity.</li></ul>",
  },
  {
    tree: "Loyal Protector", name: "Protector Actions", source: "Clone Wars Campaign Guide, page 23",
    find: "of the following actions on your turn:",
    replace: "of the following actions on your turn:<ul><li><b>Bodyguard:</b> As a Standard Action, you can make a melee or ranged attack against a target within range. Until the end of your next turn, if that target damages you with an attack or a Force Power, as a Reaction you can choose to redirect the attack or Force Power to an adjacent follower; the attack or Force Power is resolved against that ally as normal.</li><li><b>Diversion Attack:</b> As a Standard Action, you can make a melee or ranged attack against a target within range. If that target attacks you or one of your allies before the beginning of your next turn, you can move one of your followers up to its speed directly toward that target.</li><li><b>The Best Defense:</b> As a Standard Action, you can make a melee or ranged attack against a target within range. For each of your followers armed with a ranged weapon and having line of sight to the target, that target takes a -1 penalty on attack rolls until the beginning of your next turn.</li></ul>",
  },
  {
    tree: "Reconnaissance", name: "Reconnaissance Actions", source: "Clone Wars Campaign Guide, page 25",
    find: "of the following actions on your turn:",
    replace: "of the following actions on your turn:<ul><li><b>Forward Scouting:</b> As a Standard Action, you can make a melee or ranged attack against a target in range. For each of your followers armed with a ranged weapon who has line of sight to your target, you can grant one ally a +2 insight bonus on attack rolls against your target until the beginning of your next turn. Thus, if you have multiple armed followers with line of sight to the target, you can grant the +2 bonus to multiple allies.</li><li><b>Group Sniping:</b> As a Standard Action, you can make a melee or ranged attack against a target in range. For each of your followers armed with a ranged weapon who has line of sight to your target, you and each of your followers gains a +1 circumstance bonus to Stealth checks until the end of your next turn.</li><li><b>Sweep the Area:</b> As a Standard Action, you can make a melee or ranged attack against a target in range. For each of your followers armed with a ranged weapon who has line of sight to your target, you and each of your followers gains a +1 circumstance on Perception checks until the end of your next turn.</li></ul>",
  },
  {
    tree: "Squad Leader", name: "Squad Actions", source: "Clone Wars Campaign Guide, pages 26 and 27",
    find: "of the following Actions on your turn.",
    replace: "of the following Actions on your turn.<ul><li><b>Autofire Barrage:</b> As a Standard Action, you can make an autofire attack against legal target spaces. For each of your followers who is armed with a ranged weapon set on autofire and has line of sight to the area targeted by your autofire, you can designate one additional square as targeted by your autofire (that square must be adjacent to your original target area).</li><li><b>Open Fire:</b> As a Standard Action, make a ranged attack against a single target. For each of your followers who is armed with a ranged weapon and has line of sight to the target, add +2 to your damage roll on a successful hit.</li><li><b>Painted Target:</b> As a Standard Action, make a ranged attack against a single target. You gain a competence bonus on your attack roll equal to the number of your followers who are armed with a ranged weapon and have line of sight to the target. Thus, if you have three armed followers with line of sight to the target, you gain a +3 competence bonus on your attack roll.</li></ul>",
  },
  {
    tree: "Korunnai Adept", name: "Akk Dog Trainer's Actions", source: "Clone Wars Campaign Guide, page 57",
    find: "any of the followers Actions on your turn:",
    replace: "any of the following Actions on your turn:<ul><li><b>Attack in Concert:</b> As a Standard Action, you can make a melee or ranged attack against a target in range. If your Akk Dog follower is adjacent to the target and your attack hits, the target also takes piercing damage equal to 1d6 + the Akk Dog's Strength modifier. This additional damage is considered part of your attack for the purposes of resolving damage, DR, SR, and overcoming Damage Threshold.</li><li><b>Fall Upon Prey:</b> As a Standard Action, you can make a melee or ranged attack against a target in range, and your Akk Dog can take the charge action against a target within its range. However, both you and your Akk Dog take a -5 penalty on your attack rolls (this replaces the bonus to attack rolls granted by the charge action).</li><li><b>Paired Maul:</b> As a Standard Action, you can make a melee or ranged attack against a target in range. If the attack hits, your Akk Dog follower gains a +2 competence bonus on its next attack roll against that target.</li></ul>",
  },
  {
    tree: "Jedi Refugee", name: "Jedi Network", source: "Legacy Era Campaign Guide, page 42",
    find: "for one of the following purposes:",
    replace: "for one of the following purposes:<ul><li><b>Acquire Equipment or Funds:</b> You can use your contacts to obtain material that might otherwise be licensed, restricted, military, or illegal, provided the total value of the equipment does not exceed your level in this class x 500 credits. Alternately, you can obtain a number of credits from your contacts equal to this amount to spend as you see fit.</li><li><b>Obtain Information:</b> Your contacts provide you with information, automatically succeeding on a Gather Information check (and covering the credit cost of the check) provided that the DC does not exceed 20.</li><li><b>Receive Medical Attention:</b> Your contacts provide you and up to three of your allies with medical attention as dispensed by a skilled physician or healer. The length of the treatment cannot exceed 24 hours, but is otherwise free of charge and completely private.</li><li><b>Secure Safe House:</b> One of your contacts provides a safe redoubt for you and up to three of your allies, for a number of days equal to your Jedi Knight class level. While in hiding, you have no contact with anyone other than the individual who is hiding you. Once the allotted time is up, you must leave the safe house or risk discovery. For each day you remain in hiding past this deadline, the Gamemaster should roll 1d20. On a result of 15 or higher, your safe house is discovered, and your contact's complicity in keeping you hidden is exposed.</li></ul>",
  },
  {
    tree: "Beastwarden", name: "Entreat Beast", source: "Jedi Academy Training Manual, page 18",
    find: "task for you from the following list:",
    replace: "task for you from the following list:<ul><li>Deliver one object from your person to another target within 30 squares of you.</li><li>Retrieve one unattended object within 30 squares of it and in its line of sight and bring it to you.</li><li>Press a button, pull a lever, or otherwise perform some minor activation of an unattended item within 30 squares.</li></ul>",
  },
  {
    tree: "Sith Alchemy", name: "Sith Alchemy", source: "Jedi Academy Training Manual, pages 21 and 22",
    find: "so, increase your Dark Side Score by 1.",
    replace: "so, increase your Dark Side Score by 1.<ul><li><b>Create Sith Amulet:</b> You can create a Sith amulet. The creation of a Sith amulet requires 25,000 credits' worth of gems and other raw materials, and the creation process takes 1 week (this work can be spread out over several sessions and need not be consecutive). At the end of the process, you must spend a Force Point to complete the Sith amulet.</li><li><b>Create Sith Armor:</b> You can transform a suit of normal battle armor into the dark armor worn by Sith Lords. You must have a suit of battle armor to transform into the dark armor (light battle armor becomes light dark armor, medium battle armor becomes medium dark armor, and heavy battle armor becomes heavy dark armor). The transformation process takes 1 day for light dark armor, 2 days for medium dark armor, and 3 days for heavy dark armor. You must spend a Force Point at the end of the creation process to complete the armor's transformation.</li><li><b>Create Sith Talisman:</b> You can spend 1 Force Point to imbue a portable object with the Dark Side, creating a Sith talisman that provides offensive strength to a Force Power. Creating the talisman takes a Full-Round Action. While you wear or carry the talisman on your person, you add 1d6 to your damage with Force Powers. You increase your Dark Side Score by 1 when you first wear or carry a Sith talisman. You can have only one Sith talisman active at any given time, and if it is destroyed, you cannot create another one for 24 hours.</li><li><b>Create Sith Weapon:</b> You can alchemically treat a simple melee weapon or an advanced melee weapon, turning it into a Sith weapon. You must spend a Force Point and spend 1 hour imbuing the weapon with the properties of a Sith alchemical weapon. A Lightsaber does not ignore the Sith weapon's DR, and characters who are proficient in the weapon's use can treat it as a Lightsaber for the purposes of the Block, Deflect, and Redirect Shot Talents (and any Talents that have those Jedi Talents as a prerequisite). Additionally, as a Swift Action, the wielder of a Sith weapon can spend a Force Point to gain a bonus equal to their Dark Side Score to the damage of their next attack made with the weapon before the end of the encounter. This increases the wielder's Dark Side Score by 1.</li></ul>",
  },
  {
    tree: "Sith Alchemy", name: "Sith Alchemy Specialist", source: "Jedi Academy Training Manual, page 22",
    find: "you increase your Dark Side Score by 1.",
    replace: "you increase your Dark Side Score by 1.<table><tbody><tr><th>Dark Armor Trait</th><th>Benefit</th></tr><tr><td>Cortosis Weave</td><td>Automatically deactivates any Lightsaber that strikes the wearer</td></tr><tr><td>Dark Side Energy</td><td>Grants the wearer a +2 equipment bonus on Use the Force checks made to activate powers with the [Dark Side] descriptor</td></tr><tr><td>Dark Side Stealth</td><td>Grants the wearer a +2 equipment bonus on Use the Force checks made to avoid detection</td></tr><tr><td>Imposing Form</td><td>Grants the wearer a +2 equipment bonus on Persuasion checks made to intimidate</td></tr><tr><th>Sith Abomination Trait</th><th>Benefit</th></tr><tr><td>Damage Reduction</td><td>A Sith abomination gains DR 5 or increases its existing DR by +5</td></tr><tr><td>Iron Will</td><td>A Sith abomination gains a +2 equipment bonus to its Will Defense</td></tr><tr><td>Vile Natural Weapons</td><td>A Sith abomination's natural weapons are laced with Sith poison</td></tr><tr><th>Sith Weapon Trait</th><th>Benefit</th></tr><tr><td>Jagged Weapon</td><td>Any time the Sith weapon damages a living creature, that creature takes 1d4 points of damage at the start of its next turn</td></tr><tr><td>Master's Weapon</td><td>The Sith weapon grants a +2 equipment bonus on Use the Force checks to Block and Deflect</td></tr><tr><td>Vile Weapon</td><td>The Sith weapon is always considered to be laced with Sith poison</td></tr></tbody></table>",
  },
  {
    tree: "Leadership", name: "Commanding Presence", source: "Galaxy at War, page 19",
    find: "per encounter as a Standard Action:",
    replace: "per encounter as a Standard Action:<ul><li><b>Hold the Line!:</b> Make a single melee or ranged attack against any target within your range. If your attack hits, all allies within 6 squares of you gain a +2 morale bonus to their Defense scores until the end of your next turn.</li><li><b>Lead the Assault:</b> Make a single melee or ranged attack against any target within your range. If your attack hits, all allies within 6 squares of you and within your line of sight gain a +2 morale bonus to their attack rolls and damage rolls until the end of your next turn.</li><li><b>Turn the Tide:</b> Make a single melee or ranged attack against any target within your range. If you successfully damage the target, a number of allies equal to your Charisma modifier (minimum 1) can immediately move up to half their speed as a Free Action.</li></ul>",
  },
  {
    tree: "Brigand", name: "Sly Combatant", source: "Galaxy at War, pages 19 and 20",
    find: "per encounter as a Standard Action:",
    replace: "per encounter as a Standard Action:<ul><li><b>Distracting Injury:</b> Make a single melee or ranged attack against any enemy within your range. If the attack successfully hits, that enemy takes a -2 penalty to his or her attack rolls and damage rolls until the end of the encounter.</li><li><b>Make Them Bleed:</b> Make a single melee or ranged attack against any living creature within your range. If you successfully deal damage as a result of the attack, that enemy gains a Persistent Condition that can be removed only with a successful DC 25 Treat Injury check to perform surgery.</li><li><b>Strength in Numbers:</b> Make a single melee or ranged attack against an enemy who is adjacent to one or more of your allies. If you successfully hit that enemy, you gain a +2 bonus to damage for each ally that is adjacent to the target.</li></ul>",
  },
  {
    tree: "Advance Patrol", name: "Mobile Combatant", source: "Galaxy at War, page 20",
    find: "following Actions once per encounter:",
    replace: "following Actions once per encounter:<ul><li><b>Evasive Assault:</b> As a Standard Action, make a single melee or ranged attack. If the attack successfully deals damage, you gain a +5 dodge bonus to your Reflex Defense until the end of your next turn.</li><li><b>Expeditious Attack:</b> As a Standard Action, make a single melee or ranged attack, then move up to half your speed as a Free Action. This movement does not provoke an Attack of Opportunity.</li><li><b>Yielding Assault:</b> When you are damaged by an enemy's melee or ranged attack, you can move up to one-half your speed as a Reaction. This movement does not provoke an Attack of Opportunity. On your next turn, you gain a favorable circumstance to your first attack roll against the same enemy that damaged you.</li></ul>",
  },
  {
    tree: "Veteran", name: "Grizzled Warrior", source: "Galaxy at War, pages 21 and 22",
    find: "per encounter as a Standard Action:",
    replace: "per encounter as a Standard Action:<ul><li><b>Defy the Odds:</b> Make a single melee or ranged attack. You immediately gain a number of bonus Hit Points equal to your Constitution score.</li><li><b>Double the Pain:</b> When you use the Aid Another action to provide an ally within 6 squares of you a bonus to his or her attack roll, add one-half your character level to the ally's damage roll if the attack is successful.</li><li><b>Guarded Assault:</b> Make a single melee or ranged attack. You gain a +2 dodge bonus to your Reflex Defense against all attacks until the start of your next turn.</li></ul>",
  },
  {
    tree: "Master of Intrigue", name: "Master Manipulator", source: "Galaxy of Intrigue, page 20",
    find: "as a Swift Action on your turn:",
    replace: "as a Swift Action on your turn:<ul><li><b>Demand Recovery:</b> Select one ally within 5 squares and in your line of sight. That ally moves +5 steps on the Condition Track and gains a +2 morale bonus to attack rolls and skill checks until the end of your next turn.</li><li><b>Exceptional Control:</b> Roll a d20 and note the result. Once before the end of the encounter, as a Reaction you can replace the result of any enemy's or ally's d20 roll with the result you rolled for this ability. The enemy or ally must be within your line of sight.</li><li><b>Word of Warning:</b> Select one ally within 5 squares and in your line of sight. Once before the end of the encounter, as a Reaction to that ally having any defense score targeted by a Skill Check or an attack, you can replace that ally's defense score with your same defense score until the attack or Skill Check is resolved.</li></ul>",
  },
  {
    tree: "Commando", name: "Dedicated Guardian", source: "Galaxy of Intrigue, page 24",
    find: "following Actions once per encounter:",
    replace: "following Actions once per encounter:<ul><li><b>Blast Shield:</b> Spend a Swift Action. Until the end of your next turn, the ally who is under the effects of your Dedicated Protector talent is treated as having the Evasion talent for the purposes of determining damage from an area attack. If the ally already has Evasion, the damage from a successful area attack is reduced by 1 die.</li><li><b>Take the Pain:</b> Whenever your Dedicated Protector target would move down the Condition Track, you can, as a Reaction, choose to move the same number of steps down the Condition Track instead (preventing the ally from moving down the track).</li><li><b>Team Effort:</b> Spend a Swift Action. Until the end of your next turn, while you are adjacent to your Dedicated Protector target, any enemy that is adjacent to you and to that ally is considered flanked.</li></ul>",
  },
  {
    tree: "Gunslinger", name: "Pistol Duelist", source: "Galaxy of Intrigue, page 25",
    find: "per encounter as a Standard Action:",
    replace: "per encounter as a Standard Action:<ul><li><b>End Game:</b> You make a single ranged attack with a pistol against an opponent within range. The opponent's Damage Threshold is halved (round down) for the purposes of this attack.</li><li><b>Snap Aiming:</b> You make a single ranged attack with the benefits of aiming.</li><li><b>Stand Steady:</b> You gain a +4 bonus to your Reflex Defense until the end of your next turn and make a single ranged attack.</li></ul>",
  },
  {
    tree: "Exile", name: "Band Together", source: "Unknown Regions Campaign Guide, pages 19 and 20",
    find: "following Actions once per encounter:",
    replace: "following Actions once per encounter:<ul><li><b>Directed Attack:</b> As a Swift Action, designate one enemy character or vehicle as the target of this talent. Until the end of your next turn, whenever an ally within 12 squares of you hits the target, add 1d6 points of damage to each hit.</li><li><b>Strength in Numbers:</b> Your allies gain confidence in numbers. As a Swift Action, you grant all allies within 12 squares of you and within your line of sight a +5 bonus to Will Defense until the end of your next turn. You must have a minimum of two allies to use this action.</li><li><b>Temporary Allies:</b> With a successful Persuasion check, you can turn a Gamemaster character with an attitude toward you of unfriendly or indifferent into an ally willing to aid you and follow your direction for the remainder of the encounter. As a Swift Action, you direct the Gamemaster character to attack a target, Aid Another character, or use a skill to aid you or your allies. This is a Mind-Affecting effect.</li></ul>",
  },
  {
    tree: "Outsider", name: "Outsider's Eye", source: "Unknown Regions Campaign Guide, page 20",
    find: "of the following pieces of information:",
    replace: "of the following pieces of information:<ul><li>One Defense score of one character or Vehicle within your line of sight.</li><li>The identity of the character or the Vehicle within your line of sight that has either the lowest or highest current Hit Points or the lowest or highest position on the Condition Track.</li></ul>",
  },
  {
    tree: "Spacer", name: "Deep Space Raider", source: "Unknown Regions Campaign Guide, page 21",
    find: "You can use each if the following Actions once per encounter:",
    replace: "You can use each of the following Actions once per encounter:<ul><li><b>Clear a Path:</b> Your attack forces an enemy to alter course or move out of your way. You must be fighting aboard a starship to use this Action. As a Standard Action, make a ranged attack. If the attack hits, on its next turn your target must move its speed to a square that is not adjacent to you. If the target is an enemy starfighter engaged in a dogfight, the target instead must attempt to disengage from the dogfight.</li><li><b>Covering Fire:</b> You squeeze off several shots as you escape pursuing enemies. As a Full-Round Action, if you are the Pilot of a Vehicle, you may move the Vehicle up to twice its speed and make a single ranged attack with one of the pilot-controlled weapons at any point during that movement. If you hit and deal damage to a Vehicle with this attack, the target Vehicle takes a -2 penalty to attack rolls against your Vehicle until the end of your next turn.</li><li><b>Disabling Fire:</b> Make a ranged attack with a Vehicle weapon. If you make this attack against a Vehicle and hit and deal damage, you can choose one of the following to take effect until the end of your next turn: one of the target's weapons ceases to function, the target's SR is reduced to 0, the target's hyperdrive is disabled, or the target's speed is reduced to 2 squares.</li></ul>",
  },
  {
    tree: "Master Scout", name: "Piercing Hit", source: "Unknown Regions Campaign Guide, pages 21 and 22",
    find: "following Actions once per encounter:",
    replace: "following Actions once per encounter:<ul><li><b>Binding Hit:</b> You dislodge an enemy's armor, causing it to hinder the wearer's defenses. Make a melee or ranged attack as a Standard Action. If you hit and damage your target, the target loses its armor bonus to Reflex Defense and is Flat-Footed. This effect remains until the target spends a Standard Action to adjust its armor.</li><li><b>Blinding Fire:</b> Make a melee or ranged attack as a Standard Action. If the attack hits and damages the target, the target takes a -2 penalty to all attacks until the end of your next turn. Additionally, all other creatures, droids, and vehicles have concealment from the target until the end of your next turn.</li><li><b>Slowing Shot:</b> Your hit damages your target's armor so that the target's movement is hindered. Make a melee or ranged attack as a Standard Action. If you hit and damage the target, the target's speed is reduced to 2 squares until the end of your next turn.</li></ul>",
  },
  {
    tree: "Master Scout", name: "Tripwire", source: "Unknown Regions Campaign Guide, page 22",
    find: "Select one of the following options:",
    replace: "Select one of the following options:<ul><li><b>Clothesline:</b> Requires thin wire, set at neck height. Success results in the target falling prone in the trapped square, ending its actions for the turn and taking 1d6 points of damage.</li><li><b>Electronic tripwire:</b> Success results in mine damage (treat as frag grenade, 2-square blast radius centered on one end of the wire). Target is automatically hit; roll 1d20+10 against the Reflex Defense of adjacent targets.</li><li><b>Tripwire:</b> Requires thin wire, set at ankle height. Add 2 to the Deception check result. Success results in the target immediately falling prone in the trapped square and ending its actions for the turn.</li></ul>",
  },
  {
    tree: "Mobile Scout", name: "Battle Mount", source: "Unknown Regions Campaign Guide, page 22",
    find: "following Actions once per encounter:",
    replace: "following Actions once per encounter:<ul><li><b>Covered Attack:</b> Once per encounter, when you use Use Mount as Cover (but not improved cover) with the Ride skill, you can make an attack as a Standard Action, but you must have a free hand to do so.</li><li><b>Reduce Profile:</b> You gain additional cover from your mount. When you succeed in using the Use Mount as Cover application of the Ride skill, you gain improved cover. If you fail by less than 10, you still gain the benefit of normal cover. You gain no benefit if you fail by 10 or more.</li><li><b>Swift Attack Mount:</b> Once per encounter, the mount you are riding can make an attack as a Swift Action instead of as a Standard Action.</li></ul>",
  },
  {
    tree: "Warrior", name: "Champion", source: "Unknown Regions Campaign Guide, page 23",
    find: "following Actions once per encounter:",
    replace: "following Actions once per encounter:<ul><li><b>Champion's Pride:</b> Your pride and dedication drives you on in the most difficult moments. When you use your Second Wind, you move +1 step on the Condition Track and remove one fear effect or Mind-Affecting effect in addition to the normal benefit of Second Wind.</li><li><b>Disarming Hit:</b> When you hit and damage a creature and that damage equals or exceeds the target's Damage Threshold, you can make a Disarm attack against that target as a Free Action. If using a ranged weapon, you must also have the Ranged Disarm feat.</li><li><b>Masterful Strike:</b> You land an impressive blow against your enemy. When making a successful unarmed or melee attack (except when using a lightsaber), increase your damage by 2 for every 5 points by which your attack roll exceeds your target's Reflex Defense.</li></ul>",
  },
  {
    tree: "Force Adept", name: "Mystical Link", source: "Unknown Regions Campaign Guide, page 30",
    find: "as selected by the Gamemaster:",
    replace: "as selected by the Gamemaster:<ul><li>One Force Power is returned to your Force Power Suite.</li><li>One Force Point that is lost if it is not spent before the end of the encounter.</li><li>An additional use of a Force-related Talent or feat normally restricted to once per encounter.</li><li>Roll an additional die when making a Force check and select the highest die rolled.</li></ul>",
  },
  {
    tree: "Military Tactics", name: "Lead by Example", source: "Unknown Regions Campaign Guide, page 31",
    find: "the Talent selects the desired effect):",
    replace: "the Talent selects the desired effect):<ul><li>Reduce the Talent's DC by 5.</li><li>Gain an additional +2 bonus to any bonus to attack, Defense, or damage used by the Talent.</li><li>Reduce the amount of damage taken by the character through the use of the Talent by 10 points.</li></ul>",
  },
  {
    tree: "Jedi Sentinel", name: "Clear Mind", source: "Core Rulebook, page 40",
    find: "made to oppose Sense Force checks.",
    replace: "made to avoid being detected by other Force-users.",
  },
  {
    tree: "Influence", name: "Demand Surrender", source: "Starships of the Galaxy, page 15",
    find: "all Nonheroic crews are",
    replace: "all nonunique crews are",
  },
  {
    tree: "Influence", name: "Weaken Resolve", source: "Starships of the Galaxy, page 15",
    find: "all Nonheroic crews are",
    replace: "all nonunique crews are",
  },
  {
    tree: "Brawler", name: "Unbalance Opponent", source: "Core Rulebook, page 52",
    find: "At the beginning of your turn, you can choose to designate an opponent",
    replace: "During your Action, you designate an opponent",
  },
  {
    tree: "Mastermind", name: "Impel Ally II", source: "Core Rulebook, page 210",
    find: "The ally must move immediately",
    replace: "The ally must act immediately",
  },
  {
    tree: "Gunslinger", name: "Debilitating Shot", source: "Core Rulebook errata, page 216",
    find: "not objects or Vehicles.",
    replace: "not objects or Vehicles. This Talent may only be used with pistols and rifles.",
  },
  {
    tree: "Gunslinger", name: "Deceptive Shot", source: "Core Rulebook errata, page 216",
    find: "until the beginning of your next turn.",
    replace: "until the beginning of your next turn. This Talent may only be used with pistols and rifles.",
  },
  {
    tree: "Gunslinger", name: "Knockdown Shot", source: "Core Rulebook errata, page 216",
    find: "two or more size categories bigger than you.",
    replace: "two or more size categories bigger than you. This Talent may only be used with pistols and rifles.",
  },
  {
    tree: "Gunslinger", name: "Ranged Disarm", source: "Core Rulebook errata, page 216",
    find: "make a free attack against you.",
    replace: "make a free attack against you. This Talent may only be used with pistols and rifles.",
  },
  {
    tree: "Gunslinger", name: "Trigger Work", source: "Core Rulebook errata, page 216",
    find: "when using the Rapid Shot feat.",
    replace: "when using the Rapid Shot feat. This Talent may only be used with pistols and rifles.",
  },
  {
    tree: "Squadron Leader", name: "Begin Attack Run", source: "Starships of the Galaxy, page 17",
    find: "only one target designated at a time.",
    replace: "only one target designated at a time.<br><br>A squadron includes any airspeeder, starfighter, or space transport you pilot, plus a maximum number of Vehicles equal to your Ace Pilot Class Level plus your Charisma modifier (minimum one other ship). Only airspeeders, starfighters, and space transports count. Vehicles must be able to communicate with you to gain the benefit, and you designate which Vehicles are in your squadron at the beginning of your first turn as a Free Action. Each squadron can benefit from the Talents of only a single squadron leader.",
  },
  {
    tree: "Squadron Leader", name: "Regroup", source: "Starships of the Galaxy, page 17",
    find: "+1 step on their Condition Tracks.",
    replace: "+1 step on their Condition Tracks.<br><br>A squadron includes any airspeeder, starfighter, or space transport you pilot, plus a maximum number of Vehicles equal to your Ace Pilot Class Level plus your Charisma modifier (minimum one other ship). Only airspeeders, starfighters, and space transports count. Vehicles must be able to communicate with you to gain the benefit, and you designate which Vehicles are in your squadron at the beginning of your first turn as a Free Action. Each squadron can benefit from the Talents of only a single squadron leader.",
  },
  {
    tree: "Squadron Leader", name: "Squadron Maneuvers", source: "Starships of the Galaxy, page 17",
    find: "last until the end of the encounter.",
    replace: "last until the end of the encounter.<br><br>A squadron includes any airspeeder, starfighter, or space transport you pilot, plus a maximum number of Vehicles equal to your Ace Pilot Class Level plus your Charisma modifier (minimum one other ship). Only airspeeders, starfighters, and space transports count. Vehicles must be able to communicate with you to gain the benefit, and you designate which Vehicles are in your squadron at the beginning of your first turn as a Free Action. Each squadron can benefit from the Talents of only a single squadron leader.",
  },
  {
    tree: "Squadron Leader", name: "Squadron Tactics", source: "Starships of the Galaxy, page 17",
    find: "the success of other units in your squadron.",
    replace: "the success of other units in your squadron.<br><br>A squadron includes any airspeeder, starfighter, or space transport you pilot, plus a maximum number of Vehicles equal to your Ace Pilot Class Level plus your Charisma modifier (minimum one other ship). Only airspeeders, starfighters, and space transports count. Vehicles must be able to communicate with you to gain the benefit, and you designate which Vehicles are in your squadron at the beginning of your first turn as a Free Action. Each squadron can benefit from the Talents of only a single squadron leader.",
  },
  {
    tree: "Malkite Poisoner", name: "Modify Poison", source: "Threats of the Galaxy, page 13",
    find: "the deliver method of a Poison (Contact, Ingested, Inhaled)",
    replace: "the delivery method of a Poison (Contact, Ingested, Inhaled, Injury)",
  },
  {
    tree: "Force Item", name: "Force Throw", source: "Knights of the Old Republic Campaign Guide, page 38",
    find: "treating it as a Thrown Weapon. The Thrown",
    replace: "treating it as a Thrown Weapon. You are considered proficient with the Thrown Weapon. The Thrown",
  },
  {
    tree: "Sith", name: "Dark Healing Field", source: "Knights of the Old Republic Campaign Guide, page 40",
    find: "1d6 points of Force damage per every Sith Apprentice and Sith Lord Class Level you possess.",
    replace: "1d6 points of damage per Class Level.",
  },
  {
    tree: "Corporate Power", name: "Corporate Clout", source: "Knights of the Old Republic Campaign Guide, page 42",
    find: "attack you or your allies for the remainder of the encounter.",
    replace: "attack you or your allies for the remainder of the encounter, and retreats from the encounter.",
  },
  {
    tree: "Alter", name: "Illusion", source: "Jedi Academy Training Manual, page 15",
    find: "if your check result exceeds it's Will Defense",
    replace: "if your check result equals or exceeds its Will Defense",
  },
  {
    tree: "Alter", name: "Illusion", source: "Jedi Academy Training Manual, page 15",
    find: "immediately reveals the true nature of the <b>Illusion</b>, and",
    replace: "immediately reveals the true nature of the <b>Illusion</b> to all who can see it, and",
  },
  {
    tree: "Slicer", name: "Security Slicer", source: "Force Unleashed Campaign Guide, page 27",
    find: "a Mechanics check to Disable Device,",
    replace: "a Mechanics check to disable a security system,",
  },
  {
    tree: "Enforcement", name: "Nonlethal Tactics", source: "Force Unleashed Campaign Guide, page 45",
    find: "Nets, Riot Shields, or Stun Batons",
    replace: "Nets, or Stun Batons",
  },
  {
    tree: "Bothan SpyNet", name: "Bothan Resources", source: "Force Unleashed Campaign Guide, page 50",
    find: "or Rare and Restricted weapons",
    replace: "or Exotic and Restricted weapons",
  },
  {
    tree: "Bothan SpyNet", name: "Six Questions", source: "Force Unleashed Campaign Guide, page 50",
    find: "you can designate a single target within line of sight and make a",
    replace: "you can make a",
  },
  {
    tree: "Dark Side", name: "Wrath of the Dark Side", source: "Force Unleashed Campaign Guide, page 88",
    find: "<i>Force Slam</i>, <i>Force Thrust</i>",
    replace: "<i>Force Slam</i>, <i>Force Storm</i>, <i>Force Thrust</i>",
  },
  {
    tree: "Disgrace", name: "Misplaced Loyalty", source: "Scum and Villainy, page 14",
    find: "<b>Draw Fire</b> Talent.",
    replace: "<b>Draw Fire</b> Talent. This effect lasts until the beginning of your next turn.",
  },
  {
    tree: "GenoHaradan", name: "Manipulating Strike", source: "Scum and Villainy, page 30",
    find: "make an Intimidate Persuasion check",
    replace: "make an immediate Persuasion check",
  },
  {
    tree: "Jedi Healer", name: "Force Treatment", source: "Clone Wars Campaign Guide, page 41",
    find: "Treat Injury Skill for purposes of using this Talent.",
    replace: "Treat Injury Skill.",
  },
  {
    tree: "Operative Abilities", name: "Surprise Attack", source: "Clone Wars Campaign Guide, page 47",
    find: "or otherwise Flat-Footed,",
    replace: "or otherwise denied its Dexterity bonus to Reflex Defense,",
  },
  {
    tree: "Misfortune", name: "Seize Object", source: "Legacy Era Campaign Guide, page 29",
    find: "you are now holding the object, and you cannot",
    replace: "you are now holding the object. You must have a free hand with which to grab the object, and you cannot",
  },
  {
    tree: "Yuuzhan Vong Biotech", name: "Biotech Adept", source: "Legacy Era Campaign Guide, page 29",
    find: "any Knowledge (Life Science) check, or Treat Injury checks made for Biotech Repair,",
    replace: "any Knowledge (Life Science) or Treat Injury check made to use or repair biotech devices and weapons,",
  },
  {
    tree: "Versatility", name: "Unbalancing Adaptation", source: "Legacy Era Campaign Guide, page 30",
    find: "you also deny the target the bonus",
    replace: "you also deny the bonus",
  },
  {
    tree: "Jedi Artisan", name: "Quick Modification", source: "Jedi Academy Training Manual, page 19",
    find: "a different one its place.",
    replace: "a different one in its place.",
  },
  {
    tree: "Gambling Leader", name: "Direct Fire", source: "Rebellion Era Campaign Guide, page 24",
    find: "Once per encounter, as a Swift Action",
    replace: "Once per turn, as a Swift Action",
  },
  {
    tree: "Jedi Guardian", name: "Cover Escape", source: "Galaxy at War, page 18",
    find: "to negate a attack against",
    replace: "to negate a melee attack against",
  },
  {
    tree: "Exile", name: "Galactic Guidance", source: "Unknown Regions, page 20",
    find: "one ally within 6 squares of you to reroll",
    replace: "one ally within 6 squares of you and within your line of sight to reroll",
  },
  {
    tree: "Outsider", name: "Wary", source: "Unknown Regions, page 21",
    find: "your Dexterity modifier (minimum 1).",
    replace: "your Dexterity modifier.",
  },
  {
    tree: "Warrior", name: "Simple Opportunity", source: "Unknown Regions, page 23",
    find: "using a Simple Weapon (Ranged) against",
    replace: "using a ranged or thrown Simple Weapon against",
  },
];
