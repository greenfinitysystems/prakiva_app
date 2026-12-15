// Real app services, deterministic timers/storage, no controller operations.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),cache=new Map();
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function load(file){
    if(cache.has(file))return cache.get(file).exports;
    if(file.endsWith('.json'))return JSON.parse(readFileSync(file,'utf8'));
    const module={exports:{}};cache.set(file,module);
    new Function('require','module','exports',compile(readFileSync(file,'utf8')))(name=>load(path.resolve(path.dirname(file),name+(path.extname(name)?'':'.ts'))),module,module.exports);
    return module.exports;
}
const service=name=>load(path.join(root,'src/services',name+'.ts'));
const storage=new Map();let failWrite=false;
globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>{if(failWrite)throw Error('Storage full');storage.set(key,String(value));},removeItem:key=>storage.delete(key)};
const store=service('draft-store').createDraftStore(id=>'test.'+id,value=>{
    if(!value||typeof value!=='object'||Array.isArray(value)||Object.values(value).some(v=>typeof v!=='number'))throw Error('Invalid draft');
    return {...value};
});
assert.equal(store.get('a'),null);store.set('a',{});assert.deepEqual(store.get('a'),{});assert.equal(store.get('b'),null);
store.set('a',{number:3});const detached=store.get('a');detached.number=9;assert.equal(store.get('a').number,3);
assert.throws(()=>store.set('a',{number:'bad'}));assert.equal(store.get('a').number,3);
failWrite=true;assert.throws(()=>store.set('a',{number:4}));failWrite=false;assert.equal(store.get('a').number,3);
store.clear('a');assert.equal(store.get('a'),null);storage.set('test.a','{bad');assert.throws(()=>store.get('a'));storage.clear();
const controls=service('control-configuration-store').ControlConfigurationStore;
assert.throws(()=>controls.load(),/Select a controller/);
storage.set('prakiva.configuration.local.v1','{obsolete global data');storage.set('prakiva.dashboard.channel-policies.v2','{obsolete policies');
controls.activateController('a');assert.deepEqual(controls.load().controls,{});assert(!('migration' in controls.load()));
controls.setCapabilityLabel('pump','Pump draft');assert(controls.hasUnsavedChanges());
controls.installProfileDefaults('pump','pump-output',[{name:'Starter'}]);assert(controls.hasUnsavedChanges(),'Starter defaults preserve unrelated edits');
controls.save();controls.saveProfiles('pump','pump-output',[]);controls.save();
controls.installProfileDefaults('pump','pump-output',[{name:'Must not reappear'}]);assert.deepEqual(controls.getProfiles('pump','pump-output'),[]);
controls.activateController('b');assert.deepEqual(controls.load().controls,{});controls.activateController('a');assert.equal(controls.getCapabilityLabels().pump,'Pump draft');
const listeners=new Set(),timers=new Map();let timerId=0;
globalThis.window={setInterval:callback=>{timers.set(++timerId,callback);return timerId;},clearInterval:id=>timers.delete(id)};
globalThis.document={visibilityState:'visible',addEventListener:(_type,callback)=>listeners.add(callback),removeEventListener:(_type,callback)=>listeners.delete(callback)};
const settle=async()=>{for(let i=0;i<5;i++)await Promise.resolve();};
const tick=()=>{for(const callback of [...timers.values()])callback();};
const visible=value=>{document.visibilityState=value;for(const callback of [...listeners])callback();};
const {startPolling}=service('polling');let calls=0,finish;
const stop=startPolling(()=>{++calls;return new Promise(resolve=>{finish=resolve;});},10);
assert.equal(calls,1);tick();tick();assert.equal(calls,1,'A slow response cannot overlap the next interval');
visible('hidden');finish();await settle();tick();assert.equal(calls,1);
visible('visible');assert.equal(calls,2,'Foreground resumes with a fresh sample');
const admittedTick=[...timers.values()][0];stop();finish();await settle();admittedTick();tick();assert.equal(calls,2);assert.equal(listeners.size,0);assert.equal(timers.size,0);
let failures=0;const stopErrors=startPolling(async()=>{throw Error('Offline');},10,{immediate:false,onError:()=>failures++});
assert.equal(failures,0);tick();await settle();assert.equal(failures,1);tick();await settle();assert.equal(failures,2);stopErrors();
visible('hidden');let hiddenCalls=0;const stopHidden=startPolling(()=>hiddenCalls++,10);tick();assert.equal(hiddenCalls,0);stopHidden();visible('visible');assert.equal(hiddenCalls,0);
const graphTools=service('dashboard-diagram');
// The previous layout algorithm is a reference for output parity, not production code.
const source=readFileSync(path.join(root,'src/services/dashboard-diagram.ts'),'utf8');
let legacy=source.slice(source.indexOf('export function arrangeDiagram('),source.indexOf('export interface DashboardPreferences'));
legacy=legacy.slice(0,legacy.indexOf('    const incomingGroups ='))+legacy.slice(legacy.indexOf('    const layers ='));
legacy=legacy.replace('const incoming = [...incomingGroups.get(group)!];','const incoming = edges.filter(edge => groupFor.get(edge.target) === group && groupFor.get(edge.source) !== group).map(edge => groupFor.get(edge.source)!);');
const reference={exports:{}};
new Function('module','exports',compile(`const NODE_WIDTH=${graphTools.NODE_WIDTH},NODE_HEIGHT=${graphTools.NODE_HEIGHT};\n`.replace('\\n','\n')+legacy))(reference,reference.exports);
let seed=17;const random=limit=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%limit;};
for(let example=0;example<60;example++){
    const nodes=Array.from({length:2+random(45)},(_,i)=>({id:'n'+i}));
    const edges=Array.from({length:random(150)},(_,i)=>({id:'e'+i,source:nodes[random(nodes.length)].id,target:nodes[random(nodes.length)].id}));
    const graph={nodes,edges},links=graphTools.indexDiagramLinks(graph);
    assert.deepEqual(graphTools.arrangeDiagram(graph),reference.exports.arrangeDiagram(graph));
    for(const node of nodes){
        assert.equal(links.counts.get(node.id)??0,edges.filter(e=>e.source===node.id||e.target===node.id).length);
        const expected=new Set([node.id]);
        for(const direction of ['source','target']){
            const pending=[node.id],seen=new Set(pending);
            while(pending.length){const id=pending.pop();for(const edge of edges)if(edge[direction]===id){const next=edge[direction==='source'?'target':'source'];expected.add(next);if(!seen.has(next)){seen.add(next);pending.push(next);}}}
        }
        assert.deepEqual([...graphTools.relatedDiagramNodes(node.id,links)].sort(),[...expected].sort());
    }
}
const nodes=Array.from({length:128},(_,i)=>({id:'n'+i})),edges=[];
for(let i=0;i<nodes.length;i++)for(let step=1;step<=8&&i+step<nodes.length;step++)edges.push({id:'e'+edges.length,source:nodes[i].id,target:nodes[i+step].id});
const graph={nodes,edges};const time=work=>{for(let i=0;i<5;i++)work(graph);const start=performance.now();for(let i=0;i<100;i++)work(graph);return (performance.now()-start)/100;};
const before=time(reference.exports.arrangeDiagram),after=time(graphTools.arrangeDiagram);
console.log('Rationalization passed: isolated/validated drafts, current-only storage, profile defaults/deletion, nonoverlapping visible polling, stopped jobs and graph equivalence across 60 cyclic/parallel/self-link cases.');
console.log(`Layout microbenchmark (Node, 128 nodes/${edges.length} links): previous ${before.toFixed(3)} ms, indexed ${after.toFixed(3)} ms per layout. Device timings may differ.`);
