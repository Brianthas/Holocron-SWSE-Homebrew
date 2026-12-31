import { accentOf, applyAccent } from "../appearance.ts";
import type { CharacterModel, WeaponData } from "../data/actor/character.ts";
import { denialsUsed } from "../dice/against.ts";
import { damageRowsFor, userTargets, type AttackChoices, type AttackFlag } from "../dice/attack.ts";
import { keptInFullAttack, nextAttackBuffs, type BuffFlag } from "../dice/buffs.ts";
import { FLANKING, flankingSwitch, flankingUsed } from "../dice/flanking.ts";
import { opportunitySwitch } from "../dice/opportunity.ts";
import { forceLeft } from "../dice/points.ts";
import { inFullAttack } from "../effects/full-attack.ts";
import { areaChoice, areaRows, reachesArea, type AreaWeapon } from "../rules/area.ts";
import { criticalFrom, CRITICAL_TIMES, rangeText } from "../rules/criticals.ts";
import { total } from "../rules/modifiers.ts";
import { beaten, damageOf, largerRows, linkOf, rowEntry, rowsOf, rowTotal, type DamageRows, type DiceRow, type RollRow } from "../rules/roll-rows.ts";
import { signed } from "../sheets/breakdown.ts";
import { dialogWindow } from "./window.ts";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

type Actor_ = Actor.Implementation;
type Item_ = Item.Implementation;
type Section = "attack" | "damage";

/** The bonus types offered for a bonus of one's own; the same type does not stack. */
const TYPES = ["", "competence", "equipment", "force", "insight", "morale", "rage"];

interface DamageChoices { crit: boolean; rows: DamageRows }
type Answer = { attack: AttackChoices } | { damage: DamageChoices };

/** What it is opened for: an attack with the damage that follows, or damage alone. `card`: the attack card the damage is rolled from, whose critical is known. */
interface Spec { section: Section; card?: { rows: DamageRows; crit: boolean; times: number; title: string } | undefined }

const idOf = (actor: Actor_, weapon: Item_, spec: Spec) => `holocron-roll-${spec.section}-${(actor.uuid ?? "").replaceAll(".", "-")}-${weapon.id}`;

/**
 * The popup an attack or a damage roll opens: every bonus as a row with a switch, a row of one's own, and
 * the total on the button. What an attack's damage half has goes on its card, so the card rolls it without
 * asking again. Its switches are for this roll alone.
 */
