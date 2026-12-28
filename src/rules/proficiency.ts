import type { SkillKey } from "../config/skills.ts";
import { untyped, type Modifier } from "./modifiers.ts";

/** What the character owns, as far as proficiency reads it. */
interface Owned { type: string; name: string | null; system: unknown }

/**
 * The weapon groups a character is proficient with: those of every class taken (rulings.md, Classes)
 * and those its Weapon Proficiency feats were taken for.
 */
export function weaponGroups(classes: readonly { weaponProficiencies?: readonly string[] }[], items: Iterable<Owned>): Set<string> {
  const groups = new Set(classes.flatMap((c) => c.weaponProficiencies ?? []));
  for (const item of items) {
    const { choice, choiceList } = item.system as { choice?: string; choiceList?: string };
    if (item.type === "feat" && choiceList === "weaponProficiency" && choice) groups.add(choice);
  }
  return groups;
}

/**
 * An attack with a weapon outside those groups: "If you wield a weapon with which you are not
 * proficient, you take a -5 penalty to your attack rolls" (core rulebook p89). Every character is
 * proficient with unarmed attacks and its own natural weapons (Core errata, p. 120). A weapon with no group takes no penalty: a
 * bolt sent back by Redirect Shot, or a hand-made weapon whose group is not set. `reduced`: the
 * Rakata's Ancient Knowledge trait makes it -2.
 */
export const isProficient = (weapon: { group: string; unarmed?: boolean; natural?: string }, groups: ReadonlySet<string>): boolean =>
  weapon.unarmed === true || Boolean(weapon.natural) || weapon.group === "" || groups.has(weapon.group);
export const notProficient = (reduced: boolean): Modifier => untyped("Not proficient", reduced ? -2 : -5);

/** Armor Proficiency is one feat, which Soldiers start with. Without it, worn armor gives no benefit (rulings.md, Equipment). */
export const armorProficient = (items: Iterable<Owned>): boolean => [...items].some((i) => i.type === "feat" && i.name === "Armor Proficiency");

/**
 * The skills an armor check penalty lowers: "Acrobatics, Climb, Endurance, Initiative, Jump, Stealth,
 * and Swim" (core rulebook p82). Athletics is Climb, Jump and Swim here.
 */
export const CHECK_PENALTY_SKILLS: readonly SkillKey[] = ["acrobatics", "athletics", "endurance", "initiative", "stealth"];
