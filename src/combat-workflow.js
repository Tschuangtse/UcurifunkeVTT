import { effectiveActor, actionTickCost } from "./effect-values.js";
import { SYSTEM_DIALOG_CLASSES } from "./appearance.js";
import { escapeHtml } from "./check-card.js";
import { dodgeCheck, postRoll, prepareRoll, weaponCheck } from "./checks.js";
import { getCombatantInfo, getCombatantData, queueCombatMutation } from "./tick/data.js";
import { applyConditionEffects } from "./conditions.js";
import { postDiceMessage } from "./dice-message.js";
import { viewedCombat, encounterSceneId } from "./combat-scene.js";
import { combatPosture } from "./combat-posture.js";
import { damageRecipients } from "./damage-rules.js";
import { registerAutomation, requestAutomation, updateActorOnce } from "./automation-queue.js";
import { actionRuleError } from "./combat-rules.js";
import { incomingDamage, combatOutcome } from './maneuver-rules.js';
import { applyCombatOptions, combatProfile } from './combat-options.js';
import { hiddenAttackData } from './hidden-combat.js';

const pending = new Set();
const defenseDialogs = new Map();

export const dodgeFields = `<div class="uq-dodge-fields">
  <label><input type="checkbox" name="surrounded"> Umzingelt?</label>
  <label><input type="checkbox" name="running"> Seit dem letzten eigenen Zug gerannt</label>
  <label>Körperlage <select name="posture"><option value="0">Stehend</option><option value="2">Kniend</option><option value="4">Liegend</option></select></label>
  <label>Beengte Umgebung <select name="cramped"><option value="0">Kein Abzug</option><option value="2">−2</option><option value="4">−4</option></select></label>
  <p data-dodge-blocked hidden>Umzingelte Akteure können nicht ausweichen.</p>
</div>`;
export const dodgeFieldsFor = actor => dodgeFields.replace(`value="${combatPosture(actor)}">`, `value="${combatPosture(actor)}" selected>`);

export function dodgeOptions(fields, ticks) {
  if ([true, "on", "true", 1].includes(fields?.surrounded)) {globalThis.ui?.notifications?.warn('Umzingelte Akteure können nicht ausweichen.');return null;}
  return { ticks, running: [true, "on", "true", 1].includes(fields.running),
    posture: Number(fields.posture), cramped: Number(fields.cramped) };
}

export function selectedAttackTarget(actor, check) {
  if (!["AT", "FK"].includes(check.mode)) return null;
  const targets = [...(globalThis.game?.user?.targets ?? [])];
  if (targets.length !== 1) return null;
  const { document, actor: defender } = targets[0];
  const self = actor.token?.uuid ?? globalThis.canvas?.tokens?.controlled?.find(token => token.actor?.uuid === actor.uuid)?.document.uuid;
  return document?.uuid && !document.hidden && defender && document.uuid !== self
    ? { uuid: document.uuid, name: document.name } : null;
}

export function linkAttack(actor, check, target, damage, bookedTicks) {
  const exchange = ["AT", "FK"].includes(check.mode) && { type: "attack", mode: check.mode, ...(check.actionId ? {action:check.actionId}:{}), ...(target ? { target: target.uuid, defenseDialog: true } : {}), attacker: actor.uuid, damage: damage || "" };
  return { ...check, bookedTicks, ...(target ? { targetName: target.name } : {}), ...(exchange ? { exchange } : {}) };
}

export function damageFormula(input) {
  const value = String(input ?? "").replace(/\s+/g, "").replaceAll("−", "-");
  const terms = value.match(/[+-]?[^+-]+/g) ?? [];
  if (!terms.length || terms.length > 8 || terms.join("") !== value) return null;
  const valid = /^[+-]?(?:\d{1,4}|(?:[1-9]\d?)?[wd](?:3|4|6|8|10|12|20|100))$/i;
  if (!terms.every((term, index) => valid.test(term) && (index === 0 || /^[+-]/.test(term)))) return null;
  return terms.map(term => term.replace(/(^[+-]?)[wd]/i, (_match, sign) => sign + "1d").replace(/w/i, "d")).join("");
}

