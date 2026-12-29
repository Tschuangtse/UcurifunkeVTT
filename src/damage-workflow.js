import { registerAutomation, requestAutomation, updateActorOnce,automationAuthority } from "./automation-queue.js";
import { resourceChange, resourceValue } from "./resource-updates.js";
import { forwardPartDamage } from "./segments.js";
import { armorProtection,canRespond } from "./combat-workflow.js";
import { effectiveActor } from "./effect-values.js";
import { SYSTEM_DIALOG_CLASSES } from "./appearance.js";
import { damageRecipients, netDamage } from "./damage-rules.js";
import { syncActorDefeat } from "./defeat.js";
import { addConditionOnce } from './combat-resolution.js';
import { stat } from './maneuver-rules.js';
import { planMovement } from './maneuver-decisions.js';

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
  const exchange=message.getFlag(scope,'exchange'),base=Math.max(0,message.rolls?.[0]?.total-(exchange.withoutAnsage?exchange.profile?.ansage??0:0));
  const damage = Math.max(0, Math.round(base*(exchange.scale??1))-(exchange.reduction??0));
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
  const exchange=message.getFlag(scope,'exchange'),profile=exchange.profile??{};
  if(profile.gear){
    const item=token.actor.items.get(payload.gearId),hardness=payload.armor,structure=payload.structure;
    if(!item||!Number.isInteger(hardness)||hardness<0||hardness>30||!Number.isInteger(structure)||structure<0||structure>3)throw Error('Bitte Gegenstand, Härte (0–30) und Struktur (0–3) prüfen.');
    netDamage(payload.damage,hardness);
    const loss=payload.damage>hardness&&structure>0?1:0;
    await updateActorOnce(item,'damage'+message.id,{'flags.ucurifunke.durability':{hardness,structure:structure-loss},...(structure-loss===0?{'system.carried':false,'system.equipped':false}:{})});
    await message.setFlag(scope,'damageApplication',{...offer,status:'applied',acceptedBy:user.id,net:loss,gearId:item.id,damage:payload.damage,armor:payload.armor});return true;
  }
  const originalNet = netDamage(payload.damage, payload.armor, payload.resistant === true);
  const net=profile.halfLife?Math.round(originalNet/2):originalNet;
  const plan = request.plan ?? await request.savePlan({ target: token.uuid, net,
    loss: Math.max(0, Math.min(net, resourceValue(token.actor, "LE").value)) });
  const receipt = "damage" + message.id;
  const source = "Kampfschaden · " + (message.speaker.alias || "Angriff")+(profile.names?.length?' · '+profile.names.join(', '):'');
  await updateActorOnce(token.actor, receipt, resourceChange(token.actor, "LE", -plan.net, source));
  if (token.actor.type === "bodypart" && plan.loss) await forwardPartDamage(token, plan.loss, receipt);
  await message.setFlag(scope, "damageApplication", { ...offer, status: "applied", acceptedBy: user.id, net: plan.net,damage:payload.damage,armor:payload.armor,resistant:payload.resistant===true });
  await syncActorDefeat(token.actor);
  const root=game.messages.get(exchange.attack);if(root)await planMovement(root,canRespond(root));
  if(profile.halfLife&&originalNet>stat(token.actor,'WS'))await addConditionOnce(token.actor,message,'Benommen');
  if(profile.halfLife&&originalNet>stat(token.actor,'KO')||profile.knockout==='TP'&&payload.damage>stat(token.actor,'KO'))await token.actor.toggleStatusEffect('unconscious',{active:true});
  return true;
}, { canRequest: receiverPermission });

