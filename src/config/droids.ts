/**
 * What each Degree is built for and the ability scores that suit it, from the droids page's Degrees. A Degree's
 * name is its species' name and its talent tree's.
 */
export const DROID_DEGREES: Record<string, { job: string; line: string }> = {
  "1st-Degree Droid": { job: "Medical and science droid", line: "Medics, researchers, analysts and interrogators. Suits INT or WIS." },
  "2nd-Degree Droid": { job: "Repair and technical droid", line: "Astromechs, engineers, pilots and slicers. Suits INT." },
  "3rd-Degree Droid": { job: "Protocol and service droid", line: "Interpreters, assistants, tutors and servants. Suits CHA." },
  "4th-Degree Droid": { job: "Combat droid", line: "Bodyguards, soldiers, assassins and security. Suits STR, DEX or CON." },
  "5th-Degree Droid": { job: "Labor droid", line: "Loaders, miners, builders and demolitions. Suits STR or CON." },
};

/**
 * Droid system groups, as the fork's droid-system pack divides them, plus the droid accessories the
 * fork keeps in its equipment pack (Hardened Systems, Translator Units).
 */
export const DROID_SYSTEM_GROUPS = {
  processor: "Processor Systems",
  locomotion: "Locomotion Systems",
  appendage: "Appendages",
  communications: "Communications Systems",
  sensor: "Sensor Systems",
  miscellaneous: "Miscellaneous Systems",
  station: "Droid Stations",
  translator: "Translator Units",
  hardened: "Hardened Systems",
} as const;

export type DroidSystemGroupKey = keyof typeof DROID_SYSTEM_GROUPS;
export const DROID_SYSTEM_GROUP_KEYS = Object.keys(DROID_SYSTEM_GROUPS) as DroidSystemGroupKey[];
