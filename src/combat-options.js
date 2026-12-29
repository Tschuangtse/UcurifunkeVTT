import { combatWeapon } from './unarmed.js';
import { combatFocus } from './combat-focus.js';
import { MANEUVERS, checked, selections, maneuverProfile, maneuverWarnings, rangedModifiers, stat } from './maneuver-rules.js';
import { escapeHtml as esc } from './check-card.js';

export function hasCombatOptions(check) {
  return check?.kind==='combat'&&!check.title&&!check.maneuverEscape&&['AT','FK','PA'].includes(check.mode)&&!['approach','retreat','intervene'].includes(check.actionId);
}
export function physicalArmor(actor) {
  if(!actor)return 0;
  return(actor.system.naturalArmor??0)+(actor.system.companionArmor??actor.items?.filter(i=>i.system.group==='Rüstung'&&i.system.carried&&i.system.equipped).reduce((sum,i)=>sum+i.system.protection,0)??0);
}
export function rangedDefaults(actor,target,explicitSource) {
  const doc=target?.document??target,scene=doc?.parent,source=explicitSource??actor.token??globalThis.canvas?.tokens?.controlled?.find(t=>t.actor?.uuid===actor.uuid)?.document;
  const size=scene?.grid?.size??100,unit=scene?.grid?.distance??1;
  const point=t=>({x:t.x+(t.width??1)*size/2,y:t.y+(t.height??1)*size/2});
  let distance=0,crowd=0;
  if(source&&doc){const a=point(source),b=point(doc);distance=Math.round(Math.hypot(a.x-b.x,a.y-b.y)/size*unit);
    crowd=[...(scene.tokens??[])].filter(t=>t.id!==doc.id&&t.id!==source.id&&!t.hidden&&Math.max(Math.abs(point(t).x-b.x),Math.abs(point(t).y-b.y))<=2*size).length;}
  const sizes=['winzig','sehr klein','klein','mittel','groß','riesig','gigantisch'];
  const label=doc?.actor?.system?.companionDetails?.find(r=>r.name==='Größenklasse')?.value?.toLocaleLowerCase('de');
  return{movement:0,cover:0,distance:Math.min(200,distance),aim:0,size:label&&sizes.includes(label)?sizes.indexOf(label)-3:0,crowd:Math.min(30,crowd),light:0,wind:0};
}
const sliders=[['movement','Bewegung des Ziels (Felder)',0,50,1],['cover','Deckung',0,4,1],['distance','Entfernung (m)',0,200,1],
  ['aim','Zielen (je 4 Ticks)',0,4,1],['size','Zielgröße',-3,3,1],['crowd','Kampfgetümmel (weitere Akteure)',0,30,1],['light','Licht-Erschwernis am Ziel',0,8,1],['wind','Windstärke',0,4,1]];
