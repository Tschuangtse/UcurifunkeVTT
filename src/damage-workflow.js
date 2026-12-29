import { registerAutomation, requestAutomation, updateActorOnce } from "./automation-queue.js";
import { resourceChange, resourceValue } from "./resource-updates.js";
import { forwardPartDamage } from "./segments.js";
import { armorProtection } from "./combat-workflow.js";
import { effectiveActor } from "./effect-values.js";
import { SYSTEM_DIALOG_CLASSES } from "./appearance.js";
import { damageRecipients, netDamage } from "./damage-rules.js";
import { syncActorDefeat } from "./defeat.js";

const scope = "ucurifunke";
const offers = new Map(), requesting = new Set();
const offerOf = message => message.getFlag(scope, "damageApplication");
const recipients = token => damageRecipients(token, game.users, game.users.activeGM);
const publicDamage = message => message.documentName === "ChatMessage" && message.getFlag(scope, "exchange")?.type === "damage"
  && !message.blind && !message.whisper.length;
const validTarget = target => target?.documentName === "Token" && target.actor && target.actor.type !== "object"
  && resourceValue(target.actor, "LE") != null;

async function receiverPermission({ user, document }) {
  const offer = offerOf(document);
  const token = offer?.target && await fromUuid(offer.target);
  return publicDamage(document) && validTarget(token) && recipients(token).includes(user.id);
}

registerAutomation("damageOffer", async ({ document: message, payload, user }) => {
  if (!publicDamage(message) || !user.isGM && message.author?.id !== user.id) throw new Error("Diese Schadenskarte gehört nicht dir.");
  if (offerOf(message)) return false;
  const token = await fromUuid(payload.target);
  if (!validTarget(token) || token.hidden && !user.isGM) throw new Error("Bitte ein sichtbares Ziel mit Lebensenergie markieren.");
  const damage = Math.max(0, message.rolls?.[0]?.total);
  netDamage(damage, 0);
  await message.setFlag(scope, "damageApplication", { target: token.uuid, damage, status: "pending", dismissed: [] });
  return true;
});

registerAutomation("damageAccept", async request => {
  const { document: message, payload, user } = request;
  const offer = offerOf(message);
  if (!offer || offer.status !== "pending") return false;
  const token = await fromUuid(offer.target);
  if (!validTarget(token) || !user.isGM && !recipients(token).includes(user.id)) throw new Error("Keine Berechtigung für diese Schadensübernahme.");
  const net = netDamage(payload.damage, payload.armor, payload.resistant === true);
  const plan = request.plan ?? await request.savePlan({ target: token.uuid, net,
    loss: Math.max(0, Math.min(net, resourceValue(token.actor, "LE").value)) });
  const receipt = "damage" + message.id;
  const source = "Kampfschaden · " + (message.speaker.alias || "Angriff");
  await updateActorOnce(token.actor, receipt, resourceChange(token.actor, "LE", -plan.net, source));
  if (token.actor.type === "bodypart" && plan.loss) await forwardPartDamage(token, plan.loss, receipt);
  await message.setFlag(scope, "damageApplication", { ...offer, status: "applied", acceptedBy: user.id, net: plan.net });
  await syncActorDefeat(token.actor);
  return true;
}, { canRequest: receiverPermission });

registerAutomation("damageDismiss", async ({ document: message, user }) => {
  const offer = offerOf(message);
  if (!offer || offer.status !== "pending") return false;
  const token = await fromUuid(offer.target);
  if (!validTarget(token) || !user.isGM && !recipients(token).includes(user.id)) throw new Error("Keine Berechtigung.");
  const dismissed = [...new Set([...(offer.dismissed ?? []), user.id])];
  await message.setFlag(scope, "damageApplication", { ...offer, dismissed,
    status: recipients(token).every(id => dismissed.includes(id)) ? "cancelled" : "pending" });
  return true;
}, { canRequest: receiverPermission });