class RollPopup extends HandlebarsApplicationMixin(ApplicationV2) {
  static override DEFAULT_OPTIONS = {
    tag: "form",
    classes: ["holocron", "hc-roll"],
    position: { width: 420 },
    actions: { add: RollPopup.#add, drop: RollPopup.#drop, critical: RollPopup.#critical },
    form: { handler: RollPopup.#roll, closeOnSubmit: false, submitOnChange: false },
  };

  static override PARTS = {
    body: { template: "systems/holocron/templates/roll/body.hbs", scrollable: [""] },
    foot: { template: "systems/holocron/templates/roll/foot.hbs" },
  };

  readonly actor: Actor_;
  readonly weapon: Item_;
  readonly #spec: Spec;
  #resolve: (answer: Answer | null) => void;
  /** Switches moved from where they started, by section and row id. */
  #switches = new Map<string, boolean>();
  #added: { attack: RollRow[]; damage: RollRow[]; dice: DiceRow[] } = { attack: [], damage: [], dice: [] };
  /** What is typed in the rows of one's own and not added yet, by box, so a redraw keeps it. */
  #draft: Record<string, string> = {};
  #opportunity: boolean;
  #twice = false;

  constructor(actor: Actor_, weapon: Item_, spec: Spec, resolve: (answer: Answer | null) => void) {
    super({ id: idOf(actor, weapon, spec), window: { title: `${spec.card?.title ?? weapon.name}: ${spec.section}` } } as never);
    this.actor = actor;
    this.weapon = weapon;
    this.#spec = spec;
    this.#resolve = resolve;
    this.#opportunity = opportunitySwitch(actor).on;
  }

  /** The rows as they stand now: worked out again from the character, with the switches and one's own rows on top. */
  #rows(): { attack: RollRow[]; area: RollRow[]; range: RollRow[]; versus: ReturnType<typeof rowTotal>["situational"]; damage: DamageRows } {
    const system = this.actor.system as CharacterModel, data = this.weapon.system as unknown as WeaponData & AreaWeapon;
    const put = <R extends RollRow | DiceRow>(section: string, rows: R[]): R[] => rows.map((r) => ({ ...r, on: this.#switches.get(`${section}:${r.id}`) ?? r.on }));
    const attack = this.#spec.section === "attack" ? system.attackFor(data, [], this.#opportunity) : null;
    const flanks = data.category === "melee" && flankingUsed() ? [{ ...FLANKING, id: FLANKING.label, on: flankingSwitch(this.actor) }] : [];
    const area = attack ? put("attack", areaRows(data, userTargets().length)) : [];
    const damage = this.#spec.card?.rows ?? damageRowsFor(this.actor, system, data, this.weapon.name, { opportunity: this.#opportunity, next: this.#spec.section === "attack" });
    return {
      attack: attack ? put("attack", [...rowsOf(attack), ...flanks, ...area, ...this.#added.attack]) : [],
      area,
      // An attack that reaches an area is a critical on a natural 20 alone.
      range: attack && !reachesArea(data, areaChoice(area)) ? put("range", rowsOf(total(system.criticalFor(data).range))) : [],
      versus: attack?.situational.filter((m) => m.against) ?? [],
      damage: { dice: put("dice", [...damage.dice, ...this.#added.dice]), flat: put("damage", [...damage.flat, ...this.#added.damage]) },
    };
  }

  /** Moves a row's switch, and with it every other row that is part of the same choice (linkOf). */
  #switch(key: string, on: boolean): void {
    const { attack, range, damage } = this.#rows();
    const rows = [
      ...attack.map((r) => ({ key: `attack:${r.id}`, link: linkOf(r) })), ...range.map((r) => ({ key: `range:${r.id}`, link: linkOf(r) })), ...damage.dice.map((r) => ({ key: `dice:${r.id}`, link: linkOf(r) })), ...damage.flat.map((r) => ({ key: `damage:${r.id}`, link: linkOf(r) })),
    ];
    const link = rows.find((r) => r.key === key)?.link;
    for (const r of rows) if (r.key === key || (link && r.link === link)) this.#switches.set(r.key, on);
  }

  /**
   * What the attack uses up whatever is switched (rulings.md, The Force: Battle Strike), by effect id and by
   * power name, with the note its rows carry in place of a switch.
   */
  #used(): Map<string, string> {
    if (this.#spec.section !== "attack") return new Map();
    const full = !this.#opportunity && inFullAttack(this.actor);
    return new Map(nextAttackBuffs(this.actor, (this.weapon.system as unknown as WeaponData).category).flatMap((e): [string, string][] => {
      const note = full && keptInFullAttack(e) ? "on every attack of this full attack" : "used by this attack";
      return [[e.id ?? "", note], [(e.getFlag("holocron", "powerBuff") as BuffFlag).name, note]];
    }));
  }

  /** The lowest natural roll that is a critical, with the rows that are on. */
  #from(range: readonly RollRow[]): number {
    return criticalFrom(range.filter((r) => r.on).map((r) => r.value));
  }

  override async _prepareContext() {
    const { attack, range, versus, damage: plain } = this.#rows();
    const system = this.actor.system as CharacterModel, attacks = this.#spec.section === "attack";
    const critical = this.#spec.card?.crit === true, data = this.weapon.system as unknown as WeaponData;
    // The rows show the dice rollDamage will roll; it makes them larger itself, from the plain ones.
    const damage = critical && data.unarmed && system.hasFlag("taeJitsu") ? largerRows(plain) : plain;
    const used = this.#used();
    const flat = (section: Section, rows: RollRow[]) => {
      const under = beaten(rows);
      return rows.map((r) => ({
        key: `${section}:${r.id}`, dom: `${this.id}-${section}-${r.id.slugify({ strict: true })}`, label: r.label, on: r.on, added: r.added, value: signed(r.value), locked: used.has(r.effect ?? ""),
        note: [r.type, under.has(r.id) ? "does not stack" : r.condition, used.get(r.effect ?? "")].filter(Boolean).join(", "), under: under.has(r.id),
      }));
    };
    const dice = damage.dice.map((d) => {
      const note = d.added || d.base ? undefined : used.get(d.label), copies = d.copies ? ` x${d.copies}` : "";
      return { key: `dice:${d.id}`, dom: `${this.id}-dice-${d.id.slugify({ strict: true })}`, label: `${d.label}${copies}`, on: d.on, added: d.added, value: d.base ? d.dice : `+${d.dice}`, note: note ?? d.condition ?? "", locked: d.base === true || note !== undefined, under: false };
    });
    const box = (section: Section) => ({
      section, name: this.#draft[`${section}-name`] ?? "", value: this.#draft[`${section}-value`] ?? "", example: section === "damage" ? "+2, 1d6" : "+2",
      types: TYPES.map((value) => ({ value, label: value || "untyped", selected: value === (this.#draft[`${section}-type`] ?? "") })),
    });
    const points = forceLeft(this.actor);
    const { formula } = damageOf(damage);
    const from = this.#from(range);
    const widens = range.map((r) => ({
      key: `range:${r.id}`, dom: `${this.id}-range-${r.id.slugify({ strict: true })}`, label: r.label, on: r.on, value: rangeText(criticalFrom([r.value])),
      note: ["critical range", r.condition].filter(Boolean).join(", "), locked: false, under: false,
    }));
    return {
      rootId: this.id, attacks,
      denials: attacks ? denialsUsed(this.actor, userTargets().map((t) => t.actor?.uuid ?? "")).map((d) => d.flag.name) : [],
      attack: { rows: [...flat("attack", attack), ...widens], own: box("attack") }, damage: { rows: [...dice, ...flat("damage", damage.flat)], own: box("damage") },
      opportunity: this.#spec.card ? null : { on: this.#opportunity },
      point: attacks && system.forcePointsPerDay.total > 0 ? { on: this.#twice && points > 0, left: points } : null,
      total: signed(rowTotal(attack, versus).total), twice: this.#twice && points > 0, formula, asksCritical: !attacks && !this.#spec.card, critical, range: from < 20 ? rangeText(from) : null,
      times: this.#spec.card?.times ?? system.criticalFor(data).times,
    } as never;
  }

  override async _onFirstRender(context: object, options: object): Promise<void> {
    await super._onFirstRender(context as never, options as never);
    this.element.addEventListener("change", (event) => {
      const { checked, dataset } = event.target as HTMLInputElement;
      if (dataset["row"]) this.#switch(dataset["row"], checked);
      else if (dataset["switch"] === "opportunity") this.#opportunity = checked;
      else if (dataset["switch"] === "point") this.#twice = checked;
      else return;
      void this.render();
    });
    this.element.addEventListener("input", (event) => {
      const { value, dataset } = event.target as HTMLInputElement;
      if (dataset["draft"]) this.#draft[dataset["draft"]] = value;
    });
    // Escape closes it, as it does a dialog. Enter in a row of one's own adds it; anywhere else it rolls.
    this.element.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        void this.close();
        return;
      }
      const own = (event.target as HTMLElement).closest<HTMLElement>("[data-own]");
      if (event.key !== "Enter" || !own || (event.target as HTMLElement).tagName === "BUTTON") return;
      event.preventDefault();
      this.#addRow(own.dataset["own"] as Section);
    });
    this.element.querySelector<HTMLElement>('button[type="submit"]')?.focus();
  }

  override async _onRender(context: object, options: object): Promise<void> {
    await super._onRender(context as never, options as never);
    applyAccent(this.element, accentOf(this.actor));
  }

  /** Redrawn when the numbers of attacks change under it (sheets/attack-buttons.ts). */
  redrawAttacks(): void {
    if (this.rendered) void this.render();
  }

  /** What is typed in a section's own row, or null with a warning when it is no number or dice. */
  #typed(section: Section): ReturnType<typeof rowEntry> {
    const typed = this.#draft[`${section}-value`] ?? "", entry = rowEntry(typed, section === "damage");
    if (!entry) ui.notifications?.warn(section === "damage" ? `A number or dice, like +2 or 1d6; "${typed}" is neither.` : `A number, like +2 or -1; "${typed}" is not.`);
    return entry;
  }

  #put(section: Section, entry: NonNullable<ReturnType<typeof rowEntry>>): void {
    const label = this.#draft[`${section}-name`]?.trim() || "Other", id = `own-${foundry.utils.randomID()}`;
    if ("dice" in entry) this.#added.dice.push({ id, label, dice: entry.dice, on: true, added: true });
    else this.#added[section].push({ id, label, value: entry.value, type: this.#draft[`${section}-type`] || null, on: true, added: true });
    for (const box of ["name", "value", "type"]) delete this.#draft[`${section}-${box}`];
  }

  #addRow(section: Section): void {
    const entry = this.#typed(section);
    if (!entry) return;
    this.#put(section, entry);
    void this.render();
  }

  /** Before a roll: what is typed and not added yet counts too. False when any of it is no number or dice, with nothing added. */
  #addTyped(): boolean {
    const sections = (["attack", "damage"] as const).filter((s) => (s === "damage" || this.#spec.section === "attack") && this.#draft[`${s}-value`]?.trim());
    const entries = sections.map((s) => ({ section: s, entry: this.#typed(s) }));
    if (entries.some((e) => !e.entry)) return false;
    for (const { section, entry } of entries) if (entry) this.#put(section, entry);
    return true;
  }

  static #add(this: RollPopup, _event: PointerEvent, target: HTMLElement): void {
    this.#addRow(target.closest<HTMLElement>("[data-own]")?.dataset["own"] as Section);
  }

  /** Takes a row of one's own off again. */
  static #drop(this: RollPopup, _event: PointerEvent, target: HTMLElement): void {
    const id = (target.dataset["row"] ?? "").replace(/^\w+:/, "");
    const { attack, damage, dice } = this.#added;
    this.#added = { attack: attack.filter((r) => r.id !== id), damage: damage.filter((r) => r.id !== id), dice: dice.filter((r) => r.id !== id) };
    void this.render();
  }

  #answer(answer: Answer): void {
    this.#resolve(answer);
    this.#resolve = () => undefined;
  }

  static async #roll(this: RollPopup): Promise<void> {
    if (!this.#addTyped()) return;
    const { attack, area, range, versus, damage } = this.#rows();
    if (this.#spec.section === "damage") this.#answer({ damage: { crit: this.#spec.card?.crit === true, rows: damage } });
    else this.#answer({ attack: {
      parts: rowTotal(attack, versus), area: areaChoice(area), criticalFrom: this.#from(range), damage, opportunity: this.#opportunity, twice: this.#twice,
      flanking: attack.some((r) => r.id === FLANKING.label && r.on),
    } });
    await this.close();
  }

  static async #critical(this: RollPopup): Promise<void> {
    if (!this.#addTyped()) return;
    this.#answer({ damage: { crit: true, rows: this.#rows().damage } });
    await this.close();
  }

  override _onClose(options: object): void {
    super._onClose(options as never);
    this.#resolve(null);
  }
}

/**
 * An open popup follows its user's targets: they decide which denied Dexterity bonus the attack uses. The
 * hook fires for every user, once a token.
 */
export function registerRollPopup(): void {
  const redraw = foundry.utils.debounce(() => {
    for (const app of foundry.applications.instances.values()) if (app instanceof RollPopup) app.redrawAttacks();
  }, 50);
  Hooks.on("targetToken", (user: User.Implementation) => { if (user.isSelf) redraw(); });
}

/** Opens the popup, in place of one still open for the same roll. */
async function ask(actor: Actor_, weapon: Item_, spec: Spec): Promise<Answer | null> {
  await foundry.applications.instances.get(idOf(actor, weapon, spec))?.close({ animate: false } as never);
  return new Promise((resolve) => void new RollPopup(actor, weapon, spec, resolve).render({ force: true, ...dialogWindow() } as never));
}

/** Asks what an attack and its damage count. Null when closed. */
export async function askAttack(actor: Actor_, weapon: Item_): Promise<AttackChoices | null> {
  const answer = await ask(actor, weapon, { section: "attack" });
  return answer && "attack" in answer ? answer.attack : null;
}

/**
 * Asks what a damage roll counts, and with no attack card behind it whether it is a critical. `owner` is
 * whose weapon and damage it is, another's for a redirected bolt. Null when closed.
 */
export async function askDamage(actor: Actor_, weapon: Item_, attack?: AttackFlag, owner: Actor_ = actor): Promise<DamageChoices | null> {
  const card = attack && { crit: attack.crit, times: attack.critical?.times ?? CRITICAL_TIMES, title: attack.weapon, rows: damageRowsFor(actor, owner.system as CharacterModel, weapon.system as unknown as WeaponData, weapon.name, { attack }) };
  const answer = await ask(actor, weapon, { section: "damage", card });
  return answer && "damage" in answer ? answer.damage : null;
}
