import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.Hooks={on(){},once(){}};
const {attackDamageParts,maneuverDamage}=await import('../src/combat-attack.js');
const {parryChecks}=await import('../src/combat-workflow.js');
const {attackComplete}=await import('../src/target-completion.js');
const {bindTargetClicks,releaseActionTargets}=await import('../src/combat-targeting.js');
const {retainTargetSelection}=await import('../src/gui-preferences.js');
const actor={system:{attributes:[{key:'KK',value:18}],skills:[],derived:[]},items:[]};
const weapon={id:'w',name:'Schwert',type:'weapon',system:{damage:'1W6+2',tpKk:'12/3',damageIncludesAttributeBonus:false}};
test('damage separates the immutable weapon base, attribute bonus and announced maneuver bonus',()=>{
  assert.deepEqual(attackDamageParts(actor,weapon,{damageAdd:2}),{base:'1W6+2',attribute:2,modifier:2});
  assert.deepEqual(attackDamageParts(actor,{...weapon,system:{...weapon.system,damageIncludesAttributeBonus:true}},{damageAdd:-3}),{base:'1W6+2',attribute:0,modifier:-3});
});
test('special damage rules keep their original final totals without duplicate bonuses',()=>{
  for(const p of [{maximum:true,damageFactor:1,damageAdd:3},{minimum:true,damageFactor:2,damageAdd:2},{fixedDamage:0},{knauf:true,actorKK:18,damageAdd:2}]){
    const parts=attackDamageParts(actor,weapon,p);assert.equal(parts.base,maneuverDamage('1W6+2+2',p));assert.equal(parts.attribute+parts.modifier,0);
  }
});
test('parry choices follow weapon sets, excluding techniques, synthetic unarmed and absent weapons',()=>{
  const item=(id,carried,equipped)=>({...weapon,id,system:{...weapon.system,carried,equipped,parry:12,preparedCheck:true}});
  const a={...actor,system:{...actor.system,skills:[{name:'Handgemenge',group:'Nahkampf',value:12}]},items:[item('yes',true,false),item('away',false,true)]};
  assert.deepEqual(parryChecks(a).map(c=>c.weaponId),['yes']);
});
test('retaining targets is opt-in and scoped to each user',()=>{
  assert.equal(retainTargetSelection({getFlag:()=>undefined}),false);assert.equal(retainTargetSelection({getFlag:()=>true}),true);
  let cleared=0;globalThis.game={user:{getFlag:()=>false}};releaseActionTargets([{setTarget(v){assert.equal(v,false);cleared++;}}]);assert.equal(cleared,1);
  game.user.getFlag=()=>true;releaseActionTargets([{setTarget(){throw Error('must retain');}}]);
});
test('left click target mode never controls the target and restores normal clicks',()=>{
  class Token{_onClickLeft(){throw Error('normal click');}}
  const original=Token.prototype._onClickLeft,user={id:'p',isGM:false};globalThis.game={user};let call;
  const token=new Token();Object.assign(token,{actor:{uuid:'other'},document:{hidden:false},targeted:new Set(),setTarget:(...args)=>{call=args;}});
  let multi=false;const restore=bindTargetClicks({uuid:'self'},()=>multi,Token);token._onClickLeft({});assert.deepEqual(call,[true,{releaseOthers:true}]);multi=true;token.targeted.add(user);token._onClickLeft({});assert.deepEqual(call,[false,{releaseOthers:false}]);restore();assert.equal(Token.prototype._onClickLeft,original);
});
test('cached Foundry click callbacks allow targeting non-owned tokens only during the picker',()=>{
  class Token{_onClickLeft(){}}
  const normal=()=>{},permission=()=>false,token=new Token();let marked=false;
  Object.assign(token,{actor:{uuid:'enemy'},document:{hidden:false},layer:{active:true},visible:true,targeted:new Set(),setTarget(value){marked=value;},mouseInteractionManager:{callbacks:{clickLeft:normal},permissions:{clickLeft:permission}}});
  globalThis.canvas={tokens:{placeables:[token]}};globalThis.game={user:{id:'p',isGM:false}};
  const restore=bindTargetClicks({uuid:'self'},()=>false,Token);
  assert.equal(token.mouseInteractionManager.permissions.clickLeft(),true);token.mouseInteractionManager.callbacks.clickLeft({});assert.equal(marked,true);
  restore();assert.equal(token.mouseInteractionManager.callbacks.clickLeft,normal);assert.equal(token.mouseInteractionManager.permissions.clickLeft,permission);delete globalThis.canvas;
});
const message=(id,e,flags={})=>({id,getFlag:(_s,key)=>key==='exchange'?e:flags[key]});
const root=()=>message('a',{type:'attack',success:true});
const state=(extra={})=>({attack:{profile:{}},canDefend:true,defense:{success:false},damageRule:{scale:1},...extra});
test('targets remain until accepted damage; closing or pausing is not completion',()=>{
  const a=root();for(const status of ['pending','paused'])assert.equal(attackComplete(a,[a,message('d',{type:'damage',attack:'a'},{damageApplication:{status}})],()=>state()),false);
  assert.equal(attackComplete(a,[a,message('d',{type:'damage',attack:'a'},{damageApplication:{status:'applied'}})],()=>state()),true);
});
test('miss, parry win and ongoing hidden comparison have distinct completion states',()=>{
  assert.equal(attackComplete(message('a',{type:'attack',success:false}),[]),true);
  assert.equal(attackComplete(root(),[],()=>state({defense:null})),false);
  assert.equal(attackComplete(root(),[],()=>state({defense:{success:true},damageRule:{scale:0}})),true);
  assert.equal(attackComplete(root(),[],()=>state({defense:{hiddenComparisonPending:true},damageRule:{scale:0}})),false);
});
test('counterattack must finish too before releasing the original target',()=>{
  const a=root(),counter=message('c',{type:'attack',success:true,counterOf:'a'}),damage=message('d',{type:'damage',attack:'a'},{damageApplication:{status:'applied'}});
  const lookup=m=>m===a?state({defense:{success:true,profile:{counter:true}}}):state({canDefend:false});
  assert.equal(attackComplete(a,[a,damage],lookup),false);assert.equal(attackComplete(a,[a,counter,damage],lookup),false);
  assert.equal(attackComplete(a,[a,counter,damage,message('dc',{type:'damage',attack:'c'},{damageApplication:{status:'applied'}})],lookup),true);
});
test('hidden defense update waits for the separate authoritative hit decision',()=>{
  const attack={type:'attack',success:true,secretAttack:'secret'},defended=()=>state({defense:{success:false},damageRule:{scale:0}});
  assert.equal(attackComplete(message('a',attack),[],defended),false);
  assert.equal(attackComplete(message('a',attack,{hiddenResolution:{resolved:true,hit:false}}),[],defended),true);
});
