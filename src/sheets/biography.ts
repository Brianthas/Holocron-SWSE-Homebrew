/** A click on a biography, or on an NPC's notes, opens its editor, as its pencil does. Selecting text, a link and the pencil itself keep their own clicks. */
export function openTextOnClick(element: HTMLElement): void {
  element.addEventListener("click", ({ target }) => {
    const at = target as HTMLElement, editor = at.closest<HTMLElement & { open: boolean }>("prose-mirror.inactive");
    if (!editor || at.closest("a, button") || at.ownerDocument.getSelection()?.toString()) return;
    editor.addEventListener("open", () => editor.querySelector<HTMLElement>(".ProseMirror")?.focus(), { once: true });
    editor.open = true;
  });
}
