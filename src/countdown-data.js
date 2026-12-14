const modes=new Set(['phases','time']);
export function countdownConfig({title,mode,limit}){
 title=String(title??'').trim();
 if(!title||title.length>120)throw new Error('Bitte einen Titel mit 1 bis 120 Zeichen eingeben.');
 if(!modes.has(mode)||!Number.isSafeInteger(limit)||limit<1||limit>(mode==='phases'?10000:359999))throw new Error('Bitte eine gültige Phasenanzahl oder eine Dauer größer als null eingeben.');
 return{title,mode,limit};
}
export function countdownRemaining(entry,now){return entry.mode==='time'&&entry.running?Math.max(0,entry.deadline-now):entry.remaining;}
export function countdownValue(entry,now){
 const value=countdownRemaining(entry,now);
 if(entry.mode==='phases')return value>entry.limit?`${value} Phasen`:`${value} / ${entry.limit} Phasen`;
 const seconds=Math.ceil(value/1000),s=String(seconds%60).padStart(2,'0'),m=String(Math.floor(seconds/60)%60).padStart(2,'0'),h=Math.floor(seconds/3600);
 return h?`${String(h).padStart(2,'0')}:${m}:${s}`:`${m}:${s}`;
}
export function countdownStatus(entry,now){
 if(!entry.visible)return 'Nicht eingeblendet';
 if(!countdownRemaining(entry,now))return entry.mode==='time'?'Abgelaufen':'Abgeschlossen';
 return entry.mode==='phases'?'Aktiv':entry.running?'Läuft':'Pausiert';
}
export function changeCountdown(entries,action,payload,now){
 const next=structuredClone(entries),index=next.findIndex(e=>e.id===payload.id),old=next[index];
 if(action==='create'){
  if(old)return next;
  if(typeof payload.id!=='string'||!/^[a-zA-Z0-9]{16}$/.test(payload.id))throw new Error('Ungültige Countdown-Kennung.');
  const config=countdownConfig(payload);
  next.push({...config,id:payload.id,...(config.mode==='time'?{clock:'unix'}:{}),remaining:config.mode==='time'?config.limit*1000:config.limit,running:false,visible:false,deadline:null,revision:1});return next;
 }
 if(!old)throw new Error('Dieser Countdown ist nicht mehr vorhanden.');
 if(payload.revision!==undefined&&payload.revision!==old.revision)throw new Error('Der Countdown wurde inzwischen geändert. Bitte erneut öffnen.');
 if(action==='delete'){next.splice(index,1);return next;}
 const remaining=countdownRemaining(old,now),initial=old.mode==='time'?old.limit*1000:old.limit;
 switch(action){
  case 'edit':{
   const config=countdownConfig(payload),reset=config.mode!==old.mode||config.limit!==old.limit;
   Object.assign(old,config,config.mode==='time'?{clock:'unix'}:{},reset?{remaining:config.mode==='time'?config.limit*1000:config.limit,running:false,visible:false,deadline:null}:{});break;
  }
  case 'start':{
   old.visible=true;old.remaining=remaining>0?remaining:initial;old.running=old.mode==='time';old.deadline=old.running?now+old.remaining:null;break;
  }
  case 'pause':old.remaining=remaining;old.running=false;old.deadline=null;break;
  case 'hide':old.remaining=remaining;old.visible=false;old.running=false;old.deadline=null;break;
  case 'reset':old.remaining=initial;old.visible=false;old.running=false;old.deadline=null;break;
  case 'adjustTime':{
   if(old.mode!=='time')throw new Error('Zeitkorrekturen sind nur bei Echtzeit-Countdowns möglich.');
   if(!Number.isSafeInteger(payload.seconds)||!payload.seconds||Math.abs(payload.seconds)>359999)throw new Error('Bitte eine Zeitkorrektur größer als null und bis 99:59:59 eingeben.');
   const adjusted=Math.max(0,remaining+payload.seconds*1000);
   if(!Number.isFinite(adjusted)||adjusted>Number.MAX_SAFE_INTEGER)throw new Error('Die Restzeit ist zu groß.');
   old.remaining=adjusted;old.deadline=old.running?now+adjusted:null;break;
  }
  case 'advance':if(old.mode!=='phases'||!old.visible)throw new Error('Bitte zuerst einen Phasen-Countdown starten.');old.remaining=Math.max(0,remaining-1);break;
  case 'increase':
   if(old.mode!=='phases'||!old.visible)throw new Error('Bitte zuerst einen Phasen-Countdown starten.');
   if(!Number.isSafeInteger(remaining+1))throw new Error('Die Phasenanzahl ist zu groß.');
   old.remaining=remaining+1;break;
  default:throw new Error('Unbekannte Countdown-Aktion.');
 }
 old.revision++;return next;
}
