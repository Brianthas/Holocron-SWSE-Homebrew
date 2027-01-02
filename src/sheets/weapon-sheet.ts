import { ABILITY_NAMES, type AbilityKey } from "../config/abilities.ts";
import { DAMAGE_TYPES, WEAPON_GROUPS, type WeaponGroupKey } from "../config/weapons.ts";
import type { CharacterModel, WeaponData } from "../data/actor/character.ts";
import type { NpcModel } from "../data/actor/npc.ts";
import { damageTypeOf } from "../dice/attack.ts";
import { flankingTerms } from "../dice/flanking.ts";
import { opportunitySwitch } from "../dice/opportunity.ts";
import { OTHER_ABILITIES } from "../rules/attacks.ts";
import { FX_PRESETS, pictureColour } from "../rules/blades.ts";
import { NATURAL_WEAPONS, naturalDice } from "../rules/npc.ts";
import { CARRY_LABELS, CARRY_STATES, handsFor, handsFree, SLOT_LABELS, type Carry, type CarriedItem, type Grip, type SlotSize, type WeaponHands } from "../rules/inventory.ts";
import { CRYSTAL_GROUPS, CRYSTAL_KEYS, CRYSTALS, CUSTOM, crystalKey, crystalOf, crystalType, NO_CRYSTAL, type Crystal, type CrystalEntry } from "../rules/crystals.ts";
import { modificationGroups, WEAPON_MODIFICATIONS, weaponModification } from "../rules/modifications.ts";
import type { Breakdown } from "../rules/modifiers.ts";
import { attackButton, damageButton } from "./attack-buttons.ts";
import { breakdownHtml, signed } from "./breakdown.ts";
import { inTurn } from "./in-turn.ts";
import { HolocronItemSheet, ITEM_TEMPLATES } from "./item-sheet.ts";

const DICE = /^\d+d\d+$/;
const HANDS_LABELS: Record<WeaponHands, string> = { one: "One", two: "Two", either: "One or two" };

/** The weapon's stored fields (src/data/item/models.ts). */
interface WeaponFields extends WeaponData, CarriedItem {
  description: string; category: "melee" | "ranged"; damageTwoHanded: string; damageTypes: string[]; damageType: string;
  slot: SlotSize; carry: Carry; hands: WeaponHands; grip: Grip; thrown: boolean; halfOnMiss: boolean; halfAtFive: boolean; burst: number; area: boolean; double: boolean; reducesDual: boolean; attackAbility: string; damageAbility: string;
  fx: { color: string | null }; crystal: Crystal; attuned: boolean; modification: string; natural: string; count: number;
}

interface Option { value: string; label: string; selected: boolean; disabled?: boolean; nothing?: boolean }

/** A Lightsaber's Crystal control: the list, what the one it has does, and a Custom one's own boxes. */
function crystalContext(w: WeaponFields) {
  const key = crystalKey(w), entry = crystalOf(w);
  const option = (k: keyof typeof CRYSTALS): Option => {
    const e: CrystalEntry = CRYSTALS[k];
    return { value: k, label: `${e.label}${e.nothing ? " (does nothing)" : `: ${e.effect}`}`, selected: k === key, nothing: e.nothing === true };
  };
  return {
    none: NO_CRYSTAL, custom: { value: CUSTOM, selected: key === CUSTOM }, own: key === CUSTOM ? w.crystal : null,
    groups: Object.entries(CRYSTAL_GROUPS).map(([group, label]) => ({ label, options: CRYSTAL_KEYS.filter((k) => CRYSTALS[k].group === group).map(option) })),
    nothing: entry?.nothing === true, hint: entry && !entry.nothing ? [`${entry.effect.replace(/^./, (c) => c.toUpperCase())}.`, entry.note].filter(Boolean).join(" ") : "",
  };
}

/** A total's terms on one line, each value before its source: "+7 (Base attack bonus), +4 (STR x2 (2))". */
const termsLine = (b: Breakdown): string => b.applied.filter((m) => m.value !== 0).map((m) => `${signed(m.value)} (${m.label})`).join(", ");

/** Which colour the weapon is drawn in, if any: a Lightsaber's blade, or the bolt of a gun. */
const colourKind = (w: WeaponFields): "saberColor" | "boltColor" | null =>
  w.group === "lightsabers" ? "saberColor" : w.category === "ranged" && !w.thrown && w.group !== "simple" ? "boltColor" : null;

/**
 * A weapon's window (mockup 4). On a character: its attack and damage with their terms, and how the
 * character uses it. Off one, in a compendium or the Items tab: what the weapon is, with a button to
 * give it to a character. The padlock turns either into the edit view.
 */
