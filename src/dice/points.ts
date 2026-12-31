import type { CharacterModel } from "../data/actor/character.ts";
import { inTurn } from "../sheets/in-turn.ts";

/** Force Points and Destiny Points, as rolls and cards spend them. */

const statsOf = (actor: Actor.Implementation) => actor.system as CharacterModel;

/** The Force Points a character can spend: the day's, and those pooled from a Destiny Point (episode-vii, Destiny Points). */
export const forceLeft = (actor: Actor.Implementation): number => statsOf(actor).forcePoints.value + statsOf(actor).pooledForce.value;

/** Takes one point from the first of these pools that has any. False with none left. */
async function spend(actor: Actor.Implementation, pools: readonly ("forcePoints" | "pooledForce" | "destiny")[]): Promise<boolean> {
  let spent = false;
  await inTurn(actor, async () => {
    const pool = pools.find((p) => statsOf(actor)[p].value > 0);
    if (!pool) return;
    await actor.update({ system: { [pool]: { value: statsOf(actor)[pool].value - 1 } } } as never);
    spent = true;
  });
  return spent;
}

/** Spends a Force Point: one of the day's first, since a rest brings those back, then a pooled one. */
export const spendForce = (actor: Actor.Implementation): Promise<boolean> => spend(actor, ["forcePoints", "pooledForce"]);

/** Spends a Force or Destiny Point for a card's option, or says there is none and gives false. */
export async function payPoint(actor: Actor.Implementation, point: "force" | "destiny" = "force"): Promise<boolean> {
  if (await (point === "force" ? spendForce(actor) : spend(actor, ["destiny"]))) return true;
  ui.notifications?.warn(`${actor.name} has no ${point === "force" ? "Force" : "Destiny"} Points left.`);
  return false;
}
