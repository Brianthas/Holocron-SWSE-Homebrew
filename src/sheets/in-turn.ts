const last = new WeakMap<object, Promise<void>>();

/**
 * Runs the changes to one document one after another. A change worked out from what is stored (a
 * number stepped, a list with one entry changed) has to be read and saved before the next is read:
 * two quick clicks would otherwise start from the same value and the second would undo the first.
 * `change` reads what it needs itself, and never calls this for the same document.
 */
export function inTurn(doc: object, change: () => Promise<unknown>): Promise<void> {
  const run = (last.get(doc) ?? Promise.resolve()).then(change).then(() => undefined);
  last.set(doc, run.catch(() => undefined));
  return run;
}
