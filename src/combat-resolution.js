import { combatWeapon } from './unarmed.js';
import { canRespond, allowed, openAutomaticDamage } from './combat-workflow.js';
import { postDiceMessage } from './dice-message.js';
import { registerAutomation, requestAutomation, updateActorOnce, automationAuthority, serializeAutomation } from './automation-queue.js';
import { combatOutcome, stat } from './maneuver-rules.js';
import { conditionRows } from './conditions.js';
import { combatForToken } from './combat-scene.js';
import { escapeHtml as esc } from './check-card.js';
import { maneuverDamage, attackDamageParts } from './combat-attack.js';
import { weaponDamage } from './weapon-damage.js';
import { planMovement } from './maneuver-decisions.js';
import { hiddenAttackData } from './hidden-combat.js';

const attempted=new Set(),damageWindows=new Map();let queue=Promise.resolve();
export function offerAutomaticDamage(message) {
  const attack=message.getFlag('ucurifunke','exchange');
  if(!attack?.automatic||attempted.has(message.id)||attack.initiator!==game.user.id||!allowed(canRespond(message),'damage'))return;
  attempted.add(message.id);
  queue=queue.catch(()=>{}).then(async()=>{
    if(!game.messages.has(message.id)||!allowed(canRespond(message),'damage'))return;
    damageWindows.set(message.id,true);
    try{await openAutomaticDamage(message);}catch(error){ui.notifications.warn(error.message);}finally{damageWindows.delete(message.id);}
  });
}
export async function addManeuverEffect(token,message,label,{changes=[],blocks=[],untilTurn=false,maneuver=null}={}) {
  if(!token?.actor)return;
  const id='mv'+message.id+label.replace(/\W/g,'').slice(0,12),effects=token.getFlag('ucurifunke','effects')??[];
  if(effects.some(e=>e.id===id))return;
  const combat=combatForToken(token),now=combat?.getFlag('ucurifunke','totalTicks')??0;
  await token.setFlag('ucurifunke','effects',[...effects,{id,sourceUuid:'maneuver.'+message.id,name:label,img:'icons/svg/aura.svg',kind:'continuous',permanent:true,recurring:false,interval:1,duration:1,
    description:label,changes,blocks,maneuver,untilTurn:untilTurn?token.uuid:null,startedAt:now,combatId:combat?.id??null,nextAt:now,expiresAt:null}]);
}
export async function addConditionOnce(actor,message,name) {
  const rows=conditionRows(actor.system),row=rows.find(r=>r.name===name);if(!row)return;
  const conditions=actor.system.conditions?.map(r=>({...r}))??[];
  const value={name:row.name,staged:row.staged,active:row.active,suppressed:row.suppressed,level:row.level,suppression:row.suppression};
  if(row.staged)value.level=Math.min(row.max,row.level+1);else value.active=true;
  const index=conditions.findIndex(r=>r.name===name);if(index<0)conditions.push(value);else conditions[index]=value;
  await updateActorOnce(actor,'condition'+message.id+name,{'system.conditions':conditions});
}
const checkPenalty=value=>({target:'checkPenalty',mode:'add',value,filterType:'checkCategory',filterValue:'combat'});
async function applyHitEffects(message,state) {
  const p=state.attack.profile??{},token=state.token,source=state.sourceToken;
  if(p.condition)await addConditionOnce(token.actor,message,p.condition);
  if(p.prone&&!p.followup)await token.actor.toggleStatusEffect('prone',{active:true});
  if(p.ownKneeling&&source)await source.actor.toggleStatusEffect('kneeling',{active:true});
  if(p.disarm){const weapon=token.actor.items.get(state.defense?.weaponId)??token.actor.items.find(i=>i.type==='weapon'&&i.system.carried);
    if(weapon)await weapon.update({'system.carried':false,'system.equipped':false,'flags.ucurifunke.droppedAt':{scene:token.parent.id,x:token.x,y:token.y}});}
  if(p.ongoing){
    const blocks=p.ongoing==='festpinnen'?['movement']:['all'];
    await addManeuverEffect(token,message,p.ongoing==='festpinnen'?'Festgepinnt':p.ongoing==='festnageln'?'Festgenagelt':p.ongoing==='schwitzkasten'?'Schwitzkasten':'Gehalten',{
      changes:p.ongoing==='festpinnen'?[checkPenalty(4)]:[],blocks,maneuver:{kind:p.ongoing,attack:message.uuid,source:source?.uuid,target:token.uuid,lastAt:combatForToken(token)?.getFlag('ucurifunke','totalTicks')??0}});
    if(['halten','schwitzkasten'].includes(p.ongoing)&&source)await addManeuverEffect(source,message,'Hält '+token.name,{blocks:['all'],maneuver:{kind:'holding',attack:message.uuid,source:source.uuid,target:token.uuid}});
  }
  if(p.followup)await message.setFlag('ucurifunke','maneuverFollowup',{key:p.followup,actor:token.uuid,penalty:p.ansage??0,status:'pending',prone:p.prone??false});
}
registerAutomation('attackEffects',async({document:message})=>{
  const attack=hiddenAttackData(message);if(attack?.type!=='attack'||!attack.automatic)return;
  const actor=await fromUuid(attack.attacker),source=attack.attackerToken?await fromUuid(attack.attackerToken):actor?.token,p=attack.profile??{};
  if(!message.getFlag('ucurifunke','maneuverStarted')){
    if(source&&!attack.counterOf&&attack.action!=='opportunity'){
      const effects=source.getFlag('ucurifunke','effects')??[];if(effects.some(e=>e.maneuver?.kind==='nextBonus'))await source.setFlag('ucurifunke','effects',effects.filter(e=>e.maneuver?.kind!=='nextBonus'));
    }
    if(p.ownOpen&&source)await addManeuverEffect(source,message,'Nach '+(p.names?.join(', ')??'Manöver')+': keine Defensive',{blocks:['defensive'],untilTurn:true});
    if(!attack.success&&!attack.critical&&p.jump&&source)await source.actor.toggleStatusEffect('kneeling',{active:true});
    await message.setFlag('ucurifunke','maneuverStarted',true);
  }
  if(attack.action==='approach'){
    if(message.getFlag('ucurifunke','approachResult'))return;
    const state=canRespond(message);
    if(attack.success&&(state?.canDefend&&!state.defense||state?.defense?.hiddenComparisonPending))return;
    const hit=Boolean(attack.success&&(!state?.canDefend||combatOutcome(attack,state.defense)));
    const target=attack.target&&await fromUuid(attack.target),name=source?.name??actor?.name??'Der Akteur',other=target?.name??'das Ziel';
    const text=hit?`${name} nähert sich erfolgreich an ${other} an.`:`Das Annähern von ${name} an ${other} wurde verhindert.`;
    await message.update({'flags.ucurifunke.approachResult':{success:hit,text},'flags.ucurifunke.maneuverResolved':true,
      content:message.content.replace('</article>',`<p class="uq-approach-result">${esc(text)}</p></article>`)});
    return;
  }
  if(!attack.success&&!attack.critical)return;
  const state=canRespond(message);if(!state||state.canDefend&&!state.defense&&!state.intervened)return;
  if(state.defense?.hiddenComparisonPending)return;
  if(message.getFlag('ucurifunke','maneuverResolved'))return;
  const hit=!state.intervened&&combatOutcome(attack,state.defense);
  if(hit&&state.token)await applyHitEffects(message,state);
  if(hit&&p.noDamage)await planMovement(message,state);
  const dp=state.defense?.profile;
  if(state.defense?.success&&dp&&source){
    if(dp.bind)await message.setFlag('ucurifunke','bindDecision',{stage:'defender',defender:state.token.uuid,attacker:source.uuid});
    if(dp.disarm){const w=actor.items.get(attack.weaponId);if(w)await w.update({'system.carried':false,'flags.ucurifunke.droppedAt':{scene:source.parent.id,x:source.x,y:source.y}});}
    if(dp.nextBonus)await addManeuverEffect(state.token,message,'Meisterparade gegen '+source.name,{maneuver:{kind:'nextBonus',against:source.uuid,value:dp.nextBonus},untilTurn:false});
  }
  if(hit&&p.notes?.length)await postDiceMessage(`<article class="ucurifunke-check-card"><header>Manöverfolgen · ${esc(state.token.name)}</header>${p.notes.map(n=>`<p>${esc(n)}</p>`).join('')}</article>`,[],{actor:state.token.actor});
  await message.setFlag('ucurifunke','maneuverResolved',true);
},{canRequest:async({user,document})=>{const e=document.getFlag('ucurifunke','exchange'),target=e?.target&&await fromUuid(e.target);return document.author?.id===user.id||target?.actor?.testUserPermission(user,'OWNER');}});

