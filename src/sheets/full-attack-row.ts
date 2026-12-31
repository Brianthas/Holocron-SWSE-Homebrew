import type { CharacterModel } from "../data/actor/character.ts";
import { fullAttackEffect } from "../effects/full-attack.ts";
import { bothEnds, NONE, secondWeapons } from "../rules/full-attack.ts";
import { breakdownHtml } from "./breakdown.ts";

/** The full attack row on Play: its weapon pickers, the attacks and penalty they give, and whether one is under way. */
export function fullAttackContext(actor: Actor.Implementation) {
  const { usable, first, second, extraAllowed, extra, attacks, penalty } = (actor.system as CharacterModel).fullAttackPlan;
  const option = (value: string, label: string, selected: boolean) => ({ value, label, selected });
  return {
    on: Boolean(fullAttackEffect(actor)), possible: attacks > 1,
    text: attacks > 1 ? `${attacks} attacks${penalty.total ? ` at ${penalty.total}` : ", no penalty"}` : "One attack: it needs a second weapon in hands or Double Attack",
    tooltip: attacks > 1 ? breakdownHtml("Every attack until your next turn", penalty) : "",
    first: usable.map((w) => option(w.id, w.name, w === first)),
    second: first && bothEnds(first) ? null : [...(first ? secondWeapons(usable, first) : []).map((w) => option(w.id, w.name, w === second)), option(NONE, "None", !second)],
    extra: extraAllowed ? ["None", "Double Attack", "Double and Triple Attack"].slice(0, extraAllowed + 1).map((label, n) => option(String(n), label, n === extra)) : null,
  };
}
