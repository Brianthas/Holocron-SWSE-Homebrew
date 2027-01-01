import { FEAT_OR_TALENT, NO_SUCH_SPECIES, REMOVED_FEATS, SKILL_RENAMES, TALENTS_CALLED_FEATS } from "../config/prerequisites.ts";
import { SIZES, type SizeKey } from "../config/sizes.ts";
import { THE_SITH } from "../config/talents.ts";

/**
 * Talent prerequisites (mockup 3, item 3). The converted prerequisite is a tree of nodes; this says
 * which requirements a character does not meet. It checks talents, feats, base attack bonus, trained
 * skills, ability scores, character level, species, size, being a droid, Force powers, traditions and technique
 * or secret counts. Anything else (another trait, equipment, dark side score) is shown as text and never marked.
 * Feat prerequisites are negotiable at this table and are never marked (Bryan, 2026-09-23); the browser's
 * switch for feats reads them.
 */
export interface PrereqNode {
  text: string;
  requirement?: string | null;
  type: string;
  children?: PrereqNode[];
  /** An OR's number: "Any two Talents from the Sabotage Talent Tree" is 2. */
  count?: number;
}

export interface PrereqCharacter {
  talents: readonly { name: string; tree: string; choice?: string }[];
  feats: readonly { name: string; choice: string }[];
  bab: number;
  level: number;
  /** The species' name; "" with none. */
  species: string;
  size: SizeKey;
  droid: boolean;
  /** Trained skills by their labels ("Use the Force"). */
  trained: ReadonlySet<string>;
  /** Ability scores by name ("Strength"). */
  scores: Readonly<Record<string, number>>;
  powers: ReadonlySet<string>;
  techniques: number;
  secrets: number;
  /** The trees the character can use (rules/talent-access.ts). */
  unlockedTrees: ReadonlySet<string>;
  /** A member of the Sith (rules/talent-access.ts). */
  sith: boolean;
  /** Weapon groups the character is proficient with (rules/proficiency.ts), as keys ("advancedMelee"). */
  weaponGroups: ReadonlySet<string>;
  /** Each tradition prerequisite's tree: every one on a talent sits on talents of a single tree. */
  traditionTrees: ReadonlyMap<string, string>;
}

/** A talent printed in several trees carries its tree in brackets; shown and matched by its plain name. */
export const plainName = (s: string): string => s.replace(/ \([^()]*Talent Tree\)/g, "");
const split = (req: string): [string, string | null] => {
  const m = /^(.*?) \((.+)\)$/.exec(plainName(req));
  return m ? [m[1] ?? "", m[2] ?? null] : [plainName(req), null];
};
/** "(#payload#)" and "(Any)" leave the choice open. */
const anyChoice = (choice: string | null) => choice === "#payload#" || /^any$/i.test(choice ?? "");
/** "Advanced Melee Weapon", "Advanced Melee Weapons" and "advancedMelee" are one group; "Knowledge (Galactic Lore)" is "knowledgeGalacticLore". */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "").replace(/weapons?$/, "");

/** The size a trait requirement names: "Large", or "Colossal (Frigate)", which is Colossal here. */
const sizeAsked = (req: string): SizeKey | undefined => SIZES.find((s) => s === req.replace(/ [(].*[)]$/, "").toLowerCase());

function hasFeat(c: PrereqCharacter, req: string): boolean {
  const [name, choice] = split(req);
  if (REMOVED_FEATS.has(name)) return true;
  if (TALENTS_CALLED_FEATS.has(name)) return hasTalent(c, req);
  // "Attack Combo (Melee)" is a feat's whole name, not a feat and its choice.
  if (c.feats.some((f) => f.name === req)) return true;
  // Weapon proficiencies come from the house class table for every class taken, or the feat.
  if (name === "Weapon Proficiency") {
    const feats = c.feats.filter((f) => f.name === name).map((f) => norm(f.choice));
    if (anyChoice(choice)) return c.weaponGroups.size > 0 || feats.length > 0;
    return [...c.weaponGroups].some((g) => norm(g) === norm(choice ?? "")) || feats.includes(norm(choice ?? ""));
  }
  const held = [...c.feats.filter((f) => f.name === name), ...(FEAT_OR_TALENT.has(name) ? c.talents.filter((t) => t.name === name).map((t) => ({ choice: t.choice ?? "" })) : [])];
  if (!held.length) return false;
  // A feat whose choice is not set yet meets only an open choice.
  return !choice || anyChoice(choice) || held.some((h) => h.choice !== "" && norm(h.choice) === norm(choice));
}

