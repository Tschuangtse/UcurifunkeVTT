import { actionTickCost } from "../effect-values.js";
import { SYSTEM_DIALOG_CLASSES } from "../appearance.js";
import { t } from "./i18n.js";
import { getCombatantData, queueCombatMutation, setCombatantData, isNormalizationAuthority } from "./data.js";
import { COMPLEX_ACTION_INTERVAL, isComplexActionDuration } from "./complexActionData.js";
import { ownTurn, isDefeated } from "../combat-rules.js";
import { viewedCombat } from "../combat-scene.js";
import { registerAutomation, requestAutomation } from "../automation-queue.js";

const pendingUpdates = new WeakSet();
const pendingDialogs = new WeakSet();

function escapeChatText(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

async function announceComplexAction(combatant, name, outcome) {
  const actorName = combatant.name ?? combatant.actor?.name ?? t("combatant");
  try {
    const ChatMessage = foundry.documents.ChatMessage;
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: combatant.actor, token: combatant.token, alias: actorName }),
      content: t(outcome, { actor: escapeChatText(actorName), action: escapeChatText(name) }),
      flags: { "ucurifunke": { actionOutcome: { outcome, actor: actorName, action: name } } }
    });
  } catch (error) {
    console.error("Tick Based Combat | Could not post complex action outcome", error);
    ui.notifications?.warn(t("chatFailed"));
  }
}

