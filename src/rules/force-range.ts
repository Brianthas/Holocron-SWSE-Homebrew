import { TECHNIQUE_RANGE } from "../config/force-range.ts";

/**
 * A power's target line, read for the shape the range secrets care about:
 * - cone: "a 6 square cone" (Force Slam);
 * - line: "a line 1 square wide and 30 squares long" (a cone after Shaped Power);
 * - radius: an "All ..." line with a distance and no area, which centres on the user (Hatred, Inspire,
 *   Thought Bomb, Force Light, Force Scream);
 * - range: any other line with "within N squares" (One target..., an area within 12 squares).
 * Null for a line with no distance in squares (Self, within reach, adjacent, line of sight).
 */
export type Shape = { kind: "range" | "radius" | "cone" | "line"; n: number } | null;

export function shapeOf(line: string): Shape {
  const cone = /(\d+) square cone/i.exec(line);
  if (cone) return { kind: "cone", n: Number(cone[1]) };
  const wide = /line 1 square wide and (\d+) squares long/i.exec(line);
  if (wide) return { kind: "line", n: Number(wide[1]) };
  if (/of your choice/i.test(line)) return null;
  const within = /within (\d+) squares/i.exec(line);
  if (!within) return null;
  return { kind: /^All\b/i.test(line) && !/\barea\b/i.test(line) ? "radius" : "range", n: Number(within[1]) };
}

/** The target line with the caster's range techniques applied, and the techniques that changed it. */
export function applyTechniques(line: string, power: string, techniques: readonly string[]): { line: string; used: string[] } {
  const used: string[] = [];
  for (const [name, t] of Object.entries(TECHNIQUE_RANGE)) {
    if (t.power !== power || !techniques.includes(name) || !line.includes(t.find)) continue;
    line = line.replace(t.find, t.replace);
    used.push(name);
  }
  return { line, used };
}

export type SecretPoint = "force" | "destiny";

/** A sentence appended to the line ends the one before it. */
const append = (line: string, sentence: string) => `${line.trim().replace(/\.?$/, ".")} ${sentence}`;

/**
 * Force secrets that change where a power reaches, each spent when the power is used (rulings.md,
 * The Force). `applies` reads the current line, so secrets stack in the order they are spent.
 */
export const RANGE_SECRETS: Record<string, {
  applies: (s: Shape) => boolean;
  /** What each point buys, for the button. */
  force: string; destiny: string;
  apply: (line: string, s: NonNullable<Shape>, point: SecretPoint) => string;
}> = {
  // "multiply the range by 10. Alternatively... a Destiny Point to increase the range to anywhere in
  // the same Star System. This Force Secret does not remove the line of sight requirements."
  "Distant Power": {
    applies: (s) => s?.kind === "range",
    force: "range ×10", destiny: "anywhere in the star system",
    apply: (line, s, point) => line.replace(/within \d+ squares/i, point === "force" ? `within ${s.n * 10} squares` : "anywhere in the same star system"),
  },
  // "double the distance that the effect extends from your square... a Destiny Point to multiply the
  // distance the effect extends by 5"
  "Enlarged Power": {
    applies: (s) => s?.kind === "radius" || s?.kind === "cone" || s?.kind === "line",
    force: "area ×2", destiny: "area ×5",
    apply: (line, s, point) => {
      const n = s.n * (point === "force" ? 2 : 5);
      if (s.kind === "cone") return line.replace(/\d+ square cone/i, `${n} square cone`);
      if (s.kind === "line") return line.replace(/(1 square wide and )\d+( squares long)/i, `$1${n}$2`);
      return line.replace(/within \d+ squares/i, `within ${n} squares`);
    },
  },
  // "originate from a square within 6 squares of you... a Destiny Point to have the Force Power
  // originate from any square within your line of sight"
  "Remote Power": {
    applies: (s) => s?.kind === "radius" || s?.kind === "cone" || s?.kind === "line",
    force: "from a square within 6", destiny: "from any square in sight",
    apply: (line, _s, point) => append(line, point === "force" ? "Originates from a square within 6 squares of you." : "Originates from any square within your line of sight."),
  },
  // "instead affect a 1 square wide and (5 x Cone's length) squares long... a Destiny Point to
  // instead affect one or more targets of your choice within a number of squares of you equal to the
  // Cone's length"
  "Shaped Power": {
    applies: (s) => s?.kind === "cone",
    force: "cone to a line", destiny: "targets of your choice",
    apply: (line, s, point) => point === "force"
      ? line.replace(/(?:within )?an? \d+ square cone/i, `in a line 1 square wide and ${s.n * 5} squares long`)
      : `One or more targets of your choice within ${s.n} squares of you.`,
  },
};

/** The line after spending a secret, or null when the secret does not apply to it. */
export function applySecret(line: string, secret: string, point: SecretPoint): string | null {
  const spec = RANGE_SECRETS[secret];
  const shape = shapeOf(line);
  if (!spec || !shape || !spec.applies(shape)) return null;
  return spec.apply(line, shape, point);
}
