import test from "node:test";
import assert from "node:assert/strict";
globalThis.Hooks = { on() {}, once() {} };
const { physicalProbe, readPhysical, sizeDifference } = await import("../src/action-probes.js");
const { evaluateCheck } = await import("../src/checks.js");
const actor = size => ({system:{attributes:["IN","GE","KO","KK"].map(key=>({key,name:key,value:14,kind:"primary"})),
  skills:[{name:"Athletik – Kraftakt",value:8},{name:"Körperbeherrschung – Balanceakte",value:6}],
  companionDetails:[{name:"Größenklasse",value:size}]}});

test("ramming uses actual strength or balance attributes and the smaller combatant's size penalty",()=>{
  const a=actor("Klein"),b=actor("Groß");
  assert.equal(sizeDifference(a,b),-2);
  const base=physicalProbe(a);
  assert.equal(base.value,8);assert.deepEqual(base.attributes.map(a=>a.key),["GE","KO","KK"]);
  const check=readPhysical(a,base,{physicalValue:8,sizeDifference:-2,physical0:"GE",physical1:"KO",physical2:"KK"});
  assert.equal(check.value,0);assert.equal(evaluateCheck(check,[14,14,14]).quality,0);
  assert.deepEqual(physicalProbe(a,true).attributes.map(a=>a.key),["IN","GE","KK"]);
  assert.throws(()=>readPhysical(a,base,{physicalValue:8,sizeDifference:0,physical0:"BAD"}),/Attribute/);
});

test("retreat and intervention comparisons require strictly greater quality, including at a tie",()=>{
  const check={kind:"combat",mode:"PA",value:12,reactive:false,opposedQuality:2};
  assert.equal(evaluateCheck(check,[10]).success,false);
  assert.equal(evaluateCheck(check,[9]).success,true);
  assert.equal(evaluateCheck({...check,value:6,opposedQuality:0},[6]).success,false);
  assert.equal(evaluateCheck({...check,value:6,opposedQuality:0},[5]).success,true);
});
