import { escapeHtml, renderCheckCard } from "./check-card.js";
import { applyConditionEffects } from "./conditions.js";
import { prepareRoll, evaluateCheck } from "./checks.js";
import { postDiceMessage } from "./dice-message.js";
import { effectiveActor, actionTickCost } from "./effect-values.js";
import { combatForToken } from "./combat-scene.js";
import { isDefeated } from "./combat-rules.js";
import { getCombatantData, queueCombatMutation } from "./tick/data.js";
import { registerAutomation, requestAutomation, updateActorOnce } from "./automation-queue.js";

const key = name => String(name ?? "").toLocaleLowerCase("de").replaceAll("ß", "ss");
const sizes = ["winzig", "sehr klein", "klein", "mittel", "gross", "riesig", "gigantisch"];
export function sizeDifference(actor, target) {
  const size = actor => sizes.indexOf(key(actor.system.companionDetails?.find(r => r.name === "Größenklasse")?.value));
  const a = size(actor), b = size(target);
  return a < 0 || b < 0 ? 0 : a - b;
}
export function physicalProbe(actor, balance = false) {
  const name = balance ? "Balanceakte" : "Kraftakt";
  const skill = actor.system.skills?.find(s => key(s.name).endsWith(key(name)))
    ?? actor.system.skills?.find(s => key(s.name) === (balance ? "körperbeherrschung" : "athletik"));
  const codes = balance ? ["IN", "GE", "KK"] : ["GE", "KO", "KK"];
  const attributes = skill?.attributes?.length === 3 ? skill.attributes : codes.map(code => actor.system.attributes?.find(a => a.key === code));
  if (!attributes.every(Boolean)) throw new Error("Für diese körperliche Probe fehlen drei Attribute.");
  return { kind: "skill", combatContext: true, mode: "AT", group: "Körper", name, value: skill?.value ?? 0, attributes };
}
export function physicalFields(actor, check, difference = 0, choice = false) {
  const attributes = actor.system.attributes.filter(a => a.kind === "primary");
  return `${choice ? '<label>Abwehrprobe <select name="physicalChoice"><option value="kraft">Kraftakt</option><option value="balance">Balanceakte</option></select></label>' : ""}
    <div class="form-group"><label>Probenwert ${check.name}</label><input name="physicalValue" type="number" step="1" min="-100000" max="100000" value="${check.value}" required></div>
    ${check.attributes.map((selected, i) => `<div class="form-group"><label>Attribut ${i + 1}</label><select name="physical${i}">${attributes.map(a => `<option value="${escapeHtml(a.key)}" ${a.key === selected.key ? "selected" : ""}>${escapeHtml(a.name)}</option>`).join("")}</select></div>`).join("")}
    <div class="form-group"><label>Eigene Größenklassen minus gegnerische</label><input name="sizeDifference" type="number" step="1" min="-6" max="6" value="${difference}" required></div>`;
}
export function readPhysical(actor, check, fields) {
  const value = Number(fields.physicalValue), difference = Number(fields.sizeDifference);
  if (!Number.isSafeInteger(value) || Math.abs(value) > 100000 || !Number.isInteger(difference) || Math.abs(difference) > 6) throw new Error("Ungültiger Probenwert oder Größenunterschied.");
  const attributes = [0, 1, 2].map(i => actor.system.attributes.find(a => a.key === fields["physical" + i] && a.kind === "primary"));
  if (!attributes.every(Boolean)) throw new Error("Bitte drei gültige Attribute auswählen.");
  const penalty = Math.max(0, -difference) * 4;
  return { ...check, value: value - penalty, attributes, penalties: penalty ? [["Größenunterschied", penalty]] : [] };
}

