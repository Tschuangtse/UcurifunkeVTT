import { damageRows, isWound } from './energy.js';
import { automationAuthority, serializeAutomation } from './automation-queue.js';

const pain=conditions=>(conditions??[]).find(row=>row.name?.toLocaleLowerCase('de')==='schmerz');
const integer=value=>Math.max(0,Math.trunc(Number(value)||0));
export function woundPainPatch(before,after,previous,{conditionsChanged=false}={}) {
  const threshold=after.derived?.find(row=>row.key?.toUpperCase()==='WS')?.value??0;
  const wounds=damageRows(after).filter(row=>isWound(row,threshold)).length;
  let manual=integer(previous?.manual??pain(before.conditions)?.level);
  const requested=integer(pain(after.conditions)?.level);
  if(conditionsChanged&&requested!==integer(pain(before.conditions)?.level))manual=Math.max(0,requested-integer(previous?.wounds));
  const level=Math.min(after.hasIron?4:3,manual+wounds);
  if(!wounds&&!previous&&requested===level)return {};
  const state={manual,wounds,level},patch={};
  if(JSON.stringify(previous)!==JSON.stringify(state))patch['flags.ucurifunke.woundPain']=state;
  if(requested!==level){
    const rows=(after.conditions??[]).map(row=>({...row})),index=rows.findIndex(row=>row.name?.toLocaleLowerCase('de')==='schmerz');
    const row={name:'Schmerz',staged:true,active:false,suppressed:false,suppression:0,...rows[index],level};
    if(index<0)rows.push(row);else rows[index]=row;
    patch['system.conditions']=rows;
  }
  return patch;
}
function patchFor(actor,changes={},automatic=false) {
  if(!actor||['bodypart','object'].includes(actor.type))return {};
  const expanded=foundry.utils.expandObject(changes),before=actor.system.toObject?.()??actor.system;
  const after=foundry.utils.mergeObject(before,expanded.system??{},{inplace:false});
  return woundPainPatch(before,after,actor.getFlag('ucurifunke','woundPain'),{conditionsChanged:!automatic&&Object.hasOwn(expanded.system??{},'conditions')});
}
globalThis.Hooks?.on('preUpdateActor',(actor,changes,options)=>{
  for(const[path,value]of Object.entries(patchFor(actor,changes,options?.uqWoundPainSync))){delete changes[path];foundry.utils.setProperty(changes,path,value);}
});
globalThis.Hooks?.on('preCreateActor',actor=>{const patch=patchFor(actor);if(Object.keys(patch).length)actor.updateSource(patch);});
const pending=new Set();
export async function syncWoundPain(actor){
  const patch=patchFor(actor);
  if(Object.keys(patch).length)await actor.update(patch,{uqWoundPainSync:true});
}
function schedule(actor){
  if(!actor||!automationAuthority()||pending.has(actor.uuid))return;
  pending.add(actor.uuid);
  void serializeAutomation(async()=>{try{await syncWoundPain(actor);}
    catch(error){console.error('Ucurifunke | Wundschmerz',error);}finally{pending.delete(actor.uuid);}});
}
globalThis.Hooks?.once('ready',()=>{if(!automationAuthority())return;for(const actor of game.actors)schedule(actor);for(const scene of game.scenes)for(const token of scene.tokens)schedule(token.actor);});
globalThis.Hooks?.on('createToken',token=>schedule(token.actor));