async function showOffer(message) {
  const offer = offerOf(message);
  if (!offer || offer.status !== "pending" || offer.dismissed?.includes(game.user.id) || offers.has(message.id)) return;
  const token = await fromUuid(offer.target);
  if (!validTarget(token) || !recipients(token).includes(game.user.id)) return;
  const state = {}; offers.set(message.id, state);
  try {
    const armor = armorProtection(effectiveActor(token.actor, token));
    const result = await foundry.applications.api.DialogV2.input({
      classes: SYSTEM_DIALOG_CLASSES, window: { title: "Schaden hinzufügen · " + token.name },
      position: { width: 480 }, modal: true, rejectClose: false,
      content: `<p>Der Schaden wird erst mit der Bestätigung übernommen.</p>
        <div class="form-group"><label>Schadensmenge (Trefferpunkte)</label><input name="damage" type="number" min="0" max="1000000" step="1" required value="${offer.damage}"></div>
        <div class="form-group"><label>Gesamtrüstschutz</label><input name="armor" type="number" min="0" max="1000000" step="1" required value="${armor}"></div>
        <label><input name="resistant" type="checkbox"> Resistent gegen Schadensart</label>
        <p>Netto-Schaden: <strong data-net-damage></strong></p>`,
      ok: { label: "Schaden übernehmen" },
      render: (_event, dialog) => {
        state.app = dialog;
        const refresh = () => {
          const form = dialog.element.querySelector("form");
          try { dialog.element.querySelector("[data-net-damage]").textContent = netDamage(
            Number(form.elements.damage.value), Number(form.elements.armor.value), form.elements.resistant.checked); }
          catch { dialog.element.querySelector("[data-net-damage]").textContent = "—"; }
        };
        dialog.element.addEventListener("input", refresh); refresh();
      }
    });
    if (!game.messages.has(message.id) || offerOf(message)?.status !== "pending") return;
    if (!result) await requestAutomation("damageDismiss", message.uuid);
    else await requestAutomation("damageAccept", message.uuid, { damage: Number(result.damage), armor: Number(result.armor),
      resistant: [true, "on", "true", 1].includes(result.resistant) });
  } catch (error) { ui.notifications.error(error.message); }
  finally { offers.delete(message.id); }
}

export function renderDamageApplication(message, html) {
  if (!publicDamage(message) || !message.isContentVisible) return;
  const card = html.querySelector(".ucurifunke-check-card");
  if (!card || !game.user.isGM && message.author?.id !== game.user.id) return;
  card.querySelector(".uq-damage-apply")?.remove();
  const offer = offerOf(message);
  const button = document.createElement("button"); button.type = "button"; button.className = "uq-damage-apply";
  button.disabled = Boolean(offer) || requesting.has(message.id);
  button.textContent = offer?.status === "applied" ? "Schaden übernommen" : offer?.status === "cancelled" ? "Schadensübernahme abgebrochen"
    : offer ? "Schadensübernahme angefragt" : "Schaden hinzufügen";
  button.addEventListener("click", async () => {
    if (offerOf(message) || requesting.has(message.id)) return;
    const targets = [...game.user.targets];
    if (targets.length !== 1) { ui.notifications.warn("Bitte genau ein Token als Ziel markieren."); return; }
    requesting.add(message.id); button.disabled = true;
    try { await requestAutomation("damageOffer", message.uuid, { target: targets[0].document.uuid }); }
    catch (error) { ui.notifications.error(error.message); }
    finally { requesting.delete(message.id); button.disabled = Boolean(offerOf(message)); }
  });
  card.append(button);
}

function refreshOffers(message) {
  if (!message) return;
  for (const html of document.querySelectorAll(`[data-message-id="${message.id}"]`)) renderDamageApplication(message, html);
  const offer = offerOf(message);
  if (offer?.status !== "pending") void offers.get(message.id)?.app?.close();
  else void showOffer(message);
}
Hooks.on("renderChatMessageHTML", renderDamageApplication);
Hooks.on("createChatMessage", refreshOffers);
Hooks.on("updateChatMessage", refreshOffers);
Hooks.on("deleteChatMessage", message => void offers.get(message.id)?.app?.close());
Hooks.once("ready", () => { for (const message of game.messages) void showOffer(message); });
Hooks.on("userConnected", () => { for (const message of game.messages) void showOffer(message); });
