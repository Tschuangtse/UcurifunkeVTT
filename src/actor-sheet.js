import { openManualEditor } from "./manual-editor.js";
import { actorImportProfile } from "./campaign-view.js";
import { canEditValues } from "./manual-values.js";
import { effectiveActor, effectToken } from "./effect-values.js";
import { applyEffectTemplate } from "./effects.js";
import { energyRows } from "./energy.js";
import { openEnergyValue, openHealth, openRegeneration } from "./energy-dialogs.js";
import { SYSTEM_DIALOG_CLASSES, mundaneTabsEnabled } from "./appearance.js";
import { guiTabVisible } from "./gui-preferences.js";
import { keywordLabels } from "./keywords.js";
import { weaponDamage } from "./weapon-damage.js";
import { parseCharacter } from "./import-data.js";
import { createNpcActor, isNpcFile } from "./npc-import.js";
import { dodgeCheck, dodgeValue, postRoll, prepareRoll, weaponCheck } from "./checks.js";
import { escapeHtml } from "./check-card.js";
import { bindProbeShortcuts } from "./probe-shortcuts.js";
import { effectiveTicks, tickOverridePatch, weaponTickFields } from "./weapon-ticks.js";
import { bindFocus, combatFocus } from "./combat-focus.js";
import { applyCharacterPortrait, chooseCharacterFile, pedipalpusImportTarget, updatePedipalpusActor } from "./import-preview.js";
import { applyConditionEffects, conditionEffects, conditionRows, conditionSummary, setConditionField, SUPPRESSIONS } from "./conditions.js";
import { armorProtection, dodgeFieldsFor, dodgeOptions, linkAttack, selectedAttackTarget } from "./combat-workflow.js";
import { requireAttackTargets } from './combat-targeting.js';
import { postAttackSequence, attackTicks } from './combat-attack.js';
import { planRetinue, retinueSource, syncRetinue } from "./retinue.js";
import { addActionTicks, assertActionReference, getSelection } from "./actions/combat.js";
import { getCombatantInfo } from "./tick/data.js";
import { equipmentImpairment } from "./equipment-state.js";
import { readTechniqueSettings, techniqueCheck, techniqueFlag, techniqueSettings } from "./technique-check.js";
import { attributeCheck, filterSheet, groupAttributes, groupItems, partitionSkills, perceptionAttributes,
  perceptionCheck, astralSenseCheck, skillCheck } from "./sheet-view.js";

const { api, sheets } = foundry.applications;
const path = "systems/ucurifunke/templates/actor.hbs";
const focusTemplate = "systems/ucurifunke/templates/combat-focus.hbs";

function perceptionFields(attributes, defaults) {
  return defaults.map((attribute, index) => {
    const options = attributes.map(row => {
      const key = row.key.toUpperCase();
      return `<option value="${escapeHtml(key)}"${key === attribute?.key?.toUpperCase() ? " selected" : ""}>${escapeHtml(row.name)}</option>`;
    }).join("");
    return `<div class="form-group"><label for="ucurifunke-attribute-${index}">Attribut ${index + 1}</label>
      <select id="ucurifunke-attribute-${index}" name="attribute${index}" required>
      ${attribute?.key ? "" : '<option value="" selected>Attribut wählen</option>'}${options}</select></div>`;
  }).join("");
}

function techniqueFields(settings, canBookTicks) {
  const fields = [
    ["tolerance", "Toleranz für Beeinträchtigung", "min=\"0\""],
    ["ticks", "Tickkosten", "min=\"0\" max=\"32\""],
    ["offensive", "Offensiver Bonus", ""],
    ["defensive", "Defensiver Bonus", ""]
  ].map(([key, label, range]) => `<div class="form-group"><label for="ucurifunke-${key}">${label}</label>
    <input id="ucurifunke-${key}" name="${key}" type="number" value="${escapeHtml(settings[key])}" step="1" ${range} required></div>`).join("");
  return fields + (canBookTicks ? `<div class="form-group">
    <label for="ucurifunke-book-ticks">Tickkosten im laufenden Kampf buchen</label>
    <input id="ucurifunke-book-ticks" name="bookTicks" type="checkbox"></div>` : "");
}

