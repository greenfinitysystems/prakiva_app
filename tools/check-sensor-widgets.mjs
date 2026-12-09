import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),cache=new Map(),memory=new Map();
globalThis.localStorage={getItem:key=>memory.get(key)??null,setItem:(key,value)=>memory.set(key,value),removeItem:key=>memory.delete(key)};
function load(file){
    if(cache.has(file))return cache.get(file).exports;
    const module={exports:{}};cache.set(file,module);
    const code=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    new Function('require','module','exports',code)(name=>load(path.resolve(path.dirname(file),name+'.ts')),module,module.exports);return module.exports;
}
const {sensorReadout}=load(path.join(root,'src/components/sensor-widgets/sensor-readout.ts'));
const base={title:'Volume',value:25,status:'valid',min:-50,max:50,precision:2};
assert.equal(sensorReadout(base).percent,75);assert.equal(sensorReadout(base).text,'25.00');
for(const [value,percent] of [[-100,0],[-50,0],[0,50],[50,100],[100,100]])assert.equal(sensorReadout({...base,value}).percent,percent);
for(const status of ['invalid','unavailable','error','loading']){const result=sensorReadout({...base,status});assert.equal(result.text,'—');assert.equal(result.percent,undefined);}
assert.equal(sensorReadout({...base,status:'stale'}).percent,75);
for(const range of [{min:0,max:0},{min:5,max:2},{min:undefined},{max:Infinity}])assert.equal(sensorReadout({...base,...range}).percent,undefined);
for(const value of [undefined,NaN,Infinity])assert.equal(sensorReadout({...base,value}).text,'—');
assert.equal(sensorReadout({...base,value:0,min:-Number.MAX_VALUE,max:Number.MAX_VALUE}).percent,50);
assert.equal(sensorReadout({...base,value:Number.MIN_VALUE,min:0,max:Number.MIN_VALUE}).percent,100);
assert.equal(sensorReadout({...base,precision:99}).text,'25.000000');
const {ControlConfigurationStore:store,isControlConfigurationDocument:valid,setControllerCapabilities}=load(path.join(root,'src/services/control-configuration-store.ts'));
setControllerCapabilities([{id:'volume',name:'Volume',kind:'sensor',channels:[{id:'value',label:'Volume',valueType:'analog',supportedPolicies:[]}]}]);
store.setSensorWidget('volume','value','percentage');store.setSensorPrecision('volume','value',3);
const document=store.save();assert(valid(document));assert.equal(document.controls.volume.sensorPrecision.value,3);
store.replaceWithControllerDocument(document);assert.equal(store.getControl('volume').sensorWidgets.value,'percentage');assert.equal(store.getControl('volume').sensorPrecision.value,3);
const legacy=structuredClone(document);legacy.controls.volume.sensorWidgets.value='text';delete legacy.controls.volume.sensorPrecision;assert(valid(legacy));store.replaceWithControllerDocument(legacy);assert.equal(store.getControl('volume').sensorWidgets.value,'text');
for(const precision of [-1,7,NaN,1.5]){assert.throws(()=>store.setSensorPrecision('volume','value',precision));const bad=structuredClone(document);bad.controls.volume.sensorPrecision.value=precision;assert(!valid(bad));}
console.log('Sensor widgets passed: normalized/clipped percentages, invalid/stale values, finite/extreme ranges, precision validation, legacy Text and configuration round-trip.');
