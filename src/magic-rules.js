export const MAGIC_TABS=[{id:'spell',label:'Zauber'},{id:'ritual',label:'Ritual'},{id:'rite',label:'Ritus'}];
export const magicTab=group=>({Zauber:'spell',Rituale:'ritual',Ritual:'ritual',Riten:'rite',Ritus:'rite',Magisch:'spell','Magische Fertigkeiten':'spell'})[group];
export function castingTicks(value){
  if(Number.isSafeInteger(value)&&value>0&&value<=1000000)return value;
  const m=String(value??'').trim().match(/^(\d+)\s*(?:Ticks?|T)?$/i);
  const n=m?Number(m[1]):0;return Number.isSafeInteger(n)&&n>0&&n<=1000000?n:null;
}
export function magicChoices(actor){
  return(actor.system.skills??[]).flatMap((skill,index)=>magicTab(skill.group)?[{index,name:skill.name,group:skill.group,tab:magicTab(skill.group),hasCheck:skill.castingHasCheck!==false,duration:castingTicks(skill.castingTicks),durationText:skill.castingTimeText??''}]:[])
    .sort((a,b)=>a.name.localeCompare(b.name,'de'));
}
export function normalizeMagicAction(value){
  if(!value||!/^[a-zA-Z0-9]{16}$/.test(value.id??'')||!magicTab(value.group)||typeof value.skillName!=='string'||!value.skillName.length||value.skillName.length>300)return null;
  if(!['waiting','pending','done'].includes(value.status))return null;
  return{id:value.id,skillName:value.skillName,group:value.group,atStart:value.atStart===true,hasCheck:value.hasCheck!==false,status:value.status,initiator:String(value.initiator??'').slice(0,64),
    ...(value.claim&&typeof value.claim.user==='string'&&Number.isFinite(value.claim.at)?{claim:{user:value.claim.user,at:value.claim.at}}:{}),
    ...(typeof value.rollMessage==='string'?{rollMessage:value.rollMessage.slice(0,100)}:{})};
}
export function magicRoll(actor,reference,keys){
  const skills=actor.system.skills??[],matches=skills.filter(s=>s.name===reference.skillName&&s.group===reference.group);
  if(matches.length!==1)throw Error('Die magische Fähigkeit ist nicht mehr eindeutig verfügbar.');
  const skill=matches[0],primary=(actor.system.attributes??[]).filter(a=>['MU','KL','IN','CH','FF','GE','KO','KK'].includes(a.key));
  const sourceKeys=skill.attributes?.map(a=>a.key)??[];
  const fallback=['MU','KL','IN'].every(key=>primary.some(a=>a.key===key))?['MU','KL','IN']:primary.slice(0,3).map(a=>a.key);
  const selected=keys??(sourceKeys.length===3&&sourceKeys.every(key=>primary.some(a=>a.key===key))?sourceKeys:fallback);
  const attributes=selected.map(key=>primary.find(a=>a.key===key));
  if(attributes.length!==3||!attributes.every(Boolean))throw Error('Bitte drei vorhandene Attribute für die magische Probe auswählen.');
  if(actor.system.npcGenerator&&new Set(selected).size<2)throw Error('Drei gleiche Attribute sind bei NSC-Proben nicht erlaubt.');
  return{...skill,kind:'skill',name:skill.rollName||skill.name,sourceName:skill.name,attributes};
}