export async function importPedipalpus() {
  if (!game.user.can("ACTOR_CREATE")) return;
  try {
    const { file, portrait, folder } = await chooseCharacterFile("Neuen Charakter erstellen", { chooseFolder: true }) ?? {};
    if (!file) return;
    const json = await file.text();
    const source = JSON.parse(json.replace(/^\uFEFF/, ""));
    let actor, pending;
    if (isNpcFile(source)) {
      ({ actor, pending } = await createNpcActor(source, folder, { groupRetinue: false }));
    } else {
      actor = await foundry.documents.Actor.implementation.create({ ...parseCharacter(json), ...(folder ? { folder } : {}) });
      if (actor) await applyCharacterPortrait(actor, portrait);
      const retinue = retinueSource(source);
      pending = actor && Object.values(retinue).some(rows => rows.length) ? await syncRetinue(actor, retinue) : [];
    }
    if (pending.length) ui.notifications.warn("Gefolge zur Übernahme vorgemerkt: " + pending.join(", "));
    await actor?.sheet.render({ force: true });
  } catch (error) {
    ui.notifications.error(error.message);
  }
}

export class CharacterSheet extends api.HandlebarsApplicationMixin(sheets.ActorSheetV2) {
  #activeTab = "overview";
  #filters = {};
  #selectedCondition = "";

