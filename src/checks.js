import { effectiveActor } from "./effect-values.js";
import { SYSTEM_DIALOG_CLASSES } from "./appearance.js";
import { escapeHtml, medianDie, renderCheckCard, skillDice } from "./check-card.js";
import { postDiceMessage } from "./dice-message.js";
import { combatFocus, focusModifier } from "./combat-focus.js";
import { effectiveTicks, weaponTickFields } from "./weapon-ticks.js";
import { applyConditionEffects, conditionEffects, situationalConditionOptions } from "./conditions.js";
import { applyCombatPosture, combatPosture } from "./combat-posture.js";
import { applyReactionPenalty, assertCheckTurn } from "./combat-reactions.js";
import { hasCombatOptions, combatOptionFields, bindCombatOptions, readCombatOptions, applyCombatOptions } from "./combat-options.js";
import { requireAttackTargets } from "./combat-targeting.js";
import { crowdParticipant } from './ranged-crowd.js';

export function evaluateCheck(check, dice, modifier = 0, confirmation) {
  const target = check.value + modifier;
  let quality;
  let critical = false;
  let fumble = false;
  let success;
  if (check.kind === "combat") {
    const succeeds = roll => roll === 1 || (roll !== 20 && roll <= target);
    quality = target - dice[0];
      if(modifier>0)quality=Math.min(quality,check.value);
    critical = dice[0] === 1 && confirmation != null && succeeds(confirmation);
    fumble = dice[0] === 20 && confirmation != null && !succeeds(confirmation);
    success = critical || !fumble && dice[0]!==20 && quality>=0 && (!check.attackCritical && (check.opposedQuality==null||quality>check.opposedQuality));
  } else {
    if (check.kind === "skill") {
      const deficits = skillDice(check, dice, target).reduce((sum, die) => sum + die.difference, 0);
      quality = Math.max(0, target) - deficits;
    } else {
      quality = target - medianDie(dice).value;
    }
    critical = dice.filter(roll => roll === 1).length >= 2;
    fumble = dice.filter(roll => roll === 20).length >= 2;
    success = critical || (!fumble && (modifier > 0 ? Math.min(quality, check.value) : quality) >= 0);
  }
  if (modifier > 0) quality = Math.min(quality, check.value);
  return { quality, success, critical, fumble };
}

export function weaponCheck(actor, weapon, mode) {
  actor = effectiveActor(actor);
  const data = weapon?.system;
  const sourceActor = actor._uqOriginal ?? actor;
  const baseKey = {AT:"OFF", PA:"DEF", FK:"FKB"}[mode];
  const read = data => data.derived?.find(row => row.key.toUpperCase() === baseKey)?.value ?? 0;
  const effectDelta = read(actor.system) - read(sourceActor.system);
  const rawBase = mode === "PA" ? data?.parry : data?.attack;
  const base = Number.isInteger(rawBase) ? rawBase + effectDelta : null;
  if (!Number.isInteger(base)) return null;
  const action = { AT: "melee", PA: "parry", FK: "ranged" }[mode];
  const ticks = effectiveTicks(actor, action, weapon.id, weaponTickFields(weapon).find(field => field.action === action)?.source);
  if (data.preparedCheck) {
    const original = (mode === "PA" ? actor.system.defensiveFocus : actor.system.offensiveFocus) ?? 0;
    const focus = mode === "FK" ? 0 : focusModifier(actor, mode, original) - original;
    return { kind: "combat", name: mode + " · " + weapon.name, mode, weaponId:weapon.id,
    ...(mode==='PA'?{counterValue:weaponCheck(actor,weapon,'AT')?.value,counterBreakdown:weaponCheck(actor,weapon,'AT')?.breakdown}:{}),
    attackName: weapon.name, value: base + focus, focusDelta: focus,
    ticks };
  }
  const impairment = Math.max(0, actor.system.impairment - (mode==='FK'?2:data.mobilityTolerance));
  const joints = mode === "PA" && actor.system.hasJointPenalty ? 2 : 0;
  const imported = mode === "PA" ? data.parryBreakdown : data.attackBreakdown;
  const original = imported?.[2] ?? (mode === "PA" ? actor.system.defensiveFocus : actor.system.offensiveFocus) ?? 0;
  const focus = focusModifier(actor, mode, original);
  const delta = mode === "FK" ? 0 : focus - original;
  const breakdown = imported?.length === 4 ? [imported[0], imported[1] + effectDelta, focus, imported[3]] : imported;
  return { kind: "combat", name: mode + " · " + weapon.name, mode, weapon: weapon.name, weaponId:weapon.id,
    ...(mode==='PA'?{counterValue:weaponCheck(actor,weapon,'AT')?.value,counterBreakdown:weaponCheck(actor,weapon,'AT')?.breakdown}:{}),
    technique: data.technique, breakdown, focusDelta: breakdown?.length === 4 ? 0 : delta,
    impairment, joints, ticks, value: base + delta - impairment - joints };
}