registerAutomation("damageDismiss", async ({ document: message, user }) => {
  const offer = offerOf(message);
  if (!offer || offer.status !== "pending") return false;
  const token = await fromUuid(offer.target);
  if (!validTarget(token) || !user.isGM && !recipients(token).includes(user.id)) throw new Error("Keine Berechtigung.");
  const dismissed = [...new Set([...(offer.dismissed ?? []), user.id])];
  await message.setFlag(scope, "damageApplication", { ...offer, dismissed,
    status: recipients(token).every(id => dismissed.includes(id)) ? message.getFlag(scope,'exchange')?.automatic?'paused':"cancelled" : "pending" });
  return true;
}, { canRequest: receiverPermission });
registerAutomation('damageResume',async({document:message})=>{
  const offer=offerOf(message);if(offer?.status==='paused')await message.setFlag(scope,'damageApplication',{...offer,status:'pending',dismissed:[]});
},{canRequest:receiverPermission});

async function showOffer(message) {
  const offer = offerOf(message);
  if (!offer || offer.status !== "pending" || offer.dismissed?.includes(game.user.id) || offers.has(message.id)) return;
  const token = await fromUuid(offer.target);
  if (!validTarget(token) || !recipients(token).includes(game.user.id)) return;
  const state = {}; offers.set(message.id, state);
  try {
    const profile=message.getFlag(scope,'exchange')?.profile??{},gear=profile.gear;
    const items=gear?token.actor.items.filter(i=>i.type==='weapon'||i.type==='equipment'):[];
    const first=items.find(i=>/schild/i.test(i.name))??items[0],durability=first?.getFlag(scope,'durability')??{hardness:0,structure:3};
    const armor = gear?durability.hardness:Math.max(0,armorProtection(effectiveActor(token.actor, token))-(profile.ignoreArmor?profile.physicalArmor??0:0));
    const result = await foundry.applications.api.DialogV2.input({
      classes: SYSTEM_DIALOG_CLASSES, window: { title: "Schaden hinzufügen · " + token.name },
      position: { width: 480 }, modal: true, rejectClose: false,
      content: `<p>Der Schaden wird erst mit der Bestätigung übernommen.</p>
        ${gear?`<label class="form-group"><span>Betroffener Gegenstand</span><select name="gearId">${items.map(i=>`<option value="${i.id}" ${i===first?'selected':''}>${i.name.replaceAll('<','&lt;')}</option>`).join('')}</select></label><p class="hint">Härte prüfen. Ein Überschreiten kostet einen Strukturpunkt; die LE bleibt unverändert.</p><label class="form-group"><span>Verbleibende Struktur</span><input name="structure" type="number" min="0" max="3" step="1" value="${durability.structure}" required></label>`:''}
        <div class="form-group"><label>Schadensmenge (Trefferpunkte)</label><input name="damage" type="number" min="0" max="1000000" step="1" required value="${offer.damage}"></div>
        <div class="form-group"><label>${gear?'Härte':'Gesamtrüstschutz'}</label><input name="armor" type="number" min="0" max="${gear?30:1000000}" step="1" required value="${armor}"></div>
        ${gear?'':'<label><input name="resistant" type="checkbox"> Resistent gegen Schadensart</label>'}
        <p>${gear?'Strukturverlust':'Netto-Schaden'}: <strong data-net-damage></strong></p>`,
      ok: { label: "Schaden übernehmen" },
      render: (_event, dialog) => {
        state.app = dialog;
        if(gear)dialog.element.querySelector('[name=gearId]').addEventListener('change',event=>{const d=token.actor.items.get(event.target.value)?.getFlag(scope,'durability')??{hardness:0,structure:3};dialog.element.querySelector('[name=armor]').value=d.hardness;dialog.element.querySelector('[name=structure]').value=d.structure;});
        const refresh = () => {
          const form = dialog.element.querySelector("form");
          try {const raw=netDamage(Number(form.elements.damage.value),Number(form.elements.armor.value),form.elements.resistant?.checked??false);
            dialog.element.querySelector("[data-net-damage]").textContent=gear?Number(Number(form.elements.damage.value)>Number(form.elements.armor.value)):profile.halfLife?Math.round(raw/2):raw; }
          catch { dialog.element.querySelector("[data-net-damage]").textContent = "—"; }
        };
        dialog.element.addEventListener("input", refresh); refresh();
      }
    });
    if (!game.messages.has(message.id) || offerOf(message)?.status !== "pending") return;
    if (!result) await requestAutomation("damageDismiss", message.uuid);
    else await requestAutomation("damageAccept", message.uuid, { damage: Number(result.damage), armor: Number(result.armor),
      resistant: [true, "on", "true", 1].includes(result.resistant),gearId:result.gearId,structure:Number(result.structure) });
  } catch (error) { ui.notifications.error(error.message); }
  finally { offers.delete(message.id); }
}

