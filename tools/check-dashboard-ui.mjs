// Actual Ionic dashboard routes with synthetic controllers only.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PRAKIVA_PLAYWRIGHT_MODULE||'playwright');
const fixture=JSON.parse(readFileSync('node_modules/.cache/reports-fixture.json','utf8'));
fixture.discovery.operations.get_debug=true;
Object.assign(fixture.configuration.configuration,{user_resources:{reading:{contract_version:2,direction:'in',protocol:'http-get',path:'/reading',secret_key:'test',returns:{value:'float'}}},functions:{doubled:{source:'return {value=resources.reading.value*2}',returns:{value:'float'},dependencies:[],sensor_dependencies:[],resource_dependencies:['reading'],actuator_dependencies:[]}},events:{},procedures:{}});
const browser=await chromium.launch({headless:true,...(process.env.PRAKIVA_BROWSER?{executablePath:process.env.PRAKIVA_BROWSER}:{})});
try{
 for(const skin of ['default','instrument','digital','aurora'])for(const width of [390,1100]){
    const page=await browser.newPage({viewport:{width,height:1100},reducedMotion:'reduce'}),errors=[],operations=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/api/v1',async route=>{
        if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'}});
        const packet=JSON.parse(route.request().postData());operations.push(packet.operation);
        const data=packet.operation==='get_capabilities'?fixture.discovery:packet.operation==='get_configuration'?fixture.configuration:packet.operation==='get_alerts'?{alerts:[]}:packet.operation==='validate_session'?{session_valid:true}:packet.operation==='get_debug'?{contract_version:1,active:false,state:'IDLE',physical_dispatch:false,lease_ms:300000}:{clock_valid:true,unix_time:1800000000,rtc_available:true,sync_source:'rtc',last_sync_unix:1800000000,schedule_offset_minutes:0,schedule_unix_time:1800000000,wifi_sta_connected:true};
        return route.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify({request_id:packet.request_id,protocol_version:'0.1',status:'ok',data})});
    });
    await page.addInitScript(({fixture,skin})=>{
        // Speed up only the informational 10/60-second polling intervals.
        const interval=window.setInterval.bind(window);
        window.setInterval=(callback,delay,...args)=>interval(callback,delay===10000||delay===60000?100:delay,...args);
        localStorage.setItem('CapacitorStorage.prakiva.skin.v1',skin);
        localStorage.setItem(`CapacitorStorage.prakiva.controller-sync.v1.${fixture.controller.deviceId}`,JSON.stringify({deviceId:fixture.controller.deviceId,capabilities:fixture.discovery,configuration:fixture.configuration}));
        localStorage.setItem(`CapacitorStorage.prakiva.session.v1.${fixture.controller.deviceId}`,JSON.stringify({deviceId:fixture.controller.deviceId,sessionToken:'b'.repeat(64),ownerUserId:'owner'}));
        history.replaceState({usr:{controller:fixture.controller},key:'dashboard',idx:0},'','/controller-dashboard');
    },{fixture,skin});
    await page.goto((process.env.PRAKIVA_UI_URL||'http://127.0.0.1:5211')+'/controller-dashboard');
    await page.locator('#controller-menu-trigger').waitFor();
    await page.getByRole('button',{name:'Graph',exact:true}).click();
    const node=page.locator('[data-node-id="function:doubled"]');await node.waitFor();
    const original=await node.evaluate(el=>el.style.left);await node.focus();await node.press('ArrowRight');
    assert.notEqual(await node.evaluate(el=>el.style.left),original);
    await page.waitForTimeout(350);
    const position=await page.evaluate(id=>JSON.parse(localStorage.getItem(`prakiva.dashboard-view.v1.${id}`)).positions['function:doubled'],fixture.controller.deviceId);
    assert(position);
    await page.locator('#controller-menu-trigger').click();await page.locator('ion-popover').getByText('Reports',{exact:true}).click();
    await page.waitForURL('**/controller-reports');await page.waitForTimeout(450);
    const count=()=>operations.filter(op=>op==='get_time_status'||op==='get_debug').length;
    const hidden=count();await page.waitForTimeout(450);assert.equal(count(),hidden,'Retained dashboard must stop clock/debug HTTP polling');
    await page.evaluate(async ({id,saved})=>{
        const {FunctionDraftStore}=await import('/src/services/function-configuration.ts');
        FunctionDraftStore.set(id,{...(FunctionDraftStore.get(id)??saved),draft_only:{source:'return {value=1.0}',returns:{value:'float'},dependencies:[],sensor_dependencies:[],resource_dependencies:[],actuator_dependencies:[]}});
    },{id:fixture.controller.deviceId,saved:fixture.configuration.configuration.functions});
    await page.goBack();await page.waitForURL('**/controller-dashboard');
    await page.locator('[data-node-id="function:draft_only"]').waitFor();
    await page.getByLabel('Diagram configuration').selectOption('controller');assert.equal(await page.locator('[data-node-id="function:draft_only"]').count(),0);
    await page.getByLabel('Diagram configuration').selectOption('phone');await page.locator('[data-node-id="function:draft_only"]').waitFor();
    const restored=await page.locator('[data-node-id="function:doubled"]').evaluate(el=>parseFloat(el.style.left));assert.equal(restored,position.x);
    await page.getByRole('button',{name:'List',exact:true}).click();assert.match(await page.locator('.dashboard-list').innerText(),/DRAFT[ _]ONLY/);
    await page.getByRole('button',{name:'Tiles',exact:true}).click();await page.waitForTimeout(200);assert(count()>hidden,'Returning resumes informational polling');
    assert.deepEqual(errors,[]);assert(!operations.some(op=>['set_configuration','set_capability','invoke_resource','invoke_procedure','reboot_controller'].includes(op)));
    await page.close();
 }
 console.log('Eight dashboard browser cases passed: graph/list/tiles, keyboard placement persistence, fresh drafts vs saved definitions, retained-page polling pause/resume, all themes and phone/tablet sizes.');
}finally{await browser.close();}