export function dodgeValue(actor) {
  actor = effectiveActor(actor);
  const data = actor.system;
  const derived = data.derived?.find(row => row.key.toUpperCase() === "AW")?.value;
  const original = actor._uqOriginal?.system;
  const bonus = original ? (derived ?? 0) - (original.derived?.find(row => row.key.toUpperCase() === "AW")?.value ?? 0) : 0;
  const defense = data.derived?.find(row => row.key.toUpperCase() === "DEF")?.value;
  const base = Number.isFinite(defense) && Number.isFinite(data.reaction) ? defense + data.reaction : derived;
  const defenseDelta = original ? (defense ?? 0) - (original.derived?.find(row => row.key.toUpperCase() === "DEF")?.value ?? 0) + data.reaction - original.reaction : 0;
  return data.dodgeOverride != null ? data.dodgeOverride + bonus + defenseDelta : Number.isFinite(base) ? Math.round(base) + bonus : null;
}

export function dodgeCheck(actor, { ticks = 0, running = false, posture = 0, cramped = 0 } = {}) {
  actor = effectiveActor(actor);
  const base = dodgeValue(actor);
  if (!Number.isInteger(base)) return null;
  const focus = -combatFocus(actor);
  const impairment = actor.system.impairment ?? 0;
  const reaction = Math.max(0, Math.floor(ticks / 10)) * 4;
  posture = Math.max(posture, combatPosture(actor));
  const penalties = [["Reaktion bei " + ticks + " Ticks", reaction], ["Nach dem Rennen", running ? 4 : 0],
    ["Überanstrengung (RE)", conditionEffects(actor.system).reactionPenalty],
    ["Körperlage", posture], ["Beengte Umgebung", cramped]].filter(([, value]) => value);
  return { kind: "combat", mode: "PA", title: "Ausweichen", name: "Ausweichen", dodgeBase:base, impairment, _uqPosture: true, _uqReaction: true,
    breakdown: [base, 0, focus, 0], penalties, value: base + focus - impairment - penalties.reduce((n, [, v]) => n + v, 0) };
}

const MAX_MODIFIER = Number.MAX_SAFE_INTEGER;
const validModifier = value => Number.isSafeInteger(value) && value >= 0;
const normalizeModifier = value => validModifier(Number(value)) ? Number(value) : 0;

function conditionNotice(check) {
  const penalties = [
    ...(check.conditionPenalties ?? []).map(({ name, value }) => name + " −" + value),
    ...(check.penalties ?? []).filter(([name]) => name === "Überanstrengung (RE)" || name.startsWith("Körperlage"))
      .map(([name, value]) => name + " −" + value)
  ];
  const modifiers=(check.effectModifiers??[]).map(row=>row.name+" "+(row.value>0?"+":"")+row.value);
  return [penalties.length ? "Zustandsabzüge: " + penalties.join(" · ") : "", modifiers.length?"Effekte: "+modifiers.join(" · "):""].filter(Boolean).join(" | ");
}

