import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.Hooks={on(){},once(){}};
const {planKeywordMigration,migrateKeywords,supplementalItemPatch,supplementKeywordSource}=await import('../src/keyword-migration.js');
function put(object,path,value){const parts=path.split('.');const last=parts.pop();let at=object;for(const p of parts)at=at[p]??={};at[last]=structuredClone(value);}
function actor(id,options={}){
 const raw={_id:id,name:'Held',type:'character',img:'portrait.webp',ownership:{p:3},prototypeToken:{texture:{src:'token.webp'}},flags:{ucurifunke:{actionTickOverrides:{reload:{weapon:11}}}},system:{sourceName:'Held',keywordVersion:0,attributes:[],companionDetails:[],energies:[{key:'LE',max:35,value:21}]},items:[{_id:'weapon',name:'Waffe',type:'weapon',system:{sourceId:'stable',group:'Nahkampf',properties:'Finesse. Eigene Ergänzung.',damage:'1W6+2',reload:64,keywordVersion:0}}],...structuredClone(options)};
 const api={id,isOwner:true,type:raw.type,uuid:'Actor.'+id,name:raw.name,system:raw.system,writes:[],getFlag:(_s,key)=>raw.flags.ucurifunke?.[key],
 toObject:()=>structuredClone(raw),setFlag:async(_s,key,value)=>api.update({['flags.ucurifunke.'+key]:value}),update:async patch=>{api.writes.push(patch);for(const[k,v]of Object.entries(patch))put(raw,k,v);},
 updateEmbeddedDocuments:async(type,patches)=>{assert.equal(type,'Item');api.writes.push(patches);for(const patch of patches){const item=raw.items.find(i=>i._id===patch._id);for(const[k,v]of Object.entries(patch))if(k!=='_id')put(item,k,v);}}};return api;
}

test('legacy planning changes only keyword fields and retains original prose in a backup',()=>{
 const a=actor('a'),raw=a.toObject(),plan=planKeywordMigration(raw);
 assert.equal(plan.updates[0]['system.properties'],'Eigene Ergänzung.');assert.equal(plan.updates[0]['system.keywordProperties'][0].id,'weapon.finesse');
 assert.equal(plan.updates[0]['system.keywordNeedsSource'],true);
 assert.deepEqual(plan.beforeItems[0].system,raw.items[0].system);
 assert.ok(!plan.updates.some(p=>'system.damage'in p||'system.reload'in p||'system.protection'in p));
});

test('migration preserves state, IDs, images, ownership, overrides and independent token data; repeating it is a no-op',async t=>{
 const old=globalThis.game;t.after(()=>globalThis.game=old);const gm={id:'gm',isGM:true};globalThis.game={user:gm,users:{activeGM:gm}};
 const a=actor('a'),token=actor('token',{img:'individual.webp'}),before=a.toObject(),tokenBefore=token.toObject();
 const scene={tokens:[{actorLink:false,actor:token}]};
 const report=await migrateKeywords({actors:[a],scenes:[scene]});assert.equal(report.length,2);
 const after=a.toObject();for(const key of ['_id','img','ownership','prototypeToken'])assert.deepEqual(after[key],before[key]);
 assert.deepEqual(after.system.energies,before.system.energies);assert.deepEqual(after.flags.ucurifunke.actionTickOverrides,before.flags.ucurifunke.actionTickOverrides);
 assert.equal(after.items[0].system.damage,before.items[0].system.damage);assert.equal(after.items[0]._id,before.items[0]._id);
 assert.deepEqual(after.flags.ucurifunke.keywordMigrationBackup.items[0].system,before.items[0].system);
 assert.equal(token.toObject().img,tokenBefore.img);
 const writes=a.writes.length+token.writes.length;assert.deepEqual(await migrateKeywords({actors:[a],scenes:[scene]}),[]);assert.equal(a.writes.length+token.writes.length,writes);
});

test('supplementation preserves custom/final damage and reload values while completing stable source matches',async t=>{
 const old=globalThis.game;t.after(()=>globalThis.game=old);globalThis.game={user:{isGM:true},users:{}};
 const a=actor('a');const source={Name:'Held',Version:17,PrimaryAttributes:[{ShortName:'KK',LongName:'Körperkraft',BaseValue:14}],MeleeWeapons:[{Name:'Waffe',InventoryItemId:'stable',Damage:'1W6+2',TpKk:'12/2',KeywordProperties:[{Id:'weapon.finesse',Name:'Finesse',RuleText:'Snapshot',Parameter:'',IsPresent:false}]}]};
 const before=a.toObject();const result=await supplementKeywordSource(a,source,{actors:[],scenes:[]});assert.equal(result.changed,1);
 const after=a.toObject();assert.deepEqual(after.system,before.system);assert.equal(after.img,before.img);assert.equal(after.items[0].system.damageIncludesAttributeBonus,false);assert.equal(after.items[0].system.tpKk,'12/2');assert.equal(after.items[0].system.keywordProperties[0].isPresent,false);assert.ok(after.items[0].system.properties.includes('Eigene Ergänzung.'));
 assert.equal(after.items[0].system.damage,before.items[0].system.damage);assert.equal(after.items[0].system.reload,64);
 const patch=supplementalItemPatch({_id:'x',type:'weapon',system:{damage:'2W6+7',reload:19}}, {system:{keywordProperties:[],properties:'',damage:'1W6+2',damageIncludesAttributeBonus:false,tpKk:'12/2',loadingSpeed:64,reload:48}});
 assert.equal(patch['system.damageIncludesAttributeBonus'],true);assert.ok(!('system.damage'in patch));assert.ok(!('system.reload'in patch));
 await assert.rejects(supplementKeywordSource(a,{...source,Name:'Falsch'},{actors:[],scenes:[]}),/gehört nicht/);
});

test('an interrupted migration resumes from its backup without replacing original values',async t=>{
 const old=globalThis.game;t.after(()=>globalThis.game=old);const gm={id:'gm',isGM:true};globalThis.game={user:gm,users:{activeGM:gm}};
 const a=actor('retry'),original=a.toObject();const update=a.updateEmbeddedDocuments;let fail=true;
 a.updateEmbeddedDocuments=async(...args)=>{if(fail){fail=false;throw new Error('simulated disconnect');}return update(...args);};
 await assert.rejects(migrateKeywords({actors:[a],scenes:[]}),/disconnect/);
 const backup=structuredClone(a.getFlag('ucurifunke','keywordMigrationBackup'));
 assert.equal(a.toObject().items[0].system.keywordVersion,0);
 await migrateKeywords({actors:[a],scenes:[]});
 assert.deepEqual(a.getFlag('ucurifunke','keywordMigrationBackup'),backup);
 assert.equal(a.toObject().items[0].system.damage,original.items[0].system.damage);
 assert.equal(a.toObject().items[0].system.keywordVersion,1);
});

test('legacy Pedipalpus retinue is reported when structured creature properties require the owner file',()=>{
 const raw=actor('companion',{type:'retinue',system:{keywordVersion:0,companionKind:'Dämon',companionDetails:[{name:'Besondere Eigenschaften',value:'Regeneration II.'}]} ,items:[]}).toObject();
 const plan=planKeywordMigration(raw,{ownerType:'character'});
 assert.equal(plan.system['system.keywordNeedsSource'],true);
 assert.equal(plan.system['system.keywordProperties'][0].parameter,'II');
});