export function armorProtection(actor) {
  return (actor.system.naturalArmor ?? 0) + (actor.system.companionArmor ?? actor.items
    .filter(item => item.system.group === "Rüstung" && item.system.equipped && item.system.carried)
    .reduce((total, item) => total + Math.max(0, item.system.protection), 0));
}

function exchangeData(message) {
  return message.getFlag("ucurifunke", "exchange");
}

export function canRespond(message) {
  const attack = hiddenAttackData(message);
  if (attack?.type !== "attack" || attack.fumble || !attack.success&&!attack.critical || !attack.secretAttack&&!(attack.quality >= 0)&&!attack.critical&&!attack.misfireHit || !message.isContentVisible || message.blind || message.whisper.length) return null;
  const target = attack.target && foundry.utils.fromUuidSync(attack.target);
  const token = target?.actor && !target.hidden ? target : null;
  const responses = game.messages.filter(other => !other.blind && !other.whisper.length && exchangeData(other)?.attack === message.id).map(exchangeData);
  const defense = responses.find(response => response.type === "defense");
  const intervened = responses.some(response => response.type === "intervention" && response.success);
  const damage = responses.some(response => response.type === "damage");
  const attacker = foundry.utils.fromUuidSync(attack.attacker);
  const defender=token&&effectiveActor(token.actor,token);
  return { attack, token, defender, attacker,sourceToken:attack.attackerToken?foundry.utils.fromUuidSync(attack.attackerToken):attacker?.token, defense, intervened, damage,
    damageRule:attack.secretAttack?(message.getFlag('ucurifunke','hiddenResolution')??exchangeData(message).hiddenResolution)?.rule??{scale:0}:incomingDamage({attack,defense,attacker,defender}),
    claim: message.getFlag("ucurifunke", "defenseClaim"),
    canDefend: Boolean(token && !attack.successOnly && !message.blind && !message.whisper.length&&(attack.action!=='approach'||parryChecks(defender).length)) };
}

export function allowed(state, action) {
  if (!state) return false;
  if (["parry", "dodge", "skip"].includes(action) && (state.intervened || state.claim && state.claim.user !== game.user.id)) return false;
  if (action === "dodge") return state.attack.action !== "approach" && state.canDefend && !state.damage && !state.defense && state.attack.mode === "AT" && (state.attack.secretAttack||Number.isInteger(state.attack.quality))
    && Boolean(dodgeCheck(state.defender)) && Boolean(reactionCombatant(state.token))
    && (game.user.isGM || state.defender.isOwner);
  if (action === "parry" || action === "skip") return (action!=='skip'||state.attack.action!=='approach')&&state.canDefend && !state.damage && !state.defense && (game.user.isGM || state.defender.isOwner);
  return action === "damage" && state.attack.action !== "approach" && (state.damageRule?.scale??(!state.defense?.success?1:0))>0 && !state.attack.profile?.noDamage && !state.intervened && !state.damage
    && (!state.canDefend || Boolean(state.defense))
    && (game.user.isGM || state.attacker?.isOwner);
}

