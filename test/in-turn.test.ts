import { expect, it } from "vitest";
import { inTurn } from "../src/sheets/in-turn.ts";

/** A document whose update lands later, as one saved on a server does. */
const slow = (value: number) => {
  const doc = { value, step: (by: number) => inTurn(doc, async () => {
    const next = doc.value + by;
    await new Promise((resolve) => setTimeout(resolve, 5));
    doc.value = next;
  }) };
  return doc;
};

it("two changes at once both count", async () => {
  const doc = slow(3);
  await Promise.all([doc.step(-1), doc.step(-1)]);
  expect(doc.value).toBe(1);
});

it("a change that fails is reported to its caller, and the next still runs", async () => {
  const doc = slow(3);
  const failed = inTurn(doc, () => Promise.reject(new Error("refused")));
  const next = doc.step(1);
  await expect(failed).rejects.toThrow("refused");
  await next;
  expect(doc.value).toBe(4);
});

it("one document does not wait for another", async () => {
  const [a, b] = [{}, slow(0)];
  let release = () => {};
  const held = inTurn(a, () => new Promise<void>((resolve) => { release = resolve; }));
  await b.step(1);
  expect(b.value).toBe(1);
  release();
  await held;
});
