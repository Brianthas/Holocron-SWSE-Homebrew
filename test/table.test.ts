import { describe, expect, it } from "vitest";
import { enteredDice, tableDice } from "../src/dice/table.ts";

describe("dice entered at the table", () => {
  it("the entered total replaces the leading dice and keeps the rest of the formula", () => {
    expect(enteredDice("3d8 + 2", 14)).toBe("14[3d8 rolled at the table] + 2");
    expect(enteredDice("1d10", 7)).toBe("7[1d10 rolled at the table]");
  });
  it("one total stands for every dice term: Twin Strike's 3d6 and Battle Strike's 2d6 are entered with the 3d8", () => {
    expect(enteredDice("3d8 + 3d6 + 2", 20)).toBe("20[3d8 + 3d6 rolled at the table] + 2");
    expect(enteredDice("3d8 + 3d6 + 2d6 - 1", 25)).toBe("25[3d8 + 3d6 + 2d6 rolled at the table] - 1");
    expect(tableDice("4d8 + 2d6 + 3")).toEqual(["4d8", "2d6"]);
  });
  it("a formula that does not start with dice is left alone", () => {
    expect(enteredDice("2 + 3d6", 9)).toBe("2 + 3d6");
  });
});