const defenseRecipients = state => state?.token ? damageRecipients(state.token, game.users, game.users.activeGM) : [];
const defenseOpen = state => Boolean(state?.canDefend && !state.defense && !state.damage && !state.intervened);
const canOfferDefense = state => defenseOpen(state) && !state.claim && defenseRecipients(state).includes(game.user.id);
export function parryChecks(defender) {
  // Weapon sets and the "Dabei" switch store active weapons in carried;
  // equipped is the separate armor "Angelegt" switch, not a weapon selector.
  return defender.items.filter(item => item.type === "weapon" && item.system.carried && !item.system.assignedCarrier)
    .map(item => weaponCheck(defender, item, "PA")).filter(Boolean);
}
const mayClaimDefense = async ({ user, document }) => {
  const attack = exchangeData(document);
  const token = attack?.type === "attack" && foundry.utils.fromUuidSync(attack.target);
  return Boolean(document.documentName === "ChatMessage" && !document.blind && !document.whisper.length
    && token?.actor && (user.isGM || token.actor.testUserPermission(user, "OWNER")));
};
registerAutomation("claimDefense", async ({ document, user, id }) => {
  const state = canRespond(document);
  if (!defenseOpen(state) || state.claim) return false;
  await document.setFlag("ucurifunke", "defenseClaim", { user: user.id, id });
  return id;
}, { canRequest: mayClaimDefense });
registerAutomation("releaseDefense", async ({ document, payload, user }) => {
  const claim = document.getFlag("ucurifunke", "defenseClaim");
  if (claim?.user === user.id && claim.id === payload.id) await document.unsetFlag("ucurifunke", "defenseClaim");
}, { canRequest: mayClaimDefense });
registerAutomation("bookDefense", async request => {
  const { document, payload, user } = request, state = canRespond(document);
  if (!defenseOpen(state) || state.claim?.user !== user.id) throw new Error("Die Abwehr ist nicht mehr verfügbar.");
  if (!["parry", "parry-maneuver", "dodge"].includes(payload.action) || !Number.isInteger(payload.ticks) || payload.ticks < 0 || payload.ticks > 1000000)
    throw new Error("Ungültige Tickkosten für die Abwehr.");
  const combatant = reactionCombatant(state.token);
  if (!combatant) throw new Error("Kein laufender Kampf für den Verteidiger.");
  const ticks = request.plan?.ticks ?? (payload.fixed?payload.ticks:actionTickCost(payload.ticks, state.token, payload.action));
  if (!Number.isSafeInteger(ticks) || ticks < 0 || ticks > 1000000) throw new Error("Ungültige Tickkosten durch Effekte.");
  if (!request.plan) await request.savePlan({ ticks });
  await queueCombatMutation(combatant.parent, async () => {
    const error = actionRuleError(combatant, { kind: "reaction",id:payload.action });
    if (error) throw new Error(error);
    const data = getCombatantData(combatant);
    await updateActorOnce(combatant, "defense" + document.id, { "flags.ucurifunke.data": JSON.stringify({ ...data, ticks: data.ticks + ticks, isWaiting: false }) });
  });
  return ticks;
}, { canRequest: mayClaimDefense });

export async function offerDefense(message) {
  const state = canRespond(message);
  if (!canOfferDefense(state) || defenseDialogs.has(message.id)) return;
  const entry = {}; defenseDialogs.set(message.id, entry);
  try {
    const choices = [["parry", "Parade würfeln", "shield-halved"], ["dodge", "Ausweichen", "person-running"], ["skip", "Auf Abwehr verzichten", "ban"]]
      .filter(([action]) => allowed(state, action) && (action==='skip'||!(state.token.getFlag('ucurifunke','effects')??[]).some(e=>e.blocks?.some(b=>['all','defensive'].includes(b)))) && (action !== "parry" || parryChecks(state.defender).length));
    if(!choices.length)return;
    const action = await foundry.applications.api.DialogV2.wait({
      classes: [...SYSTEM_DIALOG_CLASSES, "uq-defense-choice"], window: { title: "Angriff auf " + state.token.name },
      position: { width: 520 }, modal: false, rejectClose: false,
      content: `<p><strong>${escapeHtml(state.attacker?.name ?? "Ein Angreifer")}</strong> greift <strong>${escapeHtml(state.token.name)}</strong> an.</p>
        <p>${state.attack.secretAttack?'Verdeckter Angriff – Angriffsqualität und Würfelergebnis bleiben verborgen.':`Angriffsqualität: <strong>${state.attack.quality}</strong>${state.attack.critical?' · Kritischer Angriff':''}.`} Wähle die Abwehr für <strong>${escapeHtml(state.token.name)}</strong>.</p>
        <p class="hint">Schließen führt keine Handlung aus. Der Abwehrdialog lässt sich über den Hinweis auf der Angriffskarte erneut öffnen.</p>`,
      buttons: choices.map(([action, label, icon]) => ({ action, label, icon: "fa-solid fa-" + icon, callback: () => action })),
      render: (_event, dialog) => { entry.app = dialog; }
    });
    if (!action || !game.messages.has(message.id)) return;
    const claim = await requestAutomation("claimDefense", message.uuid);
    if (!claim) { ui.notifications.info("Dieser Angriff wird bereits abgewehrt oder ist schon abgewickelt."); return; }
    try { await respond(message, action); }
    finally { if (game.messages.has(message.id)) await requestAutomation("releaseDefense", message.uuid, { id: claim }); }
  } catch (error) { ui.notifications.warn(error.message); }
  finally { defenseDialogs.delete(message.id); refreshExchange(message); }
}

