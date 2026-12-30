import { combatWeapon } from '../unarmed.js';
import { ACTIONS, CATEGORIES, parseCost } from "./actions.js";
import { MODULE_ID, SETTINGS_SCOPE, OWNERSHIP_ERROR, getSelection, addActionTicks, assertActionReference } from "./combat.js";
import { requestCost, saveTickOverride } from "./cost-dialog.js";
import { requestFocus } from "../combat-focus.js";
import { dodgeCheck, postRoll, prepareRoll, weaponCheck } from "../checks.js";
import { applyConditionEffects } from "../conditions.js";
import { dodgeFieldsFor, dodgeOptions, linkAttack, selectedAttackTarget } from "../combat-workflow.js";
import { getCombatantInfo } from "../tick/data.js";
import { getTimelineApp } from "../tick/state.js";
import { weaponDamage } from "../weapon-damage.js";
import { assertPostureAction } from "../combat-posture.js";
import { viewedCombat } from "../combat-scene.js";
import { actionRuleError } from "../combat-rules.js";
import { physicalProbe, physicalFields, readPhysical, sizeDifference } from "../action-probes.js";
import { actionDockAlwaysVisible } from "../gui-preferences.js";
import { requireAttackTargets, releaseActionTargets } from '../combat-targeting.js';
import { attackTicks, postAttackSequence } from '../combat-attack.js';
import { beginComplexAction } from '../tick/complexAction.js';
import { applyCombatOptions } from '../combat-options.js';
import { effectiveActor } from '../effect-values.js';

export class ActionDock {
  constructor({ getGame = () => game, getCanvas = () => globalThis.canvas, notify = message => ui.notifications.warn(message),
    costPrompt = requestCost, focusPrompt = requestFocus, applyTicks = addActionTicks } = {}) {
    Object.assign(this, { getGame, getCanvas, notify, costPrompt, focusPrompt, applyTicks });
    this.expanded = null;
    this.busy = false;
  }

  refresh() {
    const game = this.getGame();
    const timeline = getTimelineApp();
    if (!game.user || !actionDockAlwaysVisible(game.user) && (!viewedCombat(game)?.started || !timeline?.rendered || timeline.minimized
      || this.getCanvas()?.tokens?.controlled?.some(token => ["object", "bodypart"].includes(token.actor?.type)))
      || !game.settings.get(SETTINGS_SCOPE, "enabled")) {
      this.root?.remove();
      this.root = null;
      this.expanded = null;
      return;
    }
    if (!this.root?.isConnected) this.mount();
    const bottom = Number(game.settings.get(SETTINGS_SCOPE, "bottomOffset"));
    this.root.style.setProperty("--uqca-bottom", `${Number.isFinite(bottom) ? Math.max(0, bottom) : 80}px`);
    this.update();
  }

