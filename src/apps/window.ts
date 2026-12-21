/**
 * Where a dialog the user asked for opens: the detached window they are working in, or the main one
 * (an empty object). Core opens every dialog in the main window unless it is given a window id, which
 * may be on another monitor than the detached sheet whose button was pressed. Pass it as a dialog's
 * `renderOptions`.
 */
export function dialogWindow(): { window?: { windowId: string } } {
  for (const app of foundry.applications.instances.values()) {
    const windowId = (app.window as { windowId?: string }).windowId;
    if (windowId && app.element?.ownerDocument.hasFocus()) return { window: { windowId } };
  }
  return {};
}