function reactionCombatant(token) {
  const selected = viewedCombat();
  const combat = selected?.started && encounterSceneId(selected) === token.parent.id ? selected
    : game.combats.find(c => c.started && c.active && encounterSceneId(c) === token.parent.id);
  return combat
    ?.combatants.find(c => c.tokenId === token.id && !c.isDefeated);
}

function ensure(message, action) {
  const state = game.messages.has(message.id) && canRespond(message);
  if (!allowed(state, action)) throw new Error("Diese Kampfreaktion ist nicht mehr verfügbar.");
  return state;
}

function postResponse(actor, message, type, content, rolls = [],extra={}) {
  return postDiceMessage(content, rolls, { actor, mode: "public",
    exchange: { type, attack: message.id, success: false,...(type==='defense'&&exchangeData(message)?.secretAttack?{hiddenComparisonPending:true}:{}),...extra } });
}

export function defenseCheck(check,attack,mode){
  if(!check)return check;
  const general=attack.profile?.defensePenalty??0,finte=mode==='parry'?attack.profile?.parryPenalty??0:0,penalty=general+finte;
  return penalty?{...check,value:check.value-penalty,...(Number.isFinite(check.counterValue)?{counterValue:check.counterValue-penalty}:{}),
    penalties:[...(check.penalties??[]),...(general?[['Gegnerisches Manöver',general]]:[]),...(finte?[['Finte des Angreifers',finte]]:[])]}:check;
}
const defenseNotice=check=>(check.penalties??[]).filter(([name])=>['Gegnerisches Manöver','Finte des Angreifers'].includes(name))
  .map(([name,value])=>`<p class="uq-defense-penalty">${escapeHtml(name)}: <strong>−${value}</strong> (bereits im Probenwert berücksichtigt)</p>`).join('');
