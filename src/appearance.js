import { FACING_DESIGNS, FACING_SCALES, facingPreferences, normalizeFacing, previewFacing, guiTabVisible, rollSoundsEnabled } from "./gui-preferences.js";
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
  const design = currentDesign(), facing = facingPreferences();
  try {
    const result = await foundry.applications.api.DialogV2.input({
      classes: [...SYSTEM_DIALOG_CLASSES, "uq-gui-settings"], window: { title: "GUI Einstellungen", resizable: true },
      position: { width: Math.min(600, (globalThis.innerWidth ?? 1024) - 24) }, modal: false, rejectClose: false,
      content: `<div class="uq-gui-content"><p class="hint">Diese Einstellungen gelten nur für deinen Benutzer. Bogendesign und Pfeile werden live angezeigt; erst Speichern übernimmt die Auswahl.</p>
        <nav class="uq-gui-tabs" role="tablist" aria-label="GUI Bereiche">
          ${[["sheet","Charakterbogen","address-card"],["sounds","Töne","volume-high"],["token","Token","location-arrow"]].map(([key,label,icon],i)=>`<button type="button" role="tab" id="uq-gui-tab-${key}" data-gui-tab="${key}" aria-controls="uq-gui-panel-${key}" aria-selected="${i===0}" tabindex="${i===0?0:-1}"><i class="fa-solid fa-${icon}" aria-hidden="true"></i> ${label}</button>`).join("")}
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
        </section></div>`, ok: { label: "Speichern", icon: "fa-solid fa-save" },
      render: (_event, dialog) => {
        const root=dialog.element;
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
      "flags.ucurifunke.facingPreferences":normalizeFacing({design:result.facingDesign,scale:result.facingScale,distance:result.facingDistance})
    });
    for (const app of Object.values(foundry.applications.api.ApplicationV2.instances)) {
      if (app.rendered && app.element?.classList.contains("ucurifunke-sheet")) void app.render();
    }
  } finally { previewFacing(null); applyDesign(currentDesign()); }
}
