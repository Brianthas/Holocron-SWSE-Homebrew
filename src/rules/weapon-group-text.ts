// A feat or talent for one weapon is for one weapon group (rulings.md, Attacks), and there are no exotic weapons. These are the
// words that offered an exotic weapon or named a single one. Part of PRINTED_TEXT_FIXES (printed-text.ts), which says how each
// entry is applied.

const SOURCE = "rulings.md, Attacks: one weapon is one weapon group";

/** `talents` are "Tree: Name". */
const PHRASES: readonly { find: string; replace: string; feats?: readonly string[]; talents?: readonly string[] }[] = [
  {
    find: "Choose a single Exotic Weapon or weapon group", replace: "Choose a single weapon group",
    feats: ["Double Attack", "Triple Attack", "Weapon Focus", "Weapon Specialization"],
    talents: ["Weapon Master: Greater Devastating Attack", "Weapon Master: Greater Penetrating Attack", "Weapon Specialist: Devastating Attack", "Weapon Specialist: Disarming Attack",
      "Weapon Specialist: Penetrating Attack", "Weapon Specialist: Weapon Specialization"],
  },
  { find: "Choose one Exotic Weapon or weapon group", replace: "Choose one weapon group", feats: ["Greater Weapon Focus"], talents: ["Weapon Master: Greater Weapon Focus"] },
  {
    find: "Choose one Exotic Weapon or one of the following weapon groups: Advanced Melee, Heavy Weapons, Pistols,",
    replace: "Choose one of the following weapon groups: Advanced Melee, Heavy Weapons, Lightsabers, Pistols,",
    feats: ["Greater Weapon Specialization"], talents: ["Weapon Master: Greater Weapon Specialization"],
  },
  { find: "Choose one Exotic Weapon or one of the following weapon groups:", replace: "Choose one of the following weapon groups:", talents: ["Weapon Master: Twin Attack"] },
  { find: "Choose one Exotic Weapon (Melee) or one of the following Weapon Groups", replace: "Choose one of the following Weapon Groups", talents: ["Melee Specialist: Accurate Blow"] },
  { find: "Choose a single Weapon Group or Exotic Weapon you", replace: "Choose a single Weapon Group you", talents: ["Critical Master: Flurry Attack"] },
  { find: "Select one weapon group or Exotic Weapon you", replace: "Select one weapon group you", talents: ["Mandalorian Warrior: Mandalorian Ferocity"] },
  { find: "Choose one weapon group or Exotic Weapon for which", replace: "Choose one weapon group for which", feats: ["Relentless Attack"] },
  { find: "Choose one weapon groups or Exotic Weapon you", replace: "Choose one weapon group you", feats: ["Savage Attack"] },
  { find: "Select one Exotic Weapon or Weapon Group for which", replace: "Select one Weapon Group for which", feats: ["Return Fire"] },
  { find: "select a single Exotic Weapon (Melee) or melee weapon group", replace: "select a single melee weapon group", feats: ["Withdrawal Strike"] },

  { find: "with the chosen Exotic Weapon or weapon from the chosen group", replace: "with a weapon from the chosen group", feats: ["Greater Weapon Focus"], talents: ["Weapon Master: Greater Weapon Focus"] },
  {
    find: "with the chosen Exotic Weapon or a weapon from the chosen group", replace: "with a weapon from the chosen group",
    feats: ["Greater Weapon Specialization"], talents: ["Weapon Master: Greater Weapon Specialization"],
  },
  {
    find: "using the chosen Exotic Weapon or weapon from the chosen group", replace: "using a weapon from the chosen group",
    talents: ["Weapon Master: Greater Devastating Attack", "Weapon Master: Greater Penetrating Attack"],
  },
  { find: "using the selected Exotic Weapon or weapon group", replace: "using a weapon from the selected group", feats: ["Weapon Focus"] },
  { find: "wielding that chosen Exotic Weapon (Melee) or melee weapon from the chosen group", replace: "wielding a melee weapon from the chosen group", feats: ["Withdrawal Strike"] },
  { find: "with the selected weapon group or Exotic Weapon", replace: "with the selected weapon group", talents: ["Mandalorian Warrior: Mandalorian Ferocity"] },
  { find: "you miss a target with that weapon", replace: "you miss a target with a weapon from that group", feats: ["Relentless Attack"] },
  { find: "ranged attack with the chosen weapon against", replace: "ranged attack with a weapon from the chosen group against", feats: ["Return Fire"] },

  {
    find: "applies to a different Exotic Weapon or weapon group", replace: "applies to a different weapon group",
    feats: ["Double Attack", "Greater Weapon Focus", "Greater Weapon Specialization", "Triple Attack", "Weapon Specialization"],
    talents: ["Weapon Master: Greater Weapon Focus", "Weapon Master: Greater Weapon Specialization", "Weapon Master: Twin Attack", "Weapon Specialist: Devastating Attack", "Weapon Specialist: Penetrating Attack",
      "Weapon Specialist: Weapon Specialization"],
  },
  { find: "applies to a new Exotic Weapon or weapon group", replace: "applies to a new weapon group", feats: ["Weapon Focus"] },
  { find: "applies to a different weapon group or Exotic Weapon", replace: "applies to a different weapon group", feats: ["Relentless Attack"] },
  { find: "applies to a different Weapon Group or Exotic Weapon", replace: "applies to a different Weapon Group", feats: ["Return Fire"] },
  { find: "applies to a new Weapon Group or Exotic Weapon", replace: "applies to a new Weapon Group", talents: ["Critical Master: Flurry Attack"] },
  { find: "selecting a different Exotic Weapon or weapon group", replace: "selecting a different weapon group", talents: ["Mandalorian Warrior: Mandalorian Ferocity"] },
  { find: "do not stack on the same weapon.", replace: "do not stack for the same weapon group.", feats: ["Greater Weapon Focus", "Greater Weapon Specialization", "Weapon Specialization"] },

  { find: "Weapon Focus with the chosen weapon.", replace: "Weapon Focus with the chosen weapon group.", feats: ["Greater Weapon Focus", "Weapon Specialization"] },
  { find: "Weapon Specialization with the chosen weapon,", replace: "Weapon Specialization with the chosen weapon group,", feats: ["Greater Weapon Specialization"] },
  { find: "Weapon Focus with chosen Exotic Weapon or Weapon Group", replace: "Weapon Focus with the chosen weapon group", talents: ["Weapon Specialist: Penetrating Attack"] },
  {
    find: "(Chosen Weapon)", replace: "(Chosen Weapon Group)",
    feats: ["Autofire Assault", "Autofire Sweep", "Halt", "Relentless Attack", "Return Fire", "Savage Attack", "Triple Attack"],
  },
  // The space before these words is a &nbsp; that Foundry stores as the character, so it is left out.
  { find: "Chosen Weapon</p>", replace: "Chosen Weapon Group</p>", feats: ["Weapon Focus"] },
];

export const WEAPON_GROUP_TEXT = PHRASES.flatMap(({ find, replace, feats = [], talents = [] }) => [
  ...feats.map((name) => ({ type: "feat" as const, name, find, replace, source: SOURCE })),
  ...talents.map((place) => {
    const [tree = "", name = ""] = place.split(": ");
    return { type: "talent" as const, tree, name, find, replace, source: SOURCE };
  }),
]);
