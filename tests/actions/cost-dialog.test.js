import { test } from "node:test";
import assert from "node:assert/strict";
import { requestCost } from "../../src/actions/cost-dialog.js";
import { ACTIONS } from "../../src/actions/actions.js";

// Minimal DOM double: retain attributes so the Foundry V14 content contract is enforced.
class Element {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.attributes = new Map(); this.children = []; this.dataset={}; }
  set className(value) { this.attributes.set("class", value); }
  setAttribute(name, value) { this.attributes.set(name, value); }
  append(...children) { this.children.push(...children); }
}

test("every variable action supplies an attribute-free outer div to DialogV2", async t => {
  const previousDocument = globalThis.document;
  const previousFoundry = globalThis.foundry;
  t.after(() => { globalThis.document = previousDocument; globalThis.foundry = previousFoundry; });
  globalThis.document = { createElement: tag => new Element(tag) };
  const inputs = [];
  globalThis.foundry = { applications: { api: { DialogV2: { prompt: async config => {
    assert.equal(config.content.tagName, "DIV");
    assert.equal(config.content.attributes.size, 0, "config.content element must have no attributes");
    const flatten = node => [node, ...node.children.flatMap(flatten)];
    const input = flatten(config.content).find(node => node.tagName === "INPUT");
    assert.ok(input);
    assert.equal(input.type, "number");
    const reload=config.window.title.startsWith('Nachladen');
    assert.equal(input.min, reload?"8":"0");
    assert.equal(input.max, reload?"1000000":"32");
    assert.equal(input.step, "1");
    assert.equal(input.value, "8");
    inputs.push(input);
    for (const cost of reload?["8","32","64"]:["0", "8", "32"]) {
      input.value = cost;
      input.reportValidity = () => true;
      const button = { form: { elements: { namedItem: () => input } } };
      assert.deepEqual(config.ok.callback(null, button), { ticks: Number(cost), importedTicks: 8 });
    }
    return 8;
  } } } } };
  for (const action of ACTIONS.values()) {
    if (action.ticks !== null||action.id==='magic') continue;
    const actor={items:[{id:'bow',name:'Bogen',type:'weapon',system:{group:'Fernkampf',carried:true,reload:32}}]};
    assert.equal(await requestCost(action, { combatant: { name: "Alrike",...(action.id==='reload'?{actor}:{}) }, token: {} }), 8);
  }
  assert.equal(inputs.length, 7);
});

test("the defensive maneuver checkbox defaults off and only replaces four ticks",async t=>{
  const previous={document:globalThis.document,foundry:globalThis.foundry};t.after(()=>Object.assign(globalThis,previous));
  globalThis.document={createElement:tag=>new Element(tag)};
  const items=[{id:"sword",name:"Schwert",type:"weapon",system:{group:"Nahkampf",carried:true,parry:12,parryTicks:4,speed:8}}];
  globalThis.foundry={applications:{api:{DialogV2:{prompt:async config=>{
    const listeners=new Map(),maneuver={checked:false,addEventListener:(event,fn)=>listeners.set('maneuver:'+event,fn)};
    const field={value:'',dataset:{},addEventListener:(event,fn)=>{const a=listeners.get(event)??[];a.push(fn);listeners.set(event,a);},reportValidity:()=>true};
    const select={value:'',focus(){},addEventListener(){}},reset={addEventListener(){}};
    config.render(null,{element:{querySelector:s=>s.startsWith('select')?select:s==='[name="defensiveManeuver"]'?maneuver:s==='[data-reset-ticks]'?reset:s==='[data-effect-tick-preview]'?null:field}});
    assert.equal(field.value,'4');assert.equal(maneuver.checked,false);
    maneuver.checked=true;listeners.get('maneuver:change')();assert.equal(field.value,'8');
    let result=config.ok.callback(null,{form:{elements:{namedItem:n=>n==='weapon'?select:n==='defensiveManeuver'?maneuver:field}}});assert.equal(result.autoManeuver,true);
    maneuver.checked=false;listeners.get('maneuver:change')();assert.equal(field.value,'4');
    field.value='6';for(const fn of listeners.get('input'))fn();maneuver.checked=true;listeners.get('maneuver:change')();assert.equal(field.value,'6');
    result=config.ok.callback(null,{form:{elements:{namedItem:n=>n==='weapon'?select:n==='defensiveManeuver'?maneuver:field}}});assert.equal(result.autoManeuver,false);assert.equal(result.maneuver,true);return result;
  }}}}};
  const result=await requestCost(ACTIONS.get('parry'),{combatant:{name:'Lene',actor:{items}},token:{}});assert.equal(result.ticks,6);
});

