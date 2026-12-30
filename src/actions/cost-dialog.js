import { unarmedWeapon } from '../unarmed.js';
import { actionTickCost } from "../effect-values.js";
import { SYSTEM_DIALOG_CLASSES } from "../appearance.js";
import { VARIABLE_COST, parseCost } from "./actions.js";
import { effectiveTicks, tickOverridePatch, weaponTickFields, reloadTimes } from "../weapon-ticks.js";

export function weaponChoices(action, items = [], actor) {
  const virtual=unarmedWeapon(actor);
  return [...items,...(virtual?[virtual]:[])].flatMap(item => {
    if (item.type !== "weapon" || !item.system.carried) return [];
    const { group, attack, parry } = item.system;
    const melee = group !== "Fernkampf";
    const fields = Object.fromEntries(weaponTickFields(item,actor).map(field => [field.action, field.source]));
    const speed = effectiveTicks(actor, "melee", item.id, fields.melee);
    const parryTicks = effectiveTicks(actor, "parry", item.id, fields.parry);
    const costs = {
      melee: fields.melee,
      opportunity: melee && Number.isInteger(speed) ? Math.ceil(speed / 2) : null,
      approach: melee ? speed : null,
      reload: fields.reload,
      ranged: !melee && Number.isInteger(attack) ? fields.ranged : null,
      parry: fields.parry,
      retreat: melee && Number.isInteger(parry) ? 8 : null,
      intervene: melee && Number.isInteger(parry) ? 8 : null,
      "parry-maneuver": melee && Number.isInteger(parry) ? parryTicks + 4 : null
    };
    const cost = costs[action.id];
    return Number.isInteger(cost) && cost >= (action.id==='reload'?8:VARIABLE_COST.min) && cost <= (action.id==='reload'?1000000:VARIABLE_COST.max)
      ? [{ id: item.id, name: item.name, ticks: cost, ...(action.id==='reload'?{base:reloadTimes(actor,item)?.base}:{}) }] : [];
  });
}

