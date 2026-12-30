// Grundregelwerk, Kapitel „Handlungen im Kampf“.
// Gelegenheitsangriff is reactive by its trigger; the GM confirmed (R) despite
// the inconsistent "Aktion" heading in the current rulebook.
// null means that the GM supplies the COMPLETE tick cost, including modifiers.
export const CATEGORIES = [
  { id: "offensive", label: "Offensiv", title: "Offensive Handlungen", icon: "fa-solid fa-khanda", actions: [
    { id: "melee", kind: "action", name: "Nahkampfangriff", ticks: null, hint: "Waffengeschwindigkeit in Ticks." },
    { id: "approach", kind: "action", name: "Annähern", ticks: null, hint: "Waffengeschwindigkeit in Ticks." },
    { id: "ranged", kind: "action", name: "Fernkampfangriff", ticks: 4 },
    { id: "retreat", kind: "action", name: "Entfernen", ticks: 8 },
    { id: "opportunity", kind: "reaction", name: "Gelegenheitsangriff", ticks: null, hint: "Halbe Waffengeschwindigkeit in Ticks." },
    { id: "ram", kind: "action", name: "Rammen", ticks: null, hint: "Gesamtkosten: 4 Ticks + Anzahl der Felder Distanz. Die 4 Ticks des Verteidigers werden separat verbucht." }
  ] },
  { id: "defensive", label: "Defensiv", title: "Defensive Handlungen", icon: "fa-solid fa-shield-halved", actions: [
    { id: "dodge", kind: "reaction", name: "Ausweichen", ticks: 4 },
    { id: "intervene", kind: "reaction", name: "Dazwischengehen", ticks: 8 },
    { id: "parry", kind: "reaction", name: "Parade", ticks: 4 },
    { id: "allow-hit", kind: "reaction", name: "Treffer zulassen", ticks: 0 }
  ] },
  { id: "movement", label: "Bewegung", title: "Bewegungshandlungen", icon: "fa-solid fa-person-walking", actions: [
    { id: "stand", kind: "action", name: "Aufstehen", ticks: 4, hint: "Je Positionswechsel: liegend → kniend oder kniend → stehend." },
    { id: "crawl", kind: "action", name: "Kriechen", ticks: 4 },
    { id: "make-room", kind: "reaction", name: "Platz machen", ticks: 2 },
    { id: "step", kind: "action", name: "Schritt", ticks: 2, hint: "Umdrehen ist beim Schritt kostenlos enthalten." },
    { id: "run", kind: "action", name: "Rennen", ticks: 4 },
    { id: "pull-back", kind: "action", name: "Zurückreißen", ticks: 8, hint: "8 Ticks für den Anwender. Die 4 Ticks des Ziels werden separat verbucht." }
  ] },
  { id: "tactical", label: "Taktisch", title: "Taktische Handlungen", icon: "fa-solid fa-chess", actions: [
    { id: "magic", kind: "action", name: "Magie wirken", ticks: null, hint: "Magische Fähigkeit und Wirkdauer wählen." },
    { id: "coordinate", kind: "action", name: "Absprache", ticks: 4 },
    { id: "cover", kind: "action", name: "Deckung nehmen", ticks: 4 },
    { id: "skill", kind: "action", name: "Fertigkeit nutzen", ticks: null, hint: "Dauer der Fertigkeit, des Zaubers oder Wunders; sonst 8 Ticks." },
    { id: "formation", kind: "action", name: "Formation einnehmen", ticks: 8, hint: "Jedes Mitglied bringt seine Ticks einzeln auf." },
    { id: "style", kind: "action", name: "Kampfstil wechseln", ticks: 4 },
    { id: "stance", kind: "action", name: "Haltung wechseln", ticks: 4 },
    { id: "reload", kind: "action", name: "Nachladen", ticks: null, hint: "Ladezeit der Fernkampfwaffe in Ticks." },
    { id: "hand", kind: "action", name: "Waffenhand wechseln / Waffe reichen", ticks: 4, hint: "Beim Reichen müssen beide Akteure die Handlung einzeln durchführen." },
    { id: "draw", kind: "action", name: "Waffe ziehen", ticks: null, hint: "Einhändig: Seite 4, Rücken 8 Ticks. Zweihändig jeweils +4. Vom Boden: 4 Ticks. Sonderfertigkeiten berücksichtigen." },
    { id: "aim", kind: "action", name: "Zielen", ticks: 4, hint: "Je Zielschritt 4 Ticks und 1 Punkt Erleichterung. Höchstens vier Zielschritte pro Zielvorgang." }
  ] }
];

export const ACTIONS = new Map(CATEGORIES.flatMap(category => category.actions.map(action => [action.id, action])));
// Kept for stored effect filters and pending requests from a client awaiting reload.
export const LEGACY_ACTIONS = new Map([
  ["parry-maneuver", { id: "parry-maneuver", kind: "reaction", name: "Parade mit defensivem Manöver", ticks: 8 }],
  ["turn", { id: "turn", kind: "action", name: "Umdrehen", ticks: 1 }],
  ["ram-defense", { id: "ram-defense", kind: "reaction", name: "Rammen abwehren", ticks: 4 }]
]);
export const VARIABLE_COST = Object.freeze({ min: 0, max: 32, default: 8 });

export function parseCost(value, {min=VARIABLE_COST.min,max=VARIABLE_COST.max}={}) {
  if (value === null || value === undefined || String(value).trim() === "") throw new Error("Bitte eine ganze Tickzahl von 0 bis 32 eingeben.");
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    throw new Error(`Bitte eine ganze Tickzahl von ${min} bis ${max} eingeben.`);
  }
  return number;
}
