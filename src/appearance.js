import { FACING_DESIGNS, FACING_SCALES, facingPreferences, normalizeFacing, previewFacing, guiTabVisible, rollSoundsEnabled, actionDockAlwaysVisible, previewActionDock, retainTargetSelection } from "./gui-preferences.js";
import { normalizeRanges, rangePreferences, previewRanges } from "./token-range-data.js";
import { normalizeGridAppearance, gridAppearance, previewGridAppearance } from "./scene-grid-preferences.js";
export const SYSTEM_DIALOG_CLASSES = ["ucurifunke-dialog"];
export const SHEET_DESIGNS = {
  standard: "Standard", parchment: "Pergament", steel: "Stahl",
  tavern: "Holz und Papier", "white-marble": "Weißer Marmor", "black-marble": "Schwarzer Marmor",
  leather: "Leder", necromancer: "Nekromant", demonologist: "Dämonologe", divine: "Gottgesandt"
};
export function applyDesign(design) {
  document.documentElement.dataset.ucurifunkeDesign = Object.hasOwn(SHEET_DESIGNS, design) ? design : "standard";
}
export function currentDesign() {
  return game.user.getFlag("ucurifunke", "appearanceDesign") ?? game.settings.get("ucurifunke", "sheetDesign");
}
export function mundaneTabsEnabled() { return Boolean(game.user.getFlag("ucurifunke", "mundaneTabs")); }
export function registerDesign() {
  game.settings.register("ucurifunke", "sheetDesign", { name: "Bogendesign", scope: "user", config: false,
    type: String, choices: SHEET_DESIGNS, default: "standard" });
  class GuiMenu extends foundry.applications.api.DialogV2 {
    constructor() { super({ buttons: [{ action: "close", label: "Schließen" }] }); }
    render() { return openGuiSettings(); }
  }
  game.settings.registerMenu("ucurifunke", "appearance", {
    name: "GUI Einstellungen", label: "GUI Einstellungen öffnen", icon: "fa-solid fa-gear", type: GuiMenu, restricted: false
  });
}
const checkbox = (name, label, checked) => `<label class="form-group"><span>${label}</span><input type="checkbox" name="${name}" ${checked ? "checked" : ""}></label>`;
const options = (values, selected) => Object.entries(values).map(([key, label]) => `<option value="${key}" ${String(key) === String(selected) ? "selected" : ""}>${label}</option>`).join("");
let menuPromise;
export function openGuiSettings() {
  if (menuPromise) {
    [...Object.values(foundry.applications.api.ApplicationV2.instances)].find(app => app.element?.classList.contains("uq-gui-settings"))?.bringToFront();
    return menuPromise;
  }
  menuPromise = editGuiSettings().finally(() => { menuPromise = undefined; });
  return menuPromise;
}
// Compatibility for callers of the previous sheet-only preferences dialog.
export const openAppearanceSettings = openGuiSettings;
async function editGuiSettings() {
  const design = currentDesign(), facing = facingPreferences(), ranges = rangePreferences(), grid = gridAppearance();
  try {
    const result = await foundry.applications.api.DialogV2.input({
      classes: [...SYSTEM_DIALOG_CLASSES, "uq-gui-settings"], window: { title: "GUI Einstellungen", resizable: true },
      position: { width: Math.min(680, (globalThis.innerWidth ?? 1024) - 24), height: Math.min(850, (globalThis.innerHeight ?? 900) - 80) }, modal: false, rejectClose: false,
      content: `<div class="uq-gui-content"><p class="hint">Diese Einstellungen gelten nur für deinen Benutzer. Die Darstellung wird live angezeigt; erst Speichern übernimmt die Auswahl.</p>
        <nav class="uq-gui-tabs" role="tablist" aria-label="GUI Bereiche">
          ${[["sheet","Charakterbogen","address-card"],["sounds","Töne","volume-high"],["token","Token","location-arrow"],["scene","Szene","border-all"]].map(([key,label,icon],i)=>`<button type="button" role="tab" id="uq-gui-tab-${key}" data-gui-tab="${key}" aria-controls="uq-gui-panel-${key}" aria-selected="${i===0}" tabindex="${i===0?0:-1}"><i class="fa-solid fa-${icon}" aria-hidden="true"></i> ${label}</button>`).join("")}
        </nav>
        <section role="tabpanel" id="uq-gui-panel-sheet" aria-labelledby="uq-gui-tab-sheet" data-gui-panel="sheet">
          <label class="form-group"><span>Bogendesign</span><select name="design">${options(SHEET_DESIGNS,design)}</select></label>
          ${checkbox("mundaneTabs","Unterreiter für mundane Fertigkeiten",mundaneTabsEnabled())}
          ${checkbox("showMagic","Reiter Magie anzeigen",guiTabVisible("magic"))}
          ${checkbox("showClerical","Reiter Klerikal anzeigen",guiTabVisible("clerical"))}
        </section>
        <section role="tabpanel" id="uq-gui-panel-sounds" aria-labelledby="uq-gui-tab-sounds" data-gui-panel="sounds" hidden>
          ${checkbox("sounds","Würfelklänge beim eigenen Wurf",rollSoundsEnabled())}
        </section>
        <section role="tabpanel" id="uq-gui-panel-token" aria-labelledby="uq-gui-tab-token" data-gui-panel="token" hidden>
          <h3>Blickrichtungspfeil</h3>
          <label class="form-group"><span>Größe</span><select name="facingScale">${options(Object.fromEntries(FACING_SCALES.map(v=>[v,Math.round(v*100)+" %"])),facing.scale)}</select></label>
          <label class="form-group"><span>Design</span><select name="facingDesign">${options(Object.fromEntries(Object.entries(FACING_DESIGNS).map(([k,v])=>[k,v.label])),facing.design)}</select></label>
          <label class="uq-gui-distance"><span>Abstand zum Token</span><input type="range" name="facingDistance" min="-30" max="30" step="1" value="${facing.distance}"><output data-facing-distance></output></label>
          <p class="hint">Versatz zum Standardabstand in Szenenpixeln. Negative Werte rücken den Pfeil näher an das Token.</p>
          <div class="uq-facing-preview" aria-label="Vorschau der Blickrichtung"><div class="uq-facing-preview-token"><i class="fa-solid fa-user" aria-hidden="true"></i></div><div class="uq-facing-preview-arrow"></div></div>
          <fieldset class="uq-range-settings"><legend>Reichweiten</legend>
            ${checkbox("rangeEnabled", "Reichweiten anzeigen", ranges.enabled)}
            <p class="hint">K, M und L markieren die drei Feldreihen im direkten Sichtbereich ausgewählter Token auf quadratischem Raster, unabhängig von der Waffe. Die Anzeige ist nur für dich sichtbar.</p>
            <label class="form-group"><span>Schriftfarbe</span><input type="color" name="rangeColor" value="${ranges.color}"></label>
            <label class="form-group"><span>Schriftgröße (Szenenpixel)</span><input type="number" name="rangeFontSize" min="8" max="72" step="1" value="${ranges.fontSize}" required></label>
            <label class="uq-gui-distance"><span>Transparenz</span><input type="range" name="rangeTransparency" min="0" max="100" step="1" value="${ranges.transparency}"><output data-range-transparency></output></label>
            <div class="uq-range-preview" aria-label="Vorschau der Reichweitenschrift"><span>K</span><span>M</span><span>L</span></div>
          </fieldset>
        </section>
        <section role="tabpanel" id="uq-gui-panel-scene" aria-labelledby="uq-gui-tab-scene" data-gui-panel="scene" hidden>
          <h3>Handlungsleiste</h3>
          ${checkbox("alwaysShowActionDock", "Handlungsleiste immer anzeigen", actionDockAlwaysVisible())}
          <p class="hint">Normalerweise wird die Handlungsleiste nur angezeigt, wenn ein Kampf begonnen wurde und die Zeitleiste geöffnet ist. Diese Option zeigt sie für deinen Benutzer dauerhaft an. Handlungen bleiben an die Voraussetzungen des laufenden Kampfes gebunden.</p>
          <h3>Zielauswahl</h3>
          ${checkbox("retainTargetSelection", "Zielauswahl beibehalten", retainTargetSelection())}
          <p class="hint">Standardmäßig werden Ziele nach Abschluss einer Handlung abgewählt, auch bei Auswahl mit T. Aktivieren, um deine Zielmarkierungen beizubehalten.</p>
          <h3>Rasterdarstellung</h3>
          ${checkbox("gridEnabled", "Persönliche Rasterdarstellung aktivieren", grid.enabled)}
          <p class="hint">Farbe und Transparenz gelten nur für dich auf allen Szenen. Ohne persönliche Darstellung werden die Vorgaben der jeweiligen Szene verwendet. Rastergröße und Spielregeln bleiben unverändert.</p>
          <label class="form-group"><span>Rasterfarbe</span><input type="color" name="gridColor" value="${grid.color}"></label>
          <label class="uq-gui-distance"><span>Transparenz</span><input type="range" name="gridTransparency" min="0" max="100" step="1" value="${grid.transparency}"><output data-grid-transparency></output></label>
          <p class="hint">0 %: vollständig sichtbar · 100 %: unsichtbar</p>
        </section></div>`, ok: { label: "Speichern", icon: "fa-solid fa-save" },
      render: (_event, dialog) => {
        const root=dialog.element;
        root.querySelector('[name="alwaysShowActionDock"]').addEventListener("change", event => previewActionDock(event.target.checked));
        const tabs=[...root.querySelectorAll("[data-gui-tab]")];
        const selectTab=button=>{
          for(const tab of tabs){tab.setAttribute("aria-selected",String(tab===button));tab.tabIndex=tab===button?0:-1;}
          for(const panel of root.querySelectorAll("[data-gui-panel]"))panel.hidden=panel.dataset.guiPanel!==button.dataset.guiTab;
        };
        for(const [index,tab] of tabs.entries()) {
          tab.addEventListener("click",()=>selectTab(tab));
          tab.addEventListener("keydown",event=>{
            const next=event.key==="Home"?0:event.key==="End"?tabs.length-1:event.key==="ArrowRight"?(index+1)%tabs.length:event.key==="ArrowLeft"?(index+tabs.length-1)%tabs.length:null;
            if(next!==null){event.preventDefault();selectTab(tabs[next]);tabs[next].focus();}
          });
        }
        root.querySelector('[name="design"]').addEventListener("change",event=>applyDesign(event.target.value));
        const refresh=()=>{
          const value=normalizeFacing({design:root.querySelector('[name="facingDesign"]').value,scale:root.querySelector('[name="facingScale"]').value,distance:root.querySelector('[name="facingDistance"]').value});
          previewFacing(value);
          root.querySelector('[data-facing-distance]').textContent=(value.distance>0?"+":"")+value.distance+" px";
          const sample=root.querySelector(".uq-facing-preview-arrow"),material=FACING_DESIGNS[value.design];
          sample.style.setProperty("--facing-color",material.color);
          sample.style.setProperty("--facing-outline",material.outline??"#17131b");
          sample.style.setProperty("--facing-outline-width",(material.outlineWidth??2)+"px");
          sample.style.setProperty("--facing-texture",material.texture?`url("${new URL("../"+material.texture,import.meta.url).href}")`:"none");
          sample.style.setProperty("--facing-scale",value.scale);
          sample.style.setProperty("--facing-distance",value.distance+"px");
          sample.classList.toggle("is-material",Boolean(material.texture));
        };
        for(const name of ["facingDesign","facingScale","facingDistance"])for(const event of ["input","change"])root.querySelector(`[name="${name}"]`).addEventListener(event,refresh);
        refresh();
        const refreshRanges=()=>{
          const value=normalizeRanges({enabled:root.querySelector('[name="rangeEnabled"]').checked,color:root.querySelector('[name="rangeColor"]').value,fontSize:root.querySelector('[name="rangeFontSize"]').value,transparency:root.querySelector('[name="rangeTransparency"]').value});
          previewRanges(value);
          root.querySelector('[data-range-transparency]').textContent=value.transparency+" %";
          const sample=root.querySelector('.uq-range-preview');
          sample.style.color=value.color; sample.style.fontSize=value.fontSize+"px";
          sample.style.opacity=String(1-value.transparency/100);
        };
        for(const name of ["rangeEnabled","rangeColor","rangeFontSize","rangeTransparency"])for(const event of ["input","change"])root.querySelector(`[name="${name}"]`).addEventListener(event,refreshRanges);
        refreshRanges();
        const refreshGrid=()=>{
          const enabled=root.querySelector('[name="gridEnabled"]').checked;
          const value=normalizeGridAppearance({enabled,color:root.querySelector('[name="gridColor"]').value,transparency:root.querySelector('[name="gridTransparency"]').value});
          previewGridAppearance(value);
          root.querySelector('[data-grid-transparency]').textContent=value.transparency+" %";
        };
        for(const name of ["gridEnabled","gridColor","gridTransparency"])for(const event of ["input","change"])root.querySelector(`[name="${name}"]`).addEventListener(event,refreshGrid);
        refreshGrid();
      }
    });
    if (!result) return;
    const checked=value=>[true,1,"1","true","on"].includes(value);
    await game.user.update({
      "flags.ucurifunke.appearanceDesign":Object.hasOwn(SHEET_DESIGNS,result.design)?result.design:design,
      "flags.ucurifunke.guiRollSounds":checked(result.sounds),
      "flags.ucurifunke.mundaneTabs":checked(result.mundaneTabs),
      "flags.ucurifunke.guiShowMagic":checked(result.showMagic),
      "flags.ucurifunke.guiShowClerical":checked(result.showClerical),
      "flags.ucurifunke.alwaysShowActionDock":checked(result.alwaysShowActionDock),
      "flags.ucurifunke.retainTargetSelection":checked(result.retainTargetSelection),
      "flags.ucurifunke.facingPreferences":normalizeFacing({design:result.facingDesign,scale:result.facingScale,distance:result.facingDistance}),
      "flags.ucurifunke.rangePreferences":normalizeRanges({enabled:checked(result.rangeEnabled),color:result.rangeColor,fontSize:result.rangeFontSize,transparency:result.rangeTransparency}),
      "flags.ucurifunke.gridAppearance":normalizeGridAppearance({enabled:checked(result.gridEnabled),color:result.gridColor??grid.color,transparency:result.gridTransparency??grid.transparency})
    });
    for (const app of Object.values(foundry.applications.api.ApplicationV2.instances)) {
      if (app.rendered && app.element?.classList.contains("ucurifunke-sheet")) void app.render();
    }
  } finally { previewFacing(null); previewRanges(null); previewGridAppearance(null); previewActionDock(null); applyDesign(currentDesign()); }
}
