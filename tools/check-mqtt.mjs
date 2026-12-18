import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
function load(file,mocks={}){const module={exports:{}};new Function('module','exports','require',ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(module,module.exports,id=>{assert(id in mocks,id);return mocks[id];});return module.exports;}
const {validateEndpoint}=load('src/services/endpoint-contract.ts');
const {parseMqttConnections,validateMqttReferences}=load('src/services/mqtt-connections.ts',{'./draft-store':{createDraftStore:()=>({})},'./resource-bindings':{isRecord:v=>v!==null&&typeof v==='object'&&!Array.isArray(v)}});
const broker={name:'Workshop',host:'192.0.2.1',port:1883,tls:false};
assert.deepEqual(parseMqttConnections({local:broker}),{local:broker});
for(const value of [{...broker,port:0},{...broker,host:'mqtt://host'},{...broker,tls:true},{...broker,password:1},{...broker,password:'requires-user'},{...broker,tls:1}])assert.throws(()=>parseMqttConnections({local:value}));
assert(parseMqttConnections({local:{...broker,tls:true,ca_certificate:'-----BEGIN CERTIFICATE-----'}}));
const incoming={contract_version:2,direction:'in',protocol:'mqtt-json',mqtt:{connection_id:'local',topic:'workshop/readings'},returns:{temperature:'float',valid:'bool'}};
validateEndpoint(incoming);validateMqttReferences({mqtt_connections:{local:broker},user_resources:{incoming}});
for(const mutation of [{mqtt:{connection_id:'local',topic:'workshop/#'}},{path:'/route'},{secret_key:'unnecessary'},{response_function:'compute'},{mqtt:{connection_id:'local',topic:'topic',retain:true}}])assert.throws(()=>validateEndpoint({...incoming,...mutation}));
const outgoing={contract_version:2,direction:'out',protocol:'mqtt-json',mqtt:{connection_id:'local',topic:'workshop/led',retain:false},arguments:{value:'float'},command_field:'value',request:{additional_json:{},sensor_mappings:[]}};
validateEndpoint(outgoing);
assert.throws(()=>validateEndpoint({...outgoing,returns:{value:'float'}}));
assert.throws(()=>validateMqttReferences({user_resources:{incoming}}));
assert.throws(()=>validateMqttReferences({mqtt_connections:{local:broker},user_resources:{a:incoming,b:incoming}}));
console.log('MQTT app contracts passed: exact topics, incoming/outgoing semantics, typed fields, missing/duplicate broker references, TLS and credential validation.');
