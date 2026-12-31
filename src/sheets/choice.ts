import { dialogWindow } from "../apps/window.ts";
import { CHOICE_LISTS, CHOICE_LIST_KEYS, type ChoiceListKey } from "../config/choices.ts";
import { SKILLS, SKILL_KEYS, type SkillKey } from "../config/skills.ts";
import { WEAPON_GROUPS, type WeaponGroupKey } from "../config/weapons.ts";
import type { CharacterModel } from "../data/actor/character.ts";
import { choiceOptions, type ChoiceOption, type ChoiceState } from "../rules/choices.ts";

/**
 * Choice feats and talents (config/choices.ts): the list an item offers, the choice state read off a
 * character, the dialog that asks, and the label a stored choice shows as ("Weapon Focus (Rifles)").
 */
const escape = (s: string) => foundry.utils.escapeHTML(s);

export function choiceListOf(item: { type: string; system: unknown }): ChoiceListKey | null {
  if (item.type !== "feat" && item.type !== "talent") return null;
  const list = (item.system as { choiceList?: string }).choiceList ?? "";
  return (CHOICE_LIST_KEYS as readonly string[]).includes(list) ? (list as ChoiceListKey) : null;
}

/** A stored choice as a player reads it: a weapon group's or skill's name, or the value itself (a form). */
export function choiceLabel(value: string): string {
  return WEAPON_GROUPS[value as WeaponGroupKey] ?? SKILLS[value as SkillKey]?.label ?? value;
}

/** An item's name with its choice, as the fork shows it ("Weapon Focus (Rifles)"). */
export function nameWithChoice(item: { name: string | null; system: unknown }): string {
  const choice = (item.system as { choice?: string }).choice ?? "";
  return choice ? `${item.name} (${choiceLabel(choice)})` : item.name ?? "";
}

async function choiceState(actor: Actor.Implementation): Promise<ChoiceState> {
  const s = actor.system as CharacterModel;
  const taken = new Map<string, string[]>();
  for (const item of actor.items) {
    const list = choiceListOf(item);
    const choice = (item.system as { choice?: string }).choice ?? "";
    if (list && choice) taken.set(list, [...(taken.get(list) ?? []), choice]);
  }
  // Skill Focus a species gives is taken: the feat again in that skill would add nothing.
  const focus = (s.grants["skill.focus"] ?? []).map((g) => g.value).filter((k) => s.isTrained(k as SkillKey));
  if (focus.length) taken.set("skillFocus", [...(taken.get("skillFocus") ?? []), ...focus]);
  const index = await game.packs?.get("holocron.talents")?.getIndex({ fields: ["system.tree"] } as never);
  const forms = [...(index ?? [])].filter((e) => (e as { system?: { tree?: string } }).system?.tree === "Lightsaber Forms").map((e) => e.name ?? "");
  return {
    proficient: s.weaponGroups,
    natural: actor.items.some((i) => i.type === "weapon" && Boolean((i.system as { natural?: string }).natural)),
    taken,
    trainedSkills: SKILL_KEYS.filter((k) => s.isTrained(k)).map((k) => ({ key: k, label: SKILLS[k].label })),
    level: s.level,
    forms,
    formsHeld: new Set(actor.items.filter((i) => i.type === "talent").map((i) => i.name ?? "")),
  };
}

/** The choices an item offers a character, and why there are none. A choice already taken for the same list is left out. */
export async function optionsFor(actor: Actor.Implementation, item: { type: string; system: unknown }): Promise<{ options: ChoiceOption[]; none: string }> {
  const list = choiceListOf(item);
  if (!list) return { options: [], none: "" };
  const from = CHOICE_LISTS[list].from;
  return { options: choiceOptions(list, await choiceState(actor)), none: typeof from === "string" ? NO_OPTIONS[from] : NO_OPTIONS.list };
}

/**
 * Asks which choice an item is taken for. Null when cancelled, or when the list offers nothing (the
 * fork said "You Must Be Proficient in a weapon group..." and added nothing; this says why too).
 */
export async function askChoice(actor: Actor.Implementation, item: { name: string | null; type: string; system: unknown }): Promise<ChoiceOption | null> {
  if (!choiceListOf(item)) return null;
  const { options, none } = await optionsFor(actor, item);
  if (!options.length) {
    const why = none === NO_OPTIONS.trainedSkills && actor.type === "npc" ? "no trained skill is left. Click the dot beside one on Play to train it" : none;
    ui.notifications?.warn(`${item.name}: ${actor.name} has nothing to choose: ${why}.`);
    return null;
  }
  return askOne(item.name ?? "", `${item.name} for`, options);
}

/** Asks for one of `options`. Null when cancelled. */
export async function askOne(title: string, label: string, options: ChoiceOption[]): Promise<ChoiceOption | null> {
  const content = `<div class="holocron-choice"><label>${escape(label)}
    <select name="choice">${options.map((o) => `<option value="${escape(o.value)}">${escape(o.label)}</option>`).join("")}</select></label></div>`;
  const value = await foundry.applications.api.DialogV2.wait({
    renderOptions: dialogWindow(),
    window: { title: `Choose: ${title}` },
    content,
    buttons: [
      { action: "ok", label: "Choose", default: true, callback: (_e: Event, button: HTMLButtonElement) => ((button.form as HTMLFormElement).elements.namedItem("choice") as HTMLSelectElement).value },
      { action: "cancel", label: "Cancel" },
    ],
    rejectClose: false,
  } as never) as unknown;
  return options.find((o) => o.value === value) ?? null;
}

const NO_OPTIONS = {
  proficient: "no weapon group it is proficient with that is not already chosen",
  melee: "no melee weapon group it is proficient with that is not already chosen",
  notProficient: "proficient with every weapon group",
  exotic: "the weapon table has no exotic weapons",
  trainedSkills: "no trained skill is left. Open the padlock on the character sheet and press Trained skills on Build",
  lightsaberForms: "every Lightsaber Form already",
  list: "nothing taken for the feat or talent this one builds on",
} as const;
