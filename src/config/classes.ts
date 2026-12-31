/** The classes whose level an effect can count, by the key it names ("@levelIn.bountyHunter"). */
export const LEVEL_CLASSES = {
  agent: "Agent", bountyHunter: "Bounty Hunter", eliteTrooper: "Elite Trooper", engineer: "Engineer", forceAdept: "Force Adept", gunslinger: "Gunslinger", operative: "Operative",
} as const;

/** One line on each class a character can start as, for Build's level 1 choice. */
export const BASE_CLASS_LINES: Record<string, string> = {
  Jedi: "Lightsabers and the Force.",
  Noble: "Leaders and talkers.",
  Smuggler: "Scouts and scoundrels.",
  Soldier: "Armor and rifles.",
};
