// Grundregelwerk, Bewaffnete/Waffenlose Manöver und Fernkampf (29.12.2026).
// Combinations and prerequisites are advisory: the GM may allow exceptions.
const m = (id,name,side,complexity,focus,penalty,options={}) => ({id,name,side,complexity,focus,penalty,...options});
export const MANEUVERS = [
  m('ausfall','Ausfall','AT',6,'Geschick',4,{note:'Bei Treffer ein Feld zurückdrängen und nachrücken; Gelegenheitsangriffe prüfen.'}),
  m('befreiung','Befreiungsschlag','AT',8,'Kraft',0,{ansage:true,multi:'all',minimum:true,note:'Alle Gegner der nächsten DK; Mindestschaden + Ansage, Zurückweichen je Treffer.'}),
  m('doppel','Doppelangriff','AT',10,'Geschick',4,{exclusive:true,repeats:2,secondary:true,note:'Zwei Waffen, zwei Angriffe/Abwehren; langsamere Waffe +2 Ticks.'}),
  m('entwaffnen','Entwaffnen, offensiv','AT',8,'Wahl',8,{exclusive:true,noDamage:true,disarm:true}),
  m('festnageln','Festnageln','AT',8,'Kraft',8,{prone:true,ongoing:'festnageln',note:'Stichwaffe; Befreiung im eigenen Zug durch vergleichende KK-Probe.'}),
  m('finte','Finte','AT',4,'Geschick',0,{extra:'finte',note:'Je 2 zusätzliche Ticks: Parade des Ziels −1, höchstens −4.'}),
  m('gedeckt','Gedeckt angreifen','AT',6,'Geschick',8,{noDefensive:true}),
  m('stich','Gezielter Stich','AT',6,'Geschick',0,{ignoreArmor:true,note:'Erschwernis min(8, pRS+nRS); diese Rüstung wird ignoriert.'}),
  m('hammer','Hammerschlag','AT',12,'Kraft',8,{exclusive:true,maximum:true,timeFactor:1.5,ownOpen:true,prone:true,condition:'Benommen',note:'Maximalschaden; ein Feld zurückwerfen, bei Hindernis +KK/4. Folgeposition bestätigen.'}),
  m('klingensturm','Klingensturm','AT',10,'Geschick',0,{multi:'two',halfValue:true,note:'Genau zwei verschiedene Gegner, je ein Angriff mit (PW/2)+2.'}),
  m('knauf','Knaufschlag','AT',10,'Wahl',2,{unarmedValue:true,knauf:true,only:['wucht','finte','stumpf'],note:'Handgemenge, DK Kurz, Stumpf; 1W6+3 und TP/KK 10/3, höchstens normaler Waffenschaden.'}),
  m('niederwerfen','Niederwerfen','AT',8,'Kraft',4,{prone:true,only:['sturm'],note:'Balance erhöht die Erschwernis; Stärkeverhältnis halbiert/verdoppelt sie.'}),
  m('schildattacke','Schildattacke','AT',6,'Kraft',0,{unarmedValue:true,secondary:true,note:'Schildwerte und Handgemenge; Nebenhandabzug mit Schildkampf/Ambidextrie.'}),
  m('schildspalter','Schildspalter','AT',8,'Kraft',4,{ansage:true,gear:true,noShield:true,note:'Kein LE-Schaden; Hauptwaffenparade ohne Schildbonus, sonst Schaden gegen Schildhärte.'}),
  m('schnell','Schneller Angriff','AT',6,'Kraft',2,{exclusive:true,extraTicks:-2,damageAdd:-2}),
  m('stumpf','Stumpfer Schlag','AT',6,'Kraft',4,{halfLife:true,only:['wucht','finte','knauf'],note:'SP vor Halbierung gegen WS/KO prüfen: Benommen bzw. Bewusstlosigkeit.'}),
  m('sturm','Sturmangriff','AT',8,'Kraft',4,{only:['niederwerfen'],charge:true,note:'Gerader Anlauf, höchstens GS Felder; defensive Manöver nur Auflaufen lassen.'}),
  m('links','Tod von Links','AT',8,'Geschick',0,{secondary:true,note:'Nebenwaffe; Nebenhandmalus um Beidhändigen Kampf und Ambidextrie vermindert.'}),
  m('todesstoss','Todesstoß','AT',12,'Geschick',8,{maximum:true,damageFactor:1.5,timeFactor:1.5,ownOpen:true}),
  m('wucht','Wuchtschlag','AT',4,'Kraft',0,{ansage:true,cap:'KK-10',note:'Ansage erhöht TP; möglicher Durchschlag bei starker Attacke trotz Parade.'}),
  m('auflaufen','Auflaufen lassen','PA',10,'Wahl',4,{counter:true,note:'Nur gegen Ansturm; passende DK, eigener Waffenschaden + halbe gegnerische GS.'}),
  m('binden','Binden','PA',10,'Geschick',4,{bind:true,note:'Zusätzlich +2 in DK Mittel/+4 in Kurz. Bei Erfolg DK ändern oder Gegner +6 Ticks; dieser darf seine Waffe fallen lassen.'}),
  m('entwaffnen-def','Entwaffnen, defensiv','PA',10,'Wahl',8,{disarm:true}),
  m('gegenhalten','Gegenhalten','PA',8,'Wahl',8,{exclusive:true,counter:true,counterHalf:true,attackValue:true,note:'AT statt PA; volle Waffengeschwindigkeit. Gewinner richtet volle TP an, nimmt halbe gegnerische TP.'}),
  m('hurtig','Hurtige Parade','PA',6,'Wahl',4,{exclusive:true,fixedTicks:2,note:'Genau 2 Ticks; keine weitere Reduktion der Tickkosten.'}),
  m('meister','Meisterparade','PA',10,'Geschick',0,{extra:'meister',note:'2/4 zusätzliche Ticks; nächste offensive Handlung gegen diesen Gegner +2/+4 im nächsten eigenen Zug.'}),
  m('zerbrechen','Waffe zerbrechen','PA',12,'Kraft',4,{ansage:true,gear:true,counter:true,note:'Eigener Parierwaffenschaden + Ansage gegen Härte der gegnerischen Waffe.'}),
  m('wappnen','Wappnen','PA',12,'Kraft',0,{ansage:true,note:'Ansage reduziert durchschlagende TP vor Rüstung.'}),
  m('windmuehle','Windmühle','PA',12,'Geschick',8,{counter:true,note:'Gegen Kraftmanöver mit Erschwernis ≥4: eigener Schaden + halbe gegnerische Manövererschwernis.'}),
  m('doppelschlag','Doppelschlag','unarmed',8,'Raufen',4,{repeats:2,extraTicks:2}),
  m('fussfeger','Fußfeger','unarmed',8,'Raufen',0,{ansage:true,noDamage:true,followup:'GE',prone:true}),
  m('gerade','Gerade','unarmed',0,'Raufen',0,{ansage:true,knockout:'TP'}),
  m('halten','Halten','unarmed',6,'Ringen',4,{ansage:true,noDamage:true,ongoing:'halten'}),
  m('handkante','Handkante','unarmed',6,'Raufen',0,{noDamage:true,condition:'Schmerz',woundPenalty:true}),
  m('hohertritt','Hoher Tritt','unarmed',8,'Raufen',4,{note:'Nur DK Mittel.'}),
  m('niederringen','Niederringen','unarmed',8,'Ringen',4,{prone:true,ownKneeling:true}),
  m('schwinger','Schwinger','unarmed',6,'Raufen',0,{ansage:true,defensePenalty:true}),
  m('schwitzkasten','Schwitzkasten','unarmed',8,'Ringen',8,{noDamage:true,ongoing:'schwitzkasten'}),
  m('sprungtritt','Sprungtritt','unarmed',8,'Raufen',4,{jump:true,note:'Mindestens 4m Anlauf; bei Misslingen kniend, sonst +halbe GS TP.'}),
  m('tritt','Tritt','unarmed',8,'Raufen',0,{ansage:true}),
  m('aushand','Aus der Hand schießen','FK',10,'',8,{noDamage:true,disarm:true}),
  m('festpinnen','Festpinnen','FK',10,'',8,{noDamage:true,ongoing:'festpinnen',note:'Nur Stich; passendes Hindernis hinter dem Ziel. Alle 16 Ticks KK zur Befreiung.'}),
  m('praezise','Präziser Schuss','FK',10,'',0,{ignoreArmor:true}),
  m('schnellschuss','Schnellschuss','FK',10,'',4,{fixedTicks:0,note:'Direkt beim Nachladen, ohne Zielen oder zusätzliche 4 Angriffsticks.'}),
  m('warnschuss','Warnschuss','FK',10,'',4,{noDamage:true,extra:'warnschuss',note:'Optional 1 TP als harmlose Verletzung. Bei knappem Fehlschuss stattdessen regulärer Treffer.'})
];
export const maneuverById = id => MANEUVERS.find(m=>m.id===id);
export const checked = v => [true,1,'1','true','on'].includes(v);
export const stat = (actor,key) => key==='RE' ? actor?.system?.reaction??0 : actor?.system?.attributes?.find(a=>a.key.toUpperCase()===key)?.value
  ??actor?.system?.derived?.find(a=>a.key.toUpperCase()===key)?.value??0;
