import { registerAutomation, requestAutomation, updateActorOnce } from './automation-queue.js';
import { damageRecipients } from './damage-rules.js';
import { stat, combatOutcome } from './maneuver-rules.js';
import { prepareRoll, postRoll } from './checks.js';
import { postDiceMessage } from './dice-message.js';
import { addConditionOnce } from './combat-resolution.js';
import { combatForToken } from './combat-scene.js';
import { ownTurn } from './combat-rules.js';
import { applyConditionEffects } from './conditions.js';
import { damageFormula } from './combat-workflow.js';

const rootOf=result=>game.messages.get(result.getFlag('ucurifunke','exchange')?.maneuverOf);
const sourceOf=async message=>{const e=message.getFlag('ucurifunke','exchange');return e?.attackerToken?await fromUuid(e.attackerToken):(await fromUuid(e?.attacker))?.token;};
const sourcePermission=async({user,document})=>(await sourceOf(document))?.actor?.testUserPermission(user,'OWNER');
const audience=token=>damageRecipients(token,game.users,game.users.activeGM);
const effectFor=(token,message)=>(token?.getFlag('ucurifunke','effects')??[]).find(e=>e.maneuver?.attack===message.uuid);
async function clearHold(message) {
  const attack=message.getFlag('ucurifunke','exchange'),target=await fromUuid(attack.target),source=attack.attackerToken?await fromUuid(attack.attackerToken):(await fromUuid(attack.attacker))?.token;
  for(const token of[target,source])if(token)await token.setFlag('ucurifunke','effects',(token.getFlag('ucurifunke','effects')??[]).filter(e=>e.maneuver?.attack!==message.uuid));
}
const ownerPermission=async({user,document})=>{const target=await fromUuid(document.getFlag('ucurifunke','exchange')?.target);return target?.actor?.testUserPermission(user,'OWNER');};
registerAutomation('beginManeuverEscape',async({document:message,id})=>{
  const old=message.getFlag('ucurifunke','maneuverEscape');if(old?.status==='pending')return old.id;
  const attack=message.getFlag('ucurifunke','exchange'),target=await fromUuid(attack.target),source=attack.attackerToken?await fromUuid(attack.attackerToken):(await fromUuid(attack.attacker))?.token;
  const initial=message.getFlag('ucurifunke','maneuverFollowup'),effect=effectFor(target,message),kind=initial?.status==='pending'?'GE':effect?.maneuver?.kind;
  if(!kind)throw Error('Keine offene Manöverfolge.');
  const combat=combatForToken(target),c=combat?.combatants.find(c=>c.tokenId===target.id),now=combat?.getFlag('ucurifunke','totalTicks')??0;
  if(kind!=='GE'&&kind!=='festpinnen'&&!ownTurn(c,{allowComplex:true}))throw Error('Eine Befreiung ist erst im eigenen Zug möglich.');
  if(kind==='festpinnen'&&combat&&now-(effect.maneuver.lastAt??0)<16)throw Error('Die nächste Befreiungsprobe ist erst nach 16 Ticks möglich.');
  if(effect)await target.setFlag('ucurifunke','effects',(target.getFlag('ucurifunke','effects')??[]).map(e=>e.id===effect.id?{...e,maneuver:{...e.maneuver,lastAt:now}}:e));
  await message.setFlag('ucurifunke','maneuverEscape',{id,status:'pending',kind,target:target.uuid,source:source?.uuid,penalty:kind==='GE'?initial.penalty:0,results:{}});return id;
},{canRequest:ownerPermission});
registerAutomation('releaseHold',async({document:message,user})=>{
  const source=await sourceOf(message),actor=source?.actor,c=source&&combatForToken(source)?.combatants.find(c=>c.tokenId===source.id);
  if(!actor?.testUserPermission(user,'OWNER')||!ownTurn(c,{allowComplex:true}))throw Error('Loslassen ist nur im eigenen Zug des Haltenden möglich.');
  await clearHold(message);
},{canRequest:sourcePermission});
registerAutomation('pulseChoke',async request=>{
  const message=request.document,e=message.getFlag('ucurifunke','exchange'),source=e.attackerToken?await fromUuid(e.attackerToken):(await fromUuid(e.attacker))?.token,target=await fromUuid(e.target);
  const effect=effectFor(target,message),combat=source&&combatForToken(source),c=combat?.combatants.find(c=>c.tokenId===source.id),now=combat?.getFlag('ucurifunke','totalTicks')??0;
  if(effect?.maneuver?.kind!=='schwitzkasten'||!source.actor.testUserPermission(request.user,'OWNER')||!ownTurn(c,{allowComplex:true}))throw Error('Schwitzkasten kann nur im eigenen Zug des Haltenden fortgesetzt werden.');
  if(effect.maneuver.lastPulse===now)return;
  const formula=damageFormula(e.normalDamage||e.damage||'1d6');if(!formula)throw Error('Ungültige Schadensformel für Schwitzkasten.');
  const plan=request.plan??await request.savePlan({roll:(await new foundry.dice.Roll(formula).evaluate()).toJSON()});
  const roll=typeof plan.roll==='string'?foundry.dice.Roll.fromJSON(plan.roll):foundry.dice.Roll.fromData(plan.roll),dazed=roll.total>stat(target.actor,'WS');
  if(dazed)await addConditionOnce(target.actor,{id:message.id+now},'Benommen');
  await target.setFlag('ucurifunke','effects',(target.getFlag('ucurifunke','effects')??[]).map(x=>x.id===effect.id?{...x,maneuver:{...x.maneuver,lastPulse:now}}:x));
  await postDiceMessage(`<p>Schwitzkasten: ${roll.total} TP gegen Wundschwelle ${stat(target.actor,'WS')}. ${dazed?'Benommen steigt um eine Stufe.':'Keine zusätzliche Stufe Benommen.'}</p>`,[roll],{actor:source.actor});
},{canRequest:sourcePermission});
registerAutomation('resolveManeuverEscape',async request=>{
  const result=request.document,message=rootOf(result),state=message?.getFlag('ucurifunke','maneuverEscape'),e=result.getFlag('ucurifunke','exchange');
  if(!state||state.status!=='pending'||state.id!==e.escapeId||state.results[e.escapeRole])return;
  const token=await fromUuid(state[e.escapeRole]);if(!token?.actor||!request.user.isGM&&!token.actor.testUserPermission(request.user,'OWNER'))throw Error('Keine Berechtigung für diese Folgeprobe.');
  const results={...state.results,[e.escapeRole]:{quality:e.quality,success:e.success,critical:e.critical,fumble:e.fumble}};
  const single=['GE','festpinnen'].includes(state.kind);
  if(!results.target||!single&&!results.source){await message.setFlag('ucurifunke','maneuverEscape',{...state,results});return;}
  let freed=single?results.target.success:state.kind==='festnageln'
    ?results.target.critical||!results.target.fumble&&!results.source.critical&&results.target.quality>=results.source.quality
    :!combatOutcome(results.source,results.target);
  const target=await fromUuid(state.target);
  if(state.kind==='GE'){
    if(!freed)await target.actor.toggleStatusEffect('prone',{active:true});
    else {const exchange=message.getFlag('ucurifunke','exchange');await message.setFlag('ucurifunke','exchange',{...exchange,profile:{...exchange.profile,noDamage:false}});}
    await message.setFlag('ucurifunke','maneuverFollowup',{...message.getFlag('ucurifunke','maneuverFollowup'),status:'done'});
  }else if(freed)await clearHold(message);
  else if(state.kind==='festnageln'){
    const plan=request.plan??await request.savePlan({roll:(await new foundry.dice.Roll('1d6+1').evaluate()).toJSON()});
    const roll=typeof plan.roll==='string'?foundry.dice.Roll.fromJSON(plan.roll):foundry.dice.Roll.fromData(plan.roll);
    await postDiceMessage(`<article class="ucurifunke-check-card"><header>Festnageln · Schaden</header><p>Trefferpunkte: ${roll.total}</p></article>`,[roll],{actor:target.actor,exchange:{type:'damage',automatic:true,target:target.uuid,profile:{},escapeDamageOf:state.id}});
  }
  await message.setFlag('ucurifunke','maneuverEscape',{...state,results,status:'done',freed});
},{canRequest:async({user,document})=>document.author?.id===user.id});

