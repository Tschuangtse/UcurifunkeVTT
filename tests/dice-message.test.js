import { test } from 'node:test';
import assert from 'node:assert/strict';
import { postDiceMessage } from '../src/dice-message.js';

test('blind attacks never expose exchange quality through flags; public cards retain damage data', async t => {
 const oldFoundry=globalThis.foundry,oldConfig=globalThis.CONFIG,oldConst=globalThis.CONST,oldGame=globalThis.game;
 t.after(()=>{globalThis.foundry=oldFoundry;globalThis.CONFIG=oldConfig;globalThis.CONST=oldConst;globalThis.game=oldGame;});
 globalThis.CONST={CHAT_MESSAGE_STYLES:{OTHER:0}};globalThis.CONFIG={sounds:{dice:'dice.ogg'}};
 globalThis.game={settings:{get:()=>false}};
 globalThis.foundry={documents:{ChatMessage:{getSpeaker:()=>({alias:'Test'}),applyMode:(data,mode)=>({...data,blind:mode==='blind',whisper:mode==='blind'?['gm']:[]}),create:async data=>data}}};
 const exchange={type:'attack',mode:'AT',attacker:'Actor.a',damage:'1W6',quality:5,success:true};
 const hidden=await postDiceMessage('secret',[],{mode:'blind',hiddenSubject:'AT',exchange});
 assert.equal(hidden.blind,true);assert.equal(hidden.flags.ucurifunke.exchange,undefined);
 assert.equal(hidden.flags.ucurifunke.hiddenCheck.subject,'AT');
 const visible=await postDiceMessage('visible',[],{mode:'public',exchange});
 assert.deepEqual(visible.flags.ucurifunke.exchange,exchange);
 assert.equal(visible.sound,null);
 globalThis.game.user={getFlag:()=>true};
 assert.equal((await postDiceMessage('sound',[],{mode:'public'})).sound,'dice.ogg');
 globalThis.game.settings.get=()=>true;
 globalThis.game.user.getFlag=()=>false;
 assert.equal((await postDiceMessage('silent',[],{mode:'public'})).sound,null);
});
