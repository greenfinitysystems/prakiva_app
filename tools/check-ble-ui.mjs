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
  await page.locator('#controller-menu-trigger').click();await page.locator('ion-popover').getByText('Connectivity',{exact:true}).click();
  const panel=page.locator('.connectivity-page:not(.ion-page-hidden):not(.ion-page-invisible)');
  await panel.getByRole('button',{name:'Add connection',exact:true}).click();
  const editor=page.locator('ion-modal.resource-editor-modal:not(.overlay-hidden)');
  await editor.locator('ion-input').nth(0).locator('input').fill('companion');
  await editor.locator('ion-input').nth(1).locator('input').fill('Test board');
  await editor.getByRole('button',{name:'Scan nearby devices',exact:true}).click();
  await editor.locator('.ble-scan-results button').first().click();
  assert.equal(await editor.getByRole('button',{name:'Save Locally',exact:true}).isDisabled(),true);
  await editor.getByRole('button',{name:'Test device',exact:true}).click();
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('ion-button')).some(b=>b.textContent==='Save Locally'&&!b.disabled));
  await editor.getByRole('button',{name:'Save Locally',exact:true}).click();
  await panel.locator('.ble-connection').waitFor();
  await panel.getByRole('button',{name:'Inspect / replace device',exact:true}).click();
  assert.equal(await editor.locator('ion-input').nth(0).locator('input').inputValue(),'companion');
  await editor.getByRole('button',{name:'Scan nearby devices',exact:true}).click();
  await editor.locator('.ble-scan-results button').filter({hasText:'aa:bb:cc:dd:ee:02'}).click();
  await editor.getByRole('button',{name:'Test device',exact:true}).click();
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('ion-button')).some(b=>b.textContent==='Save Locally'&&!b.disabled));
  await editor.getByRole('button',{name:'Save Locally',exact:true}).click();
  const saved=await page.evaluate(id=>JSON.parse(localStorage.getItem(`prakiva.ble-connections.v1.${id}`)),fixture.controller.deviceId);
  assert.deepEqual(Object.keys(saved),['companion']);assert.equal(saved.companion.address,'aa:bb:cc:dd:ee:02');
  assert.equal(await panel.evaluate(el=>el.scrollWidth>el.clientWidth+2),false);
  const colors=await panel.locator('.ble-connection').evaluate(el=>({text:getComputedStyle(el).color,surface:getComputedStyle(el.closest('.settings-section')).backgroundColor}));assert.notEqual(colors.text,colors.surface);
  mkdirSync('node_modules/.cache/ble-ui',{recursive:true});await page.screenshot({path:`node_modules/.cache/ble-ui/${skin}-${width}.png`,fullPage:true});
  await panel.getByRole('button',{name:'Back to dashboard',exact:true}).click();await page.waitForURL('**/controller-dashboard');
  if(skin==='default'&&width===390){
   await page.locator('#controller-menu-trigger').click();await page.locator('ion-popover').getByText('Resources',{exact:true}).click();
   const resources=page.locator('.resources-page:not(.ion-page-hidden):not(.ion-page-invisible)');
   // Retain the four existing tabs; a transport is not another resource tab.
   assert.equal(await resources.locator('ion-segment-button').count(),4);
   await resources.getByRole('button',{name:'Add endpoint',exact:true}).click();
   const modal=page.locator('ion-modal.resource-editor-modal:not(.overlay-hidden)').first();
   await modal.locator('ion-input').nth(0).locator('input').fill('ble_test');
   await modal.locator('ion-select').nth(1).evaluate(el=>el.dispatchEvent(new CustomEvent('ionChange',{detail:{value:'ble-json'},bubbles:true})));
   await modal.locator('ion-select').nth(2).evaluate(el=>el.dispatchEvent(new CustomEvent('ionChange',{detail:{value:'companion'},bubbles:true})));
   await modal.locator('ion-input').nth(1).locator('input').fill('/temperature');
   await modal.locator('ion-input').nth(2).locator('input').fill('bench-key');
   await modal.getByRole('button',{name:'Add / manage connections',exact:true}).click();
   const nested=page.locator('ion-modal.resource-editor-modal:not(.overlay-hidden)').last();
   await nested.locator('.ble-connection').waitFor();await nested.getByRole('button',{name:'Done',exact:true}).click();
   await modal.getByRole('button',{name:'Accept Changes',exact:true}).click();
   await resources.getByRole('button',{name:'Save Locally',exact:true}).click();
   const declarations=await page.evaluate(id=>JSON.parse(localStorage.getItem(`prakiva.resource-draft.v1.${id}`)),fixture.controller.deviceId);
   assert(declarations,await resources.locator('.settings-notice-error').allTextContents());
   assert.deepEqual(declarations.ble_test.ble,{connection_id:'companion',path:'/temperature',secret_key:'bench-key'});
   assert.equal(declarations.ble_test.endpoint_uri,undefined);assert.equal(declarations.ble_test.request.headers,undefined);
  }
  assert.deepEqual(errors,[]);assert(!operations.some(op=>['set_configuration','set_capability','invoke_resource'].includes(op)));
  await page.close();
 }
 console.log('Eight BLE browser cases passed: controller scan, test-before-accept, stable-ID replacement, scoped drafts, actual navigation and phone/tablet theme layouts.');
}finally{await browser.close();}
