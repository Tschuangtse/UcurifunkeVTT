import { SYSTEM_DIALOG_CLASSES } from './appearance.js';
import { escapeHtml as esc } from './check-card.js';
import { MAGIC_TABS,magicChoices,magicRoll } from './magic-rules.js';
import { getCombatantData,setCombatantData,queueCombatMutation } from './tick/data.js';
import { beginComplexAction,canManageComplexAction } from './tick/complexAction.js';
import { ownTurn } from './combat-rules.js';
import { prepareRoll,postRoll } from './checks.js';
import { effectiveActor } from './effect-values.js';
import { applyConditionEffects } from './conditions.js';
import { registerAutomation,requestAutomation,automationAuthority } from './automation-queue.js';

const current=c=>getCombatantData(c).complexAction;
const messageId=id=>'MP'+id.slice(0,14);
const pending=new Set(),shown=new Set(),readyRequests=new Set();
const checked=v=>[true,'on','true',1].includes(v);

export async function startMagicAction(combatant){
  if(!canManageComplexAction(combatant)||!ownTurn(combatant))throw Error('Magie kann nur im eigenen Zug begonnen werden.');
  const choices=magicChoices(combatant.actor);
  if(!choices.length)throw Error('Keine magische Fähigkeit vorhanden.');
  const result=await foundry.applications.api.DialogV2.input({classes:[...SYSTEM_DIALOG_CLASSES,'uq-magic-picker'],window:{title:'Magie wirken'},position:{width:640},modal:true,rejectClose:false,
    content:`<nav class="uq-magic-tabs" role="tablist">${MAGIC_TABS.map(t=>`<button type="button" data-magic-tab="${t.id}" role="tab">${t.label}</button>`).join('')}</nav>
      <label class="uq-magic-search">Fähigkeit suchen<input type="search" name="search" placeholder="Name der magischen Fähigkeit"></label>
      ${MAGIC_TABS.map(t=>`<section data-magic-panel="${t.id}">${choices.filter(c=>c.tab===t.id).map(c=>`<label class="uq-magic-choice" data-magic-name="${esc(c.name.toLocaleLowerCase('de'))}"><input type="radio" name="ability" value="${c.index}" required><span>${esc(c.name)}${!c.hasCheck?' · ohne Probe':''}</span></label>`).join('')||'<p>Keine Fähigkeiten in diesem Bereich.</p>'}</section>`).join('')}
      <p data-magic-selection></p><label class="form-group"><span>Zauberdauer (Ticks)</span><span class="tick-combat-duration">
        <input class="tick-combat-duration-input" aria-label="Zauberdauer in Ticks" name="duration" type="number" min="1" max="1000000" step="1" value="8" required>
        <button type="button" class="tick-combat-duration-step" data-magic-duration-step="1" title="Zauberdauer um 8 Ticks erhöhen" aria-label="Zauberdauer um 8 Ticks erhöhen"><i class="fa-solid fa-caret-up" aria-hidden="true"></i></button>
        <button type="button" class="tick-combat-duration-step" data-magic-duration-step="-1" title="Zauberdauer um 8 Ticks verringern" aria-label="Zauberdauer um 8 Ticks verringern"><i class="fa-solid fa-caret-down" aria-hidden="true"></i></button>
      </span></label>
      <p class="hint" data-magic-time>Zauberdauer in Ticks prüfen und gegebenenfalls anpassen.</p>
      <label class="uq-magic-control"><input type="checkbox" name="atStart"> Zauberkontrolle – Probe bereits am Beginn</label>`,ok:{label:'Magie beginnen'},
    render:(_e,app)=>{const root=app.element,duration=root.querySelector('[name=duration]'),drafts=new Map();let previous;
      const refresh=()=>{const selected=choices.find(c=>String(c.index)===root.querySelector('[name=ability]:checked')?.value);if(!selected)return;
        if(previous!=null)drafts.set(previous,duration.value);previous=selected.index;duration.value=drafts.get(previous)??String(selected.duration??8);
        const control=root.querySelector('[name=atStart]');control.disabled=!selected.hasCheck;if(control.disabled)control.checked=false;
        root.querySelector('[data-magic-selection]').textContent='Auswahl: '+selected.name;
        root.querySelector('[data-magic-time]').textContent=(selected.durationText?'Zeitangabe der Quelle: '+selected.durationText+'. ':'')+'Zauberdauer in Ticks prüfen und gegebenenfalls anpassen.';
      };
      const selectTab=id=>{for(const panel of root.querySelectorAll('[data-magic-panel]'))panel.hidden=panel.dataset.magicPanel!==id;for(const tab of root.querySelectorAll('[data-magic-tab]'))tab.setAttribute('aria-selected',String(tab.dataset.magicTab===id));const first=root.querySelector(`[data-magic-panel="${id}"] [name=ability]`);if(first){first.checked=true;refresh();}root.querySelector('[data-action=ok]').disabled=!first;};
      for(const tab of root.querySelectorAll('[data-magic-tab]'))tab.addEventListener('click',()=>selectTab(tab.dataset.magicTab));
      root.querySelector('[name=search]').addEventListener('input',event=>{const query=event.target.value.trim().toLocaleLowerCase('de');for(const row of root.querySelectorAll('[data-magic-name]'))row.hidden=!row.dataset.magicName.includes(query);});
      for(const radio of root.querySelectorAll('[name=ability]'))radio.addEventListener('change',refresh);
      // Keep arbitrary imported whole durations valid; both custom buttons and
      // keyboard arrows move by eight without HTML step-base rounding.
      const step=direction=>{const value=Number(duration.value),base=Number.isSafeInteger(value)&&value>=1&&value<=1000000?value:8;duration.value=String(Math.max(1,Math.min(1000000,base+8*direction)));duration.dispatchEvent(new Event('input',{bubbles:true}));duration.dispatchEvent(new Event('change',{bubbles:true}));};
      for(const button of root.querySelectorAll('[data-magic-duration-step]'))button.addEventListener('click',()=>step(Number(button.dataset.magicDurationStep)));
      duration.addEventListener('keydown',event=>{if(['ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();step(event.key==='ArrowUp'?1:-1);}});
      selectTab(MAGIC_TABS.find(tab=>choices.some(c=>c.tab===tab.id)).id);
    }});
  if(!result)return false;
  if(!canManageComplexAction(combatant)||!ownTurn(combatant))throw Error('Der ursprüngliche Kampfteilnehmer ist nicht mehr am Zug.');
  const selected=choices.find(c=>c.index===Number(result.ability)),duration=Number(result.duration);
  if(!selected||!Number.isSafeInteger(duration)||duration<1||duration>1000000)throw Error('Bitte eine Fähigkeit und eine gültige Zauberdauer wählen.');
  const magic={id:foundry.utils.randomID(),skillName:selected.name,group:selected.group,atStart:selected.hasCheck&&checked(result.atStart),hasCheck:selected.hasCheck,status:'waiting',initiator:game.user.id};
  if(!await beginComplexAction(combatant,{name:'Magie · '+selected.name,duration,actionId:'magic',magic}))throw Error('Magie konnte nicht begonnen werden.');
  return true;
}

async function finished(combatant,action){
  await setCombatantData(combatant,{...getCombatantData(combatant),complexAction:null});
  if(action.magic.rollMessage&&!action.magic.atStart)return;
  const id='MF'+action.magic.id.slice(0,14);if(game.messages.has(id))return;
  await foundry.documents.ChatMessage.create({_id:id,speaker:foundry.documents.ChatMessage.getSpeaker({actor:combatant.actor,token:combatant.token}),
    content:`<p><strong>${esc(combatant.name)}</strong> hat <strong>${esc(action.magic.skillName)}</strong> abgeschlossen.</p>`,flags:{ucurifunke:{magicFinished:action.magic.id}}},{keepId:true});
}
registerAutomation('magicReady',async({document:c})=>queueCombatMutation(c.parent,async()=>{
  const action=current(c),data=getCombatantData(c);if(!action?.magic||action.spent<action.duration||!ownTurn(c,{allowComplex:true}))return false;
  if(action.magic.status==='done')return finished(c,action);
  if(action.magic.status==='waiting')await setCombatantData(c,{...data,complexAction:{...action,magic:{...action.magic,status:'pending'}}});
  return true;
}));
registerAutomation('magicClaim',async({document:c,payload,user})=>{
  const action=current(c),magic=action?.magic;if(magic?.id!==payload.id||magic.status!=='pending')return false;
  const claim=magic.claim;if(claim&&claim.user!==user.id&&game.users.get(claim.user)?.active&&Date.now()-claim.at<300000)return false;
  await setCombatantData(c,{...getCombatantData(c),complexAction:{...action,magic:{...magic,claim:{user:user.id,at:Date.now()}}}});return true;
});
registerAutomation('magicRelease',async({document:c,payload,user})=>{
  const action=current(c),magic=action?.magic;if(magic?.id!==payload.id||magic.claim?.user!==user.id)return;
  const next={...magic};delete next.claim;await setCombatantData(c,{...getCombatantData(c),complexAction:{...action,magic:next}});
});
registerAutomation('magicComplete',async({document:c,payload,user})=>queueCombatMutation(c.parent,async()=>{
  const action=current(c),magic=action?.magic;if(magic?.id!==payload.id||magic.status!=='pending'||magic.claim?.user!==user.id)return false;
  const message=game.messages.get(payload.message),ref=message?.getFlag('ucurifunke','magicCast');
  if(ref?.id!==magic.id||ref.combatant!==c.uuid||!(message.author?.isGM||message.author?.id===magic.initiator||c.actor.testUserPermission(message.author,'OWNER')))throw Error('Die magische Probe konnte nicht zugeordnet werden.');
  const next={...magic,status:'done',rollMessage:message.id};delete next.claim;
  const updated={...action,magic:next};
  if(action.spent>=action.duration&&getCombatantData(c).ticks===0)await finished(c,updated);
  else await setCombatantData(c,{...getCombatantData(c),complexAction:updated});
  return true;
}));

function caster(c,magic){
  const original=game.users.get(magic.initiator);if(original&&(!original.isGM||original.active)&&c.actor.testUserPermission(original,'OWNER'))return original.id;
  return [...game.users].find(u=>u.active&&!u.isGM&&c.actor.testUserPermission(u,'OWNER'))?.id??game.users.activeGM?.id;
}
export async function openMagicProbe(c,{force=false}={}){
  const action=current(c),magic=action?.magic,key=c.uuid+magic?.id;
  if(!canManageComplexAction(c)||magic?.status!=='pending'||pending.has(key)||shown.has(key)&&!force)return false;
  if(!force&&caster(c,magic)!==game.user.id)return false;
  pending.add(key);
  try{
    if(!await requestAutomation('magicClaim',c.uuid,{id:magic.id})){if(force)ui.notifications.info('Diese Probe wird bereits von einem anderen Besitzer bearbeitet.');return false;}
    shown.add(key);
    const previous=game.messages.get(messageId(magic.id));
    if(previous)return await requestAutomation('magicComplete',c.uuid,{id:magic.id,message:previous.id});
    const actor=effectiveActor(c.actor,c.token),check=magicRoll(actor,magic);
    const primary=actor.system.attributes.filter(a=>['MU','KL','IN','CH','FF','GE','KO','KK'].includes(a.key));
    const fields=`<div class="uq-magic-attributes">${check.attributes.map((a,i)=>`<label>Attribut ${i+1}<select name="magicAttribute${i}">${primary.map(p=>`<option value="${esc(p.key)}" ${p.key===a.key?'selected':''}>${esc(p.name||p.key)} (${p.value})</option>`).join('')}</select></label>`).join('')}</div>`;
    const options=await prepareRoll(check,fields,{actor});if(!options)return false;
    const now=current(c)?.magic;if(!canManageComplexAction(c)||now?.id!==magic.id||now.status!=='pending'||now.claim?.user!==game.user.id)throw Error('Die magische Handlung wurde inzwischen geändert.');
    const prepared=applyConditionEffects(actor,magicRoll(actor,magic,[0,1,2].map(i=>options.fields['magicAttribute'+i])),options.conditionSituation);
    const result=await postRoll(actor,{...prepared,_uqActionBooked:true,magicCast:{id:magic.id,combatant:c.uuid} },options);
    return await requestAutomation('magicComplete',c.uuid,{id:magic.id,message:result.id});
  }catch(error){ui.notifications.warn(error.message);return false;}
  finally{await requestAutomation('magicRelease',c.uuid,{id:magic.id}).catch(()=>{});pending.delete(key);}
}
function refresh(c){
  const action=current(c);if(!action?.magic)return;
  if(action.spent>=action.duration&&getCombatantData(c).ticks===0&&automationAuthority()&&!readyRequests.has(c.uuid)){
    readyRequests.add(c.uuid);void requestAutomation('magicReady',c.uuid).catch(e=>ui.notifications.warn(e.message)).finally(()=>readyRequests.delete(c.uuid));
  }
  if(action.magic.status==='pending')void openMagicProbe(c);
}
function refreshAll(){for(const combat of game.combats)for(const c of combat.combatants)refresh(c);}
Hooks.on('updateCombatant',refresh);
Hooks.on('updateCombat',combat=>{for(const c of combat.combatants)refresh(c);});
Hooks.on('renderTimelineApp',refreshAll);Hooks.on('userConnected',refreshAll);Hooks.once('ready',refreshAll);