export async function respond(message, action) {
  const state = ensure(message, action);
  const { defender, attacker, attack, token } = state;
  if (action === "dodge") {
    const combatant = reactionCombatant(token);
    if (!combatant) throw new Error("Für Ausweichen muss das Ziel am laufenden Tickkampf teilnehmen.");
    if (!game.users.activeGM && !game.user.isGM) throw new Error("Für Tickbuchungen muss eine Spielleitung verbunden sein.");
    const check = defenseCheck(dodgeCheck(defender,{ticks:getCombatantInfo(combatant).ticks}),attack,'dodge');
    const options = await prepareRoll(check, defenseNotice(check)+dodgeFieldsFor(defender), { allowBlind: false, actor: defender });
    if (!options) return;
    ensure(message, action);
    const situation = dodgeOptions(options.fields, getCombatantInfo(combatant).ticks);
    if (!situation || reactionCombatant(token) !== combatant) return;
    const adjusted = applyConditionEffects(defender, defenseCheck(dodgeCheck(defender, situation),attack,'dodge'), options.conditionSituation);
    const booked = await requestAutomation("bookDefense", message.uuid, { ticks: 4, action: "dodge" });
    const response = await postRoll(defender, { ...adjusted, opposedQuality: attack.secretAttack?undefined:attack.quality, attackCritical:attack.secretAttack?false:attack.critical, targetName: token.name, _uqActionBooked: true, bookedTicks: booked,
      exchange: { type: "defense", attack: message.id,mode:'dodge',...(attack.secretAttack?{hiddenComparisonPending:true}:{}) } }, { ...options, mode: "public" });
    return response;
  }
  if (action === "skip") {
    ensure(message, action);
    return postResponse(defender, message, "defense",
      `<p><strong>${escapeHtml(token.name)}</strong> lässt sich treffen.</p>`,[],{mode:'skip'});
  }
  if (action === "damage") {
    const parts = attack.damageParts ?? {base:attack.damage,attribute:0,modifier:0};
    const options = await foundry.applications.api.DialogV2.input({
      classes: SYSTEM_DIALOG_CLASSES,
      window: { title: token ? "Schaden gegen " + token.name : "Schaden würfeln" }, modal: true, rejectClose: false,
      position: {width:540},
      content: `<div class="uq-damage-components"><div class="form-group"><label for="ucurifunke-damage">Grundschaden</label>
        <input id="ucurifunke-damage" name="damage" type="text" required value="${escapeHtml(parts.base)}"></div>
        <div class="form-group"><label for="ucurifunke-damage-attribute">TP/KK- bzw. TP/GE-Bonus</label>
        <input id="ucurifunke-damage-attribute" name="attributeBonus" type="number" step="1" min="-1000000" max="1000000" value="${parts.attribute}" required></div>
        <div class="form-group"><label for="ucurifunke-damage-modifier">Sonstige Modifikatoren</label>
        <input id="ucurifunke-damage-modifier" name="modifier" type="number" step="1" min="-1000000" max="1000000" value="${parts.modifier}" required></div></div>
        ${attack.profile?.selected?.some(m=>m.id==='hammer')?`<label><input type="checkbox" name="obstacle"> Gegen ein Hindernis geschleudert (+${Math.round((attack.profile.actorKK??0)/4)} TP)</label><p class="hint">Bei Zusammenstoß mit einem weiteren Akteur dessen 8 Ticks separat buchen.</p>`:''}`,
      ok: { label: "Schaden würfeln" }
    });
    if (!options) return;
    const current = ensure(message, action);
    const attributeBonus=Number(options.attributeBonus);
    const modifier = Number(options.modifier)+(options.obstacle?Math.round((attack.profile?.actorKK??0)/4):0);
    if (![attributeBonus,modifier].every(value=>Number.isSafeInteger(value)&&Math.abs(value)<=1000000)) throw new Error("Bitte ganzzahlige Schadensmodifikatoren eingeben.");
    const baseFormula = damageFormula(options.damage);
    const formula = baseFormula && `(${baseFormula})+(${attributeBonus})+(${modifier})`;
    if (!formula) throw new Error("Bitte eine Schadensangabe wie 2W6+4 oder 5 eingeben.");
    const roll = await new foundry.dice.Roll(formula).evaluate();
    ensure(message, action);
    const protection = current.defender ? armorProtection(current.defender) : 0;
    const rule=current.damageRule,profile=attack.profile??{};
    const scaled=Math.max(0,Math.round(Math.max(0,roll.total-(rule?.withoutAnsage?profile.ansage??0:0))*(rule?.scale??1))-(rule?.reduction??0));
    const armor=profile.ignoreArmor?Math.max(0,protection-(profile.physicalArmor??0)):protection;
    const rest=Math.max(0,scaled-armor),total=profile.gear?scaled:profile.halfLife?Math.round(rest/2):rest;
    return postResponse(attacker, message, "damage", `<article class="ucurifunke-check-card">
      <header>Schaden${token ? ` gegen <strong>${escapeHtml(token.name)}</strong>` : ""}</header>
      <div>Grundschaden: ${escapeHtml(options.damage)} · TP/KK / TP/GE: ${attributeBonus >= 0 ? "+" : ""}${attributeBonus} · Sonstige Modifikatoren: ${modifier >= 0 ? "+" : ""}${modifier}</div>
      <div data-damage-tp>Trefferpunkte: <strong>${roll.total}</strong>${scaled!==roll.total?` · gewertet: ${scaled}`:""}</div>
      ${current.defender ? `<div data-damage-armor>Rüstungsschutz: <strong>${armor}</strong></div>` : ""}
      <footer data-damage-result><strong>${current.defender?'Schadensübernahme ausstehend':'Summe: '+total}</strong></footer></article>`, [roll],{
        target:attack.target,automatic:attack.automatic,profile,scale:rule?.scale??1,reduction:rule?.reduction??0,withoutAnsage:rule?.withoutAnsage??false});
  }

  const checks = parryChecks(defender).map(check=>defenseCheck(check,attack,'parry'));
  if (!checks.length) throw new Error("Für diesen Charakter ist keine ausgerüstete Waffe mit Paradewert hinterlegt.");
  const choices = checks.map((check, index) => `<option value="${index}">${escapeHtml(check.weapon ?? check.technique ?? check.attackName)}
    · ${check.ticks ?? 4} Ticks</option>`).join("");
  const combatant = reactionCombatant(token);
  const canBook = Boolean(combatant);
  const options = await prepareRoll({ ...checks[0], name: "Parade gegen Angriff auf " + token.name },
    `${defenseNotice(checks[0])}<div class="form-group"><label for="ucurifunke-parry">Ausgerüstete Waffe</label>
      <select id="ucurifunke-parry" name="parry">${choices}</select></div>
      <div class="form-group"><label>Ticks</label><input type="number" name="parryTicks" value="${checks[0].ticks ?? 4}" min="0" max="32" step="1" required></div>
      <label><input type="checkbox" name="defensiveManeuver"> Defensives Manöver?</label>`, {
        allowBlind: false, actor: defender,
        bindFields: root => {
          const select = root.querySelector('[name="parry"]'), ticks = root.querySelector('[name="parryTicks"]'), maneuver = root.querySelector('[name="defensiveManeuver"]');
          let automatic = false;
          const adjust = () => {
            if (maneuver.checked && Number(ticks.value) === 4) { ticks.value = "8"; automatic = true; }
            else if (!maneuver.checked && automatic) { if (Number(ticks.value) === 8) ticks.value = "4"; automatic = false; }
          };
          ticks.addEventListener("input", () => { automatic = false; });
          maneuver.addEventListener("change", adjust);
          select.addEventListener("change", () => { ticks.value = String(checks[Number(select.value)]?.ticks ?? 4); automatic = false; adjust(); });
        },
        combat:{target:state.sourceToken??attacker?.token??attacker,sourceToken:token,attack,checks}});
  if (!options) return;
  ensure(message, action);
  const selectedCheck = checks[Number(options.fields.parry)];
  if (!selectedCheck) throw new Error("Bitte eine Parade auswählen.");
  const selectedWeapon=token.actor.items.get(selectedCheck.weaponId);
  if(!selectedWeapon?.system.carried||selectedWeapon.system.assignedCarrier)throw new Error("Die gewählte Waffe ist nicht mehr ausgerüstet.");
  const check={...selectedCheck,...(combatant?{reactionTicks:getCombatantInfo(combatant).ticks}:{})};
  const maneuver = [true, 1, "1", "true", "on"].includes(options.fields.defensiveManeuver)||Boolean(options.combat?.selected.length);
  const adjusted = applyConditionEffects(defender, applyCombatOptions(defender,{ ...check, maneuver },options.combat,{target:state.sourceToken??attacker?.token??attacker,attack}), options.conditionSituation);
  const book = canBook;
  const enteredTicks = Number(options.fields.parryTicks);
  const ticks = combatProfile(defender,check,options.combat,{baseTicks:enteredTicks,target:state.sourceToken??attacker?.token??attacker,attack})?.ticks??enteredTicks;
  if (!Number.isInteger(ticks) || ticks < 0 || ticks > 1000000) throw new Error("Ungültige Tickkosten für diese Parade.");
  let booked;
  if (book) {
    if (reactionCombatant(token) !== combatant) throw new Error("Der Kampfteilnehmer wurde inzwischen geändert.");
    booked = await requestAutomation("bookDefense", message.uuid, { ticks, action: maneuver ? "parry-maneuver" : "parry",fixed:options.combat?.selected.some(m=>m.id==='hurtig') });
  }
  const response = await postRoll(defender, { ...adjusted, targetName: token.name, opposedQuality: attack.secretAttack?undefined:attack.quality, attackCritical:attack.secretAttack?false:attack.critical,
    ...(book ? { bookedTicks: booked, _uqActionBooked: true } : {}),
    exchange: { type: "defense", attack: message.id,mode:'parry',weaponId:check.weaponId,...(attack.secretAttack?{hiddenComparisonPending:true}:{}) } },
    { ...options, mode: "public" });
  return response;
}
export async function openAutomaticDamage(message){
  if(pending.has(message.id))return;
  pending.add(message.id);refreshExchange(message);
  try{return await respond(message,'damage');}
  finally{pending.delete(message.id);refreshExchange(message);}
}

