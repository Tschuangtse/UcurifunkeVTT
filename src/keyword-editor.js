import { KEYWORDS } from "./keyword-catalog.js";
import { normalizeKeywords } from "./keywords.js";
import { escapeHtml as esc } from "./check-card.js";

function keywordRow(scope, row = {}) {
  const choices = KEYWORDS.filter(def => def.Scopes.includes(scope)).map(def => ({ id: def.Id, name: def.Name }));
  if (row.id && !choices.some(def => def.id === row.id)) choices.push({ id: row.id, name: row.name || row.id });
  return `<div class="uq-keyword-edit-row"><label>Eigenschaft<select data-kw-field="id" required><option value="">Bitte wählen</option>${choices.map(def => `<option value="${esc(def.id)}" ${def.id === row.id ? "selected" : ""}>${esc(def.id === row.id ? row.name || def.name : def.name)}</option>`).join("")}</select></label>
    <input type="hidden" data-kw-field="name" value="${esc(row.name ?? "")}">
    <label>Parameter<input data-kw-field="parameter" value="${esc(row.parameter ?? "")}"></label>
    <label><input type="checkbox" data-kw-field="isPresent" ${row.isPresent !== false ? "checked" : ""}> Aktiv</label>
    <button type="button" data-remove-keyword aria-label="Eigenschaft entfernen"><i class="fa-solid fa-trash" inert></i></button>
    <label class="uq-manual-wide">Gespeicherter Regeltext<textarea data-kw-field="ruleText" rows="2">${esc(row.ruleText ?? "")}</textarea></label></div>`;
}
export function keywordEditor(scope, rows) {
  return `<details class="uq-manual-wide uq-keyword-editor" data-keyword-scope="${esc(scope)}"><summary>Zugeordnete Eigenschaften</summary><div data-keyword-rows>${normalizeKeywords(rows).map(row => keywordRow(scope, row)).join("")}</div><button type="button" data-add-keyword>Eigenschaft hinzufügen</button></details>`;
}
export function bindKeywordEditor(root) {
  root.addEventListener("click", event => {
    const add = event.target.closest("[data-add-keyword]"), remove = event.target.closest("[data-remove-keyword]");
    if (add) {
      const owner = add.closest("[data-keyword-scope]");
      owner.querySelector("[data-keyword-rows]").insertAdjacentHTML("beforeend", keywordRow(owner.dataset.keywordScope));
    }
    if (remove) remove.closest(".uq-keyword-edit-row").remove();
  });
  root.addEventListener("change", event => {
    if (!event.target.matches('[data-kw-field="id"]')) return;
    const def = KEYWORDS.find(def => def.Id === event.target.value), row = event.target.closest(".uq-keyword-edit-row");
    if (def) { row.querySelector('[data-kw-field="name"]').value = def.Name; row.querySelector('[data-kw-field="ruleText"]').value = def.RuleText; }
  });
}
export function readKeywordEditor(owner) {
  return normalizeKeywords([...owner.querySelectorAll(".uq-keyword-edit-row")].map(row => Object.fromEntries([...row.querySelectorAll("[data-kw-field]")].map(field => [field.dataset.kwField, field.type === "checkbox" ? field.checked : field.value]))));
}