export class WeaponSheet extends HolocronItemSheet {
  static override DEFAULT_OPTIONS: typeof HolocronItemSheet.DEFAULT_OPTIONS = {
    actions: { attack: WeaponSheet.#attack, damage: WeaponSheet.#damage, setGrip: WeaponSheet.#setGrip, setCarry: WeaponSheet.#setCarry },
  };

  static override PARTS = {
    band: { template: `${ITEM_TEMPLATES}/band.hbs` },
    body: { template: `${ITEM_TEMPLATES}/weapon.hbs`, scrollable: [""] },
  };

  get #weapon(): WeaponFields {
    return this.item.system as unknown as WeaponFields;
  }

  protected override tags(): string[] {
    const w = this.#weapon;
    return [
      WEAPON_GROUPS[w.group as WeaponGroupKey] ?? "", w.category === "melee" ? "Melee" : "Ranged", w.thrown ? "Thrown" : "", w.double ? "Double weapon" : "", SLOT_LABELS[w.slot],
      w.halfOnMiss ? "Half on a miss" : "", w.burst ? `Burst ${w.burst}` : "",
    ].filter(Boolean);
  }

  redrawAttacks(): void {
    void this.render();
  }

  override async _prepareContext(options: never) {
    const context = await super._prepareContext(options);
    const w = this.#weapon;
    return Object.assign(context, {
      play: this.owner && !this.editing ? this.#playContext(this.owner) : null,
      facts: {
        damage: `${w.damage} ${w.damageTypes.join(", ")}${w.damageTwoHanded ? `; ${w.damageTwoHanded} two-handed` : ""}`, hands: w.double && w.hands === "one" ? "Two, as two one-handed weapons" : HANDS_LABELS[w.hands],
      },
      edit: this.editing ? this.#editContext(w) : null,
    });
  }

