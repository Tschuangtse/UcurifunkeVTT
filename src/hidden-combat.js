import { registerAutomation, requestAutomation, automationAuthority } from './automation-queue.js';
import { combatOutcome, incomingDamage } from './maneuver-rules.js';
import { effectiveActor } from './effect-values.js';
import { escapeHtml as esc } from './check-card.js';

// Only the authoritative GM hydrates the private roll. Public coordination
// documents deliberately contain neither the attack quality nor its dice.
export function hiddenAttackData(message) {
  const visible=message.getFlag('ucurifunke','exchange');
  if(!visible?.secretAttack||!globalThis.game?.user?.isGM)return visible;
  const secret=foundry.utils.fromUuidSync(visible.secretAttack)?.getFlag('ucurifunke','hiddenCombatSecret');
  return secret?{...visible,...secret,secretAttack:visible.secretAttack,profile:{...secret.profile,...visible.profile}}:null;
}

export function publicHiddenAttack(e,secretUuid) {
  const data={};
  for(const key of ['type','mode','action','target','attacker','attackerToken','damage','normalDamage','damageParts','weaponId','automatic','successOnly','initiator','profile','defenseDialog','batch','part','parts'])if(e[key]!==undefined)data[key]=e[key];
  data.secretAttack=secretUuid;data.success=Boolean(e.success&&!e.fumble);
  if(e.successOnly)data.hiddenResolution={resolved:true,hit:data.success,rule:{scale:data.success?1:0}};
  return data;
}
export function compareHiddenAttack(attack,defense,attacker,defender){
  const hit=combatOutcome(attack,defense);
  return{hit,success:!hit,comparisonLost:Boolean(defense.success)&&hit,rule:incomingDamage({attack,defense,attacker,defender})};
}

registerAutomation('publishHiddenAttack',async({document:secret})=>{
  const e=secret.getFlag('ucurifunke','hiddenCombatSecret');
  if(!secret.blind||!e||e.type!=='attack')throw Error('Keine verdeckte Angriffskarte.');
  const id='HA'+secret.id.slice(0,14);if(game.messages.has(id))return id;
  const target=e.target&&await fromUuid(e.target),attacker=e.attacker&&await fromUuid(e.attacker);
  const publicData=publicHiddenAttack(e,secret.uuid);
  const content=`<article class="ucurifunke-check-card"><header>Verdeckter ${e.mode==='FK'?'Fernkampfangriff':'Angriff'}</header><p><strong>${esc(attacker?.name??'Angreifer')}</strong>${target?' → '+esc(target.name):''}</p><p>Angriffsqualität und Würfelergebnis sind verborgen.</p>${!publicData.success?'<p class="uq-attack-miss">Der Angriff verfehlte.</p>':''}</article>`;
  await foundry.documents.ChatMessage.create({_id:id,speaker:secret.speaker,content,style:CONST.CHAT_MESSAGE_STYLES.OTHER,flags:{ucurifunke:{exchange:publicData}}},{keepId:true});return id;
},{canRequest:({user,document})=>document.author?.id===user.id});

registerAutomation('compareHiddenDefense',async({document:response})=>{
  const defense=response.getFlag('ucurifunke','exchange');
  if(defense?.type!=='defense'||!defense.hiddenComparisonPending)return;
  const root=game.messages.get(defense.attack),attack=root&&hiddenAttackData(root);
  if(!attack?.secretAttack)throw Error('Der verdeckte Angriff ist nicht mehr verfügbar.');
  const source=await fromUuid(attack.attacker),target=await fromUuid(attack.target);
  const {hit,rule,comparisonLost,success}=compareHiddenAttack(attack,defense,effectiveActor(source),target&&effectiveActor(target.actor,target));
  await response.setFlag('ucurifunke','exchange',{...defense,hiddenComparisonPending:false,hiddenCompared:true,comparisonLost,success});
  await root.setFlag('ucurifunke','hiddenResolution',{resolved:true,hit,rule});
},{canRequest:({user,document})=>document.author?.id===user.id});

function offerComparison(message){
  const e=message.getFlag('ucurifunke','exchange');
  if(e?.hiddenComparisonPending&&(message.author?.id===game.user.id||automationAuthority()))void requestAutomation('compareHiddenDefense',message.uuid).catch(error=>ui.notifications.warn(error.message));
}
function renderComparison(message,html){
  const e=message.getFlag('ucurifunke','exchange');if(!e?.hiddenCompared&&!e?.hiddenComparisonPending)return;
  const outcome=html.querySelector('.ucurifunke-card-outcome');if(!outcome)return;
  outcome.textContent=e.hiddenComparisonPending?'Vergleich ausstehend':e.critical?'Kritischer Erfolg':e.fumble?'Patzer':e.comparisonLost?'Gelungen – Vergleich verloren':e.success?'Gelungen':'Misslungen';
  outcome.classList.toggle('is-success',!e.hiddenComparisonPending&&e.success);
}
globalThis.Hooks?.on('createChatMessage',offerComparison);
globalThis.Hooks?.on('updateChatMessage',message=>{for(const html of document.querySelectorAll(`[data-message-id="${message.id}"]`))renderComparison(message,html);});
globalThis.Hooks?.on('renderChatMessageHTML',renderComparison);
globalThis.Hooks?.once('ready',()=>{for(const message of game.messages)offerComparison(message);});
