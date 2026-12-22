import { effectiveActor } from "./effect-values.js";
import { attributeDamageBonus, hasKeyword } from "./keywords.js";

export function weaponDamage(actor, weapon) {
  const data = weapon?.system;
  if (!data) return "";
  // NPC/retinue attacks and legacy Foundry values may already be final totals.
  if (data.damageIncludesAttributeBonus !== false) return data.damage ?? "";
  const bonus = attributeDamageBonus(data.tpKk, effectiveActor(actor)?.system.attributes, hasKeyword(data.keywordProperties, "weapon.finesse"));
  return data.damage && bonus ? `${data.damage}+${bonus}` : data.damage ?? "";
}
