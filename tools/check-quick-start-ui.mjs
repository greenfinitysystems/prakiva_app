import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PRAKIVA_PLAYWRIGHT_MODULE||'playwright');
const fixture=JSON.parse(readFileSync('node_modules/.cache/reports-fixture.json','utf8'));
fixture.discovery.function_capabilities={engine:'lua',max_instances:16,max_source_bytes:4096,max_return_fields:16,local_resources:[],sensor_ids:fixture.discovery.components.filter(c=>c.component_type==='sensor').map(c=>c.id),actuator_ids:[]};
Object.assign(fixture.discovery.operations,{get_functions:true,get_events:true,get_procedures:true,get_resources:true});
Object.assign(fixture.configuration.configuration,{user_resources:{},functions:{},events:{},procedures:{},sensor_sources:{},remote_actuators:{},ble_connections:{},user_sensors:{},user_actuators:{}});
fixture.configuration.configuration.app_configuration.controls={};
const browser=await chromium.launch({headless:true,...(process.env.PRAKIVA_BROWSER?{executablePath:process.env.PRAKIVA_BROWSER}:{})});
mkdirSync('node_modules/.cache/quick-start-ui',{recursive:true});
try {
for(const skin of ['default','instrument','digital','aurora'])for(const width of [390,1100]){
 const page=await browser.newPage({viewport:{width,height:1000},colorScheme:width===390?'light':'dark',reducedMotion:'reduce'}),errors=[],writes=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/v1',async route=>{
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'}});
  const packet=JSON.parse(route.request().postData());let data={};
  if(packet.operation==='validate_session')data={session_valid:true};
  else if(packet.operation==='get_capabilities')data=fixture.discovery;
  else if(packet.operation==='get_configuration')data=fixture.configuration;
  else if(packet.operation==='get_resources')data={resources:[]};
  if(/^(set_|prepare_|apply_|run_|invoke_|reboot)/.test(packet.operation))writes.push(packet.operation);
  await route.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},contentType:'application/json',body:JSON.stringify({request_id:packet.request_id,protocol_version:'0.1',status:'ok',data})});
 });
 await page.addInitScript(({fixture,skin})=>{
  const c=fixture.controller;localStorage.setItem('CapacitorStorage.prakiva.skin.v1',skin);
  localStorage.setItem(`CapacitorStorage.prakiva.controller-sync.v1.${c.deviceId}`,JSON.stringify({deviceId:c.deviceId,capabilities:fixture.discovery,configuration:fixture.configuration}));
  localStorage.setItem(`CapacitorStorage.prakiva.session.v1.${c.deviceId}`,JSON.stringify({deviceId:c.deviceId,sessionToken:'b'.repeat(64),ownerUserId:'owner'}));
  history.replaceState({usr:{controller:c},key:'quick-start-test',idx:0},'','/quick-start');
 },{fixture,skin});
 await page.goto(process.env.PRAKIVA_UI_URL||'http://127.0.0.1:5224');
 const ui=page.locator('.quick-start-page:not(.ion-page-hidden):not(.ion-page-invisible)');
 await ui.getByRole('heading',{name:'What would you like to build?'}).waitFor();
 await ui.locator('.quick-start-guide').first().waitFor();
 assert.equal(await ui.locator('.quick-start-guide').count(),7);
 await page.screenshot({path:`node_modules/.cache/quick-start-ui/${skin}-${width}-hub.png`,fullPage:true});
 await ui.getByRole('button',{name:'Start: Display a calculated value',exact:true}).click();
 await ui.getByLabel('Name',{exact:true}).fill('Practice temperature');
 await ui.getByRole('button',{name:'Next',exact:true}).click();
 await ui.getByLabel('Constant value',{exact:true}).fill('25');
 await ui.getByRole('button',{name:'Next',exact:true}).click();
 await ui.getByText('Review your setup',{exact:true}).waitFor();
 await ui.getByText('Generated Lua and declared permissions',{exact:true}).click();
 assert.match(await ui.locator('pre').innerText(),/return \{ value = input/);
 assert.equal(await ui.locator('.quick-start-workspace').evaluate(e=>e.scrollWidth>e.clientWidth+2),false);
 if(skin==='instrument')assert.equal(await ui.locator('pre').evaluate(e=>getComputedStyle(e).color),'rgb(48, 39, 26)');
 await page.screenshot({path:`node_modules/.cache/quick-start-ui/${skin}-${width}-review.png`,fullPage:true});
 await ui.getByRole('button',{name:'Cancel guide',exact:true}).click();
 const alert=page.locator('ion-alert').filter({hasText:'Discard this guide?'});
 await alert.getByRole('button',{name:'Cancel',exact:true}).click();
 await alert.waitFor({state:'hidden'});
 await ui.getByText('Review your setup',{exact:true}).waitFor();
 await ui.getByRole('button',{name:'Create and Save Locally',exact:true}).click();
 await ui.getByText('Ready to apply',{exact:true}).waitFor();
 const local=await page.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>!k.startsWith('CapacitorStorage.'))));
 assert.match(JSON.stringify(local),/practice_temperature_fn/);
 await ui.getByRole('button',{name:'Create something else',exact:true}).click();
 await ui.getByRole('heading',{name:'What would you like to build?'}).waitFor();
 const beforeCancel=await page.evaluate(()=>JSON.stringify(Object.fromEntries(Object.entries(localStorage).sort())));
 await ui.getByRole('button',{name:'Start: Display a calculated value',exact:true}).click();
 await ui.getByLabel('Name',{exact:true}).fill('Discarded practice');
 await ui.getByRole('button',{name:'Cancel guide',exact:true}).click();
 await page.locator('ion-alert').filter({hasText:'Discard this guide?'}).getByRole('button',{name:'Discard',exact:true}).click();
 await ui.getByRole('heading',{name:'What would you like to build?'}).waitFor();
 assert.equal(await page.evaluate(()=>JSON.stringify(Object.fromEntries(Object.entries(localStorage).sort()))),beforeCancel);
 await ui.getByRole('button',{name:'Back to dashboard',exact:true}).click();
 await page.waitForURL('**/controller-dashboard');
 await page.getByRole('button',{name:'Quick Start',exact:true}).click();
 await page.waitForURL('**/quick-start');
 await ui.locator('.quick-start-guide').first().waitFor();
 assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
 await page.close();
}
console.log('Quick Start UI passed: seven cards, review/generated Lua, discard protection, local save and repeat creation across four themes at phone/tablet sizes; no live writes.');
}finally{await browser.close();}

