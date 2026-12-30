export const COMPLEX_ACTION_INTERVAL = 8;
import { normalizeMagicAction } from '../magic-rules.js';

export function isComplexActionDuration(value) {
  return Number.isSafeInteger(value) && value >= 1 && value <= 1000000;
}

export function normalizeComplexAction(value) {
  if (!value || typeof value !== "object") return null;
  const name = String(value.name ?? "").trim();
  const { duration, spent } = value;
  const magic=value.actionId==='magic'?normalizeMagicAction(value.magic):null;
  if (!name || !isComplexActionDuration(duration) || !Number.isSafeInteger(spent) || spent < 1
    || spent > duration||spent===duration&&!magic) return null;
  return { name, duration, spent,...(value.actionId==='reload'?{actionId:'reload'}:{}),...(magic?{actionId:'magic',magic}:{}) };
}
