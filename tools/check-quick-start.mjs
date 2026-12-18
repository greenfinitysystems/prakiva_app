// Real planners/stores, synthetic controllers. Never contacts or actuates hardware.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),cache=new Map(),memory=new Map();
let failKey='',failed=false,requests=0;
globalThis.localStorage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>{if(k===failKey&&!failed){failed=true;throw Error('Injected storage failure');}memory.set(k,String(v));},removeItem:k=>memory.delete(k)};
globalThis.window=new EventTarget();
function load(file){
 if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 const compiled=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function('require','module','exports',compiled)(name=>{
  if(name==='@capacitor/core')return{CapacitorHttp:{post:()=>{requests++;throw Error('No controller calls allowed');}}};
  if(name==='@capacitor/preferences')return{Preferences:{get:async()=>({value:null}),set:async()=>{},remove:async()=>{}}};
  if(!name.startsWith('.'))throw Error('Unexpected import '+name);
  return load(path.resolve(path.dirname(file),name+'.ts'));
 },module,module.exports);return module.exports;
}
const api=load(path.join(root,'src/services/quick-start.ts'));
const controls=load(path.join(root,'src/services/control-configuration-store.ts')).ControlConfigurationStore;
const {FunctionDraftStore}=load(path.join(root,'src/services/function-configuration.ts'));
const baseControl={format:'prakiva-control-configuration',schemaVersion:1,updatedAt:'2026-12-16T00:00:00Z',presentation:{capabilityLabels:{},channelColors:{}},controls:{switch_cap:{capabilityId:'switch_cap',channelPolicies:{output:'manual_binary'},inlineConfigurations:{output:{manualOn:false}},sensorWidgets:{},curves:[],profilesByControlId:{},workspace:null}}};
function snapshot(id){return {deviceId:id,capabilities:{device_id:id,product_contract_version:3,operations:{get_functions:true,get_resources:true,get_procedures:true,get_events:true},components:[{id:'probe',component_type:'sensor',driver:'ExampleSensor',source_editable:false},{id:'switch',component_type:'physical_actuator',driver:'BinaryActuatorDriver'}],capabilities:[{id:'probe_cap',name:'Room sensor',kind:'sensor',channels:[{id:'value',label:'Reading',valueType:'analog',unit:'C',min:0,max:100,supportedPolicies:[],binding:{component_id:'probe'}}]},{id:'switch_cap',name:'Bench output',kind:'actuator',channels:[{id:'output',label:'Output',valueType:'binary',command:'state',min:0,max:1,supportedPolicies:['manual_binary','event_control'],binding:{component_id:'switch'}}]}],function_capabilities:{engine:'lua',version:'5.5.1',max_instances:16,max_source_bytes:4096,max_return_fields:16,local_resources:[{id:'local:probe',kind:'local',returns:{value:'float'}}],sensor_ids:['probe'],actuator_ids:['switch']},resources:[{id:'pin',type:'gpio',gpio:16,user_assignable:true,capabilities:['digital_input','digital_output'],allow_multiple_writers:true}],hardware_capabilities:{max_pwm_outputs:8,drivers:[{id:'DigitalInputDriver',label:'Digital input',kind:'sensor',resources:{data:'digital_input'},settings:{}},{id:'BinaryActuatorDriver',label:'Binary output',kind:'actuator',value_type:'binary',resources:{output:'digital_output'},settings:{active_low:{type:'bool',default:false}}}]},user_component_capabilities:{max_sensors:8,max_actuators:8},user_resource_capabilities:{max_instances:8,supported_protocols:['http-get','http-post','ble-json']}},configuration:{configuration_exists:true,configuration_revision:1,active_configuration_revision:1,reboot_required:false,configuration:{app_configuration:structuredClone(baseControl),functions:{keep_me:{source:'return {value=1}',returns:{value:'float'},dependencies:[],sensor_dependencies:[],resource_dependencies:[],actuator_dependencies:[]}},user_resources:{remote:{contract_version:2,direction:'out',protocol:'http-post',endpoint_uri:'http://192.0.2.20:8080/output',arguments:{value:'float'},command_field:'value',returns:{},poll_interval_seconds:0,flood_control_seconds:0,stale_after_seconds:60}},ble_connections:{peer:{name:'Test peer',address:'aa:bb:cc:dd:ee:01',address_type:0}}}}};}
const model=api.loadQuickStart(snapshot('a'.repeat(32))),unchanged=structuredClone(model);
const draft=kind=>({...api.newQuickStart(kind),id:'new_item',name:'New item'});
const plans=[];
let d={...draft('display'),target:'probe_cap:value',widget:'linear'};
plans.push(api.planQuickStart(model,d));assert.equal(plans.at(-1).reboot,false);
d={...draft('calculate'),source:'sensor:probe',scale:2,offset:1};
plans.push(api.planQuickStart(model,d));let p=plans.at(-1);assert.deepEqual(p.model.functions.new_item_fn.sensor_dependencies,['probe']);assert.equal(p.model.sources.new_item.resource_id,'function:new_item_fn');assert.equal(p.model.controls.controls.new_item.sensorWidgets.value,'text');assert(p.reboot);
for(const source of ['','function:keep_me:value']){p=api.planQuickStart(model,{...d,source});assert.equal(p.model.functions.new_item_fn.sensor_dependencies.length,0);assert.equal(p.model.functions.new_item_fn.dependencies.length,source?1:0);}
d={...draft('input'),hardware:{driver:'DigitalInputDriver',resources:{data:'pin'},settings:{}}};plans.push(api.planQuickStart(model,d));assert.equal(plans.at(-1).model.components.user_sensors.new_item.hardware.driver,'DigitalInputDriver');
d={...draft('output'),hardware:{driver:'BinaryActuatorDriver',resources:{output:'pin'},settings:{active_low:false}}};plans.push(api.planQuickStart(model,d));assert.equal(plans.at(-1).model.controls.controls.new_item.inlineConfigurations.output.manualOn,false);
p=api.planQuickStart(model,{...draft('output'),destination:'remote'});assert.equal(p.model.destinations.new_item.resource_id,'remote');
d={...draft('threshold'),source:'sensor:probe',target:'switch_cap:output'};plans.push(api.planQuickStart(model,d));p=plans.at(-1);assert.equal(p.model.events.new_item_low.rearm,22.5);assert.equal(p.model.controls.controls.switch_cap.inlineConfigurations.output.flip_event,'new_item_low');assert.equal(p.replaces,'manual_binary');assert.equal(p.reboot,false);
p=api.planQuickStart(model,{...d,onWhen:'above'});assert.equal(p.model.controls.controls.switch_cap.inlineConfigurations.output.flip_event,'new_item_high');
d={...draft('pulse'),target:'switch_cap:output',repeats:2};plans.push(api.planQuickStart(model,d));p=plans.at(-1);assert.equal(p.model.procedures.new_item.max_run_ms,7500);assert.equal(p.model.procedures.new_item.channels[0].capability_id,'switch_cap');assert.deepEqual(p.model.controls,model.controls);
d={...draft('external'),path:'/reading',secret:'test-key',field:'temperature'};plans.push(api.planQuickStart(model,d));assert.equal(plans.at(-1).model.resources.new_item_source.returns.temperature,'float');
for(const transport of [{direction:'out',protocol:'http-get',url:'http://192.0.2.1/read'}, {direction:'out',protocol:'ble-json',connection:'peer',path:'/read',secret:'key'}])assert(api.planQuickStart(model,{...d,...transport}).reboot);
assert.deepEqual(model,unchanged,'Planning never mutates the base or stores');
assert.equal(memory.has(FunctionDraftStore.storageKey(model.snapshot.deviceId)),false,'Opening/cancelling creates no function draft');
for(const bad of [
 {...draft('calculate'),id:'__proto__'}, {...draft('calculate'),id:'probe'}, {...draft('calculate'),min:10,max:0},
 {...draft('calculate'),source:'sensor:missing'}, {...draft('threshold'),source:'sensor:probe',target:'switch_cap:output',lower:30,upper:20},
 {...draft('pulse'),target:'switch_cap:output',duration:NaN}, {...draft('external'),path:'/read',secret:''},
 {...draft('output'),hardware:{driver:'BinaryActuatorDriver',resources:{output:'unapproved'},settings:{}}},
])assert.throws(()=>api.planQuickStart(model,bad));
const full=structuredClone(model);full.snapshot.capabilities.user_component_capabilities.max_sensors=0;assert.throws(()=>api.planQuickStart(full,draft('calculate')),/no room/);
// One coordinated local save retains unrelated objects and never calls the controller.
p=plans[1];api.saveQuickStart(model,p);let committed=api.loadQuickStart(model.snapshot);assert(committed.functions.keep_me);assert(committed.functions.new_item_fn);assert(committed.resources.remote);assert.equal(committed.controls.controls.switch_cap.inlineConfigurations.output.manualOn,false);assert.equal(requests,0);
assert.throws(()=>api.saveQuickStart(model,p),/changed/,'A stale guide cannot overwrite later edits');
// Quota/write failure restores every pre-existing draft and in-memory control state.
const rollbackBase=api.loadQuickStart(snapshot('b'.repeat(32))),before=new Map(memory);
failKey=FunctionDraftStore.storageKey(rollbackBase.snapshot.deviceId);failed=false;
assert.throws(()=>api.saveQuickStart(rollbackBase,api.planQuickStart(rollbackBase,{...draft('calculate')})),/Injected/);
assert.deepEqual(memory,before);assert.deepEqual(controls.getSavedDocument(),rollbackBase.controls);failKey='';
// Interrupted-save recovery is scoped and repeatable.
const key=FunctionDraftStore.storageKey(rollbackBase.snapshot.deviceId);
memory.set(`prakiva.quick-start-commit.v1.${rollbackBase.snapshot.deviceId}`,JSON.stringify([{key,value:null}]));memory.set(key,'{}');api.loadQuickStart(rollbackBase.snapshot);assert.equal(memory.has(key),false);
const badKey=`prakiva.quick-start-commit.v1.${rollbackBase.snapshot.deviceId}`;memory.set(badKey,JSON.stringify([{key:'unrelated-controller-secret',value:null}]));assert.throws(()=>api.recoverQuickStart(rollbackBase.snapshot.deviceId),/unrelated/);memory.delete(badKey);
// Explicit empty drafts stay empty; another controller receives none of our additions.
FunctionDraftStore.set(rollbackBase.snapshot.deviceId,{});assert.deepEqual(api.loadQuickStart(rollbackBase.snapshot).functions,{});
assert(!api.loadQuickStart(snapshot('c'.repeat(32))).functions.new_item_fn);
assert.equal(requests,0);
console.log('Quick Start passed: seven workflows, typed/generated dependencies, hardware restrictions, threshold/pulse contracts, HTTP/BLE, draft preservation, stale-save rejection, rollback/recovery and controller isolation; no controller requests.');
