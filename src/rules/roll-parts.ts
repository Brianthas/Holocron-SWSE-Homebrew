/**
 * A finished roll as the list its card opens: every set of dice with its faces and every number, each with what it
 * is from, read off the roll's own terms and their labels. Pure: `RollTermLike` is what it reads of a Foundry term.
 */

export interface RollTermLike {
  operator?: string;
  faces?: number;
  number?: number | null;
  modifiers?: readonly string[];
  results?: readonly { result: number; active?: boolean; count?: number }[];
  /** A parenthetical's own roll. On a die, Foundry's method of that name. */
  roll?: unknown;
  flavor?: string;
  total?: number | string | null | undefined;
}

export interface RollPart {
  label: string;
  value: number;
  dice?: { faces: number; rolled: { n: number; dropped: boolean }[] };
}

/** `times`: a critical's multiplier, `before` the damage without it. */
export interface RollParts { parts: RollPart[]; times?: { n: number; label: string; before: number } }

const inner = (t: RollTermLike | undefined) => (t?.roll as { terms?: readonly RollTermLike[] } | undefined)?.terms;

function partsOf(terms: readonly RollTermLike[], from = ""): RollPart[] {
  let sign = 1;
  return terms.flatMap((t): RollPart[] => {
    if (t.operator) {
      sign = t.operator === "-" ? -1 : 1;
      return [];
    }
    const s = sign, label = t.flavor || from, value = s * (Number(t.total) || 0);
    const terms = inner(t);
    if (terms) return partsOf(terms, label).map((p) => ({ ...p, value: s * p.value }));
    if (!t.faces) return value ? [{ label: label || "Modifier", value }] : [];
    const name = `${t.number ?? t.results?.length ?? 1}d${t.faces}`, kept = t.modifiers?.some((m) => m.startsWith("kh")) ? ", the higher" : t.modifiers?.some((m) => m.startsWith("kl")) ? ", the lower" : "";
    // Exceptional Skill (rules/skills.ts): the die shows what was rolled, and its value is what it counts as.
    const counted = t.results?.find((r) => r.active !== false && r.count !== undefined && r.count !== r.result)?.count;
    return [{
      label: `${label ? `${label} ${name}` : `${name}${kept}`}${counted === undefined ? "" : `, counts as ${counted}`}`, value,
      dice: { faces: t.faces, rolled: (t.results ?? []).map((r) => ({ n: r.result, dropped: r.active === false })) },
    }];
  });
}

/** The parts of a roll. Critical damage is "(dice and bonuses) * multiplier" (dice/attack.ts, postDamage). */
export function rollParts(terms: readonly RollTermLike[]): RollParts {
  const [whole, times, n] = terms, all = inner(whole);
  if (terms.length !== 3 || !all || times?.operator !== "*" || !n) return { parts: partsOf(terms) };
  const parts = partsOf(all);
  return { parts, times: { n: Number(n.total), label: n.flavor || "Critical", before: parts.reduce((sum, p) => sum + p.value, 0) } };
}