export async function prepareRoll(check, fields = "", { allowBlind = true, actor, preview, bindFields, combat: context = {} } = {}) {
  assertCheckTurn(actor, check);
  check = applyReactionPenalty(actor, check);
  check = applyCombatPosture(actor, check);
  const type = { attribute: "Attributsprobe", skill: "Fertigkeitsprobe" }[check.kind];
  let combatContext, combatUI, combatBinding;
  if(actor&&hasCombatOptions(check)){
    const targets=check.targetUuids?.map(uuid=>({uuid,name:globalThis.foundry?.utils?.fromUuidSync?.(uuid)?.name??''}))
      ??[...(globalThis.game?.user?.targets??[])].filter(t=>t.actor?.uuid!==actor.uuid).map(t=>({uuid:t.document.uuid,name:t.name}));
    combatContext={sourceToken:check.sourceToken,targets,target:context.target??globalThis.foundry?.utils?.fromUuidSync?.(targets[0]?.uuid),multiple:check.multipleTargets??false,...context};
    combatUI=combatOptionFields(actor,check,combatContext);combatContext.defaults=combatUI.defaults;
  }
  const choices = actor ? situationalConditionOptions(actor.system, check) : [];
  const checked = value => [true, 1, "1", "true", "on"].includes(value);
  const readSituation = read => Object.fromEntries(choices.map(({ key }) => [key, checked(read("condition-" + key))]));
  const getNotice = form => {
    let candidate = preview?.(form) ?? check;
    if(combatBinding){try{candidate=applyCombatOptions(actor,candidate,readCombatOptions(combatBinding.fields(),combatContext),combatContext);}catch{/* Incomplete numeric input is validated on submission. */}}
    return conditionNotice(actor ? applyConditionEffects(actor, candidate,
      readSituation(name => form?.elements.namedItem(name)?.checked)) : candidate);
  };
  const notice = getNotice();
  const options = await foundry.applications.api.DialogV2.input({
    classes: SYSTEM_DIALOG_CLASSES,
    window: { title: type ? type + ": " + check.name : check.name },
    ...(combatUI||choices.length ? { position: { width: Math.min(combatUI?680:520, (globalThis.innerWidth??1024) - 24) } } : {}),
    content: `<div class="ucurifunke-modifier-dialog">
      ${fields}
      ${check.title==='Ausweichen'?`<div class="uq-dodge-values"><p>Ausweichen-Grundwert: <strong>${check.dodgeBase??check.value+check.impairment}</strong></p><p>Beeinträchtigung (BE): <strong>−${check.impairment??0}</strong></p></div>`:''}
      ${combatUI?.html??''}
      <div class="form-group">
        <label for="ucurifunke-difficulty">Erschwernis</label>
        <input id="ucurifunke-difficulty" name="difficulty" type="number" min="0" max="${MAX_MODIFIER}" step="1" value="0" placeholder="0">
      </div>
      <div class="form-group">
        <label for="ucurifunke-relief">Erleichterung</label>
        <input id="ucurifunke-relief" name="relief" type="number" min="0" max="${MAX_MODIFIER}" step="1" value="0" placeholder="0">
      </div>
      ${choices.map(({ key, name, label, value }) => `<label class="ucurifunke-condition-choice">
        <input type="checkbox" name="condition-${key}">
        <span><strong>${escapeHtml(name)} (−${value})</strong><span>${escapeHtml(label)}</span></span>
      </label>`).join("")}
      <p class="ucurifunke-condition-notice" aria-live="polite" ${notice ? "" : "hidden"}>${escapeHtml(notice)}</p>
      ${allowBlind ? `<div class="form-group">
        <label for="ucurifunke-blind">Verdeckte Probe</label>
        <input id="ucurifunke-blind" name="blind" type="checkbox">
      </div>` : ""}
    </div>`,
    rejectClose: false, modal: !combatUI || check.mode==='PA',
    ok: { label: "Würfeln", icon: "fa-solid fa-dice-d20" },
    render: (_event, dialog) => {
      bindFields?.(dialog.element);
      if(combatUI)combatBinding=bindCombatOptions(dialog.element,actor,check,combatContext,{pickTargets:multiple=>requireAttackTargets(actor,{multiple,force:true})});
      if (actor || preview) dialog.element.addEventListener("change", event => {
        if (!event.target.matches('select, input[name^="condition-"]')) return;
        const { name, form, checked } = event.target;
        const element = dialog.element.querySelector(".ucurifunke-condition-notice");
        if (!element || !form) return;
        if (checked && ["condition-physical", "condition-mental"].includes(name)) {
          const other = form.elements.namedItem(name === "condition-physical" ? "condition-mental" : "condition-physical");
          if (other) other.checked = false;
        }
        const message = getNotice(form);
        element.textContent = message;
        element.hidden = !message;
      });
      const inputs = [...dialog.element.querySelectorAll('input[name="difficulty"], input[name="relief"]')];
      const submit = dialog.element.querySelector('button[data-action="ok"], button[type="submit"]');
      const refresh = () => {
        const surrounded=dialog.element.querySelector('[name=surrounded]')?.checked;
        if (submit) submit.disabled = Boolean(surrounded)||inputs.some(input => !input.validity.valid);
        const notice=dialog.element.querySelector('[data-dodge-blocked]');if(notice)notice.hidden=!surrounded;
      };
      dialog.element.querySelector('[name=surrounded]')?.addEventListener('change',refresh);
      for (const input of inputs) {
        input.addEventListener("click", () => {
          if (input.value === "0") {
            input.value = "";
            refresh();
          }
        });
        input.addEventListener("keydown", event => {
          if (["-", "+", ".", ",", "e", "E"].includes(event.key) && !event.ctrlKey && !event.metaKey) event.preventDefault();
        });
        input.addEventListener("blur", () => {
          if (!input.value && input.validity.valid) input.value = "0";
        });
        input.addEventListener("paste", event => {
          if (!/^\d+$/.test(event.clipboardData?.getData("text")?.trim() ?? "")) event.preventDefault();
        });
        input.addEventListener("input", refresh);
      }
    }
  });
  if (!options) return null;
  return {
    penalty: normalizeModifier(options.difficulty),
    bonus: normalizeModifier(options.relief),
    blind: allowBlind && checked(options.blind),
    ...(combatUI?{combat:readCombatOptions(options,combatContext)}:{}),
    ...(choices.length ? { conditionSituation: readSituation(name => options[name]) } : {}),
    ...(fields ? { fields: options } : {})
  };
}

