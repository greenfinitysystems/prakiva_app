import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const module={exports:{}};
new Function('module','exports',ts.transpileModule(readFileSync(new URL('../src/services/authentication-flow.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(module,module.exports);
const {awaitOwnerAuthentication}=module.exports;
const ticket='a'.repeat(32),pending={authentication_pending:true,authentication_id:ticket,poll_after_ms:250},success={authenticated:true,session_token:'b'.repeat(64)};
let clock=0,polls=0;const delays=[];
const options={now:()=>clock,wait:async ms=>{clock+=ms;delays.push(ms);},error:(message,code)=>Object.assign(new Error(message),{code})};
assert.deepEqual(await awaitOwnerAuthentication(pending,async id=>{assert.equal(id,ticket);return ++polls===1?pending:success;},options),success);
assert.equal(polls,2);assert.deepEqual(delays,[250,250]);
assert.deepEqual(await awaitOwnerAuthentication(success,()=>{throw Error('Unexpected poll');},options),success);
for(const delay of [-1,9000,NaN]){
    delays.length=0;await awaitOwnerAuthentication({...pending,poll_after_ms:delay},async()=>success,options);
    assert.equal(delays[0],Number.isNaN(delay)?250:delay<0?100:1000);
}
for(const bad of [{}, {...pending,authentication_id:'secret'}, {...pending,authentication_pending:false}])await assert.rejects(awaitOwnerAuthentication(bad,async()=>success,options),{code:'INVALID_AUTHENTICATION_RESPONSE'});
await assert.rejects(awaitOwnerAuthentication(pending,async()=>({...pending,authentication_id:'c'.repeat(32)}),options),{code:'INVALID_AUTHENTICATION_RESPONSE'});
const failure=Object.assign(new Error('Wrong password'),{code:'INVALID_CREDENTIALS'});
await assert.rejects(awaitOwnerAuthentication(pending,async()=>{throw failure;},options),e=>e===failure);
clock=0;await assert.rejects(awaitOwnerAuthentication(pending,async()=>pending,options),{code:'AUTHENTICATION_TIMEOUT'});
const abort=new AbortController();abort.abort();polls=0;
await assert.rejects(awaitOwnerAuthentication(pending,async()=>{polls++;return success;},{...options,signal:abort.signal}),{code:'AUTHENTICATION_CANCELLED'});assert.equal(polls,0);
const during=new AbortController();await assert.rejects(awaitOwnerAuthentication(pending,async()=>{polls++;return success;},{...options,signal:during.signal,wait:async()=>during.abort()}),{code:'AUTHENTICATION_CANCELLED'});assert.equal(polls,0);
const api=readFileSync(new URL('../src/services/controller-api.ts',import.meta.url),'utf8');
assert(api.includes("'get_authentication_result'"));assert(api.includes('awaitOwnerAuthentication'));
console.log('Authentication flow passed: bounded polling, stable bearer IDs, cancellation, timeout, error codes and no credential retransmission.');