test("weapon changes and submission read the recreated DialogV2 form", async t => {
  const previousDocument = globalThis.document;
  const previousFoundry = globalThis.foundry;
  t.after(() => { globalThis.document = previousDocument; globalThis.foundry = previousFoundry; });
  globalThis.document = { createElement: tag => new Element(tag) };
  globalThis.foundry = { applications: { api: { DialogV2: { prompt: async config => {
    let change;
    const select = { value: "", addEventListener: (_event, callback) => { change = callback; }, focus() {} };
    const field = { value: "", dataset: {}, readOnly: false, reportValidity: () => true, addEventListener() {} };
    config.render(null, { element: { querySelector: selector => selector.startsWith("select") ? select : field } });
    assert.equal(select.value, "unarmed");
    assert.equal(field.value, "8");
    assert.equal(field.readOnly, false);
    select.value = "sword";
    change();
    assert.equal(field.value, "12");
    const button = { form: { elements: { namedItem: name => name === "weapon" ? select : field } } };
    field.value = "15";
    assert.deepEqual(config.ok.callback(null, button), { weaponId: "sword", ticks: 15, importedTicks: 12 });
    select.value = "";
    change();
    assert.equal(field.readOnly, false);
    field.value = "6";
    return config.ok.callback(null, button);
  } } } } };
  const items = [["unarmed", 8], ["sword", 12]].map(([id, speed]) => ({
    id, name: id, type: "weapon", system: { group: "Nahkampf", carried: true, speed }
  }));
  const selection = { combatant: { name: "Test", actor: { items } }, token: {} };
  assert.deepEqual(await requestCost(ACTIONS.get("melee"), selection), { ticks: 6, importedTicks: 8 });
});

test("last weapon preference is persisted per user, actor and action, with safe fallback after deletion", async t => {
  const previous = { document: globalThis.document, foundry: globalThis.foundry, game: globalThis.game };
  t.after(() => Object.assign(globalThis, previous));
  globalThis.document = { createElement: tag => new Element(tag) };
  const users = new Map(); let user = "one", choose = "sword", cancelled = false;
  const owner = { id: "actorA", items: ["unarmed", "sword"].map(id => ({ id, name: id, type: "weapon", system: { group: "Nahkampf", carried: true, speed: id === "sword" ? 6 : 8, parry: 12, parryTicks: 4 } })) };
  const saved = () => { if (!users.has(user)) users.set(user, {}); return users.get(user); };
  globalThis.game = { user: { getFlag: () => saved(), setFlag: async (_scope, path, value) => {
    const [, actorId, actionId] = path.split("."); (saved()[actorId] ??= {})[actionId] = value;
  } } };
  const seen = [];
  globalThis.foundry = { applications: { api: { DialogV2: { prompt: async config => {
    const select = { value: "", addEventListener() {}, focus() {} };
    const field = { value: "", dataset: {}, addEventListener() {}, reportValidity: () => true };
    const reset = { addEventListener() {} };
    config.render(null, { element: { querySelector: selector => selector.startsWith("select") ? select : selector === "[data-reset-ticks]" ? reset : ["[data-effect-tick-preview]", '[name="defensiveManeuver"]'].includes(selector) ? null : field } });
    seen.push(select.value);
    if (cancelled) return null;
    select.value = choose;
    return config.ok.callback(null, { form: { elements: { namedItem: name => name === "weapon" ? select : field } } });
  } } } } };
  const selection = { combatant: { actor: owner, name: "Test" }, token: {} };
  await requestCost(ACTIONS.get("melee"), selection);
  assert.equal(saved().actorA.melee, "sword");
  cancelled = true;
  await requestCost(ACTIONS.get("melee"), selection);
  await requestCost(ACTIONS.get("parry"), selection);
  owner.id = "actorB"; await requestCost(ACTIONS.get("melee"), selection);
  owner.id = "actorA"; user = "two"; await requestCost(ACTIONS.get("melee"), selection);
  user = "one"; owner.items = owner.items.slice(0, 1); await requestCost(ACTIONS.get("melee"), selection);
  assert.deepEqual(seen, ["unarmed", "sword", "unarmed", "unarmed", "unarmed", "unarmed"]);
  assert.equal(saved().actorA.melee, "sword", "cancellation does not replace the saved preference");
});