function addActions(message, html) {
  const card = html.querySelector(".ucurifunke-check-card");
  if (!card) return;
  card.querySelector(".ucurifunke-exchange")?.remove();
  const state = canRespond(message);
  if (!state) return;
  if(state.attack.action==='approach'&&message.getFlag('ucurifunke','approachResult'))return;
  const choices = [["damage", "Schaden würfeln"]]
    .filter(([action]) => allowed(state, action));
  if (!choices.length && !state.defense && !state.intervened && !defenseOpen(state)) return;
  const group = document.createElement("div");
  group.className = "ucurifunke-exchange";
  if (defenseOpen(state)) {
    const status = document.createElement("p");
    status.textContent = `Abwehr für ${state.token.name} ausstehend.`;
    group.append(status);
    if (canOfferDefense(state)) {
      const reopen = document.createElement("button");
      reopen.type = "button"; reopen.className = "uq-defense-reopen";
      reopen.textContent = "Abwehrdialog für " + state.token.name + " öffnen";
      reopen.addEventListener("click", event => { event.preventDefault(); void offerDefense(message); });
      group.append(reopen);
    }
  }
  if (state.defense || state.intervened) {
    const status = document.createElement("p");
    status.textContent = state.damage ? "Schaden abgewickelt." : state.defense?.hiddenComparisonPending?'Vergleich wird ausgewertet.':state.defense?.success || state.intervened ? "Angriff abgewehrt."
      : state.attack.action === "approach" ? "Annähern gelungen: ein Feld näher gehen." : "Treffer.";
    group.append(status);
  }
  for (const [action, label] of choices) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.disabled = pending.has(message.id);
    button.addEventListener("click", async () => {
      if (pending.has(message.id)) return;
      pending.add(message.id);
      addActions(message, html);
      try { await respond(message, action); }
      catch (error) { ui.notifications.warn(error.message); }
      finally {
        pending.delete(message.id);
        addActions(message, html);
      }
    });
    group.append(button);
  }
  card.append(group);
}

