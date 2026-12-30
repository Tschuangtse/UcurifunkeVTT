import { effectiveActor } from "./effect-values.js";
import { attributeDamageBonus, hasKeyword } from "./keywords.js";

export function weaponDamage(actor, weapon) {
  const { base, attribute } = weaponDamageParts(actor, weapon);
  return base && attribute ? `${base}+${attribute}` : base;
}

export function weaponDamageParts(actor, weapon) {
  const data = weapon?.system;
  if (!data) return { base: "", attribute: 0 };
  // NPC/retinue attacks and legacy Foundry values may already be final totals.
  if (data.damageIncludesAttributeBonus !== false) return { base: data.damage ?? "", attribute: 0 };
  const bonus = attributeDamageBonus(data.tpKk, effectiveActor(actor)?.system.attributes, hasKeyword(data.keywordProperties, "weapon.finesse"));
  return { base: data.damage ?? "", attribute: bonus };
}
