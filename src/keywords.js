import { KEYWORDS } from "./keyword-catalog.js";

const text = value => typeof value === "string" ? value : "";
const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const keywordScope = group => group === "Rüstung" ? "armor" : ["Nahkampf", "Nebenhand", "Fernkampf"].includes(group) ? "weapon" : "item";
export const creatureScope = kind => ({ Dämon: "demon", Untoter: "undead", Tier: "animal", Chimäre: "chimera", Daimonid: "chimera", Pflanzenchimäre: "chimera" })[kind] ?? "person";

export function normalizeKeywords(rows) {
  return (Array.isArray(rows) ? rows : []).filter(row => row && typeof row === "object").map(row => ({
    id: text(row.id ?? row.Id).trim(), name: text(row.name ?? row.Name).trim(),
    ruleText: text(row.ruleText ?? row.RuleText), parameter: text(row.parameter ?? row.Parameter),
    isPresent: (row.isPresent ?? row.IsPresent) !== false
  })).filter(row => row.id || row.name);
}

// Match only leading standalone labels, never a keyword mentioned in prose.
export function extractLegacyKeywords(input, scope) {
  const original = text(input), properties = [], remaining = [];
  const aliases = KEYWORDS.filter(row => row.Scopes.includes(scope)).flatMap(definition =>
    [...new Set([...(definition.Aliases ?? []), definition.Name])].map(alias => ({ definition, alias })))
    .sort((a, b) => b.alias.length - a.alias.length);
  const nextLabel = aliases.map(row => escape(row.alias)).join("|");
  for (const originalLine of original.replaceAll("\r\n", "\n").split("\n")) {
    let line = originalLine.trim(), changed = false;
    if (/^Keine Schreckgestalt\b/i.test(line)) for (const row of properties.filter(row => row.id === "creature.fear-aura")) row.isPresent = false;
    while (line.length) {
      let property, consumed = 0;
      for (const { definition, alias } of aliases) {
        const prefix = { "creature.immunity": "(?:Immunität|Immununität|Immun)\\s+(?:gegen|gegenüber)",
          "creature.resistance": "Resistenz\\s+(?:gegen|gegenüber)", "creature.vulnerability": "Verwundbarkeit\\s+(?:gegen|gegenüber)" }[definition.Id];
        const target = prefix && line.match(new RegExp("^" + prefix + "\\s+(.+?)(?=[.;:]|,\\s*(?:" + nextLabel + ")\\b|$)[.;,]?\\s*", "i"));
        const match = target || line.match(new RegExp("^" + escape(alias) + "(?:\\s+(III|II|I))?(?:\\s*\\(([^()]*)\\))?(?=\\s*(?:[.;,:]|$))\\s*[.;,]?\\s*", "i"));
        if (!match) continue;
        let parameter = target ? match[1].trim() : [match[1], match[2]].filter(Boolean).join("; ");
        parameter = ({ "Durch Erz gehen": "Erz", "Durch Feuer gehen": "Feuer", "Durch alle Elemente gehen": "Alle Elemente" })[alias] ?? parameter;
        property = { id: definition.Id, name: definition.Name, ruleText: definition.RuleText, parameter, isPresent: true };
        consumed = line.slice(match[0].length).startsWith(":") ? 0 : match[0].length;
        break;
      }
      if (!property) break;
      if (!["creature.immunity", "creature.resistance", "creature.vulnerability", "creature.element-walk"].includes(property.id)) {
        for (let i = properties.length - 1; i >= 0; i--) if (properties[i].id === property.id && properties[i].parameter !== property.parameter) properties.splice(i, 1);
      }
      if (!properties.some(row => row.id === property.id && row.parameter === property.parameter)) properties.push(property);
      if (!consumed) break;
      changed = true; line = line.slice(consumed).trimStart();
    }
    if (line.length) remaining.push(changed ? line : originalLine);
    else if (!originalLine.length) remaining.push("");
  }
  return { keywordProperties: properties, properties: properties.length ? remaining.join(original.includes("\r\n") ? "\r\n" : "\n").trim() : original };
}

export function sourceKeywords(source, scope) {
  if (Object.hasOwn(source, "KeywordProperties")) return { keywordProperties: normalizeKeywords(source.KeywordProperties), properties: text(source.SpecialProperties), keywordVersion: 1 };
  const legacy = scope === "armor" ? [...(source.SelectedProperties ?? []), text(source.SpecialProperties)].join("\n") : text(source.SpecialProperties);
  return { ...extractLegacyKeywords(legacy, scope), keywordVersion: 1 };
}
export const hasKeyword = (rows, id) => normalizeKeywords(rows).some(row => row.id === id && row.isPresent);
export function keywordLabels(rows) {
  return normalizeKeywords(rows).map(row => ({ ...row, label: (row.name || row.id) + (row.parameter ? ` (${row.parameter})` : ""), inactive: !row.isPresent }));
}

export function attributeDamageBonus(tpKk, attributes, finesse) {
  const match = text(tpKk).match(/^\s*(\d+)\s*\/\s*(\d+)\s*$/);
  if (!match || Number(match[2]) <= 0) return 0;
  const value = key => Number(attributes?.find(row => row.key?.toUpperCase() === key)?.value ?? 0);
  const stat = finesse ? Math.max(value("KK"), value("GE")) : value("KK");
  return Math.max(0, Math.trunc((stat - Number(match[1])) / Number(match[2])));
}
export function reloadFromKeywords(loading, standard, skill, keywords) {
  if (loading == null) return null;
  if (!hasKeyword(keywords, "weapon.ammunition")) return loading;
  if (hasKeyword(keywords, "weapon.repeating")) return Math.max(8, loading);
  return Math.max(8, Math.ceil(loading - (standard ?? loading) * Math.floor(Math.max(0, skill) / 5) / 8));
}
