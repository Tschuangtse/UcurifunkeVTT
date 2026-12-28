import { getTimelineApp } from "./state.js";
import { viewedCombat } from "../combat-scene.js";

let hovered;
export function refreshTimelineHover() {
  const app = getTimelineApp();
  const combatants = viewedCombat()?.combatants;
  const visible = Boolean(app?.rendered && !app.minimized && hovered && hovered.sceneId === globalThis.canvas?.scene?.id);
  for (const card of app?.element?.querySelectorAll("[data-combatant-id]") ?? []) {
    const combatant = combatants?.get?.(card.dataset.combatantId);
    card.classList.toggle("uq-token-hover", Boolean(visible && combatant?.tokenId === hovered.tokenId
      && (combatant.sceneId ?? combatant.token?.parent?.id) === hovered.sceneId));
  }
}
Hooks.on("hoverToken", (token, hover) => {
  hovered = hover && token.isVisible && !token.destroyed ? { tokenId: token.id, sceneId: token.document.parent.id } : undefined;
  refreshTimelineHover();
});
Hooks.on("canvasTearDown", () => { hovered = undefined; refreshTimelineHover(); });
