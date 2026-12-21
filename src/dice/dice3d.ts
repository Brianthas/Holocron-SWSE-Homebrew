/**
 * Dice So Nice, when it is active. A new card needs nothing from here: the module hides the message
 * until its dice land. It throws dice for a card's update only when a roll is added, and a reroll
 * replaces the roll, so rerolls are thrown here and the card changes once they land.
 */
interface Dice3D {
  animateRoll?(roll: Roll, message: ChatMessage.Implementation): Promise<boolean>;
  waitFor3DAnimationByMessageID?(id: string): Promise<boolean>;
}

const dice3d = () => (game as unknown as { dice3d?: Dice3D }).dice3d;

/** The longest wait for dice. A hidden tab holds its dice until it is shown again; the card goes on without them. */
const LONGEST = 10_000;

const bounded = async (dice: Promise<unknown> | undefined): Promise<void> => {
  if (!dice) return;
  await Promise.race([dice.catch((error: unknown) => console.warn("holocron | 3D dice failed", error)), new Promise((resolve) => setTimeout(resolve, LONGEST))]);
};

/** Resolves once this client's dice for a new message have landed; at once without the module. */
export const landed = (message: ChatMessage.Implementation): Promise<void> => bounded(dice3d()?.waitFor3DAnimationByMessageID?.(message.id ?? ""));

/** Throws a card's new roll on every client that may see the card, after any dice it is still showing. */
export async function throwDice(roll: Roll, message: ChatMessage.Implementation): Promise<void> {
  if (!dice3d()) return;
  await landed(message);
  await bounded(dice3d()?.animateRoll?.(roll, message));
}
