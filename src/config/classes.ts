/** The classes whose level an effect can count, by the key it names ("@levelIn.bountyHunter"). */
export const LEVEL_CLASSES = {
  agent: "Agent", bountyHunter: "Bounty Hunter", eliteTrooper: "Elite Trooper", engineer: "Engineer", forceAdept: "Force Adept", gunslinger: "Gunslinger", meleeDuelist: "Melee Duelist",
  officer: "Officer", operative: "Operative",
} as const;

const cellText = (cell: string): string => cell.replace(/<[^>]+>|&nbsp;/g, " ").trim();

/** A class's text without its level table's attack column: "All Heroic and Prestige Classes have BAB equal to Level" (episode-vii, Classes). Only that column's own cells go. */
export const withoutAttackColumn = (html: string): string => html.replace(/<table\b[\s\S]*?<[/]table>/g, (table) => {
  const CELL = /<(t[hd])\b[^>]*>[\s\S]*?<[/]\1>\s*/g, HEADING = "BASE ATTACK BONUS";
  const rows = [...table.matchAll(/<tr\b[\s\S]*?<[/]tr>/g)].map((r) => [...r[0].matchAll(CELL)].map((c) => cellText(c[0])));
  const column = Math.max(...rows.map((cells) => cells.indexOf(HEADING)));
  return column < 0 ? table : table.replace(/<tr\b[\s\S]*?<[/]tr>/g, (row) => {
    let at = 0;
    return row.replace(CELL, (cell: string) => (at++ === column && (cellText(cell) === HEADING || /^[+]\d+$/.test(cellText(cell))) ? "" : cell));
  });
});

/** A class's text without its Class Skills section, whose heading Foundry's editor saves with `<strong>`: "There is no longer a list of skills per class" (episode-vii, Classes). */
export const withoutClassSkills = (html: string): string =>
  html.replace(/<h4[^>]*>\s*<(b|strong)>(?:\s|&nbsp;)*Class Skills(?:\s|&nbsp;)*<[/]\1>\s*<[/]h4>[\s\S]*?(?=<h[34][\s>])/, "");

/** One line on each class a character can start as, for Build's level 1 choice. */
export const BASE_CLASS_LINES: Record<string, string> = {
  Jedi: "Lightsabers and the Force.",
  Noble: "Leaders and talkers.",
  Smuggler: "Scouts and scoundrels.",
  Soldier: "Armor and rifles.",
};
