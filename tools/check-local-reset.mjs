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

const reset=load(path.join(root,'src/services/reset-local-configuration.ts')).resetLocalConfigurationFromSnapshot;
const Control=load(path.join(root,'src/services/control-configuration-store.ts')).ControlConfigurationStore;
const Drafts=[['resource-draft-store','ResourceDraftStore'],['function-configuration','FunctionDraftStore'],['procedure-configuration','ProcedureDraftStore'],['event-configuration','EventDraftStore'],['ble-connections','BleConnectionDraftStore'],['user-component-configuration','UserComponentDraftStore']].map(([file,name])=>load(path.join(root,'src/services/'+file+'.ts'))[name]);
const Source=load(path.join(root,'src/services/sensor-source-configuration-store.ts')).SensorSourceConfigurationStore;
const Remote=load(path.join(root,'src/services/remote-actuator-configuration-store.ts')).RemoteActuatorConfigurationStore;
const snapshot={deviceId:'A',capabilities:{device_id:'A'},configuration:{configuration_exists:false,configuration:null,configuration_timestamp:0}};
Control.activateController('A');Control.load().presentation.capabilityLabels.old='Discard this';Control.save();
Control.activateController('B');Control.load().presentation.capabilityLabels.keep='Unsaved on B';
for(const store of Drafts)memory.set(store.storageKey('A'),'malformed/excluded-driver draft');
memory.set(Source.storageKey('A'),'bad source');memory.set(Remote.storageKey('A'),'bad destination');memory.set('unrelated','keep');
reset(snapshot);
for(const store of Drafts)assert.equal(memory.has(store.storageKey('A')),false);
assert.deepEqual(JSON.parse(memory.get(Source.storageKey('A'))),{});assert.deepEqual(JSON.parse(memory.get(Remote.storageKey('A'))),{});
assert.equal(Control.load().presentation.capabilityLabels.old,undefined);assert.equal(memory.get('unrelated'),'keep');
Control.activateController('B');assert.equal(Control.load().presentation.capabilityLabels.keep,'Unsaved on B');
memory.set(Source.storageKey('A'),'old source');memory.set(Drafts[0].storageKey('A'),'old endpoint');
const saved=()=>JSON.stringify([...memory.entries()].sort(([a],[b])=>a.localeCompare(b))),before=saved();
failKey=Source.storageKey('A');failed=false;assert.throws(()=>reset(snapshot),/Injected storage failure/);failKey='';
assert.equal(saved(),before);assert.equal(Control.load().presentation.capabilityLabels.keep,'Unsaved on B');
assert.throws(()=>reset({...snapshot,deviceId:'other'}),/identity/);assert.equal(saved(),before);
assert.throws(()=>reset({...snapshot,configuration:{configuration_exists:true,configuration:{app_configuration:'invalid'}}}),/invalid application/);assert.equal(saved(),before);
assert.equal(requests,0);
console.log('Local reset passed: confirmed blank-controller reset, every draft family including BLE/components/scripts, malformed old drafts, other-controller unsaved work, write-failure rollback and no controller actions.');
