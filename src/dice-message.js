import { rollSoundsEnabled } from "./gui-preferences.js";
import { requestAutomation } from './automation-queue.js';

export function postDiceMessage(content, rolls, { actor, speaker, mode, hiddenSubject, exchange,magicCast } = {}) {
  const ChatMessage = foundry.documents.ChatMessage;
  const message = {
    speaker: speaker ?? ChatMessage.getSpeaker(actor ? { actor } : {}),
    content,
    style: CONST.CHAT_MESSAGE_STYLES.OTHER,
    rolls: rolls.map(roll => roll.toJSON()),
    sound: rollSoundsEnabled() ? CONFIG.sounds.dice : null
  };
  const data = ChatMessage.applyMode(message, mode);
  if (data.blind && hiddenSubject) {
    const characterName = message.speaker?.alias || actor?.name || globalThis.game?.user?.name;
    data.flags = { ucurifunke: { hiddenCheck: { characterName, subject: hiddenSubject } } };
  }
  if(data.blind&&exchange?.type==='attack'&&exchange.automatic){
    data.flags??={};data.flags.ucurifunke??={};data.flags.ucurifunke.hiddenCombatSecret={...exchange,initiator:game.user.id};
    return ChatMessage.create(data).then(async secret=>{await requestAutomation('publishHiddenAttack',secret.uuid);return secret;});
  }
  if (exchange && !data.blind && !data.whisper?.length) {
    data.flags = { ucurifunke: { exchange:{...(globalThis.game?.user?.id?{initiator:game.user.id}:{}),...exchange} } };
    if(exchange.counterOf){data._id='CT'+exchange.counterOf.slice(0,14);return ChatMessage.create(data,{keepId:true});}
    if(exchange.escapeId){data._id=(exchange.escapeRole==='source'?'ES':'ET')+exchange.escapeId.slice(0,14);return ChatMessage.create(data,{keepId:true});}
    if(exchange.escapeDamageOf){data._id='ED'+exchange.escapeDamageOf.slice(0,14);return ChatMessage.create(data,{keepId:true});}
    if (exchange.attack) {
      // Competing responders must create the same document for a given step.
      const prefix = exchange.type === "defense" ? "DF" : "DM";
      data._id = exchange.type === "intervention" ? "IN" + exchange.attack.slice(0,9) + exchange.responder.slice(0,5)
        : prefix + exchange.attack.slice(0, 14);
      return ChatMessage.create(data, { keepId: true });
    }
  }
  if(magicCast){data.flags??={};data.flags.ucurifunke??={};data.flags.ucurifunke.magicCast=magicCast;data._id='MP'+magicCast.id.slice(0,14);return ChatMessage.create(data,{keepId:true});}
  return ChatMessage.create(data);
}
