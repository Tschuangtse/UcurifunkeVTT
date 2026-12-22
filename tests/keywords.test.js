import test from "node:test";
import assert from "node:assert/strict";
import { sourceKeywords, extractLegacyKeywords, hasKeyword, reloadFromKeywords } from "../src/keywords.js";
import { convertCharacter } from "../src/import-data.js";
import { convertRetinue } from "../src/retinue.js";
import { weaponDamage } from "../src/weapon-damage.js";
import { KEYWORDS } from "../src/keyword-catalog.js";

const keyword = (Id, extra = {}) => ({ Id, Name: "Eigener Name", RuleText: "Gespeicherte Regel", Parameter: "II", IsPresent: true, ...extra });
const source = { Name: "Test", Version: 17, PrimaryAttributes: [
  { ShortName: "KK", LongName: "Körperkraft", BaseValue: 14 }, { ShortName: "GE", LongName: "Gewandtheit", BaseValue: 20 }
], RangedSkills: [{ Name: "Armbrüste", Value: 10 }] };

test("all sixty canonical names migrate to their stable IDs within the appropriate scope", () => {
  assert.equal(new Set(KEYWORDS.map(row => row.Id)).size, 60);
  for (const definition of KEYWORDS) assert.ok(extractLegacyKeywords(definition.Name + ".", definition.Scopes[0]).keywordProperties.some(row => row.id === definition.Id), definition.Name);
});

test("keyword IDs and imported snapshots are authoritative, including empty and disabled collections", () => {
  const row = { SpecialProperties: "Finesse. Individueller Zusatz.", KeywordProperties: [keyword("weapon.finesse", { IsPresent: false })] };
  const result = sourceKeywords(row, "weapon");
  assert.equal(result.properties, row.SpecialProperties);
  assert.equal(result.keywordProperties[0].ruleText, "Gespeicherte Regel");
  assert.equal(result.keywordProperties[0].parameter, "II");
  assert.equal(hasKeyword(result.keywordProperties, "weapon.finesse"), false);
  assert.deepEqual(sourceKeywords({ ...row, KeywordProperties: [] }, "weapon").keywordProperties, []);
  assert.equal(sourceKeywords({ KeywordProperties: [keyword("future.custom")] }, "weapon").keywordProperties[0].id, "future.custom");
});

test("legacy extraction recognizes only standalone labels and preserves prose and individual clauses", () => {
  const result = extractLegacyKeywords("Leichte Waffe. Finesse.\nEine individuelle Regel erwähnt Finesse.", "weapon");
  assert.equal(hasKeyword(result.keywordProperties, "weapon.finesse"), true);
  assert.equal(result.properties, "Eine individuelle Regel erwähnt Finesse.");
  const prose = "  Finesse wird hier nur erläutert.\r\n\tDiese Waffe hat keine Finesse.  \r\n";
  assert.deepEqual(extractLegacyKeywords(prose, "weapon"), { properties: prose, keywordProperties: [] });
  const creature = extractLegacyKeywords("Regeneration I.\nRegeneration II, Schwimmer (15).\nPassiver Flächeneffekt: Eigene Wirkung.", "demon");
  assert.equal(creature.keywordProperties.find(row => row.id === "creature.regeneration").parameter, "II");
  assert.equal(creature.keywordProperties.find(row => row.id === "creature.swimming").parameter, "15");
  assert.ok(creature.properties.includes("Eigene Wirkung."));
});

test("new ammunition keywords reduce reload times and disabled/empty/repeating states follow Pedipalpus", () => {
  const weapon = { Name: "Leichte Armbrust", LoadingSpeed: 64, StandardLoadingSpeed: 64, UsedSkill: "Armbrüste", KeywordProperties: [keyword("weapon.ammunition")] };
  const read = row => convertCharacter({ ...source, RangedWeapons: [row] }).items[0].system;
  assert.equal(read(weapon).reload, 48);
  assert.equal(read({ ...weapon, KeywordProperties: [] , SpecialProperties: "Munitionswaffe." }).reload, 64);
  assert.equal(read({ ...weapon, KeywordProperties: [keyword("weapon.ammunition", { IsPresent: false })] }).reload, 64);
  assert.equal(read({ ...weapon, KeywordProperties: [...weapon.KeywordProperties, keyword("weapon.repeating")] }).reload, 64);
  assert.equal(reloadFromKeywords(4, 4, 20, [keyword("weapon.ammunition"), keyword("weapon.repeating")]), 8);
  assert.equal(read({ Name: "Alt", LoadingSpeed: 64, UsedSkill: "Armbrüste", SpecialProperties: "Munitionswaffe." }).reload, 48);
});

