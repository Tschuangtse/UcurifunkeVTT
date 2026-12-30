import { ACTIONS } from "./actions/actions.js";
import { reloadFromKeywords } from './keywords.js';

export function reloadTimes(actor,item) {
  const data=item.system,base=data.loadingSpeed??data.reload;
  if(data.group!=='Fernkampf'||!Number.isInteger(base))return null;
  const names=String(data.technique??'').split(/[,;/]/).map(s=>s.trim().toLocaleLowerCase('de'));
  const skill=Math.max(0,...(actor?.system?.skills??[]).filter(s=>s.group==='Fernkampf'&&names.includes(s.name.toLocaleLowerCase('de'))).map(s=>Number(s.value)||0));
  return {base,skill,effective:reloadFromKeywords(base,base,skill,data.keywordProperties)};
}

export function weaponTickFields(item,actor=item.parent) {
  const { group, speed, parryTicks, preparedCheck, useAttackTicks, parry } = item.system;
  const ranged = group === "Fernkampf";
  const attack = ranged && (!preparedCheck && !useAttackTicks || !Number.isInteger(speed) || speed <= 0)
    ? ACTIONS.get("ranged").ticks : speed;
  return [
    { action: ranged ? "ranged" : "melee", label: "Angriff", source: attack },
    { action: "parry", label: "Parade", source: !ranged && Number.isInteger(parry) ? parryTicks ?? ACTIONS.get("parry").ticks : null },
    { action: "reload", label: "Effektive Ladezeit", source: ranged ? reloadTimes(actor,item)?.effective : null, base: ranged ? reloadTimes(actor,item)?.base : null }
  ].filter(field => Number.isInteger(field.source));
}

export function effectiveTicks(actor, action, weaponId, fallback) {
  return actor?.getFlag?.("ucurifunke", "actionTickOverrides")?.[action]?.[weaponId ?? "manual"] ?? fallback;
}

export function tickOverridePatch(actor, action, weaponId, ticks, source) {
  const key = weaponId ?? "manual";
  const path = "flags.ucurifunke.actionTickOverrides." + action + ".";
  const previous = effectiveTicks(actor, action, weaponId, undefined);
  if (ticks === source) return previous !== undefined ? { [path + key]: new foundry.data.operators.ForcedDeletion() } : {};
  return previous !== ticks ? { [path + key]: ticks } : {};
}
