import { describe, expect, it } from "vitest";
import { stateTables } from "../src/health-labels.ts";

describe("label tables for the health label module", () => {
  it("one table per status, Dead last, each with its one label at any share of hit points", () => {
    expect(stateTables().map((t) => [t.statusEffects, t.estimates, t.actorTypes])).toEqual([
      [["staggered"], [{ value: 100, label: "Staggered" }], []],
      [["unconscious"], [{ value: 100, label: "Unconscious" }], []],
      [["dying"], [{ value: 100, label: "Dying" }], []],
      [["dead"], [{ value: 100, label: "Dead" }], []],
    ]);
  });
});
