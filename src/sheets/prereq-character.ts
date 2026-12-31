import { ABILITIES, ABILITY_NAMES } from "../config/abilities.ts";
import { SKILLS, SKILL_KEYS } from "../config/skills.ts";
import type { CharacterModel } from "../data/actor/character.ts";
import { traditionTreeMap, type PrereqCharacter, type PrereqNode } from "../rules/prerequisites.ts";
import { accessibleTrees, isSith } from "../rules/talent-access.ts";

/** What the prerequisite check reads off a character (rules/prerequisites.ts), leaving out the item being checked: it does not meet its own. */
export function prereqCharacter(actor: Actor.Implementation, traditionTrees: Map<string, string>, except = ""): PrereqCharacter {
  const s = actor.system as CharacterModel;
  const items = actor.items.filter((i) => i.id !== except);
  return {
    talents: items.filter((i) => i.type === "talent").map((i) => ({ name: i.name ?? "", tree: (i.system as { tree?: string }).tree ?? "", choice: (i.system as { choice?: string }).choice ?? "" })),
    feats: items.filter((i) => i.type === "feat").map((i) => ({ name: i.name ?? "", choice: (i.system as { choice?: string }).choice ?? "" })),
    bab: s.bab,
    level: s.level,
    species: items.find((i) => i.type === "species")?.name ?? "",
    size: s.size,
    droid: s.droid,
    trained: new Set(SKILL_KEYS.filter((k) => s.isTrained(k)).map((k) => SKILLS[k].label)),
    scores: Object.fromEntries(ABILITIES.map((a) => [ABILITY_NAMES[a], s.scores[a].value])),
    powers: new Set(items.filter((i) => i.type === "forcePower").map((i) => i.name ?? "")),
    techniques: items.filter((i) => i.type === "feature" && (i.system as { category?: string }).category === "forceTechnique").length,
    secrets: items.filter((i) => i.type === "feature" && (i.system as { category?: string }).category === "forceSecret").length,
    unlockedTrees: accessibleTrees(s.accessInput),
    sith: isSith(s.accessInput),
    weaponGroups: s.weaponGroups,
    traditionTrees,
  };
}

let trees: Promise<Map<string, string>> | null = null;
/** Each tradition prerequisite's tree, read off the Talents compendium once per client. */
export const traditionTrees = (): Promise<Map<string, string>> => trees ??= (async () => {
  const index = await game.packs?.get("holocron.talents")?.getIndex({ fields: ["system.tree", "system.prerequisite.nodes"] } as never);
  return traditionTreeMap([...(index ?? [])].map((e) => {
    const s = (e as { system?: { tree?: string; prerequisite?: { nodes?: PrereqNode | null } } }).system;
    return { tree: s?.tree ?? "", nodes: s?.prerequisite?.nodes ?? null };
  }));
})();
