// Actual Ionic router + debugger presentation. All controller requests are mocked.
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PRAKIVA_PLAYWRIGHT_MODULE||'playwright');
const fixture=JSON.parse(readFileSync('node_modules/.cache/reports-fixture.json','utf8'));
fixture.discovery.operations.enter_debug=fixture.discovery.operations.get_debug=fixture.discovery.operations.debug_fetch=true;
fixture.discovery.debug_capabilities={phased_workflow:true,recalculate:true,call_endpoint:true};
const {controller}=fixture,configuration=fixture.configuration.configuration;
const probe=fixture.discovery.components.find(component=>component.component_type==='sensor');
const inspectFunction=Object.keys(configuration.functions)[0];
configuration.functions[inspectFunction].sensor_dependencies=[probe.id];
const baseline={sensors:{},resources:{},functions:{},events:{},actuators:{},status:{endpoints:{}},clock:{valid:true,unix:1800000000}};
for(const c of fixture.discovery.components)if(c.component_type==='sensor')baseline.sensors[c.id]={value:23.4,valid:true,unit:'C'};
for(const [id,f]of Object.entries(configuration.functions??{}))baseline.functions[id]=Object.fromEntries(Object.entries(f.returns).map(([field,type])=>[field,type==='bool'?true:type==='string'?'sample':25]));
for(const [id,e]of Object.entries(configuration.events??{}))baseline.events[id]={valid:true,flag:false};
const browser=await chromium.launch({headless:true,...(process.env.PRAKIVA_BROWSER?{executablePath:process.env.PRAKIVA_BROWSER}:{})});
let cases=0;
try{
 for(const skin of ['default','instrument','digital','aurora'])for(const colorScheme of ['light','dark'])for(const width of [390,1100]){
  const page=await browser.newPage({viewport:{width,height:1000},colorScheme,reducedMotion:'reduce'}),errors=[],operations=[];
  page.on('pageerror',e=>errors.push(e.message));
  let malformed=skin==='default'&&colorScheme==='light'&&width===390;
  let calling=false;
  let state={contract_version:1,active:false,state:'IDLE',physical_dispatch:false,lease_ms:300000};
  await page.route('**/api/v1',async route=>{
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'}});
   const packet=JSON.parse(route.request().postData());operations.push(packet.operation);
   let data={};
   if(packet.operation==='get_capabilities')data=fixture.discovery;
   else if(packet.operation==='get_configuration')data=fixture.configuration;
   else if(packet.operation==='validate_session')data={session_valid:true};
   else if(packet.operation==='enter_debug'){state={...state,active:true,state:'FROZEN',cycle:1,revision:0,workflow_version:1,inputs_ready:true,policies_ready:false,input_revision:0,control_revision:null,control_traces:{},inspection:null,image:structuredClone(baseline),baseline:structuredClone(baseline),traces:null,overrides:[]};if(malformed)state.image=null;data=state;}
   else if(packet.operation==='exit_debug'){state={...state,active:false,state:'IDLE'};data=state;}
   else if(packet.operation==='debug_override'){assert.equal(packet.revision,state.revision);state.image[packet.collection][packet.id][packet.field]=packet.value;const edit={collection:packet.collection,id:packet.id,field:packet.field,value:packet.value};const index=state.overrides.findIndex(o=>o.collection===edit.collection&&o.id===edit.id&&o.field===edit.field);if(index<0)state.overrides.push(edit);else state.overrides[index]=edit;state.revision++;state.inputs_ready=packet.collection==='events';if(state.inputs_ready)state.input_revision=state.revision;state.policies_ready=false;state.traces={};data=state;}
   else if(packet.operation==='debug_evaluate'){
    assert.equal(packet.revision,state.revision);state.traces??={};
    const evaluated=id=>{const fields=configuration.functions[id].returns;const output=Object.fromEntries(Object.entries(fields).map(([field,type])=>[field,type==='bool'?false:type==='string'?'updated':84]));return {valid:true,inputs:{[`sensors.${fixture.discovery.components.find(c=>c.component_type==='sensor').id}.value`]:Object.values(state.image.sensors)[0].value},outputs:output};};
    if(packet.kind==='inputs'){
     for(const id of Object.keys(configuration.functions)){const record=evaluated(id);state.image.functions[id]=record.outputs;state.traces[`function:${id}`]=record;}
     state.revision++;state.inputs_ready=true;state.input_revision=state.revision;state.policies_ready=false;
    }else if(packet.kind==='policies'){
     assert(state.inputs_ready);state.control_traces={};
     for(const cap of fixture.discovery.capabilities.filter(c=>c.kind==='actuator'))for(const channel of cap.channels)state.control_traces[`actuator:${cap.id}:${channel.id}`]={valid:true,has_command:true,inputs:{ready:{flag:false,valid:true}},outputs:{command:.5,calculated:.5,destination_value:.5},delivery:'PREVIEW_ONLY',component_id:channel.binding.component_id,destination:{driver:'Local',resource:'test'}};
     for(const id of Object.keys(configuration.events??{}))state.control_traces[`event:${id}`]={valid:true,inputs:{condition:false},outputs:{flag:false,valid:true},reason:'Condition not met'};
     state.control_revision=state.revision;state.policies_ready=true;
    }else if(packet.kind==='inspect_function'){state.inspection={id:packet.id,revision:state.revision,traces:{[`function:${packet.id}`]:evaluated(packet.id)}};}
    else throw new Error('Unexpected evaluation mode '+packet.kind);
    data=state;
   }
   else if(packet.operation==='debug_fetch'){assert.equal(packet.revision,state.revision);assert.equal(packet.arguments.command,.5);calling=true;state={...state,state:'ACQUIRING',calling_endpoint:packet.id,last_call:{id:packet.id,inputs:packet.arguments,outputs:{value:77},valid:true,status:{last_http_code:200}}};data=state;}
   else if(packet.operation==='get_debug'||packet.operation==='debug_heartbeat'){if(calling&&packet.operation==='debug_heartbeat'){calling=false;state={...state,state:'FROZEN',calling_endpoint:'',revision:state.revision+1,inputs_ready:false,policies_ready:false};state.image.resources.outgoing={value:77};state.image.status.endpoints.outgoing={valid:true,received:true,state:'AVAILABLE'};}data=state;}
   else if(packet.operation==='get_time_status')data={clock_valid:true,unix_time:1800000000,rtc_available:true,sync_source:'rtc',last_sync_unix:1800000000,schedule_offset_minutes:0,schedule_unix_time:1800000000,wifi_sta_connected:true};
   else data={resources:[],functions:[],procedures:[],events:{}};
   return route.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify({request_id:packet.request_id,protocol_version:'0.1',status:'ok',data})});
  });
  await page.addInitScript(({fixture,skin})=>{
   const c=fixture.controller;
   localStorage.setItem('CapacitorStorage.prakiva.skin.v1',skin);
   localStorage.setItem(`CapacitorStorage.prakiva.controller-sync.v1.${c.deviceId}`,JSON.stringify({deviceId:c.deviceId,capabilities:fixture.discovery,configuration:fixture.configuration}));
   localStorage.setItem(`CapacitorStorage.prakiva.session.v1.${c.deviceId}`,JSON.stringify({deviceId:c.deviceId,sessionToken:'b'.repeat(64),ownerUserId:'owner'}));
   history.replaceState({usr:{controller:c},key:'dashboard',idx:0},'','/controller-dashboard');
  },{fixture,skin});
  await page.goto(process.env.PRAKIVA_UI_URL||'http://127.0.0.1:5204');
  await page.locator('#controller-menu-trigger').waitFor();await page.waitForTimeout(500);
  await page.locator('#controller-menu-trigger').click();await page.locator('ion-popover').getByText('Debugger',{exact:true}).click();
  const debug=page.locator('.debug-page:not(.ion-page-hidden):not(.ion-page-invisible)');
  await debug.getByRole('button',{name:'Enter debug mode',exact:true}).click();
  if(malformed){
   await debug.getByRole('button',{name:'Exit debug mode',exact:true}).waitFor();
   assert.equal(await debug.getByRole('button',{name:'Enter debug mode',exact:true}).isDisabled(),true);
   await debug.getByRole('button',{name:'Exit debug mode',exact:true}).click();
   malformed=false;
   await debug.getByRole('button',{name:'Enter debug mode',exact:true}).click();
  }
  await debug.locator('.debug-toolbar').waitFor();
  const sensor=fixture.discovery.capabilities.find(c=>c.kind==='sensor');
  await debug.locator('.debug-object-list summary').click();
  await debug.locator('.debug-object-list button').filter({hasText:sensor.name}).first().click();
  await debug.getByRole('button',{name:'Override value',exact:true}).click();
  await debug.getByLabel('Override value',{exact:true}).fill('42');await debug.getByRole('button',{name:'Apply override',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.debug-toolbar')?.textContent.includes('1 overrides'));
  assert.equal(state.baseline.sensors[fixture.discovery.components.find(c=>c.component_type==='sensor').id].value,23.4);
  await debug.locator('.debug-step-strip button').nth(2).click();
  assert.equal(await debug.getByRole('button',{name:'Evaluate policies',exact:true}).isDisabled(),true);
  assert.equal(await debug.getByRole('button',{name:'Recompute inputs',exact:true}).count(),1);
  assert.equal(await debug.getByRole('button',{name:'Update results',exact:true}).count(),0);
  assert.equal(await debug.getByRole('button',{name:'Recalculate downstream',exact:true}).count(),0);
  await debug.getByRole('button',{name:'Recompute inputs',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#debug-stage-control ion-button')?.disabled===false);
  assert.equal(Object.keys(state.control_traces).length,0,'Input preparation must not evaluate policies');
  const prepared=JSON.stringify(state.image.functions);
  await debug.getByRole('button',{name:'Evaluate policies',exact:true}).click();
  await debug.locator('#debug-stage-results[open]').waitFor();
  assert.equal(state.policies_ready,true);assert.equal(JSON.stringify(state.image.functions),prepared);
  assert(!operations.includes('debug_fetch'),'Input/control calculations must not make endpoint calls');
  const fn=Object.keys(configuration.functions)[0];
  await debug.locator('.debug-object-list button').filter({hasText:fn.replaceAll('_',' ')}).first().click();
  assert.equal(await debug.locator('.debug-technical').first().getAttribute('open'),null);
  await debug.getByRole('button',{name:'Evaluate this object',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.debug-isolated-test')?.textContent.includes('Isolated test result'));
  assert.equal(state.policies_ready,true);assert.equal(JSON.stringify(state.image.functions),prepared);
  await debug.locator('.debug-inspect-inputs').getByText('Recorded read',{exact:true}).waitFor();
  const countBeforeNavigation=operations.filter(operation=>operation==='debug_evaluate'||operation==='debug_fetch'||operation==='debug_acquire'||operation==='debug_override').length;
  await debug.getByRole('button',{name:`Inspect source: ${sensor.name}`,exact:true}).click();
  await debug.locator('.debug-kind').filter({hasText:'sensor'}).waitFor();
  await debug.locator('.debug-inspect-back').filter({hasText:fn.replaceAll('_',' ')}).click();
  await debug.locator('.debug-kind').filter({hasText:'function'}).waitFor();
  assert.equal(operations.filter(operation=>operation==='debug_evaluate'||operation==='debug_fetch'||operation==='debug_acquire'||operation==='debug_override').length,countBeforeNavigation,'Dependency navigation must not evaluate, fetch or acquire');
  assert.equal(state.policies_ready,true);assert.equal(JSON.stringify(state.image.functions),prepared);
  if(skin==='default'&&colorScheme==='light'&&width===1100){
   await debug.locator('.debug-object-list button').filter({hasText:sensor.name}).first().click();
   await debug.getByRole('button',{name:'Override value',exact:true}).click();
   await debug.getByLabel('Override value',{exact:true}).fill('43');
   await debug.getByRole('button',{name:'Apply & recompute',exact:true}).click();
   await debug.locator('.debug-edit').waitFor({state:'detached'});
   assert.equal(state.overrides.length,1);assert.equal(Object.values(state.image.sensors)[0].value,43);
   assert.equal(state.inputs_ready,true);assert.equal(state.policies_ready,false);assert(Object.keys(state.control_traces).length>0,'Outdated policy records remain inspectable');
   await debug.locator('.debug-object-list button').filter({hasText:'outgoing'}).first().click();
   await debug.locator('.debug-out-card>summary').click();
   await debug.getByLabel('Command',{exact:true}).fill('0.5');
   await debug.locator('#debug-input-browser>summary').click();
   assert.equal(await debug.locator('#debug-input-browser').getAttribute('open'),null);
   await debug.getByRole('button',{name:'Call endpoint',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('.debug-out-call')?.textContent.includes('200 / completed'));
   assert(operations.includes('debug_fetch'));
   assert.equal(await debug.locator('#debug-input-browser').getAttribute('open'),null,'Heartbeat must not reopen a folded card');
   await debug.getByRole('button',{name:'Recompute inputs',exact:true}).click();
   await debug.locator('#debug-input-browser>summary').click();
  }
  await debug.locator('#debug-input-browser').getByRole('button',{name:'Graph',exact:true}).click();
  const styles=await debug.locator('.debug-inspector').evaluate(el=>({color:getComputedStyle(el).color,background:getComputedStyle(el).backgroundColor}));assert.notEqual(styles.color,styles.background);
  assert(await debug.locator('.debug-canvas svg').count()>0);
  assert.equal(await debug.evaluate(el=>el.scrollWidth>el.clientWidth+2),false);
  mkdirSync('node_modules/.cache/debug-ui',{recursive:true});await page.screenshot({path:`node_modules/.cache/debug-ui/${skin}-${colorScheme}-${width}.png`,fullPage:true});
  await debug.getByRole('button',{name:'Exit debug',exact:true}).click();await debug.locator('.debug-entry').waitFor();
  await debug.getByRole('button',{name:'Back to dashboard',exact:true}).click();await page.waitForURL('**/controller-dashboard');
  assert.deepEqual(errors,[]);assert(!operations.some(op=>['set_configuration','set_capability','invoke_resource','start_procedure'].includes(op)));
  await page.close();cases++;
 }
 console.log(`${cases} debugger browser cases passed: linear input/control phases, no duplicate actions, separate function inspection, retained outdated results, fold persistence across polling, explicit OUT calls, all themes and phone/tablet layouts.`);
}finally{await browser.close();}
