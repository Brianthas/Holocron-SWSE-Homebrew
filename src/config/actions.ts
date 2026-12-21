/** What a talent or feat can cost to use, as stored; blank is passive. "No Action" is for limited uses that take none. */
export const ACTION_COSTS = ["Standard Action", "Move Action", "Swift Action", "Reaction", "Free Action", "Full-Round Action", "2 Swift Actions", "3 Swift Actions", "No Action"];

/** "Standard Action" reads "Standard" and "2 Swift Actions" "2 Swift"; a trigger in brackets stays in the title. */
export const actionTag = (action: string): string => action.replace(/\s*\(.*\)$/, "").replace(/(?<!^No) Actions?$/, "");
