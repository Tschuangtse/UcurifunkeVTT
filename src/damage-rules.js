export function netDamage(damage, armor, resistant = false) {
  if (![damage, armor].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 1000000))
    throw new Error("Schaden und Rüstschutz müssen ganze Zahlen von 0 bis 1.000.000 sein.");
  const rest = Math.max(0, damage - armor);
  return resistant ? Math.round(rest / 2) : rest;
}

export function damageRecipients(token, users, activeGM) {
  const owners = [...users].filter(u => !u.isGM && u.role !== 0 && token.actor?.testUserPermission(u, "OWNER"));
  return owners.length ? owners.map(u => u.id) : activeGM ? [activeGM.id] : [...users].filter(u => u.isGM).map(u => u.id);
}
