import "./styles/holocron.scss";
import { registerAppearanceSettings } from "./appearance.ts";
import { CharacterModel } from "./data/actor/character.ts";
import { NpcModel } from "./data/actor/npc.ts";
import { ITEM_MODELS } from "./data/item/models.ts";
import { registerChanges } from "./effects/changes.ts";
import { registerConditions } from "./effects/conditions.ts";
import { endSustained, onDyingTurn, onHitPoints } from "./dice/dying.ts";
import { registerHpStates } from "./effects/hp-state.ts";
import { HolocronEffectModel } from "./effects/model.ts";
import { addHealthLabels } from "./health-labels.ts";
import { onChatContextOptions, onControlToken, onReactionChange, renderCard } from "./dice/cards.ts";
import { onReactionMessage, onTurnChange, resetDueling } from "./dice/reaction.ts";
import { onBuffChange, onTranceRound } from "./dice/buffs.ts";
import { registerTray } from "./dice/tray.ts";
import { onCombatEnd } from "./dice/force.ts";
import { registerFlanking } from "./dice/flanking.ts";
import { onOpportunityTurn, resetOpportunities } from "./dice/opportunity.ts";
import { CompendiumBrowser, registerBrowserSettings } from "./apps/browser.ts";
import { registerSabersWindow } from "./kinetic/sabers-window.ts";
import { registerRollPopup } from "./apps/roll-popup.ts";
import { registerKinetic } from "./kinetic/power.ts";
import { registerCompanions } from "./companions.ts";
import { registerExceptionalDie } from "./dice/exceptional.ts";
import { registerSabers } from "./kinetic/sabers.ts";
import { registerMigrations } from "./migrations.ts";
import { askNewDay, longRest, newDay, onRestMessage, registerRestExpiry } from "./rest.ts";
import { ArmorSheet } from "./sheets/armor-sheet.ts";
import { EquipmentSheet } from "./sheets/equipment-sheet.ts";
import { RecordSheet } from "./sheets/record-sheet.ts";
import { CharacterSheet } from "./sheets/character-sheet.ts";
import { DebugSheet } from "./sheets/debug-sheet.ts";
import { redrawAttacks } from "./sheets/attack-buttons.ts";
import { FeatSheet } from "./sheets/feat-sheet.ts";
import { NpcSheet } from "./sheets/npc-sheet.ts";
import { PowerSheet } from "./sheets/power-sheet.ts";
import { WeaponSheet } from "./sheets/weapon-sheet.ts";
import { registerTokenArt } from "./token-art.ts";
import { registerTokens } from "./tokens.ts";

/** System-wide configuration, read by tools/verify-live.ts to confirm which build the client loaded. */
export const HOLOCRON = {
  buildId: __HOLOCRON_BUILD__,
};

// Each registration reports its own failure, so one throwing step cannot silently take the rest
// down with it (standing rule 4).
function register(label: string, step: () => void): void {
  try {
    step();
  } catch (error) {
    console.error(`holocron | init: ${label} failed`, error);
    ui.notifications?.error(`Holocron: ${label} failed at init; see the console.`);
  }
}

/** Adds a button to a sidebar's header. ApplicationV2 re-renders in place, so the previous one is removed first. */
function sidebarButton(html: HTMLElement, name: string, icon: string, label: string, onClick: () => Promise<unknown>): void {
  html.querySelector(`.${name}`)?.remove();
  const button = document.createElement("button");
  button.type = "button";
  button.className = name;
  button.innerHTML = `<i class="fa-solid ${icon}" inert></i> <span>${label}</span>`;
  button.addEventListener("click", () => void onClick());
  html.querySelector(".header-actions")?.append(button);
}