  mount() {
    this.root = document.createElement("section");
    this.root.id = MODULE_ID;
    this.root.setAttribute("aria-label", "Ucurifunke Kampfhandlungen");
    this.root.innerHTML = `
      <section class="uqca-panel" id="uqca-panel" hidden>
        <header><strong class="uqca-title"></strong><button type="button" data-collapse title="Einklappen" aria-label="Handlungsliste einklappen"><i class="fa-solid fa-chevron-down" aria-hidden="true"></i></button></header>
        <p class="uqca-status" role="status" aria-live="polite"></p>
        <div class="uqca-actions"></div>
      </section>
      <nav class="uqca-tabs" aria-label="Handlungskategorien"></nav>`;
    const tabs = this.root.querySelector(".uqca-tabs");
    for (const category of CATEGORIES) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.category = category.id;
      button.setAttribute("aria-controls", "uqca-panel");
      button.title = category.title;
      const icon = document.createElement("i");
      icon.className = category.icon;
      icon.setAttribute("aria-hidden", "true");
      const label = document.createElement("span");
      label.textContent = category.label;
      button.append(icon, label);
      tabs.append(button);
    }
    this.root.addEventListener("click", event => {
      const target = event.target.closest("button");
      if (!target || !this.root.contains(target)) return;
      if (target.dataset.category) this.toggle(target.dataset.category);
      else if (target.hasAttribute("data-collapse")) this.collapse();
      else if (target.dataset.actionId) void this.execute(target.dataset.actionId);
    });
    this.root.addEventListener("keydown", event => {
      if (event.key === "Escape" && this.expanded) {
        event.preventDefault();
        event.stopPropagation();
        this.collapse();
      }
    });
    document.body.append(this.root);
  }

  toggle(id) {
    this.expanded = this.expanded === id ? null : id;
    this.renderActions();
    this.update();
  }

  collapse() {
    const previous = this.expanded;
    this.expanded = null;
    this.update();
    this.root?.querySelector(`[data-category="${previous}"]`)?.focus();
  }

  renderActions() {
    const category = CATEGORIES.find(item => item.id === this.expanded);
    if (!category) return;
    this.root.querySelector(".uqca-title").textContent = category.title;
    const list = this.root.querySelector(".uqca-actions");
    list.replaceChildren();
    for (const action of category.actions) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.actionId = action.id;
      button.textContent = `${action.name} (${action.kind === "reaction" ? "R" : "A"}) (${action.ticks === null ? "variabel" : `${action.ticks} ${action.ticks === 1 ? "Tick" : "Ticks"}`})`;
      button.title = `${action.kind === "reaction" ? "Reaktion" : "Aktion"}${action.hint ? `: ${action.hint}` : ""}`;
      list.append(button);
    }
  }

  update() {
    if (!this.root) return;
    // Keep the open controls clickable above sheets and the timeline. Yield to action dialogs.
    this.root.style.zIndex = this.expanded && !this.busy ? String(Math.max(60,
      ...Array.from(document.querySelectorAll(".application:not(.dialog)"),
        element => Number.parseInt(getComputedStyle(element).zIndex, 10) || 0)) + 1) : "";
    const selection = getSelection(this.getGame(), this.getCanvas());
    this.root.querySelector(".uqca-panel").hidden = !this.expanded;
    this.root.querySelector(".uqca-status").textContent = this.busy ? "Handlung wird bearbeitet …"
      : selection.error ?? `Für: ${selection.combatant.name ?? selection.token.name ?? "Token"}`;
    for (const button of this.root.querySelectorAll("[data-category]")) {
      button.setAttribute("aria-expanded", String(button.dataset.category === this.expanded));
    }
    const blocked = selection.error && selection.error !== OWNERSHIP_ERROR;
    for (const button of this.root.querySelectorAll("[data-action-id]")) {
      const error = !selection.error && actionRuleError(selection.combatant, ACTIONS.get(button.dataset.actionId));
      button.disabled = this.busy || Boolean(blocked) || Boolean(error);
      if (error) button.title = error;
    }
    this.root.setAttribute("aria-busy", String(this.busy));
  }

  async execute(id) {
    const action = ACTIONS.get(id);
    if (this.busy || !action) return;
    const selection = getSelection(this.getGame(), this.getCanvas());
    if (selection.error) { this.notify(selection.error); return; }
    const ruleError = actionRuleError(selection.combatant, action);
    if (ruleError) { this.notify(ruleError); return; }
    this.busy = true;
    this.update();
    try {
      const weaponAction = ["melee", "opportunity", "ranged", "parry", "approach", "retreat", "intervene"].includes(id);
      const actor = effectiveActor(selection.combatant.actor,selection.token.document);
      assertPostureAction(actor, id);
      const attackAction=['melee','ranged','opportunity','approach'].includes(id);
      const targetChoice=attackAction?await requireAttackTargets(actor):null;
      if(attackAction&&!targetChoice)return;
      if(id==='magic'){
        await(await import('../magic-action.js')).startMagicAction(selection.combatant);
        this.collapse();return;
      }
      if (id === "stance") {
        if (!actor?.isOwner) throw new Error(OWNERSHIP_ERROR);
        const focus = await this.focusPrompt(actor, selection.token.name);
        if (focus === null) return;
        assertActionReference(selection, this.getGame(), this.getCanvas());
        const character = actor.isToken ? this.getGame().actors.get(actor.id) ?? actor : actor;
        if (!character.isOwner) throw new Error(OWNERSHIP_ERROR);
        await this.applyTicks(selection, action.ticks, { game: this.getGame(), canvas: this.getCanvas(), actionId: id });
        await character.update({ "system.combatFocus": focus });
        if (character !== actor) await actor.update({ "system.combatFocus": focus });
        releaseActionTargets();
        this.collapse();
        return;
      }
      const cost = action.ticks === null || ["parry", "retreat", "intervene"].includes(id) || ((weaponAction || id === "reload") && actor?.items?.some(item => item.type === "weapon"))
        ? await this.costPrompt(action, selection) : action.ticks;
      if (cost === null || cost === undefined) return;
      if(id==='reload'){
        const weapon=actor.items.get(cost.weaponId);
        if(weapon?.system.group!=='Fernkampf'||!weapon.system.carried)throw Error('Bitte eine getragene Fernkampfwaffe wählen.');
        const duration=parseCost(cost.ticks,{min:8,max:1000000});
        assertActionReference(selection,this.getGame(),this.getCanvas());
        if(!await beginComplexAction(selection.combatant,{name:'Nachladen · '+weapon.name,duration,actionId:'reload'}))throw Error('Nachladen konnte nicht begonnen werden. Bitte Zug und laufende Handlung prüfen.');
        await saveTickOverride(actor,id,weapon.id,duration,cost.importedTicks);
        releaseActionTargets();this.collapse();return;
      }
      const mode = id === "ranged" ? "FK" : ["parry", "retreat", "intervene"].includes(id) ? "PA" : "AT";
      const weapon = weaponAction && cost.weaponId ? combatWeapon(actor,cost.weaponId) : null;
      let check = id === "dodge" && actor ? dodgeCheck(actor, { ticks: getCombatantInfo(selection.combatant).ticks })
        : id === "retreat" && cost.weaponId === "dodge" ? dodgeCheck(actor)
        : id === "ram" ? physicalProbe(actor) : weapon ? weaponCheck(actor, weapon, mode) : null;
      if (attackAction&&!check) throw new Error("Bitte eine passende Waffe oder Unbewaffnet wählen.");
      if (["approach", "retreat", "intervene"].includes(id) && !check) throw new Error("Bitte eine passende Waffe oder Ausweichen wählen.");
      if (id === "intervene") check = { kind: "combat", mode: "PA", name: "Dazwischengehen", value: Math.round(check.value / 2), attackName: "Halbierter Paradewert" };
      if (check) check = { ...check, sourceToken:selection.token.document, ticks:parseCost(cost.ticks??cost), reactive: action.kind === "reaction",
        ...(attackAction?{actionId:id,targetUuids:targetChoice.targets.map(t=>t.uuid),multipleTargets:targetChoice.multiple}:{}),
        ...(cost.maneuver ? { maneuver: true } : {}) };
      if (id === "dodge" && !check) throw new Error("Für diesen Akteur ist kein Ausweichwert hinterlegt.");
      const target = check && selectedAttackTarget(actor, ["retreat", "ram", "intervene"].includes(id) ? {mode:"AT"} : check);
      const targetDocument = target && foundry.utils.fromUuidSync(target.uuid);
      if (["retreat", "ram"].includes(id) && !targetDocument?.actor) throw new Error("Bitte genau einen Gegner als Ziel markieren.");
      if (id === "retreat") check = { ...check, opposedQuality: targetDocument.actor.system.reaction ?? 0 };
      if (["approach", "retreat", "intervene"].includes(id)) check = { ...check, actionLabel: action.name, actionId: id };
      const intervention = id === "intervene" && target && [...game.messages].reverse().find(message => {
        const exchange = message.getFlag("ucurifunke", "exchange");
        return exchange?.type === "attack" && exchange.action!=='approach' && exchange.success && exchange.target === target.uuid && !message.blind && !message.whisper.length
          && !game.messages.some(other => other.getFlag("ucurifunke", "exchange")?.type === "damage" && other.getFlag("ucurifunke", "exchange")?.attack === message.id);
      });
      const extraFields = id === "dodge" ? dodgeFieldsFor(actor) : id === "ram" ? physicalFields(actor, check, sizeDifference(actor, targetDocument.actor))
        : id === "intervene" ? `<p>${intervention ? "Geschützt wird: " + selection.token.name.replaceAll("<","&lt;") + " → " + target.name.replaceAll("<","&lt;") : "Für die Zuordnung zur Angriffskarte den geschützten Verbündeten als Ziel markieren."}</p><div class="form-group"><label>Angriffsqualität</label><input name="opposedQuality" type="number" step="1" value="${intervention?.getFlag("ucurifunke","exchange")?.quality ?? 0}" required></div>` : "";
      const modifiers = check ? await prepareRoll(check, extraFields, { actor }) : null;
      if (check && modifiers === null) return;
      if (id === "dodge") {
        const situation = dodgeOptions(modifiers.fields, getCombatantInfo(selection.combatant).ticks);
        if (!situation) return;
        check = {...dodgeCheck(actor, situation),sourceToken:selection.token.document};
      }
      if (id === "ram") check = readPhysical(actor, check, modifiers.fields);
      if (id === "intervene") {
        const quality = Number(modifiers.fields.opposedQuality);
        if (!Number.isSafeInteger(quality)) throw new Error("Bitte eine ganze Angriffsqualität eingeben.");
        check = { ...check, opposedQuality: quality };
      }
      if(attackAction&&!check)throw Error('Bitte eine Waffe mit gültigem Angriffswert wählen.');
      if(attackAction){const chosen=modifiers.combat?.targetUuids??targetChoice.targets.map(t=>t.uuid);if(!chosen.length||!(modifiers.combat?.multiple??targetChoice.multiple)&&chosen.length!==1)throw Error('Bitte genau ein Ziel oder einen Angriff gegen mehrere Ziele wählen.');}
      if(check?.reactive)check={...check,reactionTicks:getCombatantInfo(selection.combatant).ticks};
      const adjusted = check && applyConditionEffects(actor, applyCombatOptions(actor,check,modifiers.combat,{target:targetDocument}), modifiers.conditionSituation);
      if (intervention && game.messages.some(m => { const e=m.getFlag("ucurifunke","exchange"); return e?.type==="intervention"&&e.attack===intervention.id&&e.responder===selection.token.id; })) throw new Error("Dieser Akteur hat auf diesen Angriff bereits mit Dazwischengehen reagiert.");
      const baseTicks = parseCost(cost.ticks ?? cost);
      const ticks = attackTicks(actor,check,modifiers??{},baseTicks);
      const booked = await this.applyTicks(selection, ticks, { game: this.getGame(), canvas: this.getCanvas(), actionId: cost.maneuver ? "parry-maneuver" : id,modified:true,fixed:modifiers?.combat?.selected.some(m=>m.id==='hurtig') });
      if (!cost.autoManeuver) await saveTickOverride(actor, id, cost.weaponId, baseTicks, cost.importedTicks);
      if(attackAction){await postAttackSequence(actor,check,modifiers,{targets:targetChoice.targets,weapon,bookedTicks:booked??ticks,booked:true});this.collapse();return;}
      if (adjusted) {
        const prepared = { ...adjusted, sourceToken:selection.token.document, _uqActionBooked: true };
        const linked = id === "ram" ? { ...prepared, exchange: { type: "ram", mode:"RAM", target: target.uuid, attacker: actor.uuid }, bookedTicks: booked ?? ticks }
          : ["retreat", "intervene"].includes(id) ? { ...prepared, bookedTicks: booked ?? ticks,
            ...(intervention ? {exchange:{type:"intervention",attack:intervention.id,responder:selection.token.id}} : {}) }
          : linkAttack(actor, prepared, target, weaponDamage(actor, weapon), booked ?? ticks);
        await postRoll(actor, linked, modifiers);
      }
      releaseActionTargets();
      this.collapse();
    } catch (error) {
      console.error(`${MODULE_ID} | Handlung fehlgeschlagen`, error);
      this.notify(error.message ?? "Die Tickkosten konnten nicht hinzugefügt werden.");
    } finally {
      this.busy = false;
      this.refresh();
    }
  }
}
