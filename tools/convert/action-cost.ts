/**
 * What a talent or feat costs to use, read off its text: "Swift Action", "2 Swift Actions",
 * "Reaction", or "No Action" for one that is limited or costs a Force Point without taking an action.
 * Blank is passive: it changes numbers, or makes something else quicker, and is never used on its own.
 */
const KINDS: Record<string, string> = {
  standard: "Standard Action", move: "Move Action", swift: "Swift Action", free: "Free Action", "full-round": "Full-Round Action", reaction: "Reaction",
};
const COUNTS: Record<string, number> = { two: 2, three: 3 };

const KIND = "(standard|move|swift|free|full-round)[ -]actions?|(reaction)s?";
/** "As a Swift Action", "spend two Swift Actions", "This takes a Standard Action". */
const COST = new RegExp(`\\b(?:as|by using|you (?:can |may |must )?(?:spend|use|take)|^spend|by (?:spending|taking)|requires|takes|\\()\\s*(?:only )?(?:a|an|one|two|three)?\\s*(?:single |consecutive |successive )*(?:${KIND})\\b`, "gi");
const COUNT = /\b(two|three)\b/i;
/** The words after a cost that make it a quicker way to do something else. */
const QUICKER = /^[^.]*\b(instead of|rather than)\b/i;
/** The words before a cost that make it someone else's, or a condition. */
const NOT_YOURS = /\b(they|target|targets|enemy|opponent|opponents|normally|on (?:its|their) next)\b[^,.]*$|\bwhen(?:ever)? you\b[^,.]*$/i;

const LIMITED = /\b(?:once|twice|(?:one|two|three) times) (?:per|each|a) (?:encounter|day|turn|round|hour|skill challenge|game session)\b/i;
const ONLY = /\b(?:only|no more than|more than|benefit from|penalty)\b[^.]*$/i;
const POINT = /\byou (?:can|may) (?:also )?(?:spend|expend) (?:a|one) (?:Force|Destiny) Point\b/i;

/** Read by hand where the text's wording misleads the rule above. "" is passive. */
const PASSIVE = [
  // Make something else quicker, or change an action that is not theirs.
  "Accelerated Strike", "Adept Spellcaster", "Advanced Intel", "Aquatic Specialists", "Ascension Specialists", "Bloodthirsty", "Deft Charge", "Fast Attack Specialist", "Fatal Hit", "Force Readiness", "Gearhead",
  "Hidden Weapons", "Improved Battle Meditation", "Improved Jury-Rig", "Improved Quick Draw (Lightsabers)", "Jet Pack Training", "Maho-Kai", "Multi-Targeting", "Quick Draw", "Rapid Reload", "Repairs on the Fly",
  "Silver Tongue", "Skilled Demolitionist", "Sniping Master", "Steel Resolve", "Surprisingly Quick",
  // Name attacks made as Reactions, or a number of uses, without being used themselves.
  "Attack Combo (Fire and Strike)", "Attack Combo (Melee)", "Attack Combo (Ranged)", "Blaster Turret III", "Rapid Reaction", "Recurring Success", "Tough as Nails",
];
const BY_NAME: Record<string, string> = {
  ...Object.fromEntries(PASSIVE.map((name) => [name, ""])),
  "Bantha Herder": "Free Action", "Bantha Rush": "Free Action", "Demoralizing Strike": "Free Action", "Echani Training": "Free Action", "Forceful Blast": "Free Action", "Knockback": "Free Action", "Tempest Tossed": "Free Action",
  "Befuddle": "Swift Action", "Helpful": "Swift Action", "Leading Feint": "Swift Action", "Maintain Focus": "Swift Action", "Swift Shot": "Swift Action", "Visions": "Swift Action",
  "Grab Back": "Reaction", "Melee Opportunist": "Reaction", "Mounted Regiment": "Reaction", "Risk for Reward": "Reaction", "Target Visions": "Reaction", "Velocity": "Reaction",
  "Coordinate": "Standard Action", "Dark Healing": "Standard Action", "Hesitate": "Standard Action", "Trust": "Standard Action",
  "Mind Probe": "Full-Round Action", "Flurry Attack": "No Action", "Force Bond": "No Action", "Punishing Strike": "No Action",
  // A list of options: the cost is the one most of them have. Squadron Tactics' Free Action is for naming the squadron.
  "Dedicated Guardian": "Swift Action", "Scripted Routines": "No Action", "Squadron Tactics": "No Action",
};

const plain = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

export function actionCost(name: string, html: string): string {
  const known = BY_NAME[name];
  if (known !== undefined) return known;
  // A feat's text runs "Prerequisite: ... Effect: ... Normal: ... Special: ..."; only the effect counts.
  const text = plain(html).replace(/^.*?\b(?:Effect|Benefit):/, "").replace(/\bNormal:.*$/, "");
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    for (const m of sentence.matchAll(COST)) {
      const before = sentence.slice(0, m.index), after = sentence.slice(m.index + m[0].length);
      if (QUICKER.test(after) || NOT_YOURS.test(before)) continue;
      const kind = KINDS[(m[1] ?? m[2] ?? "").toLowerCase()] ?? "";
      const count = COUNTS[COUNT.exec(m[0])?.[1]?.toLowerCase() ?? ""];
      return count ? `${count} ${kind}s` : kind;
    }
  }
  const limited = LIMITED.exec(text);
  if ((limited && !ONLY.test(text.slice(0, limited.index))) || POINT.test(text)) return "No Action";
  return "";
}