export async function requestCost(action, selection) {
  // Construct text nodes for actor names; never interpolate world data into HTML.
  const content = document.createElement("div");
  // DialogV2 requires its outer content div to have no attributes at all.
  const fields = document.createElement("div");
  fields.className = "uqca-cost-content";
  const actor = document.createElement("p");
  actor.textContent = `Handlung für ${selection.combatant.name ?? selection.token.name ?? "Token"}`;
  const hint = document.createElement("p");
  hint.textContent = action.hint ?? "Gesamtkosten der Handlung in Ticks eingeben.";
  const label = document.createElement("label");
  label.textContent = action.id==='reload'?"Effektive Ladezeit":"Ticks";
  const input = document.createElement("input");
  const initialCost = String(action.ticks ?? VARIABLE_COST.default);
  Object.assign(input, {
    type: "number", name: "ticks", min: String(VARIABLE_COST.min), max: String(VARIABLE_COST.max),
    step: "1", defaultValue: initialCost, value: initialCost, required: true, autofocus: true
  });
  input.setAttribute("aria-label", "Tickkosten");
  if(action.id==='reload'){input.min='8';input.max='1000000';}
  input.id = "uqca-action-ticks";
  label.htmlFor = input.id;
  fields.append(actor, hint);
  const owner = selection.combatant.actor;
  const overrides = owner?.getFlag?.("ucurifunke", "actionTickOverrides")?.[action.id] ?? {};
  const choices = weaponChoices(action, owner?.items, owner);
  if(action.id==='reload'&&!choices.length)throw Error('Keine getragene Fernkampfwaffe mit Ladezeit vorhanden.');
  if (action.id === "retreat") choices.push({ id: "dodge", name: "Ausweichen", ticks: 8 });
  if (choices.length) {
    const weaponLabel = document.createElement("label");
    weaponLabel.textContent = "Waffe";
    weaponLabel.className = "uqca-weapon-field";
    const select = document.createElement("select");
    select.name = "weapon";
    const manual = document.createElement("option");
    manual.value = "";
    manual.textContent = "Ohne Waffenauswahl";
    if(action.id!=='reload')select.append(manual);
    for (const weapon of choices) {
      const option = document.createElement("option");
      option.value = weapon.id;
      option.textContent = weapon.name + " · " + (overrides[weapon.id] ?? weapon.ticks) + " Ticks";
      select.append(option);
    }
    weaponLabel.append(select);
    fields.append(weaponLabel);
  }
  const reset = document.createElement("button");
  reset.type = "button";
  reset.setAttribute("data-reset-ticks", "");
  reset.textContent = "Zurücksetzen";
  const row = document.createElement("div");
  row.className = "uqca-tick-field";
  row.append(label, input, reset);
  if(action.id==='reload'){
    const base=document.createElement('p');base.dataset.baseReload='';fields.append(base);
  }
  fields.append(row);
  if (action.id === "parry") {
    const maneuver = document.createElement("label");
    maneuver.className = "uqca-maneuver-field";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox"; checkbox.name = "defensiveManeuver";
    maneuver.append(checkbox, " Defensives Manöver?");
    fields.append(maneuver);
  }
  const preview = document.createElement("p");
  preview.setAttribute("data-effect-tick-preview", "");
  preview.hidden = true;
  fields.append(preview);
  content.append(fields);

  const remembered = globalThis.game?.user?.getFlag?.("ucurifunke", "actionWeaponChoices")?.[owner?.id]?.[action.id];
  const result = await foundry.applications.api.DialogV2.prompt({
    classes: [...SYSTEM_DIALOG_CLASSES, "uqca-cost-dialog"],
    window: { title: `${action.name} – Tickkosten` },
    position: { width: Math.min(520, (globalThis.innerWidth ?? 544) - 24) },
    content,
    modal: true,
    rejectClose: false,
    ok: {
      label: action.id==='reload'?"Nachladen beginnen":"Ticks hinzufügen",
      callback: (_event, button) => {
        const { elements } = button.form;
        const weaponId = elements.namedItem("weapon")?.value;
        const weapon = choices.find(choice => choice.id === weaponId);
        const field = elements.namedItem("ticks");
        if (!field.reportValidity()) throw new Error("Bitte eine ganze Tickzahl von 0 bis 32 eingeben.");
        const ticks = parseCost(field.value,action.id==='reload'?{min:8,max:1000000}:{});
        const maneuver = elements.namedItem("defensiveManeuver")?.checked ?? false;
        const autoManeuver = maneuver && field.dataset.autoManeuver === "true";
        const extra = action.id === "parry" ? { maneuver, autoManeuver } : {};
        if (weapon) return { ticks, weaponId: weapon.id, importedTicks: weapon.ticks, ...extra };
        return { ticks, importedTicks: Number(initialCost), ...extra };
      }
    },
    render: (_event, dialog) => {
      // DialogV2 serializes and recreates its content. Bind to the live form.
      const field = dialog.element.querySelector('input[name="ticks"]');
      const select = dialog.element.querySelector('select[name="weapon"]');
      const resetButton = dialog.element.querySelector("[data-reset-ticks]");
      const selected = () => choices.find(choice => choice.id === select?.value);
      const key = () => selected()?.id ?? "manual";
      const source = () => selected()?.ticks ?? Number(initialCost);
      const drafts = new Map();
      const maneuver = action.id === "parry" ? dialog.element.querySelector('[name="defensiveManeuver"]') : null;
      const adjustManeuver = () => {
        if (maneuver?.checked && Number(field.value) === 4) {
          field.value = "8"; field.dataset.autoManeuver = "true";
        } else if (!maneuver?.checked && field.dataset.autoManeuver === "true") {
          if (Number(field.value) === 8) field.value = "4";
          delete field.dataset.autoManeuver;
        }
        updatePreview();
      };
      const preview = dialog.element.querySelector("[data-effect-tick-preview]");
      const updatePreview = () => {
        if (!preview) return;
        const base = field.valueAsNumber ?? Number(field.value);
        const final = actionTickCost(base, selection.token?.document, maneuver?.checked ? "parry-maneuver" : action.id);
        preview.hidden = !Number.isFinite(base) || final === base;
        preview.textContent = "Mit aktiven Effekten: " + final + " Ticks";
      };
      const updateCost = () => {
        field.value = drafts.get(key()) ?? String(overrides[key()] ?? source());
        const base=dialog.element.querySelector('[data-base-reload]');if(base)base.textContent=`Grundladezeit: ${selected()?.base??0} Ticks`;
        delete field.dataset.autoManeuver;
        adjustManeuver();
        updatePreview();
      };
      maneuver?.addEventListener("change", adjustManeuver);
      field.addEventListener("input", updatePreview);
      field.addEventListener("input", () => { delete field.dataset.autoManeuver; drafts.set(key(), field.value); });
      resetButton.addEventListener("click", async () => {
        const resetKey = key();
        drafts.set(resetKey, String(source()));
        updateCost();
        try { await saveTickOverride(owner, action.id, selected()?.id, source(), source()); }
        catch (error) { ui.notifications.error(error.message); }
      });
      if (select) {
        select.value = action.id!=='reload'&&remembered === "" || choices.some(choice => choice.id === remembered) ? remembered : choices[0].id;
        select.addEventListener("change", updateCost);
      }
      updateCost();
      if (select) select.focus();
      else {
        field.focus();
        field.select();
      }
    }
  });
  if (result && owner?.id && choices.length && globalThis.game?.user?.setFlag) {
    await game.user.setFlag("ucurifunke", `actionWeaponChoices.${owner.id}.${action.id}`, result.weaponId ?? "");
  }
  return result;
}

export async function saveTickOverride(actor, actionId, weaponId, ticks, importedTicks) {
  if (importedTicks == null || !actor?.isOwner) return;
  const patch = tickOverridePatch(actor, actionId, weaponId, ticks, importedTicks);
  if (Object.keys(patch).length) await actor.update(patch);
}
