export const COMPLEX_ACTION_INTERVAL = 8;

export function isComplexActionDuration(value) {
  return Number.isSafeInteger(value) && value >= 1 && value <= 1000000;
}

export function normalizeComplexAction(value) {
  if (!value || typeof value !== "object") return null;
  const name = String(value.name ?? "").trim();
  const { duration, spent } = value;
  if (!name || !isComplexActionDuration(duration) || !Number.isSafeInteger(spent) || spent < 1
    || spent >= duration) return null;
  return { name, duration, spent,...(value.actionId==='reload'?{actionId:'reload'}:{}) };
}
