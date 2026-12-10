/**
 * Force techniques that change a power's range, always on (rulings.md, The Force). Each replaces one
 * phrase of its power's target line; the technique document's `system.power` names the power.
 * test/force-range.test.ts checks every entry against the technique's text and the power's target.
 */
export const TECHNIQUE_RANGE: Record<string, { power: string; find: string; replace: string }> = {
  // "The base range of your X Force Power increases to 18 squares (instead of 12 squares)."
  "Extended Blind": { power: "Blind", find: "within 12 squares", replace: "within 18 squares" },
  "Extended Force Disarm": { power: "Force Disarm", find: "within 12 squares", replace: "within 18 squares" },
  // The errata cuts Force Grip to 6 squares; the technique's 18 stands (Bryan, 2026-12-09).
  "Extended Force Grip": { power: "Force Grip", find: "within 6 squares", replace: "within 18 squares" },
  "Extended Force Thrust": { power: "Force Thrust", find: "within 12 squares", replace: "within 18 squares" },
  "Extended Move Object": { power: "Move Object", find: "within 12 squares", replace: "within 18 squares" },
  // "The range of your Rend Force Power increases to 12 squares."
  "Improved Rend": { power: "Rend", find: "within 6 squares", replace: "within 12 squares" },
  // "You can use the Vital Transfer Force Power against a target within 6 squares, and within your line of sight."
  "Improved Vital Transfer": { power: "Vital Transfer", find: "within reach", replace: "within 6 squares and within your line of sight" },
};
