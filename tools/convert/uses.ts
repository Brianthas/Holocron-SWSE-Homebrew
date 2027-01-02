import { doesNothing } from "../../src/config/automated.ts";
import { abilityText, type Per, type Use } from "../../src/rules/uses.ts";
import { actionCost } from "./action-cost.ts";
import type { ActorDoc, OutputDoc, Report } from "./lib/pack.ts";

const use = (per: Per, max = "1", name = "", action = ""): Use => ({ name, max, per, action, spent: 0 });

/**
 * Uses read by hand, where the text's count goes by a level or another feat, or its wording misleads `readUses`.
 * An empty list is for one that says "once per encounter" or "once per day" of something else: each target, each repair, a
 * number of squares, another ability, or what someone else does.
 */
const BY_NAME: Record<string, Use[]> = {
  "Create Cover": [], "Feared Warrior": [], "Repairs on the Fly": [], "Mystical Link": [], "Recurring Success": [], "Extra Second Wind": [], "Joiners": [],
  // "A number of times per encounter equal to half your Agent level", and the same of your character level.
  "Executive Leadership": [use("encounter", "floor(@levelIn.agent / 2)")], "Veteran Privateer": [use("encounter", "floor(@levelIn.agent / 2)")],
  "Unflinching": [use("encounter", "floor(@level / 2)")],
  // "If you have the Combat Reflexes feat, you may use this Talent a number of times per encounter equal to your Dexterity bonus (minimum 1)."
  ...Object.fromEntries(["Second Strike", "Swerve", "Return Fire"].map((name) => [name, [use("encounter", "max(1, min(1, @has.combatReflexes) * @dex)")]])),
  // "If you have the Hijkata Expertise Talent, once per encounter, you can ...". Wrruushi Expertise's only moves someone on the Condition Track.
  "Hijkata Training": [use("encounter", "1", "Hijkata Training"), use("encounter", "min(1, @has.hijkataExpertise)", "Hijkata Expertise")],
  "K'thri Training": [use("encounter", "1", "K'thri Training"), use("encounter", "min(1, @has.kthriExpertise)", "K'thri Expertise")],
  // A species trait. "You can Rage one additional time per day", each time Extra Rage is taken.
  "Rage": [use("day", "1 + @has.extraRage")],
  // "The first time you would be reduced to 0 Hit Points in an encounter"; "You can attune only one item per 24 hours".
  "Never Surrender": [use("encounter")], "Imbue Item": [use("day")],
};

/** Class abilities with limited uses, by class: the ability, how often, and the words that say so. */
const CLASS_USES: Record<string, { name: string; per: Per; max: string; text: string }[]> = {
  "Elite Trooper": [{ name: "Delay Damage", per: "encounter", max: "1", text: "Once per encounter as a Reaction, you can choose to delay the effect" }],
  "Melee Duelist": [{ name: "Master of Movement", per: "encounter", max: "floor(@levelIn.meleeDuelist / 2)", text: "A number of times per encounter equal to half your Melee Duelist level" }],
  // One Talent more at every even level, each shared once per day.
  "Officer": [{ name: "Share Talent", per: "day", max: "floor(@levelIn.officer / 2)", text: "Each time you gain this ability, it applies to a different Talent" }],
};

const plain = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const ONCE = /\bonce per (encounter|day)\b/i;
/** "You can use each of the following actions once per encounter", and a list of them. */
const EACH = /\beach of the following actions\b/i;

/** The uses a text gives: one, or one for each action it lists. Two ways to the same count ("once per encounter" twice) are one. */
export function readUses(html: string): Use[] {
  const text = plain(html), per = ONCE.exec(text)?.[1]?.toLowerCase() as Per | undefined;
  if (!per) return [];
  if (!EACH.test(text)) return [use(per)];
  return [...html.matchAll(/<li>\s*<b>([\s\S]*?)<\/b>/g)].map((m) => use(per, "1", plain(m[1] ?? "").replace(/:$/, "")));
}

const usesFor = (name: string, html: string): Use[] => (BY_NAME[name] ?? readUses(html)).map((u) => ({ ...u }));

/** Writes the uses of every feat, talent, species trait, class ability and NPC trait. Runs last, once their text is finished and the beasts have their copies. */
export function applyUses(packs: Map<string, OutputDoc[]>, report: Report): void {
  const found = new Set<string>();
  // The model fills in an empty list, so a document without uses is left as it was.
  const give = (doc: OutputDoc, uses: Use[]) => { if (uses.length) doc.system["uses"] = uses; };
  const own = (doc: OutputDoc) => {
    const uses = doesNothing(doc.type, doc.name) ? [] : doc.type === "feature" ? readUses(String(doc.system["description"])) : usesFor(doc.name, String(doc.system["description"]));
    if (BY_NAME[doc.name] && doc.type !== "feature") found.add(doc.name);
    for (const u of uses) report.note("limited uses", `${doc.name}${u.name ? `: ${u.name}` : ""}: ${u.max} per ${u.per}`);
    give(doc, uses);
  };
  for (const doc of [...packs.get("feats") ?? [], ...packs.get("talents") ?? [], ...[...packs.values()].flat().filter((d) => d.type === "feature")]) own(doc);
  for (const beast of (packs.get("beasts") ?? []) as ActorDoc[]) beast.items.filter((i) => ["feat", "talent", "feature"].includes(i.type)).forEach(own);
  for (const doc of packs.get("species") ?? []) {
    give(doc, (doc.system["traits"] as { name: string; description: string }[]).flatMap((t) => {
      if (BY_NAME[t.name]) found.add(t.name);
      return doesNothing("trait", t.name) ? [] : usesFor(t.name, t.description).map((u) => ({ ...u, name: t.name, action: actionCost(t.name, t.description) }));
    }));
  }
  for (const doc of packs.get("classes") ?? []) {
    give(doc, (CLASS_USES[doc.name] ?? []).map(({ name, per, max, text }) => {
      const html = abilityText(String(doc.system["description"]), name);
      if (!plain(html).includes(text)) report.problems.push({ pack: "classes", name: doc.name, message: `uses.ts: ${name} does not say "${text}"` });
      return use(per, max, name, actionCost(name, html));
    }));
    if (CLASS_USES[doc.name]) found.add(doc.name);
  }
  for (const name of [...Object.keys(BY_NAME), ...Object.keys(CLASS_USES)]) if (!found.has(name)) report.problems.push({ pack: "uses", name, message: "named in uses.ts, but nothing converted has this name" });
}