  static DEFAULT_OPTIONS = {
    classes: ["ucurifunke-sheet"], position: { width: 710, height: 720 },
    window: { resizable: true },
    actions: { rollCheck: CharacterSheet.#roll, saveCombatValues: CharacterSheet.#saveCombatValues,
      openSheetTab: CharacterSheet.#openTab, updatePedipalpus: CharacterSheet.#updatePedipalpus,
      showCondition: CharacterSheet.#showCondition, cycleCondition: CharacterSheet.#cycleCondition,
      openCompanion: CharacterSheet.#openCompanion, importRetinue: CharacterSheet.#importRetinue,
      editWeaponTicks: CharacterSheet.#editWeaponTicks, toggleEquipment: CharacterSheet.#toggleEquipment,
      weaponSets: CharacterSheet.#weaponSets,
      energy: CharacterSheet.#energy, editValues: CharacterSheet.#editValues }
  };

  async _onDropItem(event, item) {
    if (item.type === "effect") return applyEffectTemplate(effectToken(this.actor, this.token), item);
    return super._onDropItem(event, item);
  }

  static PARTS = { character: { template: path, scrollable: [".ucurifunke-sheet-body"] } };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    await foundry.applications.handlebars.loadTemplates([focusTemplate]);
    const data = effectiveActor(this.actor, this.token).system;
    const companionDetails = data.companionDetails.filter(row => !["Beschreibung", "LE", "AE", "KE"].includes(row.name))
      .map(row => ({ name: row.name, value: row.value, fullWidth: row.name === "Besondere Eigenschaften" }));
    const companion = this.actor.type === "retinue";
    const retinue = companion ? [] : (globalThis.game?.actors?.filter(actor => actor.type === "retinue" && actor.visible
      && actor.getFlag("ucurifunke", "retinueOwner") === this.actor.id)
      .map(actor => ({ id: actor.id, name: actor.name, kind: actor.system.companionKind,
        note: this.actor.getFlag("ucurifunke", "retinueNotes")?.[actor.id] ?? "" })) ?? []);
    const pending = !companion && this.actor.getFlag?.("ucurifunke", "retinuePending");
    const pendingPlan = pending && planRetinue(this.actor, pending);
    const effects = conditionEffects(data);
    const conditions = conditionRows(data).map(row => ({ ...row,
      suppressionLabel: !row.suppression && row.automatic ? "1 (Vorteil)" : SUPPRESSIONS[row.suppression]
    }));
    const items = this.actor.items.map(item => {
      const weapon = item.type === "weapon";
      return {
        id: item.id, name: item.name, data: { ...item.system.toObject(), damage: weapon ? weaponDamage(this.actor, item) : "" },
        keywords: keywordLabels(item.system.keywordProperties), weapon, armor: item.system.group === "Rüstung",
        keywordSearch: keywordLabels(item.system.keywordProperties).map(row => row.label).join(" "),
        attack: weapon && Number.isInteger(item.system.attack),
        parry: weapon && Number.isInteger(item.system.parry),
        attackMode: item.system.group === "Fernkampf" ? "FK" : "AT",
        tickFields: weapon ? weaponTickFields(item,this.actor).map(field => ({
          ...field, ticks: effectiveTicks(this.actor, field.action, item.id, field.source)
        })) : []
      };
    });
    const { combatGroups, skillTabs } = partitionSkills(data.skills, companion, data.npcGenerator);
    const visibleTabs = skillTabs.filter(tab => (tab.id !== "magic" || guiTabVisible("magic"))
      && (tab.id !== "clerical" || guiTabVisible("clerical")));
    return { ...context, data, sheetId: this.id, actorName: this.actor.name, actorImage: this.actor.img, energies: energyRows(data,{includeEmpty:true}), canEditValues: canEditValues(this.actor),
      combatGroups, keywords: keywordLabels(data.keywordProperties),
      keywordComponents: (data.keywordComponents ?? []).map(row => ({ ...row, keywords: keywordLabels(row.keywordProperties) })),
      skillTabs: visibleTabs.map(tab => ({ ...tab, categoryTabs: tab.id === "munda" && mundaneTabsEnabled() })),
      hasRetinue: Boolean(retinue.length || pending), focus: combatFocus(this.actor),
      focusMin: -2, focusMax: 2,
      dodge: dodgeValue(this.actor), canDodge: this.actor.isOwner && dodgeValue(this.actor) != null,
      focusTemplate,
      attributeGroups: groupAttributes(data.attributes).map(group => ({ ...group, rows: group.rows.map(row => ({
        ...row, value: row.value - (effects.modifiers[row.key.toUpperCase()] ?? []).reduce((sum, modifier) => sum + modifier.value, 0)
      })) })),
      weaponGroups: groupItems(items.filter(item => item.weapon)),
      armorGroups: groupItems(items.filter(item => item.data.group === "Rüstung")),
      armorProtection: armorProtection(this.actor), hasWeaponSets: items.some(item => item.weapon),
      derivedValues: data.derived.filter(row => !["LE", "AE", "KE"].includes(row.key.toUpperCase()))
        .map(row => row.key.toUpperCase() === "GS" ? { name: row.name, key: row.key, value: effects.effectiveSpeed } : row),
      conditionSummary: conditionSummary(effects), simpleConditions: conditions.filter(row => !row.staged),
      stagedConditions: conditions.filter(row => row.staged),
      conditionRule: conditions.find(row => row.key === this.#selectedCondition),
      companion, npcGenerator: data.npcGenerator, detailLabel: companion ? "Gefolgedaten" : this.actor.type === "npc" ? "NSC-Daten" : "Eigenschaften", companionDetails, retinue, canImportRetinue: Boolean(pending && globalThis.game?.user?.isGM),
      pendingRetinue: pendingPlan ? pendingPlan.entries.length + pendingPlan.removed.length : 0,
      canEdit: this.isEditable, canRoll: this.actor.isOwner, canImport: Boolean(pedipalpusImportTarget(this.actor)),
      actorImportLabel: actorImportProfile(pedipalpusImportTarget(this.actor))?.label,
      canRollPerception: this.actor.isOwner && Boolean(perceptionCheck(data)),
      canRollAstralSense: this.actor.isOwner && Boolean(astralSenseCheck(data)) };
  }

  _onRender(context, options) {
    super._onRender(context, options);
    const focus = this.element.querySelector(".ucurifunke-focus");
    if (focus) {
      bindFocus(focus);
      const slider = focus.querySelector('[name="combatFocus"]');
      slider.addEventListener("change", async () => {
        if (!this.isEditable || !this.actor.isOwner) return;
        try { await this.actor.update({ "system.combatFocus": Number(slider.value) }); }
        catch (error) {
          ui.notifications.error(error.message);
          await this.render();
        }
      });
    }
    const root = this.element.querySelector(".ucurifunke-character");
    const tablist = root.querySelector('[role="tablist"]');
    tablist.onkeydown = event => {
      const tabs = [...tablist.querySelectorAll('[role="tab"]:not([hidden])')];
      const index = tabs.indexOf(event.target);
      const next = { ArrowLeft: (index + tabs.length - 1) % tabs.length,
        ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
      if (index < 0 || next === undefined) return;
      event.preventDefault();
      this.#selectTab(tabs[next].dataset.sheetTab, true);
      tabs[next].focus();
    };
    for (const panel of root.querySelectorAll("[data-searchable]")) {
      const input = panel.querySelector('input[type="search"]');
      const category = panel.querySelector(".ucurifunke-filter select");
      const categories = [...panel.querySelectorAll("[data-skill-category]")];
      const key = panel.dataset.sheetPanel;
      const saved = this.#filters[key];
      input.value = saved?.query ?? "";
      let activeCategory = saved?.category ?? "";
      if (category) category.value = activeCategory;
      if (categories.length && !categories.some(button => button.dataset.skillCategory === activeCategory)) activeCategory = "";
      const apply = () => {
        const filter = { query: input.value, category: category?.value ?? activeCategory };
        for (const button of categories) button.setAttribute("aria-pressed", String(button.dataset.skillCategory === activeCategory));
        this.#filters[key] = filter;
        filterSheet(panel, filter.query, filter.category);
      };
      input.oninput = apply;
      input.onkeydown = event => {
        if (event.key === "Enter") event.preventDefault();
      };
      if (category) category.onchange = apply;
      for (const button of categories) button.onclick = () => { activeCategory = button.dataset.skillCategory; apply(); };
      apply();
    }
    bindProbeShortcuts(root, this.actor, hasFavorites => {
      const tab = tablist.querySelector('[data-sheet-tab="favorites"]');
      const panel = root.querySelector('[data-sheet-panel="favorites"]');
      tab.hidden = !hasFavorites;
      filterSheet(panel, panel.querySelector('input[type="search"]').value, "");
      if (!hasFavorites && this.#activeTab === "favorites") {
        this.#selectTab("overview", true);
        tablist.querySelector('[data-sheet-tab="overview"]').focus();
      }
    });
    const conditions = root.querySelector('[data-sheet-panel="conditions"]');
    conditions.onchange = async event => {
      const { conditionField } = event.target.dataset;
      if (!conditionField) return;
      const value = conditionField === "level" ? event.target.valueAsNumber : event.target.checked;
      await this.#updateCondition(event.target, conditionField, value);
    };
    this.#selectTab(this.#activeTab);
    const retinue = root.querySelector('[data-sheet-panel="retinue"]');
    if (retinue) retinue.onchange = async event => {
      const input = event.target.closest("[data-retinue-note]");
      if (!input || !this.isEditable || !this.actor.isOwner) return;
      const member = game.actors.get(input.dataset.retinueNote);
      if (member?.getFlag("ucurifunke", "retinueOwner") !== this.actor.id) return;
      try {
        await this.actor.update({ ["flags.ucurifunke.retinueNotes." + member.id]: input.value.trim().slice(0, 200) });
      } catch (error) { ui.notifications.error(error.message); }
    };
  }

  static async #updatePedipalpus() {
    try { await updatePedipalpusActor(this.actor); }
    catch (error) { ui.notifications.error(error.message); }
  }

  static async #editValues() {
    if (!canEditValues(this.actor)) return;
    try { await openManualEditor(this.actor); } catch(error) { ui.notifications.error(error.message); }
  }