export function renderExchange(message, html) {
  if (exchangeData(message)?.type === "attack") addActions(message, html);
}

export function refreshExchange(message) {
  const id = exchangeData(message)?.type === "attack" ? message.id : exchangeData(message)?.attack;
  const attack = id && game.messages.get(id);
  if (!attack) return;
  for (const html of document.querySelectorAll("[data-message-id]")) {
    if (html.dataset.messageId === id) addActions(attack, html);
  }
  const state = canRespond(attack);
  if (!canOfferDefense(state)) void defenseDialogs.get(id)?.app?.close();
  globalThis.Hooks?.callAll?.('ucurifunkeExchangeUpdated',attack);
}

globalThis.Hooks?.on("createChatMessage", message => {
  if (exchangeData(message)?.type === "attack") void offerDefense(message);
});
globalThis.Hooks?.on("updateChatMessage", refreshExchange);
globalThis.Hooks?.on("deleteChatMessage", message => void defenseDialogs.get(message.id)?.app?.close());
globalThis.Hooks?.once?.("ready", async () => {
  for (const message of game.messages) {
    if (!exchangeData(message)?.defenseDialog) continue;
    const claim = message.getFlag("ucurifunke", "defenseClaim");
    if (claim?.user === game.user.id) {
      try { await requestAutomation("releaseDefense", message.uuid, { id: claim.id }); }
      catch (error) { ui.notifications.warn(error.message); continue; }
    }
    void offerDefense(message);
  }
});
