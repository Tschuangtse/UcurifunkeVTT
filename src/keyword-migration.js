import { automationAuthority } from "./automation-queue.js";
import { extractLegacyKeywords, keywordScope, creatureScope } from "./keywords.js";
import { convertCharacter } from "./import-data.js";
import { convertRetinue, retinueSource } from "./retinue.js";
import { SYSTEM_DIALOG_CLASSES } from "./appearance.js";
import { escapeHtml } from "./check-card.js";

const supported = actor => ["character", "npc", "retinue"].includes(actor.type);
export function planKeywordMigration(source, { ownerType } = {}) {
  const updates = [], beforeItems = [];
  for (const item of source.items ?? []) {
    if (!["weapon", "equipment"].includes(item.type) || item.system.keywordVersion >= 1) continue;
    const data = item.system;
    const converted = extractLegacyKeywords(data.properties ?? "", keywordScope(data.group));
    const needsSource = Boolean(data.sourceId && !/^(?:nsc:|attack:)/.test(data.sourceId));
    updates.push({ _id: item._id, "system.keywordVersion": 1, "system.keywordProperties": converted.keywordProperties,
      "system.properties": converted.properties, "system.keywordNeedsSource": needsSource });
    beforeItems.push({ _id: item._id, system: structuredClone(data) });
  }
  let system;
  if (!(source.system.keywordVersion >= 1)) {
    const details = source.system.companionDetails ?? [];
    const legacy = details.filter(row => row.name === "Besondere Eigenschaften").map(row => row.value).join("\n");
    const converted = extractLegacyKeywords(legacy, creatureScope(source.system.companionKind));
    system = { "system.keywordVersion": 1, "system.keywordProperties": converted.keywordProperties,
      "system.keywordNeedsSource": source.type === "retinue" && ownerType === "character" };
    if (converted.keywordProperties.length) system["system.companionDetails"] = details.map(row => row.name === "Besondere Eigenschaften" ? { ...row, value: converted.properties } : row);
  }
  return { updates, system, beforeItems };
}

async function backUp(actor, flag, items, includeActor = false) {
  const saved = actor.getFlag("ucurifunke", flag);
  const entries = saved?.items ?? [];
  const additions = items.filter(item => !entries.some(old => old._id === item._id));
  if (saved && !additions.length && (!includeActor || saved.actor)) return;
  await actor.setFlag("ucurifunke", flag, { version: 1, at: saved?.at ?? new Date().toISOString(),
    ...(saved?.actor ? { actor: saved.actor } : includeActor ? { actor: {
      keywordVersion: actor.system.keywordVersion ?? 0, keywordProperties: actor.system.toObject?.().keywordProperties ?? [],
      keywordNeedsSource: actor.system.keywordNeedsSource ?? false,
      keywordComponents: actor.system.toObject?.().keywordComponents ?? [],
      companionDetails: actor.system.toObject?.().companionDetails ?? [] } } : {}), items: [...entries, ...additions] });
}

// Process independent token actors first, before their directory actor can
// supply inherited defaults. No IDs, tokens, numerical values or images change.
export async function migrateKeywords({ actors = game.actors, scenes = game.scenes } = {}) {
  if (!automationAuthority()) return [];
  const targets = [...scenes].flatMap(scene => [...scene.tokens].filter(token => !token.actorLink && token.actor && supported(token.actor)).map(token => token.actor));
  targets.push(...[...actors].filter(supported));
  const report = [];
  for (const actor of targets) {
    const ownerType = game.actors?.get?.(actor.getFlag("ucurifunke", "retinueOwner"))?.type;
    const plan = planKeywordMigration(actor.toObject(), { ownerType });
    if (!plan.updates.length && !plan.system) continue;
    await backUp(actor, "keywordMigrationBackup", plan.beforeItems, Boolean(plan.system));
    if (plan.updates.length) await actor.updateEmbeddedDocuments("Item", plan.updates);
    if (plan.system) await actor.update(plan.system);
    report.push({ name: actor.name, uuid: actor.uuid, items: plan.updates.length,
      needsSource: plan.updates.filter(row => row["system.keywordNeedsSource"]).length + Number(Boolean(plan.system?.["system.keywordNeedsSource"])) });
  }
  return report;
}

const mergeText = (current = "", incoming = "") => !incoming || current.includes(incoming) ? current : !current || incoming.includes(current) ? incoming : current + "\n" + incoming;
export function supplementalItemPatch(current, incoming) {
  const patch = { _id: current._id, "system.keywordVersion": 1, "system.keywordNeedsSource": false,
    "system.keywordProperties": incoming.system.keywordProperties, "system.properties": mergeText(current.system.properties, incoming.system.properties) };
  if (current.type === "weapon") {
    patch["system.tpKk"] = incoming.system.tpKk ?? "";
    // A changed damage expression is a manual/final value: never add TP/KK to it.
    patch["system.damageIncludesAttributeBonus"] = current.system.damage !== incoming.system.damage || incoming.system.damageIncludesAttributeBonus !== false;
    patch["system.loadingSpeed"] = incoming.system.loadingSpeed ?? null;
    patch["system.standardLoadingSpeed"] = incoming.system.standardLoadingSpeed ?? null;
    if (current.system.reload === incoming.system.loadingSpeed) patch["system.reload"] = incoming.system.reload;
  }
  return patch;
}