export function selections(fields={}) {
  return MANEUVERS.filter(m=>checked(fields['mv-'+m.id])).map(m=>({id:m.id,ansage:Math.max(0,Number(fields['ansage-'+m.id])||0),extra:Number(fields['extra-'+m.id])||0}));
}
export function maneuverWarnings(selected,{skill,weapon,targets=1}={}) {
  const entries=selected.map(s=>maneuverById(s.id)).filter(Boolean),warnings=[];
  for(const m of entries){
    if(Number.isFinite(skill)&&skill<m.complexity)warnings.push(`${m.name}: üblicherweise Fertigkeitswert ${m.complexity} erforderlich.`);
    if(entries.length>1&&(m.exclusive||m.only&&entries.some(other=>other!==m&&!m.only.includes(other.id))))warnings.push(`${m.name}: Diese Manöver dürfen üblicherweise nicht kombiniert werden.`);
    if(m.id==='klingensturm'&&entries.some(x=>x.id==='doppel'))warnings.push('Klingensturm und Doppelangriff dürfen üblicherweise nicht kombiniert werden.');
  }
  if(targets>1&&!entries.some(m=>m.multi))warnings.push('Angriff auf mehrere Ziele ohne ein dafür vorgesehenes Manöver: SL-Entscheidung erforderlich.');
  if(weapon?.group==='Fernkampf'&&entries.some(m=>m.side==='AT'))warnings.push('Nahkampfmanöver mit einer Fernkampfwaffe: SL-Entscheidung erforderlich.');
  return [...new Set(warnings)];
}
export function maneuverProfile(selected,{actor,target,armor=0,balanceBonus=0,distanceClassPenalty=0,baseTicks=0,targets=1,weapon,attack}={}) {
  const sides=new Set(selected.map(s=>maneuverById(s.id)?.side));if(sides.has('AT')&&sides.has('unarmed'))throw Error('Bewaffnete und waffenlose Manöver sind nicht kombinierbar.');
  const p={selected,penalty:0,defensePenalty:0,damageAdd:0,damageFactor:1,tickFactor:1,extraTicks:0,repeats:1,notes:[],names:[],ansage:0};
  const has=id=>selected.some(s=>s.id===id);
  p.modifiers=[];
  for(const s of selected){const m=maneuverById(s.id);if(!m)throw Error('Unbekanntes Manöver.');const before=p.penalty;
    if(!Number.isSafeInteger(s.ansage)||s.ansage<0||s.ansage>100000||!Number.isSafeInteger(s.extra))throw Error('Ansagen müssen positive ganze Zahlen oder 0 sein.');
    if(m.cap&&s.ansage>Math.max(0,stat(actor,'KK')-10))p.notes.push('Wuchtschlag-Ansage überschreitet KK − 10; SL-Freigabe erforderlich.');
    p.names.push(m.name);p.penalty+=m.penalty+(m.ansage?s.ansage:0);p.ansage+=s.ansage;
    if(m.note)p.notes.push(m.note);
    for(const key of ['minimum','maximum','ignoreArmor','halfLife','prone','ownKneeling','ownOpen','noDefensive','noShield','disarm','gear','noDamage','counter','counterHalf','attackValue','bind','ongoing','followup','halfValue','knauf','unarmedValue','knockout','jump','charge'])if(m[key])p[key]=m[key];
    if(m.condition)p.condition=m.condition;
    p.damageAdd+=m.damageAdd??0;p.damageFactor*=m.damageFactor??1;p.tickFactor*=m.timeFactor??1;p.extraTicks+=m.extraTicks??0;
    p.repeats=Math.max(p.repeats,m.repeats??1);
    if(m.fixedTicks!=null)p.fixedTicks=m.fixedTicks;
    if(m.id==='befreiung'){p.penalty+=4*targets;p.damageAdd+=s.ansage;p.sharedRoll=true;}
    if(['wucht','gerade','tritt'].includes(m.id))p.damageAdd+=s.ansage;
    if(m.id==='wucht')p.wuchtschlag=s.ansage;
    if(m.id==='finte'){p.extraTicks+=Math.max(0,s.extra)*2;p.parryPenalty=(p.parryPenalty??0)+Math.max(0,s.extra);}
    if(m.id==='schwinger')p.defensePenalty+=s.ansage;
    if(m.id==='meister'){p.extraTicks+=s.extra;p.nextBonus=s.extra;}
    if(m.id==='wappnen')p.penetrationReduction=s.ansage;
    if(m.id==='schildspalter'||m.id==='zerbrechen')p.damageAdd+=s.ansage;
    if(m.id==='stich')p.penalty+=Math.min(8,armor);
    if(m.id==='praezise')p.penalty+=armor;
    if(m.id==='handkante')p.penalty+=stat(target,'WS');
    if(m.id==='binden')p.penalty+=distanceClassPenalty;
    if(m.id==='knauf'&&has('stumpf'))p.penalty-=2;
    if(m.id==='niederwerfen'){p.penalty+=balanceBonus;
      if(stat(actor,'KK')>=1.5*stat(target,'KK')&&stat(target,'KK')>0)p.penalty-=m.penalty/2;
      else if(stat(target,'KK')>=1.5*stat(actor,'KK')&&stat(actor,'KK')>0)p.penalty+=m.penalty;}
    if(m.charge)p.damageAdd+=2+Math.min(4,Math.max(0,Math.floor((stat(actor,'GS')-3)/2)));
    if(m.jump)p.damageAdd+=Math.round(stat(actor,'GS')/2);
    if(m.id==='warnschuss'&&s.extra===1){p.noDamage=false;p.fixedDamage=1;p.penalty+=armor;}
    p.modifiers.push([m.name+(m.ansage?' (Ansage '+s.ansage+')':''),p.penalty-before]);
  }
  p.ticks=p.fixedTicks??Math.max(0,Math.ceil(baseTicks*p.tickFactor+p.extraTicks));
  return p;
}
export function combatOutcome(attack,defense) {
  if(attack.fumble||!attack.success&&!attack.critical)return false;
  if(!defense)return true;
  if(defense.critical)return false;
  if(attack.critical)return true;
  if(defense.fumble)return true;
  if(defense.success===false)return true;
  if(defense.quality==null)return !defense.success;
  return defense.quality<=attack.quality;
}
export function incomingDamage(state) {
  const {attack,defense,attacker,defender}=state;
  if(defense?.critical)return{scale:0};
  if(combatOutcome(attack,defense))return{scale:1};
  if(defense?.profile?.counterHalf)return{scale:0.5};
  if(defense?.mode==='dodge'||attack.critical)return{scale:0};
  const strong=stat(attacker,'KK')>=1.5*stat(defender,'KK')&&stat(defender,'KK')>0;
  const wucht=attack.profile?.wuchtschlag;
  const throughWucht=wucht!=null&&stat(attacker,'KK')+wucht>=1.5*stat(defender,'KK')&&defense.quality<attack.quality+4;
  return strong||throughWucht?{scale:0.5,withoutAnsage:true,reduction:defense?.profile?.penetrationReduction??0}:{scale:0};
}
export function rangedModifiers(v={}) {
  return [['Bewegung des Ziels',v.movement??0],['Deckung',(v.cover??0)*2],['Entfernung',Math.floor((v.distance??0)/10)],['Zielen',-(v.aim??0)],
    ['Zielgröße',-(v.size??0)*2],['Kampfgetümmel',(v.crowd??0)*2],['Lichtverhältnisse',v.light??0],['Wind',(v.wind??0)*2]];
}
export function damageBounds(formula) {
  const terms=String(formula??'').replaceAll('−','-').replace(/\s+/g,'').match(/[+-]?[^+-]+/g)??[];let min=0,max=0;
  for(const term of terms){const dice=term.match(/^([+-]?)(\d*)[wd](\d+)$/i);if(dice){const sign=dice[1]==='-'?-1:1,n=Number(dice[2]||1),sides=Number(dice[3]);min+=sign*(sign<0?n*sides:n);max+=sign*(sign<0?n:n*sides);}else if(/^[+-]?\d+$/.test(term)){min+=Number(term);max+=Number(term);}else return null;}
  return terms.length?{min:Math.max(0,min),max:Math.max(0,max)}:null;
}
