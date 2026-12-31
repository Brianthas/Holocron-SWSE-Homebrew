/**
 * A sheet that saves on every change redraws while the next box is being typed in. Foundry gives the new
 * box the focus and nothing else: what was typed is gone, and the next digit lands beside the old number.
 * These two put the text and the selection back.
 */

const TEXT_BOX = 'input:not([type="checkbox"], [type="radio"], [type="color"]):focus';

interface Typing { value: string; typed: boolean; range: [number, number] | null }
type State = Record<string, unknown> & { typing?: Typing };

/** What is being typed in this part, taken before the redraw replaces it (`_preSyncPartState`). What a change already reported is being saved, and is not typing. */
export function holdTyping(priorElement: HTMLElement, state: object): void {
  const box = priorElement.querySelector<HTMLInputElement>(TEXT_BOX);
  if (!box) return;
  const { value, defaultValue, selectionStart, selectionEnd } = box;
  (state as State).typing = { value, typed: value !== defaultValue && value !== box.dataset["reported"], range: selectionStart === null || selectionEnd === null ? null : [selectionStart, selectionEnd] };
}

/**
 * Gives it back to the new box, once Foundry has focused it (`_syncPartState`). A number box does not say
 * what was selected in it: with nothing typed yet all of it is, as it is when tabbed into.
 */
export function giveTyping(newElement: HTMLElement, state: object): void {
  const { typing } = state as State;
  const box = typing ? newElement.querySelector<HTMLInputElement>(TEXT_BOX) : null;
  if (!box || !typing) return;
  if (typing.typed) {
    box.value = typing.value;
    box.dataset["restored"] = "true";
  }
  if (typing.range && (typing.typed || box.value === typing.value)) box.setSelectionRange(...typing.range);
  else if (!typing.typed) box.select();
}

/** The browser reports no change for text a script put in a box, so a box that got its text back reports it when it is left. */
export function reportTyping(element: HTMLElement): void {
  element.addEventListener("change", ({ target }) => {
    const box = target as HTMLInputElement;
    delete box.dataset["restored"];
    if (box.value !== undefined) box.dataset["reported"] = box.value;
  }, { capture: true });
  element.addEventListener("focusout", ({ target }) => {
    const box = target as HTMLInputElement;
    if (box.dataset["restored"] && box.isConnected && box.value !== box.defaultValue) box.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
