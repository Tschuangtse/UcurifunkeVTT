// Preserve storage indices when displaying the newest history entries first.
export function experienceHistory(entries) {
  return entries.map((entry,index)=>({entry,index})).sort((a,b)=>(Number(b.entry.at)||0)-(Number(a.entry.at)||0)||b.index-a.index);
}
export function actorImportProfile(actor) {
  if(actor?.type==='npc')return {format:'npc',label:'NSC aus NSCGenerator importieren',title:'NSC aus NSCGenerator aktualisieren',fileLabel:'NSCGenerator-Datei',success:'NSC aus NSCGenerator aktualisiert.'};
  if(actor?.type==='character')return {format:'character',label:'Aus Pedipalpus aktualisieren',title:'Charakter aus Pedipalpus aktualisieren',fileLabel:'Pedipalpus-Charakterdatei',success:'Charakter aus Pedipalpus aktualisiert.'};
  return null;
}
export function assertActorImportFormat(type,isNpc) {
  if(type==='npc'&&!isNpc)throw new Error('Für einen NSC wird eine NSCGenerator-Datei benötigt. Pedipalpus-Charakterdateien gehören zum Bogentyp Charakter.');
  if(type!=='npc'&&isNpc)throw new Error('NSC-Dateien können nur in Akteure vom Typ NSC importiert werden.');
}
