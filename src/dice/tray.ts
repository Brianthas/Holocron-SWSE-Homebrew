/**
 * Dice Tray, when it is active: a Force Point button in place of its keep-highest one. It writes
 * 2d20 keep the higher into the chat box, adding the d20 when there is none, and takes it out again
 * when pressed a second time. It builds a formula only; the Force Point is not spent, since a typed
 * roll belongs to no character.
 */
interface TrayMap {
  textarea: { value: string };
  updateDiceFlags(count: number, formula: string): void;
  updateChatDice(dataset: { formula: string }, direction: "add" | "sub", html: HTMLElement): void;
  _extraButtonsLogic(html: HTMLElement): void;
  labels: Record<string, string>;
}

/**
 * The first d20 of a formula made a Force Point's 2d20kh, or a plain d20 again. Null when the formula
 * holds no d20. Other dice are left alone: a Force Point adds a die to an attack or a check only.
 */
export function toggleForcePoint(formula: string): { formula: string; count: number; on: boolean } | null {
  const found = /(\d*)d20(?!\d)(k[hl]\d*)?/.exec(formula);
  if (!found) return null;
  const on = !found[2]?.startsWith("kh");
  return { formula: formula.slice(0, found.index) + (on ? "2d20kh" : "1d20") + formula.slice(found.index + found[0].length), count: on ? 2 : 1, on };
}

/** Hooked to dice-calculator.keymaps: the module picks the map named after the system's id. */
export function registerTray(maps: Record<string, unknown>, Template: new () => TrayMap): void {
  maps["holocron"] = class extends Template {
    override get labels() {
      return { ...super.labels, advantage: "Force Point: 2d20, keep the higher (the point is not spent)", adv: "FP" };
    }

    override _extraButtonsLogic(html: HTMLElement): void {
      // Before the module's own listener, and instead of it.
      html.querySelector(".dice-tray__advantage")?.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!toggleForcePoint(this.textarea.value)) this.updateChatDice({ formula: "d20" }, "add", html);
        const next = toggleForcePoint(this.textarea.value);
        if (!next) return;
        this.textarea.value = next.formula;
        this.updateDiceFlags(next.count, "d20");
        html.querySelector(".dice-tray__advantage")?.classList.toggle("active", next.on);
        html.querySelector(".dice-tray__disadvantage")?.classList.remove("active");
      });
      super._extraButtonsLogic(html);
    }
  };
}
