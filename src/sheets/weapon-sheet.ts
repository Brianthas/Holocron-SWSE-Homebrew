import { accentOf, applyAccent } from "../appearance.ts";
import { dialogWindow } from "../apps/window.ts";
import { ABILITY_NAMES, type AbilityKey } from "../config/abilities.ts";
import { DAMAGE_TYPES, WEAPON_GROUPS, type WeaponGroupKey } from "../config/weapons.ts";
import type { CharacterModel, WeaponData } from "../data/actor/character.ts";
import { damageTypeOf } from "../dice/attack.ts";
import { opportunitySwitch } from "../dice/opportunity.ts";
import { OTHER_ABILITIES } from "../rules/attacks.ts";
import { CARRY_LABELS, handsFor, handsFree, SLOT_LABELS, type Carry, type CarriedItem, type Grip, type WeaponHands } from "../rules/inventory.ts";
import type { Breakdown } from "../rules/modifiers.ts";
import { addItem } from "./add-item.ts";
import { attackButton, damageButton } from "./attack-buttons.ts";
import { breakdownHtml, signed } from "./breakdown.ts";
import { FX_PRESETS } from "./settings.ts";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const TEMPLATES = "systems/holocron/templates/item";
const DICE = /^\d+d\d+$/;
const HANDS_LABELS: Record<WeaponHands, string> = { one: "One", two: "Two", either: "One or two" };

/** The weapon's stored fields (src/data/item/models.ts). */
interface WeaponFields extends WeaponData, CarriedItem {
  description: string; category: "melee" | "ranged"; damageTwoHanded: string; damageTypes: string[]; damageType: string;
  hands: WeaponHands; grip: Grip; thrown: boolean; halfOnMiss: boolean; area: boolean; attackAbility: string; damageAbility: string;
  fx: { color: string | null };
}

interface Option { value: string; label: string; selected: boolean; disabled?: boolean }

/** A total's terms on one line, each value before its source: "+7 (Base attack bonus), +4 (STR x2 (2))". */
const termsLine = (b: Breakdown): string => b.applied.filter((m) => m.value !== 0).map((m) => `${signed(m.value)} (${m.label})`).join(", ");

/** Which colour the weapon is drawn in, if any: a Lightsaber's blade, or the bolt of a gun. */
const colourKind = (w: WeaponFields): "saberColor" | "boltColor" | null =>
  w.group === "lightsabers" ? "saberColor" : w.category === "ranged" && !w.thrown && w.group !== "simple" ? "boltColor" : null;

/**
 * A weapon's window (mockup 4). On a character: its attack and damage with their terms, and how the
 * character uses it. Off one, in a compendium or the Items tab: what the weapon is, with a button to
 * give it to a character. The padlock turns either into the edit view. Each control saves the one
 * field it names (data-field); only the name and the text go through Foundry's form.
 */
// @ts-expect-error fvtt-types beta: TS2321 on HandlebarsApplicationMixin over a document sheet, reported
// once per compile on the first such class checked; types/probes.ts explains.
export class WeaponSheet extends HandlebarsApplicationMixin(foundry.applications.sheets.ItemSheetV2) {
  static override DEFAULT_OPTIONS = {
    classes: ["holocron", "hc-item"],
    position: { width: 560, height: 640 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      toggleMode: WeaponSheet.#toggleMode, attack: WeaponSheet.#attack, damage: WeaponSheet.#damage, setGrip: WeaponSheet.#setGrip,
      setCarry: WeaponSheet.#setCarry, setValue: WeaponSheet.#setValue, give: WeaponSheet.#give,
    },
  };

  static override PARTS = {
    band: { template: `${TEMPLATES}/band.hbs` },
    body: { template: `${TEMPLATES}/weapon.hbs`, scrollable: [""] },
  };

  #editMode = false;
  /** The character the Add button gives a compendium weapon to; blank uses the user's own. */
  #recipient: Actor.Implementation | null = null;

  /** Opens an item's sheet in the window being used, or brings it forward. */
  static async open(item: Item.Implementation, recipient: Actor.Implementation | null = null): Promise<void> {
    const sheet = item.sheet as unknown as WeaponSheet | null;
    if (!sheet) return;
    sheet.#recipient = recipient;
    await sheet.render({ force: true, ...(sheet.rendered ? {} : dialogWindow()) } as never);
  }

  override get title(): string {
    return this.item.name;
  }