  static async #energy(_event, target) {
    if (!this.isEditable || !this.actor.isOwner) return;
    try {
      const key = target.dataset.energy;
      if (key === "LE") await openHealth(this.actor);
      else if (key === "rest") await openRegeneration(this.actor);
      else await openEnergyValue(this.actor, key);
    } catch (error) { ui.notifications.error(error.message); }
  }

  static async #toggleEquipment(_event, target) {
    if (!this.isEditable || !this.actor.isOwner) return;
    const item = this.actor.items.get(target.dataset.item);
    if (!item || item.system.assignedCarrier) return;
    const field = target.dataset.field;
    if (!["equipped", "carried"].includes(field)) return;
    const before = equipmentImpairment(this.actor);
    const patch = { [field]: !item.system[field] };
    if (field === "carried" && !patch.carried) patch.equipped = false;
    if (field === "equipped" && patch.equipped) patch.carried = true;
    target.disabled = true;
    try {
      await item.update(Object.fromEntries(Object.entries(patch).map(([key, value]) => ["system." + key, value])));
      const impairment = Math.max(0, this.actor.system.impairment + equipmentImpairment(this.actor) - before);
      if (impairment !== this.actor.system.impairment) await this.actor.update({ "system.impairment": impairment });
    } catch (error) { ui.notifications.error(error.message); }
    finally { target.disabled = false; }
  }

  static async #weaponSets() {
    if (!this.actor.isOwner || !this.isEditable) return;
    const actor = this.actor;
    const weapons = actor.items.filter(item => item.type === "weapon" && !item.system.assignedCarrier);
    const stored = actor.getFlag("ucurifunke", "weaponSets") ?? [];
    try {
      const result = await api.DialogV2.input({
        classes: SYSTEM_DIALOG_CLASSES,
        window: { title: "Waffensets" },
        content: `<div><label>Gespeichertes Set <select name="set"><option value="">Neues Set</option>
          ${stored.map((set, i) => `<option value="${i}">${escapeHtml(set.name)}</option>`).join("")}</select></label>
          <label>Name <input name="setName" maxlength="80" required></label>
          ${weapons.map(item => `<label><input type="checkbox" name="weapon-${item.id}" ${item.system.carried ? "checked" : ""}>
            ${escapeHtml(item.name)}</label>`).join("")}</div>`,
        modal: true, rejectClose: false, ok: { label: "Speichern und aktivieren" },
        render: (_event, dialog) => {
          const select = dialog.element.querySelector('[name="set"]');
          select.addEventListener("change", () => {
            const set = select.value === "" ? null : stored[Number(select.value)];
            const form = select.form;
            form.elements.setName.value = set?.name ?? "";
            for (const item of weapons) form.elements.namedItem("weapon-" + item.id).checked = set ? set.items.includes(item.id) : item.system.carried;
          });
        }
      });
      if (!result || !actor.isOwner) return;
      const name = result.setName.trim();
      if (!name) throw new Error("Bitte einen Namen für das Waffenset eingeben.");
      const items = weapons.filter(item => [true, "on", "true", 1].includes(result["weapon-" + item.id])).map(item => item.id);
      const before = equipmentImpairment(actor);
      await actor.updateEmbeddedDocuments("Item", weapons.map(item => ({ _id: item.id, "system.carried": items.includes(item.id) })));
      const sets = stored.filter((set, i) => set.name !== name && String(i) !== result.set);
      await actor.update({ "flags.ucurifunke.weaponSets": [...sets, { name, items }],
        "system.impairment": Math.max(0, actor.system.impairment + equipmentImpairment(actor) - before) });
    } catch (error) { ui.notifications.error(error.message); }
  }

  static async #editWeaponTicks(_event, target) {
    if (!this.isEditable || !this.actor.isOwner) return;
    const item = this.actor.items.get(target.dataset.item);
    if (item?.type !== "weapon") return;
    const fields = weaponTickFields(item,this.actor);
    const content = document.createElement("div");
    for (const { action, label, source } of fields) {
      const row = document.createElement("div");
      row.className = "uqca-tick-field";
      row.innerHTML = `<label>${label} <input type="number" name="${action}" min="${action==='reload'?8:0}" max="${action==='reload'?1000000:32}" step="1" required
        value="${effectiveTicks(this.actor, action, item.id, source)}"></label>
        <button type="button" data-reset="${action}" data-source="${source}">Zurücksetzen</button>`;
      content.append(row);
    }
    try {
      const result = await api.DialogV2.input({
        classes: SYSTEM_DIALOG_CLASSES,
        window: { title: "Tickkosten – " + item.name }, content, modal: true, rejectClose: false,
        classes: ["uqca-cost-dialog"], ok: { label: "Speichern" },
        render: (_event, dialog) => {
          for (const reset of dialog.element.querySelectorAll("[data-reset]")) {
            reset.addEventListener("click", () => {
              reset.form.elements.namedItem(reset.dataset.reset).value = reset.dataset.source;
            });
          }
        }
      });
      if (!result || !this.actor.isOwner || !this.actor.items.get(item.id)) return;
      const patch = {};
      for (const { action, source } of fields) {
        const ticks = Number(result[action]);
        if (result[action] === "" || !Number.isInteger(ticks) || ticks < (action==='reload'?8:0) || ticks > (action==='reload'?1000000:32)) throw new Error("Bitte gültige ganze Tickkosten eingeben.");
        Object.assign(patch, tickOverridePatch(this.actor, action, item.id, ticks, source));
      }
      if (Object.keys(patch).length) await this.actor.update(patch);
    } catch (error) { ui.notifications.error(error.message); }
  }

  static #openCompanion(_event, target) {
    const actor = game.actors.get(target.dataset.companionId);
    if (actor?.visible && actor.getFlag("ucurifunke", "retinueOwner") === this.actor.id) actor.sheet.render({ force: true });
  }

  static async #importRetinue(_event, target) {
    if (!game.user.isGM) return;
    const source = this.actor.getFlag("ucurifunke", "retinuePending");
    if (!source) return;
    target.disabled = true;
    try {
      const { entries, removed } = planRetinue(this.actor, source);
      const names = [...entries.map(({ data }) => escapeHtml(data.name)),
        ...removed.map(actor => escapeHtml(actor.name) + " (Akteur und Token entfernen)")];
      const confirmed = await api.DialogV2.confirm({ classes: SYSTEM_DIALOG_CLASSES, window: { title: "Gefolge übernehmen" },
        content: `<p>${names.join(", ")}</p>`, modal: true, rejectClose: false });
      if (!confirmed) return;
      if (this.actor.getFlag("ucurifunke", "retinuePending") !== source) throw new Error("Die Gefolgedaten wurden zwischenzeitlich geändert.");
      const pending = await syncRetinue(this.actor, source);
      if (pending.length) ui.notifications.warn("Weiterhin vorgemerkt: " + pending.join(", "));
      else ui.notifications.info("Gefolge übernommen.");
    } catch (error) { ui.notifications.error(error.message); }
    finally { target.disabled = false; }
  }

  static #showCondition(_event, target) {
    const row = conditionRows(this.actor.system).find(entry => entry.key === target.closest("tr").dataset.condition);
    if (!row) return;
    this.#selectedCondition = row.key;
    const rule = this.element.querySelector("[data-condition-rule]");
    rule.querySelector("h4").textContent = row.name;
    rule.querySelector("p").textContent = row.description || "Für diesen Zustand ist keine Regelbeschreibung hinterlegt.";
  }

  static async #cycleCondition(_event, target) {
    const row = conditionRows(this.actor.system).find(entry => entry.key === target.closest("tr").dataset.condition);
    if (row) await this.#updateCondition(target, "suppression", (row.suppression + 1) % SUPPRESSIONS.length);
  }

  async #updateCondition(target, field, value) {
    if (!this.isEditable || !this.actor.isOwner) return;
    const rows = conditionRows(this.actor.system);
    const row = rows.find(entry => entry.key === target.closest("tr").dataset.condition);
    if (!row) return;
    if (field === "level" && (!Number.isInteger(value) || value < 0 || value > row.max)) {
      target.value = row.level;
      ui.notifications.warn("Die Stufe muss zwischen 0 und " + row.max + " liegen.");
      return;
    }
    target.disabled = true;
    try {
      await setConditionField(this.actor, row.key, field, value);
    } catch (error) {
      ui.notifications.error(error.message);
      await this.render();
    } finally {
      target.disabled = false;
    }
  }

  #selectTab(name, resetScroll = false) {
    const tab = [...this.element.querySelectorAll("[data-sheet-tab]")].find(button => button.dataset.sheetTab === name);
    if (!tab || tab.hidden) name = "overview";
    this.#activeTab = name;
    for (const tab of this.element.querySelectorAll("[data-sheet-tab]")) {
      const selected = tab.dataset.sheetTab === name;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
    }
    for (const panel of this.element.querySelectorAll("[data-sheet-panel]")) {
      panel.hidden = panel.dataset.sheetPanel !== name;
    }
    if (resetScroll) this.element.querySelector(".ucurifunke-sheet-body").scrollTop = 0;
  }

  static #openTab(_event, target) {
    this.#selectTab(target.dataset.sheetTab, true);
  }

  static async #roll(_event, target) {
    if (!this.actor.isOwner) return;
    const actor = effectiveActor(this.actor, this.token);
    const { kind, index, item, mode } = target.dataset;
    const data = effectiveActor(actor, this.token).system;
    const skill = kind === "technique" ? data.skills[Number(index)] : null;
    const companionAbility = kind === "companionAbility" ? data.skills[Number(index)] : null;
    const settings = skill ? techniqueSettings(actor, skill) : null;
    const companionPerception = kind === "perception" && actor.type === "retinue";
    const dodgeSelection = kind === "dodge" ? getSelection(game, canvas) : null;
    const bookDodge = dodgeSelection?.token?.actor?.uuid === actor.uuid;
    let check = kind === "weapon" ? weaponCheck(actor, actor.items.get(item), mode)
      : kind === "dodge" ? dodgeCheck(actor, { ticks: bookDodge ? getCombatantInfo(dodgeSelection.combatant).ticks : 0 })
      : kind === "attribute" ? attributeCheck(data.attributes, Number(index))
      : kind === "skill" ? skillCheck(data.skills, Number(index))
      : kind === "perception" ? perceptionCheck(data)
      : kind === "astralSense" ? astralSenseCheck(data)
      : companionAbility && (actor.type === "retinue" || data.npcGenerator) && companionAbility.rollable
        ? { ...companionAbility, kind: "skill" }
      : skill ? techniqueCheck(actor, skill, mode, settings) : null;
    if (check && companionPerception) check = { kind: "attribute", name: check.name, value: check.value };
    if (!check || !Number.isInteger(check.value)) return;
    const sourceToken=this.token??actor.token??canvas.tokens.controlled.find(t=>t.actor?.uuid===actor.uuid)?.document;
    check={...check,sourceToken};
    target.disabled = true;
    try {
      const attackRoll=check.kind==='combat'&&['AT','FK'].includes(check.mode);
      const initialSelection=getSelection(game,canvas);
      const chosenTargets=attackRoll?await requireAttackTargets(actor):null;
      if(attackRoll&&!chosenTargets)return;
      if(chosenTargets)check={...check,targetUuids:chosenTargets.targets.map(t=>t.uuid),multipleTargets:chosenTargets.multiple};
      const attackTarget = selectedAttackTarget(actor, check);
      const damage = kind === "weapon" ? weaponDamage(actor, actor.items.get(item)) : "";
      const weaponAttack = kind === "weapon";
      const selection = skill || weaponAttack ? initialSelection : null;
      const canBookTicks = selection?.token?.actor?.uuid === actor.uuid;
      const abilityFlag = companionAbility && techniqueFlag(companionAbility);
      const remembered = abilityFlag && actor.getFlag("ucurifunke", "companionAbilityAttributes")?.[abilityFlag];
      const primary = perceptionAttributes(data.attributes);
      const abilityDefaults = remembered?.map(key => primary.find(row => row.key === key)) ?? check.attributes;
      const fields = kind === "dodge" ? dodgeFieldsFor(actor) : skill ? techniqueFields(settings, canBookTicks)
        : kind === "perception" && !companionPerception ? perceptionFields(primary, check.attributes)
        : companionAbility ? perceptionFields(primary, [0, 1, 2].map(i => abilityDefaults[i]))
        : weaponAttack && canBookTicks && check.ticks > 0 && check.ticks <= 32
          ? `<label><input type="checkbox" name="bookTicks"> ${check.ticks} Ticks im laufenden Kampf buchen</label>` : "";
      const preview = companionAbility || kind === "perception" && !companionPerception
        ? form => {
          const attributes = [0, 1, 2].map(i => {
            const key = form?.elements.namedItem("attribute" + i)?.value ?? abilityDefaults[i]?.key;
            return primary.find(row => row.key.toUpperCase() === key?.toUpperCase()) ?? primary[0];
          }).filter(Boolean);
          return { ...check, attributes };
        } : undefined;
      const modifier = await prepareRoll(check, fields, { actor: actor, preview });
      if (!modifier || !actor.isOwner) return;
      if(attackRoll&&!modifier.combat?.multiple&&modifier.combat?.targetUuids?.length!==1)throw Error('Bitte genau ein Ziel oder einen Angriff gegen mehrere Ziele wählen.');
      let bookTicks = false;
      if (skill) {
        const updated = readTechniqueSettings(modifier.fields);
        bookTicks = canBookTicks && [true, 1, "1", "true", "on"].includes(modifier.fields.bookTicks) && updated.ticks > 0;
        if (bookTicks) assertActionReference(selection, game, canvas);
        check = techniqueCheck(actor, skill, mode, updated);
        if (Object.keys(updated).some(key => updated[key] !== settings[key])) {
          await actor.update({ ["flags.ucurifunke.techniqueSettings." + techniqueFlag(skill)]: updated });
        }
      } else if (kind === "perception" && !companionPerception) {
        check = perceptionCheck(actor.system, [0, 1, 2].map(i => modifier.fields["attribute" + i]));
        if (!check) throw new Error("Bitte drei gültige Attribute auswählen.");
      } else if (companionAbility) {
        const keys = [0, 1, 2].map(i => modifier.fields["attribute" + i]);
        const attributes = keys.map(key => primary.find(row => row.key.toUpperCase() === key));
        if (!attributes.every(Boolean)) throw new Error("Bitte drei gültige Attribute auswählen.");
        if (data.npcGenerator && new Set(keys).size < 2) throw new Error("Drei gleiche Attribute sind bei NSC-Proben nicht erlaubt.");
        check = { ...check, attributes };
        if (keys.some((key, index) => key !== abilityDefaults[index]?.key)) {
          await actor.update({ ["flags.ucurifunke.companionAbilityAttributes." + abilityFlag]: keys });
        }
      } else if (weaponAttack && canBookTicks && fields) {
        bookTicks = [true, 1, "1", "true", "on"].includes(modifier.fields.bookTicks);
      }
      if (kind === "dodge") {
        if (bookDodge) assertActionReference(dodgeSelection, game, canvas);
        const situation = dodgeOptions(modifier.fields, bookDodge ? getCombatantInfo(dodgeSelection.combatant).ticks : 0);
        if (!situation) return;
        check = { ...dodgeCheck(actor, situation), ...(bookDodge ? { bookedTicks: 4 } : {}) };
      }
      if(check.mode==='PA'&&canBookTicks)check={...check,reactionTicks:getCombatantInfo(selection.combatant).ticks};
      check={...check,sourceToken};
      const rawAttack=attackRoll?check:null;
      if(!attackRoll)check = applyConditionEffects(actor, check, modifier.conditionSituation);
      let bookedTicks;
      if (bookDodge) check.bookedTicks = await addActionTicks(dodgeSelection, 4, { game, canvas, actionId:"dodge" });
      if (bookTicks) bookedTicks = await addActionTicks(selection, attackTicks(actor,check,modifier,check.ticks), { game, canvas, actionId:{AT:"melee",PA:"parry",FK:"ranged"}[check.mode],modified:true,fixed:modifier.combat?.selected.some(m=>m.id==='hurtig') });
      if(attackRoll){await postAttackSequence(actor,rawAttack,modifier,{targets:chosenTargets.targets,weapon:kind==='weapon'?actor.items.get(item):null,damage,bookedTicks:bookTicks?bookedTicks:0,booked:bookTicks});return;}
      if (check.kind === "combat" && !check.title) check = linkAttack(actor, check, attackTarget, damage, bookTicks ? bookedTicks : attackTarget ? 0 : undefined);
      await postRoll(actor, { ...check, _uqActionBooked: bookTicks || bookDodge }, modifier);
    } catch (error) {
      ui.notifications.error(error.message);
    } finally {
      target.disabled = false;
    }
  }

  static async #saveCombatValues(_event, target) {
    if (!this.isEditable) return;
    const fields = target.closest("section");
    const reaction = fields.querySelector('[name="reaction"]').valueAsNumber;
    const impairment = fields.querySelector('[name="impairment"]').valueAsNumber;
    const dodge = fields.querySelector('[name="dodgeOverride"]');
    if (![reaction, impairment].every(value => Number.isSafeInteger(value) && value >= 0)) {
      ui.notifications.warn("BE und RE müssen nichtnegative Ganzzahlen sein.");
      return;
    }
    target.disabled = true;
    try {
      if (dodge.value !== "" && !Number.isSafeInteger(dodge.valueAsNumber)) throw new Error("Der Ausweichwert muss eine Ganzzahl sein.");
      const previous = dodgeValue(this.actor);
      const update = { "system.reaction": reaction, "system.impairment": impairment };
      if (dodge.value === "" || dodge.valueAsNumber !== previous) update["system.dodgeOverride"] = dodge.value === "" ? null : dodge.valueAsNumber;
      await this.actor.update(update);
    } catch (error) {
      ui.notifications.error(error.message);
    } finally {
      target.disabled = false;
    }
  }
}

export class CompanionSheet extends CharacterSheet {
  static DEFAULT_OPTIONS = { classes: ["ucurifunke-companion-sheet"] };
}