export async function supplementKeywordSource(owner, source, { actors = game.actors, scenes = game.scenes } = {}) {
  if (!owner.isOwner || owner.type !== "character") throw new Error("Bitte einen eigenen Pedipalpus-Charakter wählen.");
  const data = convertCharacter(source);
  if (![owner.name, owner.system.sourceName].includes(data.name)) throw new Error("Die Datei gehört nicht zu diesem Charakter.");
  const retinue = convertRetinue(retinueSource(source));
  const targets = [[owner, data]];
  for (const actor of actors) if (actor.type === "retinue" && actor.isOwner && actor.getFlag("ucurifunke", "retinueOwner") === owner.id) {
    const incoming = retinue.find(row => row.sourceKey === actor.getFlag("ucurifunke", "retinueSource"));
    if (incoming) targets.push([actor, incoming.data]);
  }
  for (const [actor, incoming] of [...targets]) for (const scene of scenes) for (const token of scene.tokens) {
    if (!token.actorLink && token.actorId === actor.id && token.actor?.isOwner) targets.push([token.actor, incoming]);
  }
  let changed = 0, unmatched = 0;
  for (const [actor, incoming] of targets) {
    const current = actor.toObject();
    const patches = [], before = [];
    for (const item of current.items ?? []) {
      if (!["weapon", "equipment"].includes(item.type)) continue;
      const matches = incoming.items.filter(row => item.system.sourceId && row.system.sourceId === item.system.sourceId);
      if (matches.length !== 1) { if (item.system.keywordNeedsSource) unmatched++; continue; }
      patches.push(supplementalItemPatch(item, matches[0])); before.push(item);
    }
    await backUp(actor, "keywordSourceBackup", before, actor.type === "retinue");
    if (patches.length) { await actor.updateEmbeddedDocuments("Item", patches); changed += patches.length; }
    if (actor.type === "retinue") {
      const currentDetails = actor.system.toObject().companionDetails ?? [];
      const extra = incoming.system.companionDetails?.find(row => row.name === "Besondere Eigenschaften")?.value;
      const details = currentDetails.some(row => row.name === "Besondere Eigenschaften")
        ? currentDetails.map(row => row.name === "Besondere Eigenschaften" ? { ...row, value: mergeText(row.value, extra) } : row)
        : extra ? [...currentDetails, { name: "Besondere Eigenschaften", value: extra }] : currentDetails;
      await actor.update({ "system.keywordVersion": 1, "system.keywordNeedsSource": false, "system.companionDetails": details,
        "system.keywordProperties": incoming.system.keywordProperties, "system.keywordComponents": incoming.system.keywordComponents ?? [] });
    }
  }
  return { changed, unmatched };
}

Hooks.once("init", () => {
  class MigrationReport extends foundry.applications.api.DialogV2 {
    constructor() { super({ buttons: [{ action: "close", label: "Schließen" }] }); }
    render() {
      const targets = [...game.actors].filter(supported).map(actor => ({ actor, name: actor.name }));
      for (const scene of game.scenes) for (const token of scene.tokens) if (!token.actorLink && token.actor && supported(token.actor)) targets.push({ actor: token.actor, name: `${token.name} · Szene ${scene.name}` });
      const rows = targets.map(({ actor, name }) => ({ name,
        missing: actor.items.filter(item => item.system.keywordNeedsSource).length + Number(Boolean(actor.system.keywordNeedsSource)) })).filter(row => row.missing);
      return foundry.applications.api.DialogV2.prompt({ classes: SYSTEM_DIALOG_CLASSES, window: { title: "Eigenschaftenmigration" }, position: { width: 620 },
        content: `<p>Vorhandene Angaben wurden ohne Änderung der Spielwerte übernommen. Frühere Importe haben nicht alle Quelldetails gespeichert. Zum Ergänzen den bestehenden Charakter importieren und „Nur Eigenschaften ergänzen“ verwenden. Dabei bleiben Spielstand und manuelle Werte erhalten.</p><ul>${rows.map(row => `<li>${escapeHtml(row.name)}: ${row.missing} Einträge mit unvollständigen Quelldetails</li>`).join("") || "<li>Keine ausstehenden Quelldetails bei Akteuren und Token.</li>"}</ul>`,
        ok: { label: "Schließen" }, rejectClose: false });
    }
  }
  game.settings.registerMenu("ucurifunke", "keywordMigration", { name: "Eigenschaftenmigration", label: "Migrationsbericht anzeigen", icon: "fa-solid fa-list-check", type: MigrationReport, restricted: true });
});
Hooks.once("ready", () => {
  game.ucurifunke ??= {};
  game.ucurifunke.keywordMigration = migrateKeywords().then(report => {
    game.ucurifunke.keywordMigrationReport = report;
    if (report.length) ui.notifications.info(`Eigenschaftenmigration: ${report.length} Akteure übernommen. Details unter Systemeinstellungen → Eigenschaftenmigration.`);
    return report;
  }).catch(error => { console.error("Ucurifunke · Eigenschaftenmigration", error); ui.notifications.error("Die Eigenschaftenmigration ist nicht vollständig. Bitte die Konsole prüfen und die Welt erneut laden."); });
});