function hasTalent(c: PrereqCharacter, req: string): boolean {
  // "Talent from the Inspiration Talent Tree": any talent from that tree.
  const anyFromTree = /^([^()]*) Talent Tree$/.exec(req);
  if (anyFromTree) return c.talents.some((t) => t.tree === anyFromTree[1]);
  // "Notorious (Infamy Talent Tree)": that talent, from that tree.
  const fromTree = /^(.*) \(([^()]*) Talent Tree\)$/.exec(req);
  if (fromTree) return c.talents.some((t) => t.name === fromTree[1] && t.tree === fromTree[2]);
  const [name, choice] = split(req);
  if (c.talents.some((t) => t.name === req)) return true;
  if (FEAT_OR_TALENT.has(name) && hasFeat(c, req)) return true;
  if (anyChoice(choice)) return c.talents.some((t) => t.name === name || t.name.startsWith(`${name} (`));
  // "Penetrating Attack (Rifles)": the talent, taken for that group.
  return choice !== null && c.talents.some((t) => t.name === name && Boolean(t.choice) && norm(t.choice ?? "") === norm(choice));
}

/** Whether enough of an OR's children are met. "Any two Talents from ..." counts the talents that match, not the children. */
function orMet(node: PrereqNode, c: PrereqCharacter): boolean {
  const children = node.children ?? [];
  const count = node.count ?? 1;
  if (count <= 1) return children.some((n) => unmet(n, c).length === 0);
  return c.talents.filter((t) => children.some((n) => unmet(n, { ...c, talents: [t] }).length === 0)).length >= count;
}

/** The text of each requirement the character does not meet; empty when every one is met. */
export function unmet(node: PrereqNode | null | undefined, c: PrereqCharacter): string[] {
  if (!node) return [];
  const req = node.requirement ?? "";
  const fail = (ok: boolean) => (ok ? [] : [node.text]);
  switch (node.type) {
    case "AND": return (node.children ?? []).flatMap((n) => unmet(n, c));
    // "Medium or larger size" is one requirement, stored as an alternative for each size.
    case "OR": return orMet(node, c) ? [] : [(node.count ?? 1) > 1 || node.children?.every((n) => n.text === node.text) ? node.text : `one of: ${node.text}`];
    case "TALENT": return fail(hasTalent(c, req));
    case "FEAT": return fail(hasFeat(c, req));
    case "BASE ATTACK BONUS": return fail(c.bab >= Number(req));
    case "CHARACTER LEVEL": return fail(c.level >= Number(req));
    case "SPECIES": return fail(NO_SUCH_SPECIES.has(req) || c.species === req);
    case "TRAIT": return fail(!sizeAsked(req) || c.size === sizeAsked(req));
    case "SPECIAL": return fail(req === "Is a droid" ? c.droid : req === "Not a Droid" ? !c.droid : true);
    // "Chosen Skill" and "#payload#" leave the skill open: any trained skill meets them.
    case "TRAINED SKILL": return fail(req === "#payload#" || req === "Chosen Skill" ? c.trained.size > 0 : c.trained.has(SKILL_RENAMES[req] ?? req));
    case "ATTRIBUTE": {
      const m = /^(\w+) (\d+)$/.exec(req);
      const score = m ? c.scores[m[1] ?? ""] : undefined;
      return score === undefined ? [] : fail(score >= Number(m?.[2]));
    }
    // "Force Storm" is either book's: "Force Storm (Jedi Academy)" meets it.
    case "FORCE POWER": return fail([...c.powers].some((name) => name === req || name.startsWith(`${req} (`)));
    case "TRADITION": {
      if (req === THE_SITH) return fail(c.sith);
      const tree = c.traditionTrees.get(req);
      return fail(Boolean(tree && c.unlockedTrees.has(tree)));
    }
    // All four in the packs are counts: "At least one Force Technique" has requirement "1".
    case "FORCE TECHNIQUE": return fail(c.techniques >= Number(req));
    case "FORCE SECRET": return fail(c.secrets >= Number(req));
    default: return [];
  }
}

