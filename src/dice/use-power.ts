import { useKinetic } from "../kinetic/power.ts";
import { openSabers } from "../kinetic/sabers-window.ts";
import { sabersOf } from "../kinetic/sabers.ts";
import { KINETIC_COMBAT } from "../rules/kinetic-combat.ts";
import { inTurn, unlessBusy } from "../sheets/in-turn.ts";
import { checkDialog } from "./check.ts";
import { rollPower } from "./force.ts";
import { sabersMissing } from "./strike.ts";

interface Power { ready: number; descriptors: string[] }
const dataOf = (power: Item.Implementation) => power.system as unknown as Power;

/** Kinetic Combat with its sabers up: its button opens their window, which takes no copy. */
export const sabersUp = (actor: Actor.Implementation, power: Item.Implementation): boolean => power.name === KINETIC_COMBAT && sabersOf(actor).length > 0;

/** A sheet's button for a Force power: rolls its check, through the check dialog when `ask`, and uses a ready copy once it is rolled. */
export async function usePower(actor: Actor.Implementation, power: Item.Implementation, ask: boolean): Promise<void> {
  if (sabersUp(actor, power)) return void openSabers(actor);
  await unlessBusy(power, async () => {
    if (dataOf(power).ready < 1) return void ui.notifications?.warn(`${power.name} is used. Click its empty dot on the Force tab to ready it.`);
    const missing = dataOf(power).descriptors.includes("lightsaberForm") ? sabersMissing(actor, power.name) : null;
    if (missing) return void ui.notifications?.warn(missing);
    if (!(await rolled(actor, power, ask))) return;
    await inTurn(power, () => power.update({ "system.ready": Math.max(0, dataOf(power).ready - 1) } as never));
  });
}

async function rolled(actor: Actor.Implementation, power: Item.Implementation, ask: boolean): Promise<boolean> {
  if (power.name === KINETIC_COMBAT) return useKinetic(actor, power);
  const choice = ask ? await checkDialog(actor, "useTheForce") : { advantage: false, other: 0 };
  return choice !== null && await rollPower(actor, power, choice) !== null;
}
