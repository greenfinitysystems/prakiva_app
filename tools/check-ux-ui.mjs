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
try {
 for(const skin of ['default','instrument','digital','aurora']) for(const width of [390,1100]) {
  const page=await browser.newPage({viewport:{width,height:950},reducedMotion:'reduce',colorScheme:width===390?'light':'dark'}),errors=[],writes=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/v1',async route=>{
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'}});
   const packet=JSON.parse(route.request().postData());let data={};
   if(['set_configuration','claim','change_owner_password','factory_reset'].includes(packet.operation))writes.push(packet.operation);
   if(packet.operation==='get_capabilities')data=fixture.discovery;
   if(packet.operation==='get_configuration')data=fixture.configuration;
   if(packet.operation==='validate_session')data={session_valid:true};
   if(packet.operation==='get_resources')data={resources:[]};
   await route.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},contentType:'application/json',body:JSON.stringify({request_id:packet.request_id,protocol_version:'0.1',status:'ok',data})});
  });
  await page.addInitScript(({fixture,skin})=>{
   const c=fixture.controller;localStorage.setItem('CapacitorStorage.prakiva.skin.v1',skin);
   localStorage.setItem(`CapacitorStorage.prakiva.controller-sync.v1.${c.deviceId}`,JSON.stringify({deviceId:c.deviceId,capabilities:fixture.discovery,configuration:fixture.configuration}));
   localStorage.setItem(`CapacitorStorage.prakiva.session.v1.${c.deviceId}`,JSON.stringify({deviceId:c.deviceId,sessionToken:'b'.repeat(64),ownerUserId:'owner'}));
   history.replaceState({usr:{controller:c},key:'ux',idx:0},'','/controller-change-password');
  },{fixture,skin});
  await page.goto(process.env.PRAKIVA_UI_URL||'http://127.0.0.1:5211');
  const current=page.locator('.secret-input').nth(0).locator('input'),next=page.locator('.secret-input').nth(1).locator('input');
  await current.fill('  current-secret  ');await next.fill('new-secret');
  assert.equal(await current.getAttribute('type'),'password');
  await page.getByRole('button',{name:'Show current password',exact:true}).click();
  await page.locator('.secret-input').nth(0).locator('input[type=text]').waitFor();
  assert.equal(await current.getAttribute('type'),'text');assert.equal(await next.getAttribute('type'),'password');assert.equal(await current.inputValue(),'  current-secret  ');
  await page.getByRole('button',{name:'Hide current password',exact:true}).click();
  await page.locator('.secret-input').nth(0).locator('input[type=password]').waitFor();
  assert.equal(await current.getAttribute('type'),'password');
  assert.equal(await page.locator('.secret-input').first().evaluate(el=>el.scrollWidth>el.clientWidth+2),false);
  await page.getByRole('button',{name:'Back',exact:true}).click();await page.waitForURL('**/controller-dashboard');
  await page.locator('#controller-menu-trigger').click();
  assert.equal(await page.locator('ion-popover ion-list-header').count(),4);
  await page.locator('ion-popover').getByText('Resources',{exact:true}).click();
  const resources=page.locator('.resources-page:not(.ion-page-hidden):not(.ion-page-invisible)');
  await resources.getByRole('button',{name:'Add endpoint',exact:true}).click();
  const modal=page.locator('ion-modal.resource-editor-modal:not(.overlay-hidden)');
  await modal.locator('ion-input').first().locator('input').fill('unfinished_endpoint');
  // Explicit cancel must preserve edited text until Discard is selected.
  await modal.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.locator('ion-alert').filter({hasText:'Discard unfinished edits?'}).getByRole('button',{name:'Keep Editing',exact:true}).click();
  await page.locator('ion-alert').filter({hasText:'Discard unfinished edits?'}).waitFor({state:'hidden'});
  assert.equal(await modal.locator('ion-input').first().locator('input').inputValue(),'unfinished_endpoint');
  // Clearing a timing field must not become zero (which disables acquisition).
  const timing=modal.locator('ion-input').filter({has:page.locator('input')}).filter({hasText:'Automatic acquisition interval'}).locator('input');
  await timing.fill('');
  await modal.getByRole('button',{name:'Accept Changes',exact:true}).click();
  await modal.getByText('Enter each timing value explicitly.',{exact:false}).waitFor();
  assert.equal(await timing.inputValue(),'');
  // Android/backdrop uses the same canDismiss gate as Cancel.
  await modal.evaluate(el=>{void el.dismiss(undefined,'backdrop');});
  await page.locator('ion-alert').filter({hasText:'Discard unfinished edits?'}).getByRole('button',{name:'Keep Editing',exact:true}).click();
  await page.locator('ion-alert').filter({hasText:'Discard unfinished edits?'}).waitFor({state:'hidden'});
  assert.equal(await timing.inputValue(),'');
  await modal.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.locator('ion-alert').filter({hasText:'Discard unfinished edits?'}).getByRole('button',{name:'Discard',exact:true}).click();
  await modal.waitFor({state:'hidden'});

  if(skin==='default'&&width===390){
   const go=async path=>{await page.addInitScript(({path,c})=>history.replaceState({usr:{controller:c},key:path,idx:0},'',path),{path,c:fixture.controller});await page.goto(process.env.PRAKIVA_UI_URL||'http://127.0.0.1:5211');await page.waitForURL(`**${path}`);};
   await go('/controller-claim');
   const claim=page.locator('.ion-page:not(.ion-page-hidden):not(.ion-page-invisible)').filter({has:page.getByRole('button',{name:'Create Owner Account',exact:true})});
   const pin=claim.locator('.secret-input').nth(2).locator('input');
   await pin.fill('0012345678');
   await claim.getByRole('button',{name:'Show reset pin (10 digits)',exact:true}).click();
   assert.equal(await pin.inputValue(),'0012345678');
   assert.equal(await claim.locator('.secret-input').nth(3).locator('input').getAttribute('type'),'password');
   await claim.locator('ion-input').first().locator('input').fill('tester');
   await claim.locator('.secret-input').nth(0).locator('input').fill('é'.repeat(40));
   await claim.locator('.secret-input').nth(1).locator('input').fill('é'.repeat(40));
   await claim.getByRole('button',{name:'Create Owner Account',exact:true}).click();
   await claim.getByText('Password must be 8–64 UTF-8 bytes and cannot contain null characters.',{exact:true}).waitFor();
   await go('/controller-reset');
   const reset=page.locator('.secret-input:visible').last().locator('input');
   await reset.fill('0012345678');assert.equal(await reset.getAttribute('type'),'password');
  }
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
  await page.close();
 }
 console.log('Eight UX browser cases passed: independent secret reveal, exact password preservation, grouped navigation, guarded Cancel/backdrop, retained edits, and blank timing validation across themes and phone/tablet widths.');
} finally { await browser.close(); }
