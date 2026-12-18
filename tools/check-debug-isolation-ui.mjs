// Cached Ionic route reuse must never mix controller identities or debug actions.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PRAKIVA_PLAYWRIGHT_MODULE||'playwright');
const original=JSON.parse(readFileSync('node_modules/.cache/reports-fixture.json','utf8'));
const one=structuredClone(original),two=structuredClone(original);
one.controller.name='Controller One';two.controller={...two.controller,name:'Controller Two',deviceId:'2'.repeat(32),address:'192.0.2.202'};
const binary=two.discovery.capabilities.find(cap=>cap.kind==='actuator'&&cap.channels.some(channel=>channel.valueType==='binary'));
assert(binary,'Fixture needs a binary actuator');
const oldChannel=binary.channels.find(channel=>channel.valueType==='binary'),component=two.discovery.components.find(item=>item.id===oldChannel.binding.component_id);
const cap={...binary,id:'second_switch',name:'Controller Two switch',channels:[{...oldChannel,id:'output',binding:{component_id:'second_switch_driver'}}]};
two.discovery={...two.discovery,device_id:two.controller.deviceId,components:[{...component,id:'second_switch_driver'}],capabilities:[cap],procedures:{}};
if(two.discovery.function_capabilities)two.discovery.function_capabilities={...two.discovery.function_capabilities,sensor_ids:[],actuator_ids:['second_switch_driver']};
two.configuration.configuration={...two.configuration.configuration,functions:{},procedures:{},events:{},user_resources:{},user_sensors:{},user_actuators:{},remote_actuators:{},sensor_sources:{},app_configuration:{...two.configuration.configuration.app_configuration,controls:{second_switch:{channelPolicies:{output:'manual_binary'},inlineConfigurations:{output:{manualOn:false}}}}}};
for(const fixture of [one,two]){fixture.discovery.operations.enter_debug=fixture.discovery.operations.get_debug=true;fixture.discovery.debug_capabilities={phased_workflow:true,recalculate:true,call_endpoint:true};}
const idle=()=>({contract_version:1,active:false,state:'IDLE',physical_dispatch:false,lease_ms:300000});
const states=new Map([[one.controller.deviceId,idle()],[two.controller.deviceId,idle()]]),calls=[];
const fixtures=[one,two];
const browser=await chromium.launch({headless:true,...(process.env.PRAKIVA_BROWSER?{executablePath:process.env.PRAKIVA_BROWSER}:{})});
try {
 const page=await browser.newPage({viewport:{width:1100,height:1000}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/api/v1',async route=>{
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'}});
  const url=new URL(route.request().url()),fixture=fixtures.find(item=>item.controller.address===url.hostname);assert(fixture,'Unexpected endpoint '+url.hostname);
  const packet=JSON.parse(route.request().postData()),id=fixture.controller.deviceId;calls.push({id,operation:packet.operation,revision:packet.revision});
  if(packet.session_token&&new URL(page.url()).pathname==='/controller-debug')assert.equal(packet.session_token,(fixture===one?'a':'b').repeat(64),'Debugger token sent to wrong controller: '+packet.operation);
  let data={};
  if(packet.operation==='get_capabilities')data=fixture.discovery;
  else if(packet.operation==='get_configuration')data=fixture.configuration;
  else if(packet.operation==='validate_session')data={session_valid:true};
  else if(packet.operation==='enter_debug') {
   const image={sensors:{},actuators:{},resources:{},functions:{},events:{},clock:{valid:true,unix:1800000000},status:{endpoints:{}}};
   for(const component of fixture.discovery.components){if(component.component_type==='sensor')image.sensors[component.id]={value:fixture===one?11:22,valid:true};else image.actuators[component.id]={value:0,valid:true};}
   data={...idle(),active:true,state:'FROZEN',cycle:1,revision:fixture===one?11:22,workflow_version:1,inputs_ready:true,input_revision:fixture===one?11:22,policies_ready:false,control_revision:null,control_traces:{},traces:{},overrides:[],baseline:structuredClone(image),image};states.set(id,data);
  } else if(packet.operation==='exit_debug'){data=idle();states.set(id,data);}
  else if(packet.operation==='get_debug'||packet.operation==='debug_heartbeat')data=states.get(id);
  else if(packet.operation==='debug_evaluate'){
   const current=states.get(id);assert.equal(packet.revision,current.revision,'Cross-controller debug revision');
   data={...current,policies_ready:true,control_revision:current.revision,control_traces:{}};states.set(id,data);
  } else if(packet.operation==='get_time_status')data={clock_valid:true,unix_time:1800000000,rtc_available:true,sync_source:'rtc',last_sync_unix:1800000000,schedule_offset_minutes:0,schedule_unix_time:1800000000,wifi_sta_connected:true};
  else data={resources:[],functions:[],procedures:[],events:{}};
  return route.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify({request_id:packet.request_id,protocol_version:'0.1',status:'ok',data})});
 });
 await page.addInitScript(fixtures=>{
  for(const [index,fixture] of fixtures.entries()) {
   const c=fixture.controller;
   localStorage.setItem(`CapacitorStorage.prakiva.controller-sync.v1.${c.deviceId}`,JSON.stringify({deviceId:c.deviceId,capabilities:fixture.discovery,configuration:fixture.configuration}));
   localStorage.setItem(`CapacitorStorage.prakiva.session.v1.${c.deviceId}`,JSON.stringify({deviceId:c.deviceId,sessionToken:(index===0?'a':'b').repeat(64),ownerUserId:'owner'}));
  }
  history.replaceState({usr:{controller:fixtures[0].controller},key:'first',idx:0},'','/controller-dashboard');
 },fixtures);
 await page.goto(process.env.PRAKIVA_UI_URL||'http://127.0.0.1:5204');
 const debug=page.locator('.debug-page:not(.ion-page-hidden):not(.ion-page-invisible)');
 const open=async()=>{const trigger=page.locator('#controller-menu-trigger').filter({visible:true});await trigger.waitFor();await page.waitForTimeout(300);await trigger.click();await page.locator('ion-popover').getByText('Debugger',{exact:true}).click();await debug.getByRole('button',{name:'Enter debug mode',exact:true}).waitFor();};
 const switchTo=async fixture=>{
  // Browser navigation exercises the real cached IonRouterOutlet without reloading the app.
  await page.evaluate(controller=>{const state={usr:{controller},key:'switch-'+controller.deviceId,idx:history.length};history.pushState(state,'','/controller-dashboard');window.dispatchEvent(new PopStateEvent('popstate',{state}));},fixture.controller);
  await page.waitForURL('**/controller-dashboard');await open();
 };
 await open();await debug.getByRole('button',{name:'Enter debug mode',exact:true}).click();await debug.locator('.debug-toolbar').waitFor();
 await debug.getByRole('button',{name:'Exit debug',exact:true}).click();await debug.getByRole('button',{name:'Back to dashboard',exact:true}).click();
 const boundary=calls.length;
 await switchTo(two);await debug.getByRole('button',{name:'Enter debug mode',exact:true}).click();await debug.locator('.debug-toolbar').waitFor();
 await debug.locator('.debug-object-list summary').click();
 assert.equal(await debug.locator('.debug-object-list button').count(),1,'Controller Two must not display Controller One objects');
 assert.equal(await debug.locator('.debug-object-list button').first().innerText(),'Controller Two switch');
 assert(calls.slice(boundary).some(call=>call.operation==='get_capabilities'&&call.id===two.controller.deviceId),'Debugger must load current controller capabilities');
 await debug.locator('#debug-stage-control > summary').click();
 await debug.getByRole('button',{name:'Evaluate policies',exact:true}).click();
 assert.equal(calls.filter(call=>call.operation==='debug_evaluate').at(-1).id,two.controller.deviceId);
 assert.equal(calls.filter(call=>call.operation==='debug_evaluate').at(-1).revision,22);
 await debug.getByRole('button',{name:'Exit debug',exact:true}).click();await debug.getByRole('button',{name:'Back to dashboard',exact:true}).click();
 await switchTo(one);await debug.getByRole('button',{name:'Enter debug mode',exact:true}).click();await debug.locator('.debug-toolbar').waitFor();
 await debug.locator('.debug-object-list summary').click();assert(await debug.locator('.debug-object-list button').count()>1);
 assert.equal(await debug.locator('.debug-object-list button').filter({hasText:'Controller Two switch'}).count(),0);
 assert.deepEqual(errors,[]);
 console.log('Debugger controller isolation passed: cached 1 -> 2 -> 1 navigation, disjoint catalogues, tokens, revisions and policy actions.');
} catch(error){for(const page of browser.contexts().flatMap(context=>context.pages()))console.error('DEBUG FAILURE',page.url(),await page.locator('.debug-page').evaluateAll(nodes=>nodes.map(node=>({className:node.className,text:node.textContent.slice(0,900)}))),JSON.stringify(calls.slice(-12)));throw error;} finally {await browser.close();}
