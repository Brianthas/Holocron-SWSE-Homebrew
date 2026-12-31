/** A sheet's tabs from the keyboard (templates/sheet/tabs.hbs): Enter or Space opens one, the arrow keys, Home and End move to another and open it. */

const tabsOf = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('nav.sheet-tabs [role="tab"]')];

export function keyTabs(element: HTMLElement): void {
  element.addEventListener("keydown", (event) => {
    const tab = (event.target as HTMLElement).closest<HTMLElement>('nav.sheet-tabs [role="tab"]');
    if (!tab) return;
    const tabs = tabsOf(element), at = tabs.indexOf(tab), { length } = tabs;
    const to = { Enter: at, " ": at, ArrowRight: (at + 1) % length, ArrowLeft: (at + length - 1) % length, Home: 0, End: length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    tabs[to]?.focus();
    tabs[to]?.click();
  });
}

/** Says which tab is open, after Foundry's changeTab, which only sets a class. */
export function markTabs(element: HTMLElement): void {
  for (const tab of tabsOf(element)) tab.setAttribute("aria-selected", String(tab.classList.contains("active")));
}
