// The pieces feats and talents share: Holocron change constructors, the mapper context each fork
// change key runs in, and the effect a converted item carries.

import { CHOICE_LISTS, CHOICE_LIST_KEYS } from "../../../src/config/choices.ts";
import { SKILLS, SKILL_KEYS, type SkillKey } from "../../../src/config/skills.ts";
import { phaseOf, type SwapKind } from "../../../src/effects/selectors.ts";
import { cleanDescription, textNotIn } from "./html.ts";
import { idFor } from "./ids.ts";
import type { OutputDoc, Report, SourceDoc } from "./pack.ts";

export interface ChangeOut { key: string; type: "bonus" | "grant" | "dice"; value: number | string; phase: "initial" | "derived"; bonusType: string; condition: string }
/** `condition`: when it counts, in words that follow the bonus ("+2 attack against droids"); blank for always. */
export const bonus = (key: string, value: number | string, bonusType = "", condition = ""): ChangeOut =>
  ({ key, type: "bonus", value, phase: phaseOf("bonus", key), bonusType, condition });
export const grant = (key: string, value: string): ChangeOut => ({ key, type: "grant", value, phase: "derived", bonusType: "", condition: "" });
/** Lets `value` stand in for what `kind` names (src/effects/selectors.ts); `scope` limits it to some uses of a skill. */
export const swap = (kind: SwapKind, value: string, scope = ""): ChangeOut => ({ ...grant(kind, value), condition: scope });
/** `value`: dice of the weapon's size, or dice of their own ("1d6"). */
export const dice = (key: string, value: number | string, condition = ""): ChangeOut => ({ key, type: "dice", value, phase: "derived", bonusType: "", condition });

/** "You can take this Talent multiple times", "... up to two times", "more than once": the talents and feats whose text lets them be taken again. */
export const SAYS_REPEATABLE = /\b(?:select|take) this (?:Talent|Feat) (?:multiple times|more than once|up to two times)|\bthis Talent may be selected multiple times/i;

export interface Context {
  name: string;
  changes: ChangeOut[];
  repeatable: boolean;
  /** For a repeatable item with a limit; 0 means none. */
  maxTimes: number;
  drop(reason: string): void;
  fail(message: string): void;
}
export type Mapper = (value: unknown, ctx: Context) => void;

/** A prerequisite without the parts that name a removed item, or null with none left. Two parts are the most that can be reworded. */
export function withoutRemoved(p: Prerequisite | null, removed: ReadonlyMap<string, string>): Prerequisite | null {
  if (!p) return null;
  if (removed.has(String(p.requirement))) return null;
  if (!p.children) return p;
  const left = p.children.filter((c) => withoutRemoved(c, removed) !== null);
  if (left.length === p.children.length) return p;
  if (left.length > 1) throw new Error(`"${p.text}" names a removed item and more than one other: reword it by hand`);
  return left[0] ?? null;
}

/** A prerequisite as the fork stores it: printed text and a tree the checker walks. */
export interface Prerequisite { text?: string; type?: string; requirement?: unknown; count?: unknown; children?: Prerequisite[] }

/** A whole number written as a number or a string; null for anything else. */
export const number = (value: unknown): number | null => {
  const n = typeof value === "number" ? value : typeof value === "string" && /^-?\d+$/.test(value.trim()) ? Number(value) : NaN;
  return Number.isFinite(n) ? n : null;
};
/** What a swap formula of the fork's puts in place of the last value it names: "MAX(@WISMOD, @CHAMOD) - @WISMOD" is "cha", "MAX(@FortDef, @WillDef) - @FortDef" is "will". Null for anything else. */
export function swapValue(value: unknown): string | null {
  const m = /^MAX\(@(\w+), ?@(\w+)\) - @(\w+)$/.exec(String(value));
  const other = m && [m[1], m[2]].includes(m[3]) ? (m[1] === m[3] ? m[2] : m[1]) : undefined;
  return other ? other.replace(/(MOD|Def)$/, "").toLowerCase() : null;
}
/** A flat number becomes a bonus, and one of the fork's swap formulas a swap. */
export const flatOrSwap = (selector: "defense.reflex" | "defense.fortitude" | "defense.will" | "dt", bonusType = ""): Mapper => (value, ctx) => {
  const n = number(value);
  const other = swapValue(value);
  if (n !== null) ctx.changes.push(bonus(selector, n, bonusType));
  else if (other) ctx.changes.push(swap(`swap.${selector}`, other));
  else ctx.fail(`${selector} value ${JSON.stringify(value)}`);
};
const SKILL_BY_LABEL = new Map(SKILL_KEYS.map((k) => [SKILLS[k].label as string, k]));
const KNOWLEDGE = SKILL_KEYS.filter((k) => k.startsWith("knowledge"));
/**
 * The fork's skill substitutions: "Stealth:Use the Force", and with a scope "Persuasion:Use the Force:change
 * a beast's Attitude". "Knowledge" is every Knowledge skill.
 */