const ramTarget = async message => {
  const exchange = message.getFlag("ucurifunke", "exchange");
  return exchange?.type === "ram" && !message.blind && !message.whisper.length && fromUuid(exchange.target);
};
registerAutomation("ramDefense", async request => {
  const { document: message, payload, user } = request;
  const token = await ramTarget(message), attack = message.getFlag("ucurifunke", "exchange");
  const c = token && combatForToken(token)?.combatants.find(c => c.tokenId === token.id);
  if (!c || isDefeated(c) || token.hidden || !user.isGM && !token.actor.testUserPermission(user, "OWNER")) throw new Error("Keine gültige Abwehr dieses Rammens möglich.");
  const responseId = "DF" + message.id.slice(0, 14);
  if (game.messages.has(responseId)) return false;
  const actor = effectiveActor(token.actor, token);
  let plan = request.plan;
  if (!plan) {
    const balance = payload.fields.physicalChoice === "balance";
    let check = readPhysical(actor, { ...physicalProbe(actor, balance), mode: "PA", reactive: true }, payload.fields);
    check = applyConditionEffects(actor, check, payload.situation ?? {});
    const penalty = Number(payload.penalty), bonus = Number(payload.bonus);
    if (![penalty, bonus].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 1000000)) throw new Error("Ungültige Erschwernis oder Erleichterung.");
    const roll = await new foundry.dice.Roll("3d20").evaluate(), dice = roll.dice[0].results.map(d => d.result);
    const result = evaluateCheck(check, dice, bonus - penalty);
    const wins = result.quality > attack.quality;
    const content = renderCheckCard(check, dice, { penalty, bonus }, { ...result, success: wins })
      + `<p>Vergleich gegen Rammen: ${attack.quality}. ${wins ? "Der Angreifer" : escapeHtml(token.name)} verliert den Vergleich und muss zu Boden gehen. Die Körperlage wird manuell gesetzt.</p>`;
    plan = await request.savePlan({ content, roll: roll.toJSON(), quality: result.quality, success: wins, ticks: actionTickCost(4, token, "ram-defense") });
  }
  await queueCombatMutation(c.parent, async () => {
    if (isDefeated(c)) throw new Error("Der Akteur ist inzwischen besiegt.");
    const data = getCombatantData(c);
    await updateActorOnce(c, "ram" + message.id, { "flags.ucurifunke.data": JSON.stringify({ ...data, ticks: data.ticks + plan.ticks, isWaiting: false }) });
  });
  const savedRoll = typeof plan.roll === "string" ? foundry.dice.Roll.fromJSON(plan.roll) : foundry.dice.Roll.fromData(plan.roll);
  await postDiceMessage(plan.content + `<p>Gebuchte Ticks: ${plan.ticks}</p>`, [savedRoll], {
    actor: token.actor, mode: "public", exchange: { type: "defense", attack: message.id, quality: plan.quality, success: plan.success } });
  return true;
}, { canRequest: async ({ user, document }) => {
  const target = await ramTarget(document);
  return Boolean(target?.actor?.testUserPermission(user, "OWNER"));
} });

const pending = new Set();
async function renderRam(message, html) {
  if (!message.isContentVisible) return;
  const token = await ramTarget(message);
  if (!token || !game.user.isGM && !token.actor.isOwner || game.messages.has("DF" + message.id.slice(0, 14))) return;
  const card = html.querySelector(".ucurifunke-check-card");
  if (!card || card.querySelector(".uq-ram-defense")) return;
  const button = document.createElement("button"); button.type = "button"; button.className = "uq-ram-defense";
  button.textContent = "Rammen abwehren"; button.disabled = pending.has(message.id);
  button.addEventListener("click", async () => {
    if (pending.has(message.id)) return;
    pending.add(message.id); button.disabled = true;
    try {
      const actor = effectiveActor(token.actor, token), base = physicalProbe(actor);
      const attacker = await fromUuid(message.getFlag("ucurifunke", "exchange").attacker);
      const options = await prepareRoll({ ...base, mode: "PA", reactive: true }, physicalFields(actor, base, attacker ? sizeDifference(actor, attacker) : 0, true), {
        actor, allowBlind: false,
        bindFields: root => root.querySelector('[name="physicalChoice"]').addEventListener("change", event => {
          const check = physicalProbe(actor, event.target.value === "balance");
          root.querySelector('[name="physicalValue"]').value = String(check.value);
          root.querySelector('[name="physicalValue"]').closest('.form-group').querySelector('label').textContent = "Probenwert " + check.name;
          check.attributes.forEach((a, i) => { root.querySelector(`[name="physical${i}"]`).value = a.key; });
        })
      });
      if (options) await requestAutomation("ramDefense", message.uuid, { fields: options.fields, penalty: options.penalty, bonus: options.bonus, situation: options.conditionSituation });
    } catch (error) { ui.notifications.error(error.message); }
    finally { pending.delete(message.id); button.disabled = game.messages.has("DF" + message.id.slice(0, 14)); }
  });
  card.append(button);
}
globalThis.Hooks?.on("renderChatMessageHTML", (message, html) => void renderRam(message, html));