export async function postRoll(actor, check, modifiers = {}, speaker) {
  check=applyCombatOptions(actor,check,modifiers.combat,{target:globalThis.foundry?.utils?.fromUuidSync(check.exchange?.target)});
  assertCheckTurn(actor, check);
  check = applyReactionPenalty(actor, check);
  check = applyCombatPosture(actor, check);
  modifiers = { ...modifiers, penalty: normalizeModifier(modifiers.penalty), bonus: normalizeModifier(modifiers.bonus) };
  const Roll = foundry.dice.Roll;
  const combat = check.kind === "combat";
  const roll = modifiers.reuseRoll ? (typeof modifiers.reuseRoll==='string'?Roll.fromJSON(modifiers.reuseRoll):Roll.fromData(modifiers.reuseRoll)) : await new Roll(combat ? "1d20" : "3d20").evaluate();
  const dice = roll.dice[0].results.map(die => die.result);
  const confirmation = combat && modifiers.reuseConfirmation==null && [1, 20].includes(dice[0]) ? await new Roll("1d20").evaluate() : null;
  const confirmationValue=modifiers.reuseConfirmation??confirmation?.total;
  let result = evaluateCheck(check, dice, modifiers.bonus - modifiers.penalty, confirmationValue);
  if(check.mode==='FK'&&check.exchange&&check.combatProfile&&!result.success&&!result.fumble){
    const profile={...check.combatProfile};
    if(profile.selected.some(m=>m.id==='warnschuss')&&result.quality>=-4){
      profile.noDamage=false;check={...check,combatProfile:profile,resultLabel:'Unbeabsichtigter Treffer',misfire:'Der Warnschuss trifft unbeabsichtigt.',exchange:{...check.exchange,misfireHit:true,damage:check.exchange.normalDamage??check.exchange.damage,damageParts:undefined,profile}};result={...result,success:true};
    }else if(profile.ranged?.crowd>0&&result.quality+2*profile.ranged.crowd>=0&&check.exchange.crowdTargets?.length){
      const candidates=check.exchange.crowdTargets.filter(uuid=>crowdParticipant(foundry.utils.fromUuidSync(uuid))),selection=candidates.length?await new Roll('1d'+candidates.length).evaluate():null,uuid=selection&&candidates[selection.total-1],target=uuid&&foundry.utils.fromUuidSync(uuid);
      if(target){check={...check,targetName:target.name,resultLabel:'Unbeabsichtigter Treffer',misfire:'Der Schuss verfehlt das vorgesehene Ziel und trifft stattdessen '+target.name+'.',exchange:{...check.exchange,misfireHit:true,originalTarget:check.exchange.target,target:uuid}};result={...result,success:true};}
    }
  }
  const content = renderCheckCard(check, dice, modifiers, result, confirmationValue);
  const rolls = confirmation ? [roll, confirmation] : [roll];
  return postDiceMessage(content, rolls, {
    actor, speaker, mode: modifiers.blind ? "blind" : modifiers.mode,
    hiddenSubject: check.name, magicCast:check.magicCast, exchange: check.exchange && { ...check.exchange, ...(check.combatProfile?{profile:check.combatProfile}:{}), quality: result.quality, success: result.success, critical:result.critical, fumble:result.fumble }
  });
}

export function renderHiddenCheck(message, html) {
  if (!message.isAuthor || message.isContentVisible !== false) return;
  const hidden = message.getFlag("ucurifunke", "hiddenCheck");
  if (!hidden) return;
  const content = html.querySelector(".message-content, .chat-message-content");
  if (!content) return;
  const character = document.createElement("strong");
  character.textContent = hidden.characterName ?? "Charakter";
  const subject = document.createElement("strong");
  subject.textContent = hidden.subject ?? "Probe";
  content.replaceChildren(character, " hat eine verborgene Probe abgelegt auf: ", subject);
  html.querySelector(".message-flavor")?.remove();
}