/** The skills a prerequisite needs trained, by label. Skill Focus in a skill needs it trained too. One that leaves the skill open names none. */
export function skillsAsked(node: PrereqNode | null | undefined): string[] {
  if (!node) return [];
  const [name, choice] = split(node.requirement ?? "");
  const skill = node.type === "TRAINED SKILL" ? node.requirement ?? "" : node.type === "FEAT" && name === "Skill Focus" ? choice ?? "" : "";
  const own = skill && skill !== "#payload#" && skill !== "Chosen Skill" ? [SKILL_RENAMES[skill] ?? skill] : [];
  return [...new Set([...own, ...(node.children ?? []).flatMap(skillsAsked)])];
}

/** A requirement met, not met, or one no rule here reads (a trait, an implant, the GM's approval). */
export type RequirementState = "met" | "unmet" | "unread";
const READ_TYPES = new Set(["TALENT", "FEAT", "BASE ATTACK BONUS", "CHARACTER LEVEL", "TRAINED SKILL", "ATTRIBUTE", "FORCE POWER", "TRADITION", "FORCE TECHNIQUE", "FORCE SECRET"]);

/** One requirement's state. An alternative that is met settles an OR; one that cannot be read leaves it open. */
export function requirementState(node: PrereqNode, c: PrereqCharacter): RequirementState {
  if (node.type === "AND" || node.type === "OR") {
    const states = (node.children ?? []).map((n) => requirementState(n, c));
    if (node.type === "AND") return states.includes("unmet") ? "unmet" : states.includes("unread") ? "unread" : "met";
    if (states.includes("unread")) return states.includes("met") && (node.count ?? 1) <= 1 ? "met" : "unread";
    return orMet(node, c) ? "met" : "unmet";
  }
  const req = node.requirement ?? "";
  const read = READ_TYPES.has(node.type) || (node.type === "SPECIES" && !NO_SUCH_SPECIES.has(req)) || (node.type === "TRAIT" && sizeAsked(req) !== undefined) || (node.type === "SPECIAL" && ["Is a droid", "Not a Droid"].includes(req));
  if (!read) return "unread";
  return unmet(node, c).length ? "unmet" : "met";
}

/** A prerequisite as a list: what must all be met, one requirement each. */
export const requirements = (node: PrereqNode | null | undefined): PrereqNode[] =>
  !node ? [] : node.type === "AND" ? (node.children ?? []).flatMap(requirements) : [node];

/** The prerequisite with "#payload#" filled by what the item was taken for ("Weapon Focus (Rifles)"). */
export function withChoice(node: PrereqNode, choice: string): PrereqNode {
  if (!choice) return node;
  const fill = (s: string) => s.replaceAll("#payload#", choice);
  return {
    ...node, text: fill(node.text),
    ...(node.requirement ? { requirement: fill(node.requirement) } : {}),
    ...(node.children ? { children: node.children.map((n) => withChoice(n, choice)) } : {}),
  };
}

/** Prerequisite text as a player reads it: plain talent names, house skill names, "any" for an open choice. */
export function prereqDisplay(text: string): string {
  return Object.entries(SKILL_RENAMES).reduce((t, [was, now]) => t.split(was).join(now), plainName(text))
    .replaceAll("(#payload#)", "(any)")
    .replaceAll("Trained in #payload#", "Trained in the chosen skill")
    .replaceAll("Proficient with #payload#", "Proficient with the chosen weapon group");
}

/**
 * The prerequisite as HTML: each unmet requirement marked where it appears, and a feat that no longer
 * exists struck through (only "<name> feat", so "Uncanny Dodge I talent" is left alone).
 */
export function prereqHtml(text: string, missing: readonly string[], escape: (s: string) => string): string {
  let html = escape(prereqDisplay(text));
  for (const m of missing) {
    const shown = escape(prereqDisplay(m));
    if (shown) html = html.split(shown).join(`<span class="miss">${shown}</span>`);
  }
  return [...REMOVED_FEATS].reduce((h, name) => h.split(`${name} feat`).join(`<s data-tooltip="No longer exists: counts as met">${name} feat</s>`), html);
}

/** Each tradition prerequisite's tree, from the talents that carry it. */
export function traditionTreeMap(talents: readonly { tree: string; nodes: PrereqNode | null }[]): Map<string, string> {
  const map = new Map<string, string>();
  const walk = (n: PrereqNode | null | undefined, tree: string) => {
    if (!n) return;
    if (n.type === "TRADITION" && n.requirement) map.set(n.requirement, tree);
    for (const child of n.children ?? []) walk(child, tree);
  };
  for (const t of talents) walk(t.nodes, t.tree);
  return map;
}