async function refresh(message) {
  if(!message)return;
  offerAutomaticDamage(message);
  const e=message.getFlag('ucurifunke','exchange');
  if(e?.automatic&&(message.author?.id===game.user.id||automationAuthority())){
    if(e.type==='attack')void requestAutomation('attackEffects',message.uuid).catch(error=>ui.notifications.warn(error.message));
  }
}
Hooks.on('ucurifunkeExchangeUpdated',message=>void refresh(message));
const counters=new Set();
function offerCounter(message){
  const e=message.getFlag('ucurifunke','exchange');
  if(e?.type==='defense'&&!e.hiddenComparisonPending&&e.success&&e.profile?.counter&&message.author?.id===game.user.id&&!counters.has(message.id)&&!game.messages.has('CT'+e.attack.slice(0,14))){
    counters.add(message.id);
    const original=game.messages.get(e.attack),a=original?.getFlag('ucurifunke','exchange'),actor=foundry.utils.fromUuidSync(a?.attacker),defender=foundry.utils.fromUuidSync(a?.target)?.actor;
    const source=a?.attackerToken?foundry.utils.fromUuidSync(a.attackerToken):actor?.token;
    const weapon=defender&&combatWeapon(defender,e.weaponId);
    const bonus=e.profile.names?.includes('Auflaufen lassen')?Math.round(stat(actor,'GS')/2):e.profile.names?.includes('Windmühle')?Math.round((a.profile?.penalty??0)/2):0;
    if(source&&weapon)void postDiceMessage(`<article class="ucurifunke-check-card"><header>Gegenangriff · ${esc(defender.name)}</header><p>${esc(e.profile.names.join(', '))}</p></article>`,[],{actor:defender,
      exchange:{type:'attack',mode:'AT',success:true,quality:e.quality,automatic:true,successOnly:true,target:source.uuid,attacker:defender.uuid,attackerToken:a.target,weaponId:weapon.id,damage:maneuverDamage(weaponDamage(defender,weapon),{...e.profile,damageAdd:(e.profile.damageAdd??0)+bonus}),damageParts:attackDamageParts(defender,weapon,{...e.profile,damageAdd:(e.profile.damageAdd??0)+bonus}),counterOf:original.id,
        profile:{...e.profile,counter:false,noDamage:false}}});
  }
}
Hooks.on('createChatMessage',message=>{void refresh(message);offerCounter(message);});
Hooks.on('updateChatMessage',offerCounter);
Hooks.once('ready',()=>{for(const m of game.messages)offerAutomaticDamage(m);});
function cleanupTurnEffects(combatant){
  if(!automationAuthority())return;
  void serializeAutomation(async()=>{
    let data;try{data=JSON.parse(combatant.getFlag("ucurifunke", "data")??'{}');}catch{return;}
    const token=combatant.token;if(!token)return;
    const effects=token.getFlag('ucurifunke','effects')??[],now=combatant.parent.getFlag('ucurifunke','totalTicks')??0;
    const next=effects.filter(e=>!(e.untilTurn===token.uuid&&data.ticks===0&&e.startedAt<now))
      .filter(e=>!(e.maneuver?.kind==='nextBonus'&&e.availableAt!=null&&data.ticks>0))
      .map(e=>e.maneuver?.kind==='nextBonus'&&e.availableAt==null&&data.ticks===0?{...e,availableAt:now}:e);
    if(JSON.stringify(next)!==JSON.stringify(effects))await token.setFlag('ucurifunke','effects',next);
  });
}
Hooks.on('updateCombatant',cleanupTurnEffects);
Hooks.on('updateCombat',combat=>{for(const c of combat.combatants)cleanupTurnEffects(c);});
