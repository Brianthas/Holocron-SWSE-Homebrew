import { accentOf, applyAccent } from "../appearance.ts";
import { rollParts, type RollPart, type RollParts, type RollTermLike } from "../rules/roll-parts.ts";
import type { AttackFlag, DamageFlag } from "./attack.ts";
import type { CheckFlag } from "./check.ts";

/**
 * The look of a chat card: its head, the result of its roll, and the list of what the roll was made of. Drawn
 * each time core renders the message, from the stored title, tags and roll, so older cards take it too. What the
 * result means (a hit, a DC reached) comes from cards.ts.
 */

const escape = (s: string) => foundry.utils.escapeHTML(s);

/** What a roll came to, at the right of its row. `tone` colours the row and the word; `gm` is for the GM alone. */
export interface Verdict { tone?: Tone; word?: string; sub?: string; why?: string; gm?: string }
export type Tone = "hit" | "miss" | "crit" | "negated" | "accent" | "";

function verdictHtml({ tone = "", word = "", sub = "", why = "", gm = "" }: Verdict): string {
  return `<span class="out">${word ? `<span class="word result${tone ? ` ${tone}` : " plain"}">${escape(word)}</span>` : ""}${sub ? `<span class="sub">${escape(sub)}</span>` : ""}${why ? `<span class="why">${escape(why)}</span>` : ""}${gm && game.user.isGM ? `<span class="gm-only">${escape(gm)}</span>` : ""}</span>`;
}

const D20 = '<path class="face" d="M25 2 47 14.5V39.5L25 52 3 39.5V14.5Z"/><path class="edges" d="M25 13 41 38H9ZM25 2V13M47 14.5 25 13 3 14.5M41 38 47 39.5M9 38 3 39.5M41 38 47 14.5M9 38 3 14.5M41 38 25 52 9 38"/>';
const d20Html = (n: number) => `<svg class="d20" viewBox="0 0 50 54" role="img" aria-label="d20: ${n}">${D20}<text x="25" y="35">${n}</text></svg>`;

const faceHtml = (n: number, faces: number, dropped = false) => `<i class="${dropped ? "off" : n === faces ? "max" : n === 1 ? "min" : ""}">${n}</i>`;
const signed = (n: number) => (n < 0 ? `-${-n}` : `+${n}`);

/** The cards whose list of rolls and bonuses, or whose DC, this client has open: a card is drawn again on every change. */
const opened = new Set<string>();

/** The row that opens on a click, and the list under it: every die and every bonus with its source, then the total. */
function listHtml({ parts, times }: RollParts, total: number, key: string): string {
  const row = (label: string, value: string | number, dice = "", cls = "") => `<div${cls ? ` class="${cls}"` : ""}><span>${escape(label)}${dice}</span><b>${value}</b></div>`;
  const diceOf = ({ dice }: RollPart) => (dice ? `<span class="rolled">${dice.rolled.map((d) => faceHtml(d.n, dice.faces, d.dropped)).join("")}</span>` : "");
  const open = opened.has(key);
  return `<button type="button" class="more" data-open="${escape(key)}" aria-expanded="${open}">Rolls and bonuses</button><div class="sum"${open ? "" : " hidden"}>${
    parts.map((p, i) => row(p.label, i ? signed(p.value) : p.value, diceOf(p))).join("")}${
    times ? row("Before the critical", times.before, "", "sub") + row(times.label, `x${times.n}`) : ""}${row("Total", total, "", "all")}</div>`;
}

/** What a card's list calls a d20 a Force Point doubled; another reason to roll two keeps the roll's own words. */
function namePoint(parts: RollPart[], message: ChatMessage.Implementation): RollPart[] {
  const check = message.getFlag("holocron", "check") as CheckFlag | undefined, attack = message.getFlag("holocron", "attack") as AttackFlag | undefined;
  if (!check?.advantage && !attack?.twice) return parts;
  return parts.map((p) => (p.label === "2d20, the higher" ? { ...p, label: "2d20, Force Point: the higher" } : p));
}

/**
 * The result of a card's roll and its list. A d20 shows its die, the total and the verdict; damage and healing show
 * the total, their dice and what is left of a critical: the damage before it and the multiplier.
 */