Hooks.once("init", () => {
  (CONFIG as unknown as Record<string, unknown>)["HOLOCRON"] = HOLOCRON;
  register("data models", () => {
    Object.assign(CONFIG.Actor.dataModels, { character: CharacterModel, npc: NpcModel });
    Object.assign(CONFIG.Item.dataModels, ITEM_MODELS);
  });
  register("effects", () => {
    Object.assign(CONFIG.ActiveEffect.dataModels, { base: HolocronEffectModel });
    registerChanges();
    registerRestExpiry();
  });
  register("sheets", () => {
    foundry.applications.apps.DocumentSheetConfig.registerSheet(Actor, "holocron", CharacterSheet as never, {
      types: ["character"],
      makeDefault: true,
      label: "Holocron character sheet",
    });
    foundry.applications.apps.DocumentSheetConfig.registerSheet(Actor, "holocron", NpcSheet as never, {
      types: ["npc"],
      makeDefault: true,
      label: "Holocron NPC sheet",
    });
    foundry.applications.apps.DocumentSheetConfig.registerSheet(Actor, "holocron", DebugSheet as never, {
      types: ["character"],
      makeDefault: false,
      // Opened by the live checks through its flag, and not offered in Sheet Configuration.
      canConfigure: false,
      label: "Holocron debug sheet (development)",
    } as never);
    foundry.applications.apps.DocumentSheetConfig.registerSheet(Item, "holocron", WeaponSheet as never, {
      types: ["weapon"],
      makeDefault: true,
      label: "Holocron weapon sheet",
    });
    foundry.applications.apps.DocumentSheetConfig.registerSheet(Item, "holocron", FeatSheet as never, {
      types: ["feat", "talent"],
      makeDefault: true,
      label: "Holocron feat and talent sheet",
    });
    foundry.applications.apps.DocumentSheetConfig.registerSheet(Item, "holocron", PowerSheet as never, {
      types: ["forcePower"],
      makeDefault: true,
      label: "Holocron Force power sheet",
    });
    foundry.applications.apps.DocumentSheetConfig.registerSheet(Item, "holocron", ArmorSheet as never, {
      types: ["armor"],
      makeDefault: true,
      label: "Holocron armor sheet",
    });
    foundry.applications.apps.DocumentSheetConfig.registerSheet(Item, "holocron", EquipmentSheet as never, {
      types: ["equipment"],
      makeDefault: true,
      label: "Holocron equipment sheet",
    });
    foundry.applications.apps.DocumentSheetConfig.registerSheet(Item, "holocron", RecordSheet as never, {
      types: ["species", "class", "droidSystem", "feature"],
      makeDefault: true,
      label: "Holocron species, class, droid system and feature sheet",
    });
  });
  // The combat tracker rolls initiative with this; without it Foundry's formula is unset.
  register("initiative", () => {
    CONFIG.Combat.initiative.formula = "@initiativeDie + @skillTotals.initiative.total";
  });
  register("Exceptional Skill's die", registerExceptionalDie);
  register("tokens", registerTokens);
  register("companions", registerCompanions);
  register("floating sabers", registerSabers);
  register("kinetic combat", () => {
    registerKinetic();
    registerSabersWindow();
    registerRollPopup();
  });
  register("flanking", () => registerFlanking(redrawAttacks));
  register("conditions", registerConditions);
  register("hit point statuses", registerHpStates);
  register("dying", () => {
    Hooks.on("preUpdateActor" as never, onHitPoints as never);
    Hooks.on("updateActor" as never, ((actor: Actor.Implementation, _changed: object, _options: object, userId: string) => void endSustained(actor, userId)) as never);
    Hooks.on("combatTurnChange", (combat: Combat.Implementation, previous: { combatantId?: string | null }) => void onDyingTurn(combat, previous));
  });
  register("health labels", () => Hooks.once("ready", () => void addHealthLabels()));
  register("token art", registerTokenArt);
  register("appearance", registerAppearanceSettings);
  register("chat cards", () => {
    Hooks.on("renderChatMessageHTML", (message: ChatMessage.Implementation, html: HTMLElement) => renderCard(message, html));
    Hooks.on("controlToken", onControlToken);
    Hooks.on("getChatMessageContextOptions", onChatContextOptions as never);
  });
  register("dueling stance", () => {
    Hooks.on("createChatMessage", (message: ChatMessage.Implementation) => {
      void onReactionMessage(message);
      void onReactionChange(message);
    });
    Hooks.on("updateChatMessage", (message: ChatMessage.Implementation) => void onReactionChange(message));
    Hooks.on("combatTurnChange", (combat: Combat.Implementation, previous: unknown, current: { combatantId?: string | null }) => void onTurnChange(combat, previous, current));
    // Ending a combat starts every defender's count again (active GM, one writer).
    Hooks.on("deleteCombat", (combat: Combat.Implementation) => {
      if (game.users.activeGM?.isSelf) void resetDueling(combat.combatants.contents.flatMap((c) => (c.actor ? [c.actor as Actor.Implementation] : [])));
    });
  });
  // Attacks of Opportunity: the count starts again at the start of the actor's turn, and open sheets
  // redraw their switch when the turn, or who is fighting, changes (dice/opportunity.ts).
  register("attacks of opportunity", () => {
    Hooks.on("combatTurnChange", (combat: Combat.Implementation, _previous: unknown, current: { combatantId?: string | null }) => {
      void onOpportunityTurn(combat, current);
      redrawAttacks();
    });
    Hooks.on("createCombatant", redrawAttacks);
    Hooks.on("deleteCombatant", redrawAttacks);
    Hooks.on("deleteCombat", (combat: Combat.Implementation) => {
      if (game.users.activeGM?.isSelf) void resetOpportunities(combat.combatants.contents.flatMap((c) => (c.actor ? [c.actor as Actor.Implementation] : [])));
      redrawAttacks();
    });
  });
  // Combat Trance: Battle Strike's bonus comes back each round, or ends (dice/buffs.ts).
  register("combat trance", () => {
    Hooks.on("combatTurnChange", (combat: Combat.Implementation, previous: { round?: number | null }, current: { round?: number | null }) => void onTranceRound(combat, previous, current));
    for (const name of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) Hooks.on(name as never, ((effect: ActiveEffect.Implementation) => void onBuffChange(effect)) as never);
  });
  register("combat end", () => {
    Hooks.on("deleteCombat", (combat: Combat.Implementation) => void onCombatEnd(combat));
  });
  // A button in the Compendium sidebar opens the browser to drag from, and one in the Actors sidebar is the
  // GM's New Day.
  register("sidebar buttons", () => {
    registerBrowserSettings();
    Hooks.on("renderCompendiumDirectory", (_app: unknown, html: HTMLElement) => sidebarButton(html, "holocron-browser-button", "fa-book-open", "Compendium Browser", () => CompendiumBrowser.open()));
    Hooks.on("renderActorDirectory", (_app: unknown, html: HTMLElement) => {
      if (game.user.isGM) sidebarButton(html, "holocron-new-day", "fa-sun", "New Day", askNewDay);
    });
  });
  // Only the Dice Tray module calls this hook, on i18nInit.
  register("dice tray", () => {
    Hooks.on("dice-calculator.keymaps" as never, registerTray as never);
  });
  register("migrations", registerMigrations);
  // The system's API, for macros.
  register("api", () => {
    (game as unknown as Record<string, unknown>)["holocron"] = { longRest, newDay };
    Hooks.on("createChatMessage", onRestMessage);
  });
  console.log(`holocron | init, build ${HOLOCRON.buildId}`);
});