const radios={cover:['Keine','¼','½','¾','Voll'],size:['Winzig','Sehr klein','Klein','Mittel','Groß','Riesig','Gigantisch'],wind:['Still','Leicht','Brise','Böen','Sturm']};
export function combatOptionFields(actor,check,{target,sourceToken=check.sourceToken,attack,multiple=false,targets=[]}={}) {
  const defaults=rangedDefaults(actor,target,sourceToken),armor=physicalArmor(target?.actor),entries=MANEUVERS.filter(m=>m.side===check.mode||check.mode==='AT'&&m.side==='unarmed');
  const slider=(key,label,min,max,step)=>`<label class="uq-combat-slider"><span>${label}</span><input type="range" data-slider="${key}" min="${min}" max="${max}" step="${step}" value="${defaults[key]}"><input aria-label="${label}" name="ranged-${key}" type="number" min="${min}" max="${max}" step="${step}" value="${defaults[key]}" required></label>`;
  const control=(key,label,min,max,step)=>radios[key]?`<fieldset class="uq-combat-radios"><legend>${label}</legend><div>${radios[key].map((name,i)=>`<label><input type="radio" name="ranged-${key}" value="${min+i}" ${defaults[key]===min+i?'checked':''}> ${name}</label>`).join('')}</div></fieldset>`:slider(key,label,min,max,step);
  const row=m=>`<div class="uq-maneuver"><label><input type="checkbox" name="mv-${m.id}"> <strong>${esc(m.name)}</strong> <span class="hint">FW ${m.complexity}${m.penalty?' · −'+m.penalty:''}</span></label><div data-maneuver-fields="${m.id}" hidden>
    ${m.ansage?`<label>Ansage <input type="number" name="ansage-${m.id}" min="0" max="100000" step="1" value="0" required></label>`:''}
    ${m.extra?`<label>${m.id==='finte'?'Parade-Erschwernis (je 2 zusätzliche Ticks)':m.id==='meister'?'Zusätzliche Ticks / nächste Erleichterung':'1 TP als harmlose Verletzung (0 / 1)'} <input name="extra-${m.id}" type="number" min="${m.id==='meister'?2:0}" max="${m.id==='warnschuss'?1:4}" step="${m.id==='meister'?2:1}" value="${m.id==='meister'?2:0}" required></label>`:''}
    ${m.id==='binden'?'<label>Aktuelle Distanzklasse <select name="combatDistance"><option value="0">Lang (+0)</option><option value="2">Mittel (+2)</option><option value="4">Kurz (+4)</option></select></label>':''}
    ${m.note?`<p class="hint">${esc(m.note)}</p>`:''}</div></div>`;
  return{defaults,html:`<section class="uq-combat-options">
    ${check.mode!=='PA'?`<p>Ziele: <span data-combat-targets>${targets.map(t=>esc(t.name)).join(', ')||'Kein Ziel'}</span></p><label><input type="checkbox" name="multipleTargets" ${multiple?'checked':''}> Angriff gegen mehrere Ziele</label><button type="button" data-pick-targets>Ziele auswählen</button>`:''}
    ${check.mode==='FK'?`<details open><summary>Fernkampfmodifikatoren</summary>${sliders.map(s=>control(...s)).join('')}<p class="hint">Entfernung, Größe und nahe Akteure sind Vorgaben. Bewegung, Deckung, Licht und Wind prüfen. Volle Deckung verhindert normalerweise den Schuss.</p></details>`:''}
    ${check.mode==='AT'?['AT','unarmed'].map(side=>`<details data-maneuver-group="${side}"><summary>${side==='AT'?'Bewaffnete Manöver':'Waffenlose Manöver'}</summary><div class="uq-maneuver-list">${entries.filter(m=>m.side===side).map(row).join('')}</div></details>`).join(''):`<details><summary>${check.mode==='PA'?'Defensive Manöver':'Fernkampfmanöver'}</summary><div class="uq-maneuver-list">${entries.map(row).join('')}</div></details>`}
    <label class="form-group" data-combat-armor hidden><span>pRS + nRS des Gegners (für Manöver)</span><input name="combatArmor" type="number" min="0" max="100000" step="1" value="${armor}" required></label>
    <label class="form-group" data-combat-balance hidden><span>Balance-Bonus des Ziels (Niederwerfen)</span><input name="combatBalance" type="number" min="0" max="1000" value="0" step="1" required></label>
    <label class="form-group" data-combat-secondary hidden><span>Zweite Waffe / Schild</span><select name="combatSecondary"><option value="">Keine Änderung</option>${actor.items?.filter(i=>i.type==='weapon').map(i=>`<option value="${i.id}">${esc(i.name)}</option>`).join('')}</select></label>
    <label data-offhand-field hidden>Reduktion des Nebenhand-Malus (Sonderfertigkeiten / Ambidextrie)<input name="combatOffhandReduction" type="number" min="0" max="8" step="1" value="0" required></label>
    <p data-combat-summary></p><p class="uq-maneuver-warning" role="status" data-combat-warning hidden></p>
    </section>`};
}
export function readCombatOptions(fields,context={}) {
  const selected=selections(fields),ranged=Object.fromEntries(sliders.map(([key,,min,max])=>{const n=Number(fields['ranged-'+key]??context.defaults?.[key]??0);if(!Number.isSafeInteger(n)||n<min||n>max)throw Error('Bitte gültige ganze Fernkampfmodifikatoren eingeben.');return[key,n];}));
  const distanceClassPenalty=Number(fields.combatDistance??0);if(![0,2,4].includes(distanceClassPenalty))throw Error('Ungültige Distanzklasse.');
  const armor=Number(fields.combatArmor??physicalArmor(context.target?.actor)),balanceBonus=Number(fields.combatBalance??0);
  if(![armor,balanceBonus].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100000))throw Error('Ungültiger Rüstungs- oder Balancewert.');
  const offhandReduction=Number(fields.combatOffhandReduction??0);if(!Number.isInteger(offhandReduction)||offhandReduction<0||offhandReduction>8)throw Error('Nebenhand-Reduktion muss zwischen 0 und 8 liegen.');
  const sides=new Set(selected.map(s=>MANEUVERS.find(m=>m.id===s.id)?.side));if(sides.has('AT')&&sides.has('unarmed'))throw Error('Bewaffnete und waffenlose Manöver sind nicht kombinierbar.');
  return{selected,ranged,armor,offhandReduction,initialArmor:physicalArmor(context.target?.actor),initialTarget:context.target?.uuid,sourceToken:context.sourceToken,manualRanged:[...(context.manualRanged??[])],manualArmor:Boolean(context.manualArmor),balanceBonus,distanceClassPenalty,secondary:fields.combatSecondary??'',multiple:checked(fields.multipleTargets),targetUuids:context.targets?.map(t=>t.uuid)??[],defaults:context.defaults};
}
export function combatProfile(actor,check,options,context={}) {
  if(!options)return null;
  const target=context.target?.actor??context.target;
  let baseTicks=context.baseTicks??check.ticks??0;
  if(options.selected.some(m=>m.id==='doppel'))baseTicks=Math.max(baseTicks,actor.items?.get?.(options.secondary)?.system.speed??baseTicks)+2;
  if(check.mode==='PA'&&options.selected.length&&baseTicks===4)baseTicks=8;
  if(options.selected.some(m=>m.id==='gegenhalten'))baseTicks=(check.weaponId?combatWeapon(actor,check.weaponId):null)?.system.speed??baseTicks;
  const differentTarget=options.initialTarget&&context.target?.uuid!==options.initialTarget;
  const armor=differentTarget&&!options.manualArmor&&context.target?.actor?physicalArmor(target):options.armor;
  const p=maneuverProfile(options.selected,{actor,target,armor,balanceBonus:options.balanceBonus,distanceClassPenalty:options.distanceClassPenalty??0,baseTicks,targets:options.targetUuids?.length||1,weapon:(check.weaponId?combatWeapon(actor,check.weaponId):null)?.system,attack:context.attack});
  p.actorKK=stat(actor,'KK');
  p.offhandPenalty=Math.max(0,8-(options.offhandReduction??0));p.secondary=options.secondary;p.ranged={...options.ranged};p.physicalArmor=armor;
  if(differentTarget&&context.target?.actor&&options.defaults){const defaults=rangedDefaults(actor,context.target,options.sourceToken??check.sourceToken);for(const key of['distance','size','crowd'])if(!options.manualRanged?.includes(key))p.ranged[key]=defaults[key];}
  return p;
}
export function applyCombatOptions(actor,check,options,context={}) {
  if(!options||check._combatOptionsApplied)return check;
  const p=combatProfile(actor,check,options,context),ranged=check.mode==='FK'?rangedModifiers(p.ranged):[];
  let value=check.value;
  if(p.halfValue)value=Math.round(value/2)+2;
  if(p.attackValue&&Number.isFinite(check.counterValue))value=check.counterValue;
  let breakdown=check.breakdown;
  if(p.unarmedValue){const skill=actor.system.skills?.find(s=>/Handgemenge/i.test(s.name));if(skill){
    if(breakdown?.length===4){value+=skill.value-breakdown[0];breakdown=[skill.value,...breakdown.slice(1)];}
    else value=skill.value+stat(actor,check.mode==='PA'?'DEF':'OFF')+combatFocus(actor)*(check.mode==='PA'?-1:1)-(check.impairment??0)-(check.joints??0);
  }}
  const offhand=p.selected.some(m=>['links','schildattacke'].includes(m.id))||check.secondaryAttack?p.offhandPenalty:0;
  const penalties=[...(offhand?[['Nebenhand',offhand]]:[]),...(check.penalties??[]),...(p.modifiers??(p.penalty?[[p.names.join(' + '),p.penalty]]:[])),...ranged.filter(([,v])=>v)];
  const token=check.sourceToken??options.sourceToken??actor.token??globalThis.canvas?.tokens?.controlled?.find(t=>t.actor?.id===actor.id)?.document;
  const bonus=['AT','FK'].includes(check.mode)&&check.actionId!=='opportunity'?(token?.getFlag?.('ucurifunke','effects')??[]).filter(e=>e.maneuver?.kind==='nextBonus'&&e.maneuver.against===context.target?.uuid).reduce((n,e)=>n+e.maneuver.value,0):0;
  if(bonus)penalties.push(['Meisterparade',-bonus]);
  return{...check,breakdown,_combatOptionsApplied:true,maneuver:Boolean(p.selected.length),combatProfile:p,value:value+bonus-offhand-p.penalty-ranged.reduce((n,[,v])=>n+v,0),penalties};
}
export function bindCombatOptions(root,actor,check,context,{pickTargets}={}) {
  context.manualRanged??=new Set();
  const fields=()=>Object.fromEntries([...root.querySelectorAll('input,select')].filter(e=>e.name&&(e.type!=='radio'||e.checked)).map(e=>[e.name,e.type==='checkbox'?e.checked:e.value]));
  const refresh=()=>{
    for(const group of root.querySelectorAll('[data-maneuver-fields]'))group.hidden=!root.querySelector(`[name="mv-${group.dataset.maneuverFields}"]`).checked;
    const active=ids=>ids.some(id=>root.querySelector(`[name="mv-${id}"]`)?.checked);
    root.querySelector('[data-combat-armor]').hidden=!active(['stich','praezise','warnschuss']);
    root.querySelector('[data-combat-balance]').hidden=!active(['niederwerfen']);
    root.querySelector('[data-combat-secondary]').hidden=!active(['doppel','links','schildattacke']);
    try{const values=fields();root.querySelector('[data-offhand-field]').hidden=!['doppel','links','schildattacke'].some(id=>checked(values['mv-'+id]));const current=context.checks?.[Number(values.parry)]??check,o=readCombatOptions(values,context),p=combatProfile(actor,current,o,{target:context.target,attack:context.attack,baseTicks:Number(values.parryTicks??current.ticks??0)});
      const prepared=applyCombatOptions(actor,current,o,{target:context.target,attack:context.attack}),free=Number(values.relief||0)-Number(values.difficulty||0);
      root.querySelector('[data-combat-summary]').textContent=`Grundwert: ${current.value} · Gesamtmodifikator: ${prepared.value-current.value+free} · Probenwert: ${prepared.value+free} · Tickkosten vor Effekten: ${p.ticks}`;
      const warnings=maneuverWarnings(o.selected,{skill:current.breakdown?.[0],targets:context.targets.length});
      if(o.selected.some(m=>['doppel','links','schildattacke'].includes(m.id))&&!o.secondary)warnings.push('Bitte die Nebenwaffe bzw. den Schild auswählen. Ohne Auswahl wird die aktuelle Waffe verwendet.');
      if(o.selected.some(m=>MANEUVERS.find(entry=>entry.id===m.id)?.side==='unarmed')&&current.weaponId!=='unarmed')warnings.push('Waffenloses Manöver: Bitte bei der Waffenauswahl Unbewaffnet oder einen passenden natürlichen Angriff verwenden.');
      warnings.push(...p.notes.filter(n=>n.includes('SL-Freigabe')));
      if(check.mode==='PA'&&o.selected.length&&(context.attack?.profile?.noDefensive||context.attack?.profile?.charge&&o.selected.some(m=>m.id!=='auflaufen')))warnings.push('Dieser Angriff erlaubt üblicherweise keine der gewählten defensiven Manöver.');
      if(o.selected.some(m=>m.id==='schnellschuss')&&o.ranged.aim)warnings.push('Schnellschuss und Zielen sind üblicherweise nicht kombinierbar.');
      if(check.mode==='FK'&&o.ranged.cover===4)warnings.push('Volle Deckung: Ein Angriff ist üblicherweise nicht möglich.');
      if(o.selected.some(m=>m.id==='klingensturm')&&context.targets.length!==2)warnings.push('Klingensturm erfordert üblicherweise genau zwei verschiedene Ziele.');
      const notice=root.querySelector('[data-combat-warning]');notice.textContent=warnings.join(' ');notice.hidden=!warnings.length;
    }catch(error){root.querySelector('[data-combat-warning]').textContent=error.message;root.querySelector('[data-combat-warning]').hidden=false;}
  };
  for(const slider of root.querySelectorAll('[data-slider]')){const number=root.querySelector(`[name="ranged-${slider.dataset.slider}"]`);slider.addEventListener('input',()=>{context.manualRanged.add(slider.dataset.slider);number.value=slider.value;refresh();});number.addEventListener('input',()=>{slider.value=number.value;refresh();});}
  root.addEventListener('change',event=>{const box=event.target;if(box.type==='checkbox'&&box.checked&&box.name.startsWith('mv-')){const group=box.closest('[data-maneuver-group]');if(group)for(const other of root.querySelectorAll('[data-maneuver-group]'))if(other!==group)for(const input of other.querySelectorAll('input[name^="mv-"]'))input.checked=false;}refresh();});
  root.addEventListener('input',event=>{const name=event.target.name??'';if(name.startsWith('ranged-'))context.manualRanged.add(name.slice(7));if(name==='combatArmor')context.manualArmor=true;});
  root.querySelector('[data-pick-targets]')?.addEventListener('click',async()=>{const before=fields();for(const key of['distance','size','crowd'])if(Number(before['ranged-'+key]??context.defaults[key])!==context.defaults[key])context.manualRanged.add(key);if(Number(before.combatArmor)!==physicalArmor(context.target?.actor))context.manualArmor=true;const chosen=await pickTargets?.(checked(root.querySelector('[name=multipleTargets]').checked));if(chosen){context.targets=chosen.targets;context.target=globalThis.foundry?.utils?.fromUuidSync(chosen.targets[0]?.uuid);const defaults=rangedDefaults(actor,context.target,context.sourceToken??check.sourceToken);for(const key of['distance','size','crowd'])if(!context.manualRanged.has(key)){for(const input of root.querySelectorAll(`[name="ranged-${key}"]`)){if(input.type==='radio')input.checked=Number(input.value)===defaults[key];else input.value=defaults[key];}const slider=root.querySelector(`[data-slider="${key}"]`);if(slider)slider.value=defaults[key];}if(!context.manualArmor)root.querySelector('[name=combatArmor]').value=physicalArmor(context.target?.actor);context.defaults=defaults;root.querySelector('[name=multipleTargets]').checked=chosen.multiple;root.querySelector('[data-combat-targets]').textContent=chosen.targets.map(t=>t.name).join(', ');refresh();}});
  root.addEventListener('input',refresh);root.addEventListener('change',refresh);refresh();return{fields,refresh};
}
