// Real Ionic routes with mocked controller responses; no network broker or hardware calls.
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PRAKIVA_PLAYWRIGHT_MODULE||'playwright');
const fixture=JSON.parse(readFileSync('node_modules/.cache/reports-fixture.json','utf8'));
fixture.discovery.operations.get_resources=fixture.discovery.operations.get_mqtt_status=true;
fixture.discovery.operations.get_ble_status=false;
fixture.discovery.user_resource_capabilities.supported_protocols=['http-get','http-post','mqtt-json'];
Object.assign(fixture.configuration.configuration,{mqtt_connections:{},user_resources:{},functions:{},events:{},procedures:{},sensor_sources:{},remote_actuators:{}});
fixture.configuration.configuration.app_configuration.controls={};
const browser=await chromium.launch({headless:true,...(process.env.PRAKIVA_BROWSER?{executablePath:process.env.PRAKIVA_BROWSER}:{})});
try{
 for(const skin of ['default','instrument','digital','aurora'])for(const width of [390,1100]){
  const page=await browser.newPage({viewport:{width,height:1100},colorScheme:width===390?'light':'dark',reducedMotion:'reduce'}),errors=[],operations=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/api/v1',async route=>{
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'}});
   const packet=JSON.parse(route.request().postData());operations.push(packet.operation);
   const data=packet.operation==='get_capabilities'?fixture.discovery:packet.operation==='get_configuration'?fixture.configuration:packet.operation==='validate_session'?{session_valid:true}:packet.operation==='get_resources'?{resources:[]}:packet.operation==='get_mqtt_status'?{contract_version:1,enabled:true,ready:true,connections:{}}:packet.operation==='get_alerts'?{alerts:[]}:{clock_valid:true,unix_time:1800000000,rtc_available:true,sync_source:'rtc',last_sync_unix:1800000000,schedule_offset_minutes:0,schedule_unix_time:1800000000,wifi_sta_connected:true};
   return route.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify({request_id:packet.request_id,protocol_version:'0.1',status:'ok',data})});
  });
  await page.addInitScript(({fixture,skin})=>{
   localStorage.setItem('CapacitorStorage.prakiva.skin.v1',skin);
   localStorage.setItem(`CapacitorStorage.prakiva.controller-sync.v1.${fixture.controller.deviceId}`,JSON.stringify({deviceId:fixture.controller.deviceId,capabilities:fixture.discovery,configuration:fixture.configuration}));
   localStorage.setItem(`CapacitorStorage.prakiva.session.v1.${fixture.controller.deviceId}`,JSON.stringify({deviceId:fixture.controller.deviceId,sessionToken:'b'.repeat(64),ownerUserId:'owner'}));
   history.replaceState({usr:{controller:fixture.controller},key:'connectivity',idx:0},'','/connectivity');
  },{fixture,skin});
  await page.goto((process.env.PRAKIVA_UI_URL||'http://127.0.0.1:5204')+'/connectivity');
  const panel=page.locator('.mqtt-connections');await panel.getByRole('button',{name:'Add broker',exact:true}).click();
  const editor=page.locator('ion-modal.resource-editor-modal:not(.overlay-hidden)').last();
  const input=(label)=>editor.locator('ion-input').nth(['Connection ID','Display name','Broker host (DNS or IPv4)','Port','Username (optional)','Password (optional)'].indexOf(label)).locator('input');
  await input('Connection ID').fill('local_broker');await input('Display name').fill('Local broker');await input('Broker host (DNS or IPv4)').fill('192.0.2.1');
  await input('Username (optional)').fill('workshop');
  await input('Password (optional)').fill('example-only');
  assert.equal(await input('Password (optional)').getAttribute('type'),'password');
  await editor.getByRole('button',{name:'Save Locally',exact:true}).click();
  await panel.locator('article').waitFor();
  await panel.getByRole('button',{name:'Refresh MQTT status',exact:true}).click();
  const connections=await page.evaluate(id=>JSON.parse(localStorage.getItem(`prakiva.mqtt-connections.v1.${id}`)),fixture.controller.deviceId);
  assert.equal(connections.local_broker.host,'192.0.2.1');
  assert.equal(await panel.evaluate(element=>element.scrollWidth>element.clientWidth+2),false);
  mkdirSync('node_modules/.cache/mqtt-ui',{recursive:true});await page.screenshot({path:`node_modules/.cache/mqtt-ui/${skin}-${width}.png`,fullPage:true});
  await page.getByRole('button',{name:'Back to dashboard',exact:true}).click();await page.waitForURL('**/controller-dashboard');
  await page.locator('#controller-menu-trigger').click();await page.locator('ion-popover').getByText('Resources',{exact:true}).click();
  const resources=page.locator('.resources-page:not(.ion-page-hidden):not(.ion-page-invisible)');
  for(const direction of ['in','out']){
   await resources.getByRole('button',{name:'Add endpoint',exact:true}).click();
   const modal=page.locator('ion-modal.resource-editor-modal:not(.overlay-hidden)').first();
   await modal.locator('ion-input').nth(0).locator('input').fill(`mqtt_${direction}`);
   const select=async(label,value)=>modal.locator('ion-select').evaluateAll((elements,{label,value})=>elements.find(element=>element.label===label).dispatchEvent(new CustomEvent('ionChange',{detail:{value},bubbles:true})),{label,value});
   await select('Protocol','mqtt-json');await select('Initiator / direction',direction);await select('Saved MQTT broker','local_broker');
   await modal.locator('ion-input').nth(1).locator('input').fill(`workshop/${direction}`);
   await modal.getByRole('button',{name:direction==='in'?'Add cached field':'Add argument',exact:true}).click();
   await modal.locator('ion-input').nth(2).locator('input').fill('value');
   if(direction==='out')await select('Actuator command argument (optional)','value');
   assert.equal(await modal.locator('ion-input').evaluateAll(elements=>elements.filter(element=>element.label==='Local endpoint path').length),0);
   if(skin==='default'&&width===1100)await page.screenshot({path:`node_modules/.cache/mqtt-ui/endpoint-${direction}.png`,fullPage:true});
   await modal.getByRole('button',{name:'Accept Changes',exact:true}).click();
  }
  await resources.getByRole('button',{name:'Save Locally',exact:true}).click();
  const endpoints=await page.evaluate(id=>JSON.parse(localStorage.getItem(`prakiva.resource-draft.v1.${id}`)),fixture.controller.deviceId);
  assert(endpoints,await resources.locator('.settings-notice-error').allTextContents());
  assert.equal(endpoints.mqtt_in.mqtt.connection_id,'local_broker');assert.equal(endpoints.mqtt_in.mqtt.accept_retained,false);
  assert.equal(endpoints.mqtt_out.command_field,'value');assert.equal(endpoints.mqtt_out.endpoint_uri,undefined);assert.equal(endpoints.mqtt_out.secret_key,undefined);
  assert.deepEqual(endpoints.mqtt_out.returns,{});
  assert.deepEqual(errors,[]);assert(!operations.some(operation=>/^(set_|invoke_|start_|reboot)/.test(operation)));
  await page.close();
 }
 console.log('Eight MQTT UI cases passed: saved broker creation/password masking, MQTT-only connectivity, status, IN/OUT endpoint creation and draft persistence, four themes and phone/tablet sizes; no physical operations.');
}finally{await browser.close();}
