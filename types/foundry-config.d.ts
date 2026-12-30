// Declaration merging for fvtt-types: registers Holocron's settings, Active Effect change types,
// phases and expiry events, and chat message flags, and states that system code runs after the ready
// hook. A key used in code but missing
// here is a compile error, which is the point: a misspelled setting or phase fails the build
// instead of failing silently at the table.

import type { CharacterModel } from "../src/data/actor/character.ts";
import type { NpcModel } from "../src/data/actor/npc.ts";
import type { AttackFlag, DamageFlag } from "../src/dice/attack.ts";
import type { CheckFlag } from "../src/dice/check.ts";
import type { PowerFlag } from "../src/dice/force.ts";
import type {
  ArmorModel, ClassModel, DroidSystemModel, EquipmentModel, FeatModel, FeatureModel, ForcePowerModel, SpeciesModel, TalentModel, WeaponModel,
} from "../src/data/item/models.ts";
import type { HolocronEffectModel } from "../src/effects/model.ts";
import type { DenialFlag } from "../src/dice/against.ts";
import type { BuffFlag } from "../src/dice/buffs.ts";
import type { Concentration, KineticPrompt } from "../src/kinetic/power.ts";

declare module "fvtt-types/configuration" {
  interface AssumeHookRan {
    ready: never;
  }

  interface DataModelConfig {
    Actor: {
      character: typeof CharacterModel;
      npc: typeof NpcModel;
    };
    Item: {
      species: typeof SpeciesModel;
      class: typeof ClassModel;
      feat: typeof FeatModel;
      talent: typeof TalentModel;
      forcePower: typeof ForcePowerModel;
      feature: typeof FeatureModel;
      weapon: typeof WeaponModel;
      armor: typeof ArmorModel;
      equipment: typeof EquipmentModel;
      droidSystem: typeof DroidSystemModel;
    };
    ActiveEffect: {
      base: typeof HolocronEffectModel;
    };
  }

  interface SettingConfig {
    "holocron.migrationVersion": number;
    "holocron.browserOnlyMine": boolean;
    "holocron.browserOnlyQualified": boolean;
    "holocron.browserOnlyQualifiedFeats": boolean;
    "holocron.accent": string;
    "holocron.smallTokenArt": number;
    "holocron.flanking": boolean;
  }

  interface FlagConfig {
    ChatMessage: {
      holocron: {
        attack?: AttackFlag;
        damage?: DamageFlag;
        /** A check card (src/dice/check.ts). */
        check?: CheckFlag;
        /** A Force power's check: the power and the bands its total reached (src/dice/force.ts). */
        power?: PowerFlag;
        /** A Block or Deflect made against an attack (src/dice/reaction.ts). */
        reaction?: ReactionFlag;
        /** Kinetic Combat's reminder or prompt, and a check to keep it (src/kinetic/power.ts). */
        kinetic?: KineticPrompt;
        concentration?: Concentration;
        /** A long rest's changes, one line each (src/rest.ts). */
        rest?: string[];
        /** New Day's changes per character name. */
        newDay?: Record<string, string[]>;
        /** The hit points Second Wind restored (src/dice/check.ts). */
        secondWind?: { before: number; after: number; rolled: number };
        /** A Dying character's roll: whether it was a natural 20, the rounds passed without healing and the level that limits them (src/dice/dying.ts). */
        dying?: { rose: boolean; rounds: number; level: number };
        /** The level whose hit points were rolled (src/sheets/character-sheet.ts). */
        hitDie?: number;
        /** The picture of what the card is for: a weapon, a power, an item. */
        art?: string | null;
      };
    };
    Actor: {
      holocron: {
        /** Dueling Stance uses since the start of the character's last turn (src/dice/reaction.ts). */
        dueling?: { uses?: number; counter?: boolean };
        /** Attacks of Opportunity made since the start of the character's last turn (src/dice/opportunity.ts). */
        opportunities?: number;
        /** Kinetic Combat while it is up (src/kinetic/sabers.ts). */
        kinetic?: { scene: string; point: boolean };
      };
    };
    Token: {
      holocron: {
        /** Off when the token's size is set by hand (src/tokens.ts). A prototype token carries it too. */
        linkToActorSize?: boolean;
      };
    };
    ActiveEffect: {
      holocron: {
        /** Marks a full attack under way (src/effects/full-attack.ts). */
        fullAttack?: boolean;
        /** Marks Lightsaber Defense in use (src/effects/lightsaber-defense.ts). */
        lightsaberDefense?: boolean;
        /** Marks the Staggered, Dying or Dead that follows hit points (src/effects/hp-state.ts). */
        hpState?: boolean;
        /** A buff power's effect: the card that made it and the power (src/dice/buffs.ts). */
        powerBuff?: BuffFlag;
        /** A creature denied its Dexterity bonus against this character's next attack (src/dice/against.ts). */
        denial?: DenialFlag;
      };
    };
    Item: {
      holocron: {
        /** The level slot the item filled (src/rules/slots.ts): its level and kind, and for a Force power the levels of its further copies. */
        slot?: { level: number; kind: string; more?: number[] };
        /** The feat came with the species, and goes when the species is replaced (src/sheets/add-item.ts). */
        fromSpecies?: boolean;
        /** The class an NPC's starting feat came with, by item id (src/sheets/npc-sheet.ts). */
        fromClass?: string;
        /** The converted document's id in the fork, and its book (tools/convert). */
        sourceId?: string;
        sourceBook?: string;
      };
    };
  }
}

declare global {
  namespace CONFIG {
    namespace ActiveEffect {
      interface ChangeTypes {
        bonus: foundry.documents.ActiveEffect.ChangeTypeConfig;
        grant: foundry.documents.ActiveEffect.ChangeTypeConfig;
        dice: foundry.documents.ActiveEffect.ChangeTypeConfig;
      }
      interface Phases {
        derived: foundry.documents.ActiveEffect.ChangePhaseConfig;
      }
      interface ExpiryEvents {
        rest: string;
      }
    }
  }
}

export {};
