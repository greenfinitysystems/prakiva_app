import assert from 'node:assert/strict';import {readFileSync,mkdirSync} from 'node:fs';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PRAKIVA_PLAYWRIGHT_MODULE||'playwright');
const fixture=JSON.parse(readFileSync('node_modules/.cache/reports-fixture.json','utf8'));
const base={contract_version:1,device_id:fixture.controller.deviceId,active:true,automation_stopped:true,layer:'user_configuration',stage:'build_capabilities',message:'Endpoint remote_temperature requires BLE, excluded by build.json',configuration_revision:7,user_configuration_bypassed:false,can_clear_user_configuration:true,can_bypass_once:true,embedded_product_requires_firmware:false,archive_present:false,saved_configuration_present:true,build:{schema_version:1,mandatory:['http','rtc'],transports:{ble:false},drivers:['ResourceSensorDriver','RemoteHttpActuatorDriver','ProcedureActuatorDriver','BinaryActuatorDriver']}};
const browser=await chromium.launch({headless:true,...(process.env.PRAKIVA_BROWSER?{executablePath:process.env.PRAKIVA_BROWSER}:{})});mkdirSync('node_modules/.cache/recovery-ui',{recursive:true});
try{for(const skin of ['default','instrument','digital','aurora'])for(const width of [390,1100]){
 let current=structuredClone(base),reboots=0;const repairs=[],errors=[];
 const page=await browser.newPage({viewport:{width,height:1000},reducedMotion:'reduce',colorScheme:width===390?'light':'dark'});page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/v1',async route=>{
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'}});
  const packet=JSON.parse(route.request().postData());let data={},status='ok';
  if(packet.operation==='validate_session')data={device_id:current.device_id,session_valid:true,recovery_active:current.active};
  else if(packet.operation==='get_recovery_status')data=current;
  else if(packet.operation==='repair_configuration'){
   assert.equal(packet.session_token,'b'.repeat(64));assert.equal(packet.expected_revision,current.configuration_revision);assert.equal(packet.confirmation,'REPAIR USER CONFIGURATION');repairs.push(packet.action);
   if(packet.action==='clear_user_configuration')current={...current,configuration_revision:0,archive_present:true,saved_configuration_present:false,can_bypass_once:false,can_clear_user_configuration:false};
   data={...current,reboot_required:true};
  }else if(packet.operation==='reboot_controller'){reboots++;data={reboot_scheduled:true};current={...current,active:false,automation_stopped:false};}
  else if(packet.operation==='get_capabilities'){if(current.active){status='error';data={};}else data=fixture.discovery;}
  else if(packet.operation==='get_configuration')data={...fixture.configuration,configuration_exists:false,configuration_revision:0,active_configuration_revision:0,configuration_timestamp:0,reboot_required:false,configuration:null};
  else if(packet.operation==='get_device_info')data={device_id:current.device_id};
  else if(packet.operation==='set_configuration')throw new Error('Local reset must not write controller configuration');
  await route.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},contentType:'application/json',body:JSON.stringify({request_id:packet.request_id,protocol_version:'0.1',status,data,...(status==='error'?{error:{code:'CONTROLLER_RECOVERY_REQUIRED',message:'Open recovery'}}:{})})});
 });
 await page.addInitScript(({fixture,skin})=>{const c=fixture.controller;localStorage.setItem('CapacitorStorage.prakiva.skin.v1',skin);localStorage.setItem(`CapacitorStorage.prakiva.session.v1.${c.deviceId}`,JSON.stringify({deviceId:c.deviceId,sessionToken:'b'.repeat(64),ownerUserId:'owner'}));localStorage.setItem('unrelated-phone-draft','keep');localStorage.setItem('prakiva.configuration.local.v1.'+c.deviceId,'old malformed phone document');history.replaceState({usr:{controller:c},key:'recovery-ui',idx:0},'','/controller-dashboard');},{fixture,skin});
 await page.goto(process.env.PRAKIVA_UI_URL||'http://127.0.0.1:5224');await page.waitForURL('**/controller-recovery');
 const ui=page.locator('.controller-recovery-page:not(.ion-page-hidden):not(.ion-page-invisible)');
 await ui.getByText(base.message,{exact:true}).waitFor();assert.equal(repairs.length,0);assert.equal(reboots,0);
 assert.equal(await ui.locator('.settings-shell').evaluate(e=>e.scrollWidth>e.clientWidth+2),false);
 await page.screenshot({path:`node_modules/.cache/recovery-ui/${skin}-${width}.png`});
 await ui.getByRole('button',{name:'Clear user configuration',exact:true}).click();const clear=page.locator('ion-alert').filter({hasText:'Clear user configuration?'});await clear.getByRole('button',{name:'Cancel',exact:true}).click();await clear.waitFor({state:'hidden'});assert.equal(repairs.length,0);
 await ui.getByRole('button',{name:'Bypass for one boot',exact:true}).click();await page.locator('ion-alert').filter({hasText:'Bypass for one boot?'}).getByRole('button',{name:'Prepare bypass',exact:true}).click();await ui.getByText('One-boot bypass prepared.',{exact:false}).waitFor();assert.deepEqual(repairs,['bypass_once']);assert.equal(reboots,0);
 await ui.getByRole('button',{name:'Clear user configuration',exact:true}).click();await page.locator('ion-alert').filter({hasText:'Clear user configuration?'}).getByRole('button',{name:'Clear user configuration',exact:true}).click();await ui.getByText('User configuration quarantined.',{exact:false}).waitFor();assert.deepEqual(repairs,['bypass_once','clear_user_configuration']);assert.equal(reboots,0);
 await ui.getByRole('button',{name:'Reboot controller',exact:true}).click();await page.locator('ion-alert').filter({hasText:'Reboot controller?'}).getByRole('button',{name:'Reboot',exact:true}).click();await ui.getByText('Reboot acknowledged.',{exact:false}).waitFor();assert.equal(reboots,1);
 await ui.getByRole('button',{name:'Refresh',exact:true}).click();await ui.getByText('Startup is healthy',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>localStorage.getItem('unrelated-phone-draft')),'keep');await page.evaluate(({id})=>{localStorage.setItem('prakiva.ble-connections.v1.'+id,'old unavailable BLE draft');localStorage.setItem('prakiva.function-draft.v1.'+id,'old script draft');},{id:fixture.controller.deviceId});
 await ui.getByRole('button',{name:'Open Maintenance',exact:true}).click();await page.waitForURL('**/controller-maintenance');
 const maintenance=page.locator('.ion-page:not(.ion-page-hidden):not(.ion-page-invisible)');
 await maintenance.locator('details').filter({has:page.locator('ion-item').filter({hasText:'Reset local configuration'})}).locator('summary').click();
 await maintenance.locator('ion-item').filter({hasText:'Reset local configuration'}).click();
 await page.locator('ion-alert').filter({hasText:'Reset local configuration?'}).getByRole('button',{name:'Reset and synchronize',exact:true}).click();
 await page.waitForURL('**/controller-dashboard');
 assert.equal(await page.evaluate(id=>localStorage.getItem('prakiva.ble-connections.v1.'+id),fixture.controller.deviceId),null);
 assert.equal(await page.evaluate(id=>localStorage.getItem('prakiva.function-draft.v1.'+id),fixture.controller.deviceId),null);
 assert.equal(await page.evaluate(()=>localStorage.getItem('unrelated-phone-draft')),'keep');
 assert.deepEqual(errors,[]);await page.close();
}console.log('Recovery UI passed: authenticated automatic routing, diagnosis/build capability ceiling, explicit cancel/repair/reboot, healthy refresh and preserved phone drafts across four themes at phone/tablet sizes.');}finally{await browser.close();}
