import { accentOf, applyAccent } from "../appearance.ts";
import { dialogWindow } from "../apps/window.ts";
import { SKILLS, SKILL_KEYS, type SkillKey } from "../config/skills.ts";
import type { CharacterModel } from "../data/actor/character.ts";
import { signed } from "./breakdown.ts";

const escape = (s: string) => foundry.utils.escapeHTML(s);

/**
 * Asks which skills the character is trained in, and saves them together. A skill trained by something
 * else (an effect, a Small species' Stealth) is ticked, costs nothing and cannot be taken off here. More
 * than the character has shows in red and can still be saved, as on Play.
 */
export async function pickTrainedSkills(actor: Actor.Implementation): Promise<void> {
  const s = actor.system as CharacterModel;
  const { total, applied } = s.trainedSkillsAllowed;
  const row = (key: SkillKey) => {
    const free = s.trainedBy(key), marked = s.skills[key].trained, { label, ability } = SKILLS[key];
    return `<label class="pick"><input type="checkbox" name="skill" value="${key}" ${marked || free.length ? "checked" : ""} ${!marked && free.length ? "disabled" : ""}>
      <span>${escape(label)}${free.length ? ` <span class="hint">Free: ${escape(free.join(", "))}</span>` : ""}</span><span class="num">${ability.toUpperCase()} ${signed(s.scores[ability].mod)}</span></label>`;
  };
  const picked = await foundry.applications.api.DialogV2.wait({
    renderOptions: dialogWindow(),
    classes: ["holocron", "hc-skills"],
    window: { title: `Trained skills: ${actor.name}` },
    position: { width: 540 },
    content: `<div class="picked"><b><span class="n"></span> / ${total}</b><span class="hint">${escape(applied.map((t) => `${t.label} ${signed(t.value)}`).join(", "))}</span></div><div class="picks">${SKILL_KEYS.map(row).join("")}</div>`,
    buttons: [
      { action: "ok", label: "Save", default: true, callback: (_e: Event, button: HTMLButtonElement) => [...(button.form as HTMLFormElement).querySelectorAll<HTMLInputElement>('input[name="skill"]:checked:enabled')].map((i) => i.value) },
      { action: "cancel", label: "Cancel" },
    ],
    rejectClose: false,
    render: (_event: Event, dialog: { element: HTMLElement }) => {
      const root = dialog.element;
      applyAccent(root, accentOf(actor));
      const count = () => {
        const n = root.querySelectorAll('input[name="skill"]:checked:enabled').length;
        root.querySelector(".picked .n")!.textContent = String(n);
        root.querySelector(".picked")!.classList.toggle("over", n > total);
      };
      count();
      root.addEventListener("change", count);
    },
  } as never) as unknown;
  if (!Array.isArray(picked)) return;
  const changed = SKILL_KEYS.filter((k) => s.skills[k].trained !== picked.includes(k));
  if (changed.length) await actor.update(Object.fromEntries(changed.map((k) => [`system.skills.${k}.trained`, picked.includes(k)])));
}