test("TP/KK and active finesse select the correct attribute; final companion/NPC damage is never increased twice", () => {
  const weapon = { Name: "Schwert", Damage: "1W6+2", TpKk: "12/2", KeywordProperties: [keyword("weapon.finesse")] };
  const converted = convertCharacter({ ...source, MeleeWeapons: [weapon] });
  const actor = { system: converted.system };
  const item = converted.items[0];
  assert.equal(weaponDamage(actor, item), "1W6+2+4");
  item.system.keywordProperties[0].isPresent = false;
  assert.equal(weaponDamage(actor, item), "1W6+2+1");
  item.system.damageIncludesAttributeBonus = true;
  assert.equal(weaponDamage(actor, item), "1W6+2");
  item.system.damageIncludesAttributeBonus = false; item.system.tpKk = "12/0";
  assert.equal(weaponDamage(actor, item), "1W6+2");
});

test("armor statistics are imported unchanged, properties are not reapplied, and containers retain keywords", () => {
  const armor = { Name: "Turnierrüstung", Protection: 7, MobilityPenalty: 9, BaseMobilityPenalty: 6, Weight: 20,
    SelectedProperties: ["Turnierrüstung"], KeywordProperties: [keyword("armor.turnierruestung")] };
  const result = convertCharacter({ ...source, Armors: [armor], InventoryContainers: [{ Name: "Tasche", Items: [{ Name: "Ding", SpecialProperties: "Eigener Zusatz", KeywordProperties: [keyword("future.custom")] }] }] });
  const item = result.items.find(row => row.name === armor.Name);
  assert.equal(item.system.protection, 7); assert.equal(item.system.mobilityPenalty, 6); assert.equal(item.system.weight, 20);
  assert.equal(result.items.find(row => row.name === "Ding").system.keywordProperties[0].id, "future.custom");
  assert.deepEqual(sourceKeywords({ ...armor, KeywordProperties: [] }, "armor").keywordProperties, []);
});

test("retinue and chimera components retain independent snapshots and prepared attacks keep final damage", () => {
  const result = convertRetinue({ Chimeras: [{ Name: "Chimäre", KeywordProperties: [keyword("creature.regeneration")],
    Components: [{ Name: "Teil", KeywordProperties: [keyword("creature.regeneration", { IsPresent: false })] }],
    Attacks: [{ Name: "Klaue", DamageDiceCount: 1, DamageDiceSides: 6, DamageBonus: 4, StrengthDamageBonus: 2, AttackValue: 12 }] }] })[0].data;
  assert.equal(result.system.keywordProperties[0].isPresent, true);
  assert.equal(result.system.keywordComponents[0].keywordProperties[0].isPresent, false);
  assert.equal(weaponDamage({ system: {} }, result.items[0]), "1W6+4");
});

test('assigned retinue weapons inherit complete keyword snapshots while keeping their prepared damage',()=>{
 const raw={Persons:[{Name:'Begleiter',InventoryId:'person',Attacks:[{Name:'Schwert',WeaponSourceName:'Schwert',DamageDiceCount:1,DamageDiceSides:6,DamageBonus:5,TpKk:'12/2'}]}],MeleeWeapons:[{Name:'Schwert',CarrierAnimalId:'person',KeywordProperties:[keyword('weapon.finesse',{IsPresent:false})]}]};
 const result=convertRetinue(raw)[0].data.items[0];
 assert.equal(result.system.keywordProperties[0].isPresent,false);
 assert.equal(result.system.keywordProperties[0].ruleText,'Gespeicherte Regel');
 assert.equal(weaponDamage({system:{attributes:[{key:'KK',value:25}]}},result),'1W6+5');
});