const prompts=new Set();
async function offer(message) {
  const pending=message.getFlag('ucurifunke','maneuverFollowup');
  if(pending?.status==='pending'&&!message.getFlag('ucurifunke','maneuverEscape')){
    const token=await fromUuid(pending.actor);if(token&&audience(token).includes(game.user.id))await requestAutomation('beginManeuverEscape',message.uuid);
  }
  const state=message.getFlag('ucurifunke','maneuverEscape');if(state?.status!=='pending')return;
  const role=!state.results.target?'target':!['GE','festpinnen'].includes(state.kind)&&!state.results.source?'source':null;if(!role)return;
  const token=await fromUuid(state[role]),key=state.id+role;
  if(!token||!audience(token).includes(game.user.id)||prompts.has(key))return;
  prompts.add(key);
  try{
    const holding=['halten','schwitzkasten'].includes(state.kind),mode=role==='target'?'PA':'AT';
    const skill=token.actor.system.skills.find(s=>/Handgemenge/i.test(s.name));
    const check=holding?{kind:'combat',mode,reactive:true,maneuverEscape:true,_uqActionBooked:true,title:role==='target'?'Aus Halt befreien':'Halt aufrechterhalten',name:'Handgemenge',value:(skill?.value??0)+stat(token.actor,mode==='PA'?'DEF':'OFF')-(role==='source'?message.getFlag('ucurifunke','exchange')?.profile?.penalty??0:0)}
      :{kind:'attribute',key:state.kind==='GE'?'GE':'KK',name:state.kind==='GE'?'Gleichgewicht halten':'Befreiung – Körperkraft',value:stat(token.actor,state.kind==='GE'?'GE':'KK')-(state.penalty??0)};
    const options=await prepareRoll(check,'',{actor:token.actor,allowBlind:false});if(!options)return;
    const response=await postRoll(token.actor,{...applyConditionEffects(token.actor,check,options.conditionSituation),exchange:{type:'escape',maneuverOf:message.id,escapeId:state.id,escapeRole:role}},options);
    await requestAutomation('resolveManeuverEscape',response.uuid);
  }catch(error){ui.notifications.warn(error.message);}finally{prompts.delete(key);}
}
function render(message,html) {
  html.querySelector('.uq-maneuver-followups')?.remove();const e=message.getFlag('ucurifunke','exchange');if(e?.type!=='attack')return;
  const target=e.target&&foundry.utils.fromUuidSync(e.target),source=e.attackerToken?foundry.utils.fromUuidSync(e.attackerToken):foundry.utils.fromUuidSync(e.attacker)?.token;
  const group=document.createElement('div');group.className='uq-maneuver-followups';
  const add=(name,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=name;b.onclick=async()=>{b.disabled=true;try{await fn();}catch(error){ui.notifications.warn(error.message);}finally{b.disabled=false;}};group.append(b);};
  if(target?.actor.isOwner&&(effectFor(target,message)||message.getFlag('ucurifunke','maneuverFollowup')?.status==='pending'))add('Befreiung / Folgeprobe für '+target.name,async()=>{await requestAutomation('beginManeuverEscape',message.uuid);await offer(message);});
  if(source?.actor.isOwner&&effectFor(source,message)?.maneuver?.kind==='holding')add('Loslassen',()=>requestAutomation('releaseHold',message.uuid));
  if(source?.actor.isOwner&&effectFor(target,message)?.maneuver?.kind==='schwitzkasten')add('Schwitzkasten fortsetzen',()=>requestAutomation('pulseChoke',message.uuid));
  if(group.childElementCount)html.querySelector('.message-content')?.append(group);
}
Hooks.on('renderChatMessageHTML',render);
Hooks.on('updateChatMessage',m=>{void offer(m).catch(e=>ui.notifications.warn(e.message));for(const html of document.querySelectorAll(`[data-message-id="${m.id}"]`))render(m,html);});
Hooks.once('ready',()=>{for(const m of game.messages)if(m.getFlag('ucurifunke','maneuverEscape')?.status==='pending')void offer(m);});