  get #weapon(): WeaponFields {
    return this.item.system as unknown as WeaponFields;
  }

  get #owner(): Actor.Implementation | null {
    return this.actor as Actor.Implementation | null;
  }

  /** Who the Add button gives the weapon to: a character this user owns, for a weapon no one has. */
  get #receiver(): Actor.Implementation | null {
    const actor = this.#recipient ?? (game.user.character as Actor.Implementation | null);
    return !this.#owner && actor?.type === "character" && actor.isOwner ? actor : null;
  }

  redrawAttacks(): void {
    void this.render();
  }

  override async _prepareContext(options: never) {
    const context = await super._prepareContext(options);
    const w = this.#weapon;
    const owner = this.#owner;
    const editMode = this.#editMode && this.isEditable;
    return Object.assign(context, {
      name: this.item.name, editable: this.isEditable, editMode, play: owner && !editMode ? this.#playContext(owner) : null,
      receiver: this.#receiver?.name ?? "",
      tags: [
        WEAPON_GROUPS[w.group as WeaponGroupKey] ?? "", w.category === "melee" ? "Melee" : "Ranged", w.thrown ? "Thrown" : "", SLOT_LABELS[w.slot],
        w.halfOnMiss ? "Half on a miss" : "",
      ].filter(Boolean),
      facts: {
        damage: `${w.damage} ${w.damageTypes.join(", ")}${w.damageTwoHanded ? `; ${w.damageTwoHanded} two-handed` : ""}`, hands: HANDS_LABELS[w.hands],
      },
      edit: editMode ? this.#editContext(w) : null,
      description: {
        source: w.description,
        enriched: await foundry.applications.ux.TextEditor.implementation.enrichHTML(w.description, { relativeTo: this.item } as never),
      },
    });
  }

  /** The numbers and choices of a weapon a character has. */
  #playContext(actor: Actor.Implementation) {
    const w = this.#weapon;
    const s = actor.system as CharacterModel;
    const opportunity = opportunitySwitch(actor).on;
    const attack = s.attackFor(w, [], opportunity);
    const damage = s.damageFor(w, { opportunity });
    const uses = s.abilitiesFor(w);
    const type = damageTypeOf(w);
    const ability = (stored: string, first: string) => {
      const option = (a: AbilityKey): Option => ({
        value: a, label: `${ABILITY_NAMES[a]} (${signed(s.scores[a].mod)})`, disabled: uses.dexBarred && a === "dex", selected: stored === a && !(uses.dexBarred && a === "dex"),
      });
      const own: AbilityKey[] = uses.dexBarred ? ["str", "dex"] : uses.legal;
      const others = (["str", "dex", ...OTHER_ABILITIES] as AbilityKey[]).filter((a) => !own.includes(a));
      return { first, own: own.map(option), others: others.map(option) };
    };
    const types = (list: string[]) => list.map((t): Option => ({ value: t, label: t, selected: t === type }));
    const other = DAMAGE_TYPES.filter((t) => !w.damageTypes.includes(t));
    // "Comes in Ion and Stun varieties as well" (episode-vii, Sniper Rifle).
    const variants: string[] = w.damageTypes.includes("Energy") ? other.filter((t) => t === "Ion" || t === "Stun") : [];
    const kind = colourKind(w);
    const colour = String(w.fx.color ?? "").toLowerCase();
    const inherited = kind ? String((actor.system as unknown as { fx: Record<string, string | null> }).fx[kind] ?? FX_PRESETS[0]![0]) : "";
    return {
      owner: actor.name, opportunity,
      attack: { total: signed(attack.total), terms: termsLine(attack), tooltip: breakdownHtml("Attack", attack) },
      damage: { total: `${damage.dice}${damage.flat.total ? ` ${signed(damage.flat.total).replace(/^([+-])/, "$1 ")}` : ""}`, type, terms: termsLine(damage.flat), tooltip: breakdownHtml("Damage", damage.flat) },
      attackAbility: ability(w.attackAbility, `Automatic: ${ABILITY_NAMES[uses.automatic]}, ${uses.legal.length > 1 ? "the better of Strength and Dexterity" : "the only one it takes"}`),
      damageAbility: ability(w.damageAbility, "Same as the attack"),
      abilityHint: uses.ataru ? "Ataru: a Lightsaber in two hands may use Dexterity. Strength or Dexterity counts twice for damage."
        : uses.dexBarred ? "Two-handed weapons cannot use Dexterity; Strength counts twice for damage." : "",
      grips: w.hands === "either" ? [["one", "One"], ["two", "Two"]].map(([value, label]) => ({ value, label, on: w.grip === value })) : null,
      types: { own: types(w.damageTypes), variants: types(variants), other: types(other.filter((t) => !variants.includes(t))) },
      colour: kind ? {
        label: kind === "saberColor" ? "Blade colour" : "Bolt colour", inherited, shown: colour || inherited, own: Boolean(colour),
        presets: FX_PRESETS.map(([hex, name]) => ({ hex, name, on: hex === colour })),
      } : null,
      carry: (Object.keys(CARRY_LABELS) as Carry[]).map((value) => ({ value, label: CARRY_LABELS[value], on: w.carry === value })),
    };
  }

  #editContext(w: WeaponFields) {
    const options = (pairs: [string, string][], current: string): Option[] => pairs.map(([value, label]) => ({ value, label, selected: value === current }));
    return {
      groups: options(Object.entries(WEAPON_GROUPS), w.group), noGroup: !w.group,
      categories: [["melee", "Melee"], ["ranged", "Ranged"]].map(([value, label]) => ({ value, label, on: w.category === value })),
      hands: Object.entries(HANDS_LABELS).map(([value, label]) => ({ value, label, on: w.hands === value })),
      either: w.hands === "either", damage: w.damage, damageTwoHanded: w.damageTwoHanded,
      types: DAMAGE_TYPES.map((t) => ({ name: t, on: w.damageTypes.includes(t) })),
      sizes: options(Object.entries(SLOT_LABELS).map(([k, label]) => [k, label || "No size"]), w.slot),
      rules: [["thrown", "Can be thrown", w.thrown], ["halfOnMiss", "Half damage on a miss", w.halfOnMiss], ["area", "Area", w.area]].map(([key, label, on]) => ({ key, label, on })),
    };
  }

  /** The numbers are the character's, so its changes redraw this window too. */
  override async _onFirstRender(context: object, options: object): Promise<void> {
    await super._onFirstRender(context as never, options as never);
    if (this.#owner) (this.#owner.apps as Record<string, unknown>)[this.id] = this;
    this.element.addEventListener("change", (event) => void this.#onFieldChange(event.target as HTMLInputElement));
  }

  override _onClose(options: object): void {
    super._onClose(options as never);
    if (this.#owner) delete (this.#owner.apps as Record<string, unknown>)[this.id];
  }

  override async _onRender(context: object, options: object): Promise<void> {
    await super._onRender(context as never, options as never);
    applyAccent(this.element, accentOf(this.#owner ?? this.#receiver));
    // Foundry disables every control on a sheet the user cannot edit; giving a copy does not edit it.
    const give = this.element.querySelector<HTMLButtonElement>('[data-action="give"]');
    if (give) give.disabled = false;
  }

  /**
   * Saves the field a control names. Damage dice that are not dice are put back, with the reason. A
   * checkbox is told by its type, never instanceof: a detached window's controls can belong to either window.
   */
  async #onFieldChange(input: HTMLInputElement): Promise<void> {
    const { field, damageType } = input.dataset;
    if (!this.isEditable) return;
    if (damageType) {
      const types = DAMAGE_TYPES.filter((t) => (t === damageType ? input.checked : this.#weapon.damageTypes.includes(t)));
      await this.item.update({ "system.damageTypes": types } as never);
      return;
    }
    if (!field) return;
    const value = input.type === "checkbox" ? input.checked : input.value.trim();
    const dice = field === "system.damage" || field === "system.damageTwoHanded";
    if (dice && !DICE.test(String(value)) && !(field === "system.damageTwoHanded" && value === "")) {
      ui.notifications?.warn(`Damage is written as dice, like 3d8; "${String(value)}" is not.`);
      await this.render();
      return;
    }
    await this.item.update({ [field]: value } as never);
  }

  static async #toggleMode(this: WeaponSheet): Promise<void> {
    if (!this.isEditable) return;
    this.#editMode = !this.#editMode;
    await this.render();
  }

  static async #attack(this: WeaponSheet): Promise<void> {
    if (this.#owner) await attackButton(this.#owner, this.item as Item.Implementation);
  }

  static async #damage(this: WeaponSheet): Promise<void> {
    if (this.#owner) await damageButton(this.#owner, this.item as Item.Implementation);
  }

  /** Warns, naming what is held, when the other items in hands leave fewer than `needed` hands free. */
  #handsFull(needed: number): boolean {
    const held = (this.#owner?.items.contents ?? []).filter((i) => i.id !== this.item.id && ["weapon", "equipment"].includes(i.type) && (i.system as unknown as CarriedItem).carry === "hands");
    if (handsFree(held.map((i) => i.system as unknown as CarriedItem)) >= needed) return false;
    ui.notifications?.warn(`${this.item.name} needs ${needed === 2 ? "both hands" : "a free hand"}, and ${this.#owner?.name} is holding ${held.map((i) => i.name).join(" and ")}.`);
    return true;
  }

  static async #setGrip(this: WeaponSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const grip = target.dataset["value"] as Grip;
    const w = this.#weapon;
    if (w.carry === "hands" && this.#handsFull(handsFor({ ...w, grip }))) return;
    await this.item.update({ "system.grip": grip } as never);
  }

  static async #setCarry(this: WeaponSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const carry = target.dataset["value"] as Carry;
    if (carry === "hands" && this.#handsFull(handsFor(this.#weapon))) return;
    await this.item.update({ "system.carry": carry } as never);
  }

  /** A button that sets one field: the edit view's kind and hands, and a blade or bolt colour ("" is the character's). */
  static async #setValue(this: WeaponSheet, _event: PointerEvent, target: HTMLElement): Promise<void> {
    const { field, value = "" } = target.dataset;
    if (field) await this.item.update({ [field]: field === "system.fx.color" ? value || null : value } as never);
  }

  static async #give(this: WeaponSheet): Promise<void> {
    const actor = this.#receiver;
    if (actor && await addItem(actor, this.item as Item.Implementation)) ui.notifications?.info(`${this.item.name} added to ${actor.name}.`);
  }
}