export const skillSwap: Mapper = (value, ctx) => {
  const [target = "", source = "", scope = ""] = String(value).split(":");
  const targets: SkillKey[] = target === "Knowledge" ? KNOWLEDGE : [SKILL_BY_LABEL.get(target)].filter((k) => k !== undefined);
  const other = SKILL_BY_LABEL.get(source);
  if (!targets.length || !other) return ctx.fail(`skill substitution ${JSON.stringify(value)}`);
  for (const key of targets) ctx.changes.push(swap(`swap.skill.${key}`, other, scope));
};
export const exact = (expected: unknown, then: Mapper): Mapper => (value, ctx) => {
  if (JSON.stringify(value) === JSON.stringify(expected)) then(value, ctx);
  else ctx.fail(`expected ${JSON.stringify(expected)}, found ${JSON.stringify(value)}`);
};
export const dropped = (reason: string): Mapper => (_value, ctx) => ctx.drop(reason);

/** Runs each of a document's fork changes through its mapper; a key with no mapper fails. */
export function runChanges(doc: SourceDoc, mappers: Record<string, Mapper>, ctx: Context): void {
  const raw = doc.system["changes"];
  for (const change of (Array.isArray(raw) ? raw : Object.values((raw ?? {}) as object)) as { key: string; value: unknown }[]) {
    const mapper = mappers[change.key];
    if (mapper) mapper(change.value, ctx);
    else ctx.fail(`unmapped change ${change.key}: ${JSON.stringify(change.value).slice(0, 80)}`);
  }
}

/**
 * The list a fork choice feat or talent offers, as a Holocron key (src/config/choices.ts), from its
 * `choices` block's option name ("AVAILABLE_WEAPON_FOCUS"). Blank for an item with no choice; an
 * option name with no list is a problem, so a new fork list cannot pass unconverted.
 */
export function choiceListOf(doc: SourceDoc, report: Report, pack: string): string {
  const choices = (doc.system["choices"] ?? []) as { options?: { payloads?: { payload?: string } }[] }[];
  const names = choices.flatMap((c) => (c.options ?? []).map((o) => o.payloads?.payload ?? "")).filter((n) => n.startsWith("AVAILABLE_"));
  if (!names.length) return "";
  const keys = names.map((n) => CHOICE_LIST_KEYS.find((k) => CHOICE_LISTS[k].fork === n));
  if (keys.some((k) => !k) || new Set(keys).size !== 1) {
    report.problem(pack, doc, `choice options with no single Holocron list: ${names.join(", ")}`);
    return "";
  }
  return keys[0] ?? "";
}

/** Adds a transferred effect named `name` to an item, its id derived from `idSeed`. */
export function addEffect(item: OutputDoc, idSeed: string, name: string, changes: ChangeOut[]): void {
  if (!changes.length) return;
  const effectId = idFor(idSeed);
  item.effects.push({
    _id: effectId, _key: `!items.effects!${item._id}.${effectId}`, name, type: "base", img: "icons/svg/aura.svg",
    transfer: true, disabled: false, system: { changes }, duration: {}, flags: {},
  });
}

/** Gives an item one transferred effect holding its changes, with an id derived from the item's seed. */
export function attachEffect(item: OutputDoc, seed: string, changes: ChangeOut[]): void {
  item.effects = [];
  addEffect(item, `${seed}:effect`, item.name, changes);
}

/**
 * The fork's shortDescription change is usually a flattened copy of the description. Where it holds
 * text the description lacks, each document is decided here; an undecided one fails the run.
 */
const SHORT_DESCRIPTIONS: Record<string, { carry: boolean; reason: string }> = {
  "Move Object": { carry: true, reason: "its first paragraph is the house damage rule (rulings.md, The Force: Move Object), missing from the description" },
  "Negate Energy": { carry: false, reason: "the description carries the house rule; the copy is the printed text it replaces" },
};

/** The paragraph to put ahead of the description, or "" when the shortDescription adds nothing. */
export function shortDescriptionCarry(doc: SourceDoc, report: Report, pack: string): string {
  const raw = doc.system["changes"];
  const changes = (Array.isArray(raw) ? raw : Object.values((raw ?? {}) as object)) as { key: string; value: unknown }[];
  const short = changes.find((c) => c.key === "shortDescription");
  if (!short) return "";
  const extra = textNotIn(String(short.value), String(doc.system["description"] ?? ""));
  if (!extra.length) return "";
  const decision = SHORT_DESCRIPTIONS[doc.name];
  if (!decision) {
    report.problem(pack, doc, `shortDescription holds text the description lacks: "${(extra[0] ?? "").slice(0, 100)}"`);
    return "";
  }
  report.note("shortDescription decisions", `${doc.name}: ${decision.reason}`);
  if (!decision.carry) return "";
  const paragraph = /^\s*(<p>[\s\S]*?<\/p>)/.exec(String(short.value))?.[1];
  if (!paragraph) {
    report.problem(pack, doc, "shortDescription to carry has no leading paragraph");
    return "";
  }
  return cleanDescription(paragraph).html;
}

/** Fan content the rulings leave out (rulings.md, Content): tagged Homebrew Content or credited to a fan creator. */
export const isFanContent = (doc: SourceDoc): boolean => {
  const tags = [
    ...((doc.system["categories"] ?? []) as { value?: string }[]).map((c) => c.value ?? ""),
    ...((doc.system["possibleProviders"] ?? []) as unknown[]).map(String),
  ];
  return tags.some((t) => t === "Homebrew Content" || / Creations$/.test(t));
};