export function resultHtml(message: ChatMessage.Implementation, verdict: Verdict): string {
  const roll = message.rolls[0];
  if (!roll) return "";
  const read = rollParts(roll.terms as unknown as RollTermLike[]), all = { ...read, parts: namePoint(read.parts, message) };
  const total = roll.total ?? 0, key = `${message.id}:sum`;
  const attack = message.getFlag("holocron", "attack"), check = message.getFlag("holocron", "check") as CheckFlag | undefined;
  const d20 = all.parts.find((p) => p.dice?.faces === 20), open = `data-open="${escape(key)}" aria-expanded="${opened.has(key)}"`;
  if (!attack && !check && !message.getFlag("holocron", "dying")) {
    const damage = message.getFlag("holocron", "damage") as DamageFlag | undefined, { times } = all;
    const type = damage ? damage.type : message.getFlag("holocron", "hitDie") ? "Hit points" : "Healing";
    const faces = all.parts.flatMap((p) => (p.dice ? p.dice.rolled.map((d) => faceHtml(d.n, p.dice!.faces, d.dropped)) : [])).join("");
    return `<button type="button" class="res dmg${times ? " is-crit" : ""}${type ? ` type-${escape(type.toLowerCase().replace(" ", "-"))}` : ""}" ${open}><span class="total">${total}</span><span><span class="faces">${faces}</span><span class="typ">${escape(type)}</span></span>${
      times ? `<span class="x2"><b>${times.before}</b> x${times.n}<span>Critical</span></span>` : "<span></span>"}</button>${listHtml(all, total, key)}`;
  }
  const n = d20 ? d20.dice!.rolled.find((d) => !d.dropped)?.n ?? 0 : 0, tone = verdict.tone ?? "";
  return `<button type="button" class="res${tone ? ` is-${tone}` : ""}${n === 1 ? " is-fumble" : ""}${n ? "" : " no-die"}" ${open}>${n ? d20Html(n) : ""}<span class="total">${total}</span>${verdictHtml(verdict.word || verdict.sub || !all.parts.some((p) => p.label === "Trained") ? verdict : { sub: "Trained" })}</button>${listHtml(all, total, key)}`;
}

/** A Force power's DCs, the one reached in full and the others one line until they are clicked. `table` is the stored card's. */
export function ladderHtml(table: Element, id: string): string {
  const rungs = [...table.querySelectorAll("tr")].map((tr, i) => {
    const [dc, text] = [...tr.querySelectorAll("td")].map((td) => td.textContent ?? ""), key = `${id}:dc${i}`;
    const top = tr.classList.contains("reached"), met = top || tr.classList.contains("cleared");
    return `<button type="button" class="band${met ? " met" : ""}${top ? " top" : ""}" data-open="${escape(key)}" aria-expanded="${top || opened.has(key)}"${top ? " disabled" : ""}><i></i><b>${escape(dc ?? "")}</b><span>${escape(text ?? "")}</span></button>`;
  });
  return `<div class="ladder">${rungs.join("")}</div>`;
}

/** Opens and closes a card's list and its DCs. True when the click was for one. */
export function toggleOpen(card: HTMLElement, target: HTMLElement): boolean {
  const button = target.closest<HTMLElement>("[data-open]"), key = button?.dataset["open"];
  if (!button || !key) return false;
  const open = !opened.has(key);
  if (open) opened.add(key);
  else opened.delete(key);
  for (const b of card.querySelectorAll<HTMLElement>("[data-open]")) if (b.dataset["open"] === key) b.setAttribute("aria-expanded", String(open));
  if (button.matches(".res, .more")) card.querySelector<HTMLElement>(".sum")?.toggleAttribute("hidden", !open);
  return true;
}

/** Tags the list of rolls and bonuses says already. */
const IN_THE_LIST = ["Force Point", "2d20, keep the higher", "Flanking"];

function speakerPicture(message: ChatMessage.Implementation): string {
  const actor = message.speakerActor;
  if (!actor) return "";
  const token = message.speaker.scene && message.speaker.token ? game.scenes?.get(message.speaker.scene)?.tokens.get(message.speaker.token) : null;
  return token?.texture.src ?? actor.prototypeToken?.texture.src ?? actor.img ?? "";
}

const picture = (cls: string, src: string): HTMLImageElement => Object.assign(document.createElement("img"), { className: cls, src, alt: "" });

/**
 * The head: the speaker's token in their accent, their name, the card's title and tags, and the picture of the weapon
 * or power the card is for, else the speaker's own. A message with no title of its own (a rest, Second Wind) is
 * titled by its flavor.
 */
export function drawHead(message: ChatMessage.Implementation, html: HTMLElement): void {
  const header = html.querySelector<HTMLElement>(".message-header");
  if (!header) return;
  const accent = accentOf(message.speakerActor as Actor.Implementation | null);
  html.style.setProperty("--speaker", accent);
  // Core's colour of the user who rolled.
  html.style.removeProperty("border-color");
  applyAccent(html, accent);
  let title = html.querySelector<HTMLElement>(".card-title");
  if (!title) {
    title = document.createElement("div");
    title.className = "card-title";
    title.append(Object.assign(document.createElement("h4"), { textContent: header.querySelector(".flavor-text")?.textContent?.trim() ?? "" }));
  }
  for (const tag of title.querySelectorAll(".tag")) tag.classList.toggle("quiet", IN_THE_LIST.includes(tag.textContent?.trim() ?? ""));
  const token = speakerPicture(message), art = message.getFlag("holocron", "art");
  header.append(title);
  // Foundry's own icons are white shapes on nothing, which says less than the speaker's face.
  const drawn = art && !art.startsWith("icons/svg/") ? art : "";
  if (token) header.prepend(picture("hc-token", token));
  if (drawn || token) header.prepend(picture(drawn ? "hc-art" : "hc-art face", drawn || token));
}
