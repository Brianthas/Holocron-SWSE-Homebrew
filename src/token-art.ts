import { openSabers } from "./kinetic/sabers-window.ts";
import { linkOf, ownerOf } from "./kinetic/sabers.ts";
import { sizeLinked } from "./tokens.ts";

const SMALL_ART = "smallTokenArt";

type Drawn = { renderFlags: { set(flags: object): void } };

/**
 * A Small character fills a square like a Medium one, so its token's art is drawn smaller, as PF2e
 * does for size (Bryan, 2026-09-24). Worked out at each drawing; nothing is stored on the token.
 */
export function registerTokenArt(): void {
  class HolocronToken extends foundry.canvas.placeables.Token {
    /** A floating saber has no sheet: opening it opens the window that directs it (kinetic/sabers-window.ts). */
    override _canView(user: User.Implementation, event: never): boolean {
      return linkOf(this.document) ? this.document.testUserPermission(user, "OWNER") : super._canView(user, event);
    }
    override _onClickLeft2(event: never): void {
      const owner = ownerOf(this.document);
      if (owner) openSabers(owner);
      else super._onClickLeft2(event);
    }

    /** On top of the token's own scale. A token whose size is set by hand keeps its art as it is. */
    override _refreshMeshSizeAndScale(): void {
      super._refreshMeshSizeAndScale();
      const { mesh } = this;
      if (!mesh || (this.actor?.system as { size?: string } | undefined)?.size !== "small" || !sizeLinked(this.document)) return;
      const share = game.settings.get("holocron", SMALL_ART) / 100;
      mesh.width *= share;
      mesh.height *= share;
    }
  }
  CONFIG.Token.objectClass = HolocronToken as never;

  const redraw = (tokens: Iterable<Drawn>) => {
    for (const token of tokens) token.renderFlags.set({ refreshMesh: true });
  };
  game.settings.register("holocron", SMALL_ART, {
    name: "Small token art",
    hint: "How large a Small character's token art is drawn, in percent of its square. 100 draws it like a Medium one. A token whose size is set by hand is left alone.",
    scope: "world",
    config: true,
    type: new foundry.data.fields.NumberField({ required: true, nullable: false, min: 60, max: 100, step: 5, initial: 80 }),
    default: 80,
    onChange: () => { if (canvas.ready) redraw(canvas.tokens?.placeables ?? []); },
  } as never);

  // Core redraws a token for its own fields. The size comes from the actor's species.
  const onItem = (item: Item.Implementation) => {
    if (item.type === "species" && item.actor) redraw(item.actor.getActiveTokens() as Iterable<Drawn>);
  };
  for (const name of ["createItem", "updateItem", "deleteItem"]) Hooks.on(name as never, onItem as never);
  // The size link in the token's config.
  Hooks.on("updateToken", ((token: TokenDocument.Implementation, changed: { flags?: { holocron?: unknown } }) => {
    if (changed.flags?.holocron && token.object) redraw([token.object]);
  }) as never);
}