export function renderDamageApplication(message, html) {
  if (!publicDamage(message) || !message.isContentVisible) return;
  const card = html.querySelector(".ucurifunke-check-card");
  const offer = offerOf(message);
  if(offer?.status==='applied'&&card){
    const gear=message.getFlag(scope,'exchange')?.profile?.gear;
    const footer=card.querySelector('[data-damage-result], footer');if(footer)footer.textContent=(gear?'Strukturverlust: ':'Schadenspunkte: ')+offer.net;
    const tp=card.querySelector('[data-damage-tp]');if(tp&&offer.damage!=null)tp.textContent='Übernommene Trefferpunkte: '+offer.damage;
    const armor=card.querySelector('[data-damage-armor]');if(armor&&offer.armor!=null)armor.textContent=(gear?'Härte: ':'Rüstungsschutz: ')+offer.armor;
    if(!gear&&typeof offer.resistant==='boolean'){let resistance=card.querySelector('[data-damage-resistance]');if(!resistance){resistance=document.createElement('div');resistance.dataset.damageResistance='';footer?.before(resistance);}resistance.textContent='Resistenz: '+(offer.resistant?'Ja':'Nein');}
  }

  card?.querySelector('.uq-damage-resume')?.remove();
  if(offer?.status==='paused'){
    const token=foundry.utils.fromUuidSync(offer.target);
    if(token&&recipients(token).includes(game.user.id)){const link=document.createElement('a');link.className='uq-damage-resume';link.href='#';link.textContent='Schadensdialog für '+token.name+' erneut öffnen';link.addEventListener('click',event=>{event.preventDefault();void requestAutomation('damageResume',message.uuid);});card?.append(link);}
  }
  if (!card || !game.user.isGM && message.author?.id !== game.user.id) return;
  card.querySelector(".uq-damage-apply")?.remove();
  const button = document.createElement("button"); button.type = "button"; button.className = "uq-damage-apply";
  button.disabled = Boolean(offer) || requesting.has(message.id);
  button.textContent = offer?.status === "applied" ? "Schaden übernommen" : offer?.status === "cancelled" ? "Schadensübernahme abgebrochen"
    : offer?.status==='paused'?"Schadensübernahme pausiert":offer ? "Schadensübernahme angefragt" : "Schaden hinzufügen";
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
function resumeDamageOffer(message){
  refreshOffers(message);
  const exchange=message.getFlag(scope,'exchange');
  if(!offerOf(message)&&publicDamage(message)&&exchange?.automatic&&exchange.target&&(message.author?.id===game.user.id||automationAuthority()))void requestAutomation('damageOffer',message.uuid,{target:exchange.target}).catch(error=>ui.notifications.error(error.message));
}
Hooks.on("createChatMessage", resumeDamageOffer);
Hooks.on("updateChatMessage", refreshOffers);
Hooks.on("deleteChatMessage", message => void offers.get(message.id)?.app?.close());
Hooks.once("ready", () => { for (const message of game.messages) {void showOffer(message);if(publicDamage(message))resumeDamageOffer(message);} });
Hooks.on("userConnected", () => { for (const message of game.messages) void showOffer(message); });
