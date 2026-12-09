import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const fixture=JSON.parse(readFileSync(new URL('../../prakiva_firmware/tools/tests/system-diagnostics.json',import.meta.url),'utf8'));
const source=readFileSync(new URL('../src/services/controller-system-diagnostics.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
const module={exports:{}},requests=[];
const require=name=>name==='./controller-api'?{ControllerApiError:class extends Error{},controllerRequest:async(...args)=>{requests.push(args);return {data:fixture};}}:name==='./resource-bindings'?{isRecord:value=>value!==null&&typeof value==='object'&&!Array.isArray(value)}:(()=>{throw Error(`Unexpected import ${name}`);})();
new Function('require','module','exports',compiled.outputText)(require,module,module.exports);
const {parseSystemDiagnostics,getControllerSystemDiagnostics}=module.exports;
assert.deepEqual(parseSystemDiagnostics(fixture),fixture);
assert.equal(parseSystemDiagnostics(fixture).main_loop.max_us,5709950);
assert.equal(parseSystemDiagnostics(fixture).main_loop.max_iteration.sample,1);
assert.equal(parseSystemDiagnostics(fixture).main_loop.max_iteration.network.password_hash_us,5600000);
assert.equal(parseSystemDiagnostics(fixture).main_loop.max_iteration.network.operation,'authenticate_owner');
assert.equal(parseSystemDiagnostics(fixture).storage.nvs.available_entries,376);
assert.notEqual(fixture.storage.nvs.free_entries,fixture.storage.nvs.available_entries,'NVS reserve is not available capacity');
const original=structuredClone(fixture);delete original.storage;delete original.authentication_worker;for(const key of ['slow_threshold_us','slow_samples','max_iteration','last_slow_iteration'])delete original.main_loop[key];assert.deepEqual(parseSystemDiagnostics(original),original);
for(const change of [
 d=>{d.authentication_worker.iterations=-1;},d=>{d.authentication_worker.state="UNKNOWN";},d=>{d.authentication_worker.stack_min_free_bytes="2400";},
 d=>{d.storage.filesystem.free_bytes=-1;},d=>{d.storage.filesystem.total_bytes=0;},d=>{d.storage.filesystem.free_bytes++;},
 d=>{d.storage.nvs.available_entries=null;},d=>{d.storage.nvs.available_entries=1000;},d=>{d.storage.filesystem.available=false;},d=>{d.storage.firmware_slots[0].remaining_bytes++;},d=>{d.storage.firmware_slots[0].running='true';},d=>{d.storage.firmware_slots[0].image_state='ota_busy';},
 d=>{d.main_loop.max_iteration.sample=0;},d=>{d.main_loop.max_iteration.stages_us.wifi_api=NaN;},d=>{d.main_loop.slow_samples=-1;},d=>{d.main_loop.max_iteration.network.api_processing_us=-1;},d=>{d.main_loop.max_iteration.network.handler_entered='true';}
]){const bad=structuredClone(fixture);change(bad);assert.throws(()=>parseSystemDiagnostics(bad));}
const unavailable=structuredClone(fixture);unavailable.storage.filesystem.available=false;for(const key of ['total_bytes','used_bytes','free_bytes'])unavailable.storage.filesystem[key]=null;unavailable.storage.nvs.available=false;for(const key of ['used_entries','free_entries','available_entries','total_entries','namespace_count'])unavailable.storage.nvs[key]=null;unavailable.storage.firmware_slots[1].image_state='ota_busy';assert.deepEqual(parseSystemDiagnostics(unavailable),unavailable);
await getControllerSystemDiagnostics('192.0.2.1',8080,'token');assert.deepEqual(requests,[['192.0.2.1',8080,'get_system_diagnostics',{session_token:'token'}]]);
console.log('System diagnostics app contract passed: bytes vs NVS entries, unavailable/OTA metadata, strict counters, first-loop attribution, microsecond units and authenticated on-demand requests.');

const unavailableAuth=structuredClone(fixture);unavailableAuth.authentication_worker={created:true,sample_available:false};assert.deepEqual(parseSystemDiagnostics(unavailableAuth),unavailableAuth);
