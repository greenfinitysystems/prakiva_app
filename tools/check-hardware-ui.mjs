// Real Ionic route, mocked controller radio. No BLE/hardware or configuration writes.
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PRAKIVA_PLAYWRIGHT_MODULE||'playwright');
const fixture=JSON.parse(readFileSync('node_modules/.cache/reports-fixture.json','utf8'));
fixture.discovery.operations.get_resources=true;
fixture.discovery.operations.get_ble_status=fixture.discovery.operations.start_ble_scan=fixture.discovery.operations.test_ble_connection=true;
fixture.discovery.user_resource_capabilities.supported_protocols.push('ble-json');
fixture.configuration.configuration.ble_connections={};
// Reuse product/identity data with a clean editor model, rather than the intentionally
// malformed/redaction-heavy endpoint examples used by report rendering tests.
Object.assign(fixture.configuration.configuration,{user_resources:{},functions:{},events:{},procedures:{},sensor_sources:{},remote_actuators:{}});
fixture.configuration.configuration.app_configuration.controls={};
const board=JSON.parse(readFileSync('../prakiva_firmware/products/bare/product.json','utf8'));
Object.assign(fixture.discovery,{capabilities:[],components:[],procedures:{},resources:board.resources,hardware_capabilities:board.hardware_capabilities,user_component_capabilities:board.user_component_capabilities});

const browser=await chromium.launch({headless:true,...(process.env.PRAKIVA_BROWSER?{executablePath:process.env.PRAKIVA_BROWSER}:{})});
try{
 for(const skin of ['default','instrument','digital','aurora'])for(const width of [390,1100]){
  const page=await browser.newPage({viewport:{width,height:1000},colorScheme:width===390?'light':'dark',reducedMotion:'reduce'}),errors=[],operations=[];
  page.on('pageerror',e=>errors.push(e.message));
  let jobId=0,job,scanCount=0;
  await page.route('**/api/v1',async route=>{
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'}});
   const packet=JSON.parse(route.request().postData());operations.push(packet.operation);let data={};
   if(packet.operation==='get_capabilities')data=fixture.discovery;
   else if(packet.operation==='get_configuration')data=fixture.configuration;
   else if(packet.operation==='validate_session')data={session_valid:true};
   else if(packet.operation==='get_resources')data={resources:[]};
   else if(packet.operation==='get_ble_status')data={contract_version:1,enabled:true,initialized:true,connections:{},...(job?{job}:{} )};
   else if(packet.operation==='start_ble_scan'){scanCount++;job={job_id:++jobId,kind:'scan',done:true,success:true,devices:[{name:'Companion',address:`aa:bb:cc:dd:ee:0${scanCount}`,address_type:0,rssi:-48,compatible:true}]};data={job_id:jobId};}
   else if(packet.operation==='test_ble_connection'){assert.equal(packet.connection.address,`aa:bb:cc:dd:ee:0${scanCount}`);job={job_id:++jobId,kind:'test',done:true,success:true};data={job_id:jobId};}
   else if(packet.operation==='get_time_status')data={clock_valid:true,unix_time:1800000000,rtc_available:true,sync_source:'rtc',last_sync_unix:1800000000,schedule_offset_minutes:0,schedule_unix_time:1800000000};
   await route.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},contentType:'application/json',body:JSON.stringify({request_id:packet.request_id,protocol_version:'0.1',status:'ok',data})});
  });
  await page.addInitScript(({fixture,skin})=>{
   const c=fixture.controller;localStorage.setItem('CapacitorStorage.prakiva.skin.v1',skin);
   localStorage.setItem(`CapacitorStorage.prakiva.controller-sync.v1.${c.deviceId}`,JSON.stringify({deviceId:c.deviceId,capabilities:fixture.discovery,configuration:fixture.configuration}));
   localStorage.setItem(`CapacitorStorage.prakiva.session.v1.${c.deviceId}`,JSON.stringify({deviceId:c.deviceId,sessionToken:'b'.repeat(64),ownerUserId:'owner'}));
   history.replaceState({usr:{controller:c},key:'dashboard',idx:0},'','/controller-dashboard');
  },{fixture,skin});
  await page.goto(process.env.PRAKIVA_UI_URL||'http://127.0.0.1:5204');

  await page.locator('#controller-menu-trigger').waitFor();await page.waitForTimeout(500);
  await page.locator('#controller-menu-trigger').click();await page.locator('ion-popover').getByText('Controls',{exact:true}).click();
  await page.getByRole('button',{name:'Add actuator',exact:true}).click();
  let modal=page.locator('ion-modal.resource-editor-modal:not(.overlay-hidden)').last();
  await modal.locator('ion-input').nth(0).locator('input').fill('gpio_led');
  await modal.locator('ion-input').nth(1).locator('input').fill('Board LED');
  const select=async(label,value)=>modal.locator("ion-select").evaluateAll((els,{label,value})=>{const el=els.find(el=>el.label===label);if(!el)throw new Error(`Missing selector ${label}; present: ${els.map(e=>e.label)}`);el.dispatchEvent(new CustomEvent("ionChange",{detail:{value},bubbles:true}));},{label,value});
  await select('Connection','hardware');
  await select('output / digital output','gpio_16');
  assert.equal(await modal.locator("ion-select").evaluateAll(els=>els.find(el=>el.label==="Value type").disabled),true);
  assert.equal(await modal.locator('ion-select-option[value="gpio_48"]').count(),0);
  await modal.getByRole('button',{name:'Accept Changes',exact:true}).click();
  await page.waitForTimeout(350);
  assert.equal(await page.locator('ion-modal.resource-editor-modal:not(.overlay-hidden)').count(),0);
  assert.equal(await page.getByText('Board LED',{exact:true}).count()>0,true);
  await page.getByRole('button',{name:'Add actuator',exact:true}).click();
  modal=page.locator('ion-modal.resource-editor-modal:not(.overlay-hidden)').last();
  await modal.locator('ion-input').nth(0).locator('input').fill('conflict_led');
  await modal.locator('ion-input').nth(1).locator('input').fill('Conflict LED');
  await select('Connection','hardware');await select('output / digital output','gpio_16');
  await modal.locator('ion-checkbox').evaluate(el=>el.dispatchEvent(new CustomEvent('ionChange',{detail:{checked:true},bubbles:true})));
  await modal.getByRole('button',{name:'Accept Changes',exact:true}).click();
  await modal.getByText('Hardware resource has an incompatible owner.',{exact:true}).waitFor();
  assert.equal(await modal.evaluate(el=>el.scrollWidth>el.clientWidth+2),false);
  mkdirSync('node_modules/.cache/hardware-ui',{recursive:true});await page.screenshot({path:`node_modules/.cache/hardware-ui/${skin}-${width}.png`,fullPage:true});
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Hardware editor UI passed: phone/tablet, three themes, declared pin list, fixed driver value type, accept and conflicting-owner inline error.');
}finally{await browser.close();}