function stepDuration(target, direction) {
  const input = target.closest(".tick-combat-duration")?.querySelector('input[name="duration"]');
  if (!input) return;
  input.stepUp(direction);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

export function canManageComplexAction(combatant) {
  return Boolean(combatant && combatant.parent === viewedCombat() && !combatant.hidden
    && !combatant.token?.hidden && !isDefeated(combatant)
    && (game.user?.isGM || combatant.isOwner));
}

export function getSelectedCombatant() {
  const controlled = globalThis.canvas?.tokens?.controlled ?? [];
  if (controlled.length !== 1) return null;
  const token = controlled[0];
  return viewedCombat()?.combatants?.find(combatant => combatant.tokenId === token.id
    && combatant.sceneId === token.document?.parent?.id) ?? null;
}

async function performComplexAction(combatant, operation, { name, duration, actionId='complex' } = {}) {
  return queueCombatMutation(combatant.parent, async () => {
    if (!ownTurn(combatant, { allowComplex: operation !== "begin" })) return false;
    const data = getCombatantData(combatant);
    if (operation === "begin") {
      name = String(name ?? "").trim();
      if(!['complex','reload'].includes(actionId))throw Error('Ungültige komplexe Handlung.');
      if (data.complexAction || !name || !isComplexActionDuration(duration)) return false;
      // Reload modifiers affect the complete action once, not every eight-tick
      // continuation. The committed total then uses the normal partial steps.
      if(actionId==='reload')duration=Math.max(8,actionTickCost(duration,combatant.token,'reload'));
      if(!isComplexActionDuration(duration))throw Error('Ungültige Gesamtdauer der komplexen Handlung.');
      const interval = Math.min(COMPLEX_ACTION_INTERVAL, duration);
      await setCombatantData(combatant, { ...data, ticks: actionId==='reload'?interval:actionTickCost(interval, combatant.token, actionId),
        isWaiting: false, complexAction: duration > interval ? { name, duration, spent: interval,...(actionId==='reload'?{actionId}: {}) } : null });
      if (duration === interval) await announceComplexAction(combatant, name, "actionFinished");
    } else if (operation === "advance") {
      if (!data.complexAction) return false;
      const action = data.complexAction, interval = Math.min(COMPLEX_ACTION_INTERVAL, action.duration - action.spent);
      const spent = action.spent + interval;
      await setCombatantData(combatant, { ...data, ticks: action.actionId==='reload'?interval:actionTickCost(interval, combatant.token,"complex"),
        complexAction: spent < action.duration ? { ...action, spent } : null });
      if (spent === action.duration) await announceComplexAction(combatant, action.name, "actionFinished");
    } else if (operation === "cancel") {
      if (!data.complexAction) return false;
      await setCombatantData(combatant, { ...data, complexAction: null });
      await announceComplexAction(combatant, data.complexAction.name, "actionCancelled");
    } else throw new Error("Unbekannte komplexe Handlung.");
    return true;
  });
}
registerAutomation("complexAction", async ({ document, payload }) => {
  if (document.documentName !== "Combatant") throw new Error("Ungültiger Kampfteilnehmer.");
  return performComplexAction(document, payload.operation, payload);
});
async function requestComplexAction(combatant, operation, payload = {}) {
  if (!canManageComplexAction(combatant) || pendingUpdates.has(combatant)
    || !ownTurn(combatant, { allowComplex: operation !== "begin" })) return false;
  pendingUpdates.add(combatant);
  try {
    if (isNormalizationAuthority()) return await performComplexAction(combatant, operation, payload);
    return await requestAutomation("complexAction", combatant.uuid, { ...payload, operation });
  } finally { pendingUpdates.delete(combatant); }
}
export function beginComplexAction(combatant, { name, duration, actionId='complex' }) {
  return requestComplexAction(combatant, "begin", { name, duration, actionId });
}
export function canAdvanceComplexAction(combatant) {
  return canManageComplexAction(combatant) && Boolean(getCombatantData(combatant).complexAction)
    && ownTurn(combatant, { allowComplex: true });
}
export function advanceComplexAction(combatant) { return requestComplexAction(combatant, "advance"); }
export function cancelComplexAction(combatant) { return requestComplexAction(combatant, "cancel"); }

export async function promptComplexAction() {
  const combatant = getSelectedCombatant();
  if (!canManageComplexAction(combatant) || !ownTurn(combatant)) {
    ui.notifications?.warn(t("selectToken"));
    return false;
  }
  if (getCombatantData(combatant).complexAction) {
    ui.notifications?.warn(t("alreadyActing"));
    return false;
  }
  if (pendingDialogs.has(combatant)) return false;
  pendingDialogs.add(combatant);
  try {
    // DialogV2 requires an attribute-free outer div.
    const content = document.createElement("div");
    content.innerHTML = `<div class="tick-combat-dialog"><div class="tick-combat-fields">
      <label class="tick-combat-field"><span>${t("action")}</span>
        <input name="name" type="text" required autofocus autocomplete="off">
      </label>
      <label class="tick-combat-field"><span>${t("duration")}</span>
        <span class="tick-combat-duration">
          <input class="tick-combat-duration-input" name="duration" aria-label="${t("duration")}" type="number" min="1" max="1000000" step="1" value="8" required>
          <button type="button" class="tick-combat-duration-step" data-action="increaseComplexDuration" title="${t("increaseDuration")}" aria-label="${t("increaseDuration")}"><i class="fa-solid fa-caret-up" aria-hidden="true"></i></button>
          <button type="button" class="tick-combat-duration-step" data-action="decreaseComplexDuration" title="${t("decreaseDuration")}" aria-label="${t("decreaseDuration")}"><i class="fa-solid fa-caret-down" aria-hidden="true"></i></button>
        </span>
      </label>
    </div></div>`;
    const result = await foundry.applications.api.DialogV2.input({
      classes: SYSTEM_DIALOG_CLASSES,
      window: { title: t("complexAction") },
      content, modal: true, rejectClose: false,
      actions: {
        increaseComplexDuration: (_event, target) => stepDuration(target, 1),
        decreaseComplexDuration: (_event, target) => stepDuration(target, -1)
      },
      ok: { label: t("beginAction"), icon: "fa-solid fa-hourglass-start" }
    });
    if (!result) return false;
    const name = String(result.name ?? "").trim();
    const duration = Number(result.duration);
    if (!name || !isComplexActionDuration(duration)) {
      ui.notifications?.warn(t("invalidAction"));
      return false;
    }
    if (getSelectedCombatant() !== combatant) return false;
    return await beginComplexAction(combatant, { name, duration });
  } finally { pendingDialogs.delete(combatant); }
}