  /** The numbers and choices of a weapon a character has. */
  #playContext(actor: Actor.Implementation) {
    const w = this.#weapon;
    const s = actor.system as CharacterModel;
    const opportunity = opportunitySwitch(actor).on;
    const flanking = flankingTerms(actor, w.category);
    const attack = s.attackFor(w, flanking, opportunity);
    const damage = s.damageFor(w, { opportunity });
    const uses = s.abilitiesFor(w);
    const type = damageTypeOf(w);
    const ability = (stored: string, first: string) => {
      const option = (a: AbilityKey): Option => ({
        value: a, label: `${ABILITY_NAMES[a]} (${signed(s.scores[a].mod)})`, disabled: uses.barred.includes(a), selected: stored === a && !uses.barred.includes(a),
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
    const inherited = kind ? String((actor.system as unknown as { fx: Record<string, string | null> }).fx[kind] ?? pictureColour(this.item._source.img ?? "") ?? FX_PRESETS[0]![0]) : "";
    return {
      owner: actor.name, opportunity, flanking: flanking.length > 0,
      attack: { total: signed(attack.total), terms: termsLine(attack), tooltip: breakdownHtml("Attack", attack) },
      damage: { total: `${damage.dice}${damage.flat.total ? ` ${signed(damage.flat.total).replace(/^([+-])/, "$1 ")}` : ""}`, type, terms: termsLine(damage.flat), tooltip: breakdownHtml("Damage", damage.flat) },
      attackAbility: ability(w.attackAbility, `Automatic: ${ABILITY_NAMES[uses.automatic]}, ${uses.legal.length > 1 ? "the better of Strength and Dexterity" : "the only one it takes"}`),
      damageAbility: ability(w.damageAbility, "Same as the attack"),
      abilityHint: [
        uses.ataru ? "Ataru: a Lightsaber in two hands may use Dexterity. Strength or Dexterity counts twice for damage."
          : uses.dexBarred ? "Two-handed weapons cannot use Dexterity; Strength counts twice for damage." : "",
        uses.barred.includes("cha") ? "Noble Fencing Style is for a weapon in one hand." : "",
      ].filter(Boolean).join(" "),
      grips: w.hands === "either" ? [["one", "One"], ["two", "Two"]].map(([value, label]) => ({ value, label, on: w.grip === value })) : null,
      types: { own: types(w.damageTypes), variants: types(variants), other: types(other.filter((t) => !variants.includes(t))) },
      colour: kind ? {
        label: kind === "saberColor" ? "Blade colour" : "Bolt colour", hint: kind === "saberColor" ? "The colour of its picture." : "For attack animations, which are not built yet.", inherited, shown: colour || inherited, own: Boolean(colour),
        presets: FX_PRESETS.map(([hex, name]) => ({ hex, name, on: hex === colour })),
      } : null,
      crystal: w.group === "lightsabers" ? crystalContext(w) : null, attuned: w.attuned, blade: crystalType(w),
      // A natural weapon is no device.
      modification: w.natural ? null : { groups: modificationGroups(WEAPON_MODIFICATIONS, w.modification), hint: weaponModification(w.modification)?.note ?? "" },
      floating: w.carry === "floating",
      carry: CARRY_STATES.map((value) => ({ value, label: CARRY_LABELS[value], on: w.carry === value })),
    };
  }

  /** Every damage type, and those of its own that are not in the list: a bite's Piercing. */
  get #allTypes(): string[] {
    return [...new Set<string>([...DAMAGE_TYPES, ...this.#weapon.damageTypes])];
  }

  #editContext(w: WeaponFields) {
    const options = (pairs: [string, string][], current: string): Option[] => pairs.map(([value, label]) => ({ value, label, selected: value === current }));
    const size = this.owner?.type === "npc" ? (this.owner.system as unknown as NpcModel).npc.size : null;
    return {
      // An NPC's weapon can be a natural one, whose dice then go by the NPC's size.
      natural: size ? {
        options: options([["", "No"], ...Object.entries(NATURAL_WEAPONS).map(([key, { label }]): [string, string] => [key, label]), ["other", "Other"]], w.natural),
        on: w.natural !== "", count: w.count, bySize: naturalDice(w.natural, size) !== null, size,
      } : null,
      groups: options(Object.entries(WEAPON_GROUPS), w.group), noGroup: !w.group,
      categories: [["melee", "Melee"], ["ranged", "Ranged"]].map(([value, label]) => ({ value, label, on: w.category === value })),
      hands: Object.entries(HANDS_LABELS).map(([value, label]) => ({ value, label, on: w.hands === value })),
      either: w.hands === "either", damage: w.damage, damageTwoHanded: w.damageTwoHanded,
      types: this.#allTypes.map((t) => ({ name: t, on: w.damageTypes.includes(t) })),
      burst: w.burst,
      sizes: options(Object.entries(SLOT_LABELS).map(([k, label]) => [k, label || "No size"]), w.slot),
      rules: [["thrown", "Can be thrown", w.thrown], ["halfOnMiss", "Half damage on a miss", w.halfOnMiss], ["halfAtFive", "Half damage on a miss at -5", w.halfAtFive], ["area", "Area", w.area], ["double", "Double weapon", w.double], ["reducesDual", "Two-weapon penalty 2 lower", w.reducesDual]].map(([key, label, on]) => ({ key, label, on })),
    };
  }

  /** Damage dice that are not dice are put back, with the reason. */
  protected override async saveField(input: HTMLInputElement): Promise<void> {
    const { field, damageType } = input.dataset;
    if (damageType) {
      const { checked } = input;
      return inTurn(this.item, () => this.item.update({ "system.damageTypes": this.#allTypes.filter((t) => (t === damageType ? checked : this.#weapon.damageTypes.includes(t))) } as never));
    }
    const value = input.value.trim();
    const dice = field === "system.damage" || field === "system.damageTwoHanded";
    if (dice && !DICE.test(value) && !(this.#weapon.natural && /^\d+$/.test(value)) && !(field === "system.damageTwoHanded" && value === "")) {
      ui.notifications?.warn(`Damage is written as dice, like 3d8; "${value}" is not.`);
      await this.render();
      return;
    }
    await super.saveField(input);
  }

  static async #attack(this: WeaponSheet, event: PointerEvent): Promise<void> {
    if (this.owner) await attackButton(this.owner, this.item as Item.Implementation, event.shiftKey);
  }

  static async #damage(this: WeaponSheet, event: PointerEvent): Promise<void> {
    if (this.owner) await damageButton(this.owner, this.item as Item.Implementation, event.shiftKey);
  }

  /** Warns, naming what is held, when the other items in hands leave fewer than `needed` hands free. */
  #handsFull(needed: number): boolean {
    const held = (this.owner?.items.contents ?? []).filter((i) => i.id !== this.item.id && ["weapon", "equipment"].includes(i.type) && (i.system as unknown as CarriedItem).carry === "hands");
    if (handsFree(held.map((i) => i.system as unknown as CarriedItem)) >= needed) return false;
    ui.notifications?.warn(`${this.item.name} needs ${needed === 2 ? "both hands" : "a free hand"}, and ${this.owner?.name} is holding ${held.map((i) => i.name).join(" and ")}.`);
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
}
