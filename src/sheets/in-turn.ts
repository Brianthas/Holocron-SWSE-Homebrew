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

const busy = new WeakSet<object>();

/**
 * Runs `use` unless one for the same document is still under way: a double click on something that is
 * spent once would otherwise roll twice from the same stored values.
 */
export async function unlessBusy<T>(doc: object, use: () => Promise<T>): Promise<T | null> {
  if (busy.has(doc)) return null;
  busy.add(doc);
  try {
    return await use();
  } finally {
    busy.delete(doc);
  }
}
