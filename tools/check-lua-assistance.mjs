import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const module={exports:{}};
const js=ts.transpileModule(readFileSync('src/services/lua-assistance.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
new Function('require','module','exports',js)(name=>{assert.equal(name,'./resource-bindings');return{isRecord:v=>v!==null&&typeof v==='object'&&!Array.isArray(v)};},module,module.exports);
const {scriptSuggestions,completionAt,luaTokens,scriptHints,luaPath,hasScriptPermission}=module.exports;
const empty={dependencies:[],sensor_dependencies:[],resource_dependencies:[],actuator_dependencies:[],returns:{value:'float'}};
const catalogue={mode:'function',currentId:'my_function',functions:{my_function:{returns:{value:'float'}},upstream:{returns:{value:'float',ready:'bool'}}},endpoints:{incoming:{direction:'in',returns:{value:'float',ready:'bool'},secret_key:'NEVER EXPOSE'},outgoing:{direction:'out',arguments:{value:'float'},returns:{},request:{headers:{Authorization:'NEVER EXPOSE'}}}},sensors:[{id:'temperature',label:'Room temperature'},{id:'end',label:'Keyword sensor'}],actuators:['heater'],capabilities:[{id:'heater_cap',kind:'actuator',name:'Heater',channels:[{id:'output',label:'Output',valueType:'binary'}]}],limits:{builtins:[{collection:'util',name:'map',signature:'map(x, inputMin, inputMax, outputMin, outputMax)',description:'Map a range'},{collection:'math',name:'pi',signature:'pi',description:'Constant'},{collection:'util',name:'extension',signature:'extension(x)',description:'Custom developer method'}],local_resources:[{id:'local:temperature',returns:{value:'float'}}]},returns:{value:'float'},outActions:['outgoing']};
const snapshot=JSON.stringify(catalogue),entries=scriptSuggestions(catalogue);
assert.equal(JSON.stringify(catalogue),snapshot);assert.ok(!JSON.stringify(entries).includes('NEVER EXPOSE'));
assert.ok(!entries.some(e=>e.path[0]==='ctrl'||e.path[0]==='os'||e.path[0]==='functions'&&e.path[1]==='my_function'));
assert.ok(entries.some(e=>e.insert==='util.extension()'));assert.ok(entries.some(e=>e.insert==='math.pi'));
assert.equal(luaPath(['sensors','end','value']),'sensors["end"].value');
for(const [text,expected]of [['sen','sensors.'],['sensors.','sensors.temperature.'],['sensors.temperature.','sensors.temperature.value'],['sensors["end"].','sensors["end"].value'],['status.endpoints.incoming.','status.endpoints.incoming.valid'],['resources["local:temperature"].','resources["local:temperature"].value'],['util.ma','util.map()']]){
 const c=completionAt(text,text.length,entries);assert.ok(c?.items.some(e=>e.insert===expected),text);assert.equal(c.from,0);
}
const expression='local x = sensors.temperature.va';assert.equal(completionAt(expression,expression.length,entries).from,10);
for(const s of ['-- sensors.','"sensors.','--[=[\nsensors.','[==[ sensors.'])assert.equal(completionAt(s,s.length,entries),null,s);
assert.ok(completionAt('-- comment\nsensors.',20,entries));
assert.ok(luaTokens('--[==[x]==]\n"a\\\"b"').every(t=>t.closed));
assert.ok(scriptHints('local x = sensors.temperature.value\nreturn {value=x}',entries,empty).some(h=>h.message.includes('sensor dependencies')));
assert.equal(scriptHints('-- sensors.temperature.value\nreturn {value=0}',entries,empty).length,0);
assert.equal(scriptHints('return {value="sensors.temperature.value"}',entries,empty).length,0);
assert.ok(scriptHints('return {other=0}',entries,empty).some(h=>h.message.includes('Missing: value')&&h.message.includes('Extra: other')));
assert.equal(scriptHints('return { ["value"] = 0 }',entries,empty).length,0);
assert.ok(scriptHints('return {value=(1}',entries,empty).some(h=>h.message.includes('Unmatched')));
assert.ok(scriptHints('--[[ hello',entries,empty).some(h=>h.message.includes('Unclosed')));
assert.ok(scriptHints('return {value=os.time()}',entries,empty).some(h=>h.message.includes('unavailable')));
assert.ok(scriptHints('return {value="ééé"}',entries,empty,10).some(h=>h.message.includes('UTF-8 bytes')));
assert.equal(hasScriptPermission({...empty,endpoint_actions:['incoming']},{kind:'resource_dependencies',id:'incoming'}),true);
const procedure=scriptSuggestions({...catalogue,mode:'procedure'});assert.ok(procedure.some(e=>e.insert==='ctrl.set("heater_cap", "output", 1.0)'));
assert.ok(procedure.some(e=>e.insert==='ctrl.invoke("outgoing", { ["value"] = 0 })'));
assert.ok(!scriptSuggestions({...catalogue,mode:'procedure',outActions:[]}).some(e=>e.path.join('.')==='ctrl.invoke'));
const hints=scriptHints('ctrl.set("heater_cap", "output", 1.0)\nctrl.invoke("outgoing", {value=1})',procedure,empty);assert.equal(hints.length,2);assert.ok(hints[0].message.includes('heater_cap.output'));
assert.equal(scriptHints('ctrl.set("heater_cap", "output", 1.0)',procedure,{...empty,channels:[{capability_id:'heater_cap',channel_id:'output'}]}).length,0);
for(const source of ['local x = 12.5e-2 + 0x1.fp+3 -- note\nreturn {value=true}', '--[=[ multi\nline ]=]\nlocal s = "<script>not HTML</script>"', 'return {value=1..2}\n', '\t  ', '', 'local x = [==[abc]==]']){
 const parts=module.exports.luaHighlights(source);assert.equal(parts.map(p=>p.text).join(''),source);
}
const painted=module.exports.luaHighlights('local x = 0x2A + .5e2\n-- hi\nreturn { value = util.map(x,0,1,0,100), ready = true }');
for(const kind of ['keyword','number','comment','api','call','literal'])assert.ok(painted.some(p=>p.kind===kind),kind);
assert.equal(module.exports.luaHighlights('"local true ctrl.set 10"')[0].kind,'string');
console.log('Lua assistance passed: controller-specific completion, keyword/bracket paths, supported API discovery, permissions, isolated function/procedure actions, comments/strings, UTF-8 budgets, static return checks and secret omission. No script execution or controller requests.');
