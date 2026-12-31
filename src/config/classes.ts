/** The classes whose level an effect can count, by the key it names ("@levelIn.bountyHunter"). */
export const LEVEL_CLASSES = {
  agent: "Agent", bountyHunter: "Bounty Hunter", eliteTrooper: "Elite Trooper", engineer: "Engineer", forceAdept: "Force Adept", gunslinger: "Gunslinger", operative: "Operative",
} as const;

/** A class's text without its level table's attack column: "All Heroic and Prestige Classes have BAB equal to Level" (episode-vii, Classes). */
export const withoutAttackColumn = (html: string): string => html.replace(/<table[\s\S]*?<[/]table>/g, (table) =>
  (table.includes("BASE ATTACK BONUS") ? table.replace(/<(t[hd])[^>]*>\s*(?:<p>)?\s*(?:BASE ATTACK BONUS|[+]\d+)\s*(?:<[/]p>)?\s*<[/]\1>\s*/g, "") : table));

/** One line on each class a character can start as, for Build's level 1 choice. */
export const BASE_CLASS_LINES: Record<string, string> = {
  Jedi: "Lightsabers and the Force.",
  Noble: "Leaders and talkers.",
  Smuggler: "Scouts and scoundrels.",
  Soldier: "Armor and rifles.",
};
