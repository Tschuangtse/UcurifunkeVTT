import { SYSTEM_DIALOG_CLASSES } from './appearance.js';
import { escapeHtml as esc } from './check-card.js';
import { automationAuthority, registerAutomation, requestAutomation } from './automation-queue.js';
import { createCountdownClock, migrateCountdownClock } from './countdown-clock.js';
import { changeCountdown, countdownConfig, countdownRemaining, countdownStatus, countdownValue } from './countdown-data.js';
const scope='ucurifunke',key='countdowns';
const read=()=>game.settings.get(scope,key);
const snapshotKey='countdownClockCheckpoints';
const clock=createCountdownClock();
let clockReady=false,clockInitialization,clockSynchronization;
const now=()=>clock.now();
const entries=()=>migrateCountdownClock(read().entries??[],game.time.serverTime,now(),game.settings.get(scope,snapshotKey));
const serverDate=async()=>{
 const response=await fetch(location.pathname,{method:'HEAD',cache:'no-store',signal:AbortSignal.timeout(4000)});
 return response.headers.get('Date');
};
async function initializeClock(){
 await clockSynchronization;clockReady=true;refresh();
 if(automationAuthority()&&(read().entries??[]).some(e=>e.mode==='time'&&e.clock!=='unix')){
  await requestAutomation('countdownControl',game.user.uuid,{action:'migrateClock'});
 }
}
const {DialogV2}=foundry.applications.api;
let manager,overlay;
const managers=new Set();
const buttons=(entry,time)=>{
 const remaining=countdownRemaining(entry,time);
 const button=(action,icon,label,disabled=false)=>`<button type="button" data-countdown-action="${action}" data-countdown-id="${entry.id}" aria-label="${esc(label)}" data-tooltip="${esc(label)}" ${disabled?'disabled':''}><i class="fa-solid ${icon}" inert></i></button>`;
 const phaseButtons=entry.mode==='phases'&&entry.visible?button('advance','fa-minus','Eine Phase abschließen',!remaining)+button('increase','fa-plus','Eine Phase hinzufügen'):null;
 return(phaseButtons??(!entry.visible||entry.mode==='time'&&!entry.running||!remaining?button('start','fa-play',!entry.visible?'Starten':remaining?'Fortsetzen':'Neu starten'):button('pause','fa-pause','Pausieren')))+
 (entry.mode==='time'?button('adjustTime','fa-plus-minus','Zeit hinzufügen / abziehen'):'')+
 (entry.visible?button('hide','fa-eye-slash','Ausblenden und pausieren'):'')+button('reset','fa-rotate-left','Zurücksetzen und ausblenden')+button('edit','fa-pen','Bearbeiten')+button('delete','fa-trash','Löschen');
};
function viewCard(entry,time,{manage=false}={}){
 return `<article class="uq-countdown-card ${manage?'':'window-content'}" data-countdown-entry="${entry.id}" data-countdown-mode="${entry.mode}"><div class="uq-countdown-heading"><strong>${esc(entry.title)}</strong><small>${entry.mode==='time'?'Echtzeit':'Phasen'}</small></div><div class="uq-countdown-value" data-countdown-value>${countdownValue(entry,time)}</div><div class="uq-countdown-status" data-countdown-status>${countdownStatus(entry,time)}</div><div class="uq-countdown-progress" aria-hidden="true"><span data-countdown-progress></span></div>${game.user.isGM?`<div class="uq-countdown-actions">${buttons(entry,time)}</div>`:''}</article>`;
}
function refresh(){
 if(!game.ready||!clockReady)return;
 const time=now(),rows=entries();
 overlay??=document.querySelector('#ucurifunke-countdowns');
 if(!overlay){overlay=document.createElement('aside');overlay.id='ucurifunke-countdowns';overlay.className='ucurifunke-dialog uq-countdowns';overlay.ariaLabel='Aktive Countdowns';document.body.append(overlay);overlay.addEventListener('click',handleAction);}
 overlay.classList.toggle('can-edit',game.user.isGM);
 overlay.innerHTML=rows.filter(entry=>entry.visible).map(entry=>viewCard(entry,time)).join('');overlay.hidden=!overlay.childElementCount;
 for(const view of managers)view.refresh();tick();positionOverlay();
}
function positionOverlay(){
 if(!overlay)return;
 const boundaries=['#sidebar','#sidebar-tabs'].map(selector=>document.querySelector(selector)?.getBoundingClientRect()).filter(rect=>rect?.width>10&&rect.left>innerWidth/2);
 const right=Math.max(16,...boundaries.map(rect=>innerWidth-rect.left+12));
 overlay.style.right=right+'px';
}
function tick(){
 if(!game.ready||!clockReady)return;
 const time=now();
 for(const entry of entries()){
  for(const root of[overlay,...[...managers].map(view=>view.element)])for(const card of root?.querySelectorAll(`[data-countdown-entry="${entry.id}"]`)??[]){
   const remaining=countdownRemaining(entry,time),finished=remaining<=0;
   card.querySelector('[data-countdown-value]').textContent=countdownValue(entry,time);
   card.querySelector('[data-countdown-status]').textContent=countdownStatus(entry,time);
   card.querySelector('[data-countdown-progress]').style.width=Math.max(0,Math.min(100,remaining/(entry.mode==='time'?entry.limit*1000:entry.limit)*100))+'%';
   if(card.classList.contains('is-finished')!==finished){card.classList.toggle('is-finished',finished);const actions=card.querySelector('.uq-countdown-actions');if(actions)actions.innerHTML=buttons(entry,time);}
  }
 }
}
async function command(action,payload){
 if(!game.user.isGM)throw new Error('Nur die Spielleitung darf Countdowns verwalten.');
 await clockInitialization;
 return requestAutomation('countdownControl',game.user.uuid,{action,...payload});
}
registerAutomation('countdownControl',async request=>{
 if(!request.user.isGM||request.document.documentName!=='User'||request.document.id!==request.user.id)throw new Error('Nur die Spielleitung darf Countdowns verwalten.');
 await clockSynchronization;
 const state=read(),receipt=request.user.id+':'+request.id;
 if(state.applied?.includes(receipt))return true;
 const {action,...payload}=request.payload;
 const migrated=migrateCountdownClock(state.entries??[],game.time.serverTime,now(),game.settings.get(scope,snapshotKey));
 const changed=action==='migrateClock'?migrated:changeCountdown(migrated,action,payload,now());
 await game.settings.set(scope,key,{entries:changed,applied:[...(state.applied??[]).slice(-511),receipt]});return true;
});
async function editEntry(entry){
 if(!game.user.isGM)return;
 const limit=entry?.mode==='time'?entry.limit:300;
 const result=await DialogV2.prompt({classes:[...SYSTEM_DIALOG_CLASSES,'uq-countdown-editor'],window:{title:entry?'Countdown bearbeiten':'Countdown anlegen'},position:{width:480},modal:true,rejectClose:false,
 content:`<div><label>Titel<input name="title" maxlength="120" required value="${esc(entry?.title??'')}"></label><label>Art<select name="mode"><option value="phases" ${entry?.mode!=='time'?'selected':''}>Phasen (manuell)</option><option value="time" ${entry?.mode==='time'?'selected':''}>Echtzeit</option></select></label><fieldset data-countdown-fields="phases"><legend>Phasen</legend><label>Anzahl<input name="phases" type="number" min="1" max="10000" step="1" required value="${entry?.mode==='phases'?entry.limit:3}"></label></fieldset><fieldset data-countdown-fields="time"><legend>Dauer</legend><div class="uq-countdown-duration">${[['hours','Stunden',Math.floor(limit/3600),99],['minutes','Minuten',Math.floor(limit/60)%60,59],['seconds','Sekunden',limit%60,59]].map(([name,label,value,max])=>`<label>${label}<input type="number" name="${name}" min="0" max="${max}" step="1" value="${value}" required></label>`).join('')}</div></fieldset><p>Echtzeit läuft unabhängig von Foundrys Spielpause. Auch Abmelden oder ein Neustart pausieren den Timer nicht. Eine Änderung von Art oder Anzahl/Dauer setzt den Countdown zurück und blendet ihn aus.</p></div>`,
 render:(_event,dialog)=>{const root=dialog.element,select=root.querySelector('[name=mode]'),toggle=()=>root.querySelectorAll('[data-countdown-fields]').forEach(field=>{field.hidden=field.dataset.countdownFields!==select.value;field.disabled=field.hidden;});select.onchange=toggle;toggle();},
 ok:{label:'Speichern',callback:(_event,button)=>{const f=button.form.elements,mode=f.namedItem('mode').value;return countdownConfig({title:f.namedItem('title').value,mode,limit:mode==='phases'?f.namedItem('phases').valueAsNumber:f.namedItem('hours').valueAsNumber*3600+f.namedItem('minutes').valueAsNumber*60+f.namedItem('seconds').valueAsNumber});}}});
 if(result)await command(entry?'edit':'create',{...result,id:entry?.id??foundry.utils.randomID(),...(entry?{revision:entry.revision}:{})});
}
async function adjustTime(entry){
 if(!game.user.isGM||entry.mode!=='time')return;
 const duration=(_event,button,sign)=>{
  const fields=button.form.elements;
  const seconds=fields.namedItem('hours').valueAsNumber*3600+fields.namedItem('minutes').valueAsNumber*60+fields.namedItem('seconds').valueAsNumber;
  if(!Number.isSafeInteger(seconds)||seconds<=0||seconds>359999)throw new Error('Bitte eine Dauer größer als null eingeben.');
  return sign*seconds;
 };
 const seconds=await DialogV2.wait({classes:[...SYSTEM_DIALOG_CLASSES,'uq-countdown-time-adjust'],window:{title:'Zeit anpassen · '+entry.title},position:{width:480},modal:true,rejectClose:false,
  content:`<div><div class="uq-countdown-duration">${[['hours','Stunden',0,99],['minutes','Minuten',1,59],['seconds','Sekunden',0,59]].map(([name,label,value,max])=>`<label>${label}<input type="number" name="${name}" min="0" max="${max}" step="1" value="${value}" required></label>`).join('')}</div><p>Lauf-/Pausezustand und Sichtbarkeit bleiben erhalten. Die Restzeit kann nicht unter null fallen; der Startwert für Zurücksetzen bleibt unverändert.</p></div>`,
  buttons:[{action:'add',label:'Hinzufügen',icon:'fa-solid fa-plus',callback:(event,button)=>duration(event,button,1)},
   {action:'subtract',label:'Abziehen',icon:'fa-solid fa-minus',callback:(event,button)=>duration(event,button,-1)},
   {action:'cancel',label:'Abbrechen',type:'button',default:true,callback:()=>null}]});
 if(typeof seconds==='number')await command('adjustTime',{id:entry.id,seconds});
}
async function handleAction(event){
 const button=event.target.closest('[data-countdown-action]');if(!button||!game.user.isGM||button.disabled)return;
 event.preventDefault();button.disabled=true;
 try{
  const action=button.dataset.countdownAction;
  if(action==='create')await editEntry();
  else{
   const entry=entries().find(entry=>entry.id===button.dataset.countdownId);if(!entry)return;
   if(action==='edit')await editEntry(structuredClone(entry));
   else if(action==='adjustTime')await adjustTime(entry);
   else if(action==='reset'){
    const confirmed=await DialogV2.confirm({classes:SYSTEM_DIALOG_CLASSES,window:{title:'Countdown zurücksetzen'},content:`<p>„${esc(entry.title)}“ wirklich auf den Anfangswert zurücksetzen und ausblenden?</p><p>Der aktuelle Fortschritt geht dabei verloren.</p>`,yes:{label:'Zurücksetzen',default:false},no:{label:'Abbrechen',default:true},modal:true,rejectClose:false});
    if(confirmed)await command(action,{id:entry.id,revision:entry.revision});
   }
   else if(action==='delete'){
    const confirmed=await DialogV2.confirm({classes:SYSTEM_DIALOG_CLASSES,window:{title:'Countdown löschen'},content:`<p>„${esc(entry.title)}“ löschen?</p>`,modal:true,rejectClose:false});
    if(confirmed)await command(action,{id:entry.id,revision:entry.revision});
   }else await command(action,{id:entry.id});
  }
 }catch(error){ui.notifications.error(error.message);}finally{button.disabled=false;}
}
class CountdownManager extends DialogV2{
 constructor(){super({classes:[...SYSTEM_DIALOG_CLASSES,'uq-countdown-manager'],window:{title:'Countdowns',resizable:true},position:{width:660},content:'<div><button type="button" data-countdown-action="create"><i class="fa-solid fa-plus" inert></i> Countdown anlegen</button><div data-countdown-list></div></div>',buttons:[{action:'close',label:'Schließen'}]});}
 async _onClose(options){managers.delete(this);await super._onClose(options);}
 _canRender(options){if(!game.user.isGM)return false;return super._canRender(options);}
 _onRender(context,options){super._onRender(context,options);managers.add(this);if(!this.element.dataset.countdownBound){this.element.addEventListener('click',handleAction);this.element.dataset.countdownBound='true';}this.refresh();}
 refresh(){const root=this.element?.querySelector('[data-countdown-list]');if(root){root.innerHTML=clockReady?entries().map(entry=>viewCard(entry,now(),{manage:true})).join('')||'<p>Noch keine Countdowns angelegt.</p>':'<p>Countdowns werden geladen…</p>';}}
}
function openManager(){if(!game.user.isGM)return;if(manager?.rendered)return manager.bringToFront();manager=new CountdownManager();void manager.render({force:true});}
Hooks.once('init',()=>{
 game.settings.register(scope,key,{scope:'world',config:false,type:Object,default:{entries:[],applied:[]},onChange:refresh});
 game.settings.register(scope,snapshotKey,{scope:'world',config:false,type:Object,default:{}});
 game.settings.registerMenu(scope,'countdownMenu',{name:'Countdowns',label:'Countdowns verwalten',icon:'fa-solid fa-hourglass-half',type:CountdownManager,restricted:true});
});
Hooks.once('ready',()=>{clockSynchronization=clock.synchronize(serverDate);clockInitialization=initializeClock().catch(error=>{console.error('Ucurifunke countdown clock',error);ui.notifications.error(error.message);});setInterval(()=>{tick();positionOverlay();},250);setInterval(()=>void clock.synchronize(serverDate),60000);window.addEventListener('resize',positionOverlay);});
Hooks.on('getSceneControlButtons',controls=>{if(!game.user.isGM)return;const order=Math.max(-1,...Object.values(controls).map(c=>c.order))+1;controls.ucurifunkeCountdowns={name:'ucurifunkeCountdowns',title:'Countdowns',icon:'fa-solid fa-hourglass-half',order,tools:{open:{name:'open',title:'Countdowns verwalten',icon:'fa-solid fa-hourglass-half',order:0,button:true,onChange:openManager}}};});
Hooks.on('renderSceneControls',(_app,root)=>root.querySelector('[data-control=ucurifunkeCountdowns]')?.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();openManager();},{capture:true}));
