// Optional browser regression check against a running app, using the real Ionic router.
// Run check:reports first to prepare synthetic data. See docs/reports.md for setup.
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),require=createRequire(import.meta.url);
const {chromium}=require(process.env.PRAKIVA_PLAYWRIGHT_MODULE||'playwright');
const fixture=JSON.parse(readFileSync(path.join(root,'node_modules/.cache/reports-fixture.json'),'utf8'));
const base=process.env.PRAKIVA_UI_URL||'http://127.0.0.1:5204';
const browser=await chromium.launch({headless:true,...(process.env.PRAKIVA_BROWSER?{executablePath:process.env.PRAKIVA_BROWSER}:{})});
let cases=0;
try {
    for(const skin of ['default','instrument','digital','aurora'])for(const colorScheme of ['light','dark'])for(const width of [390,1100]){
        const page=await browser.newPage({viewport:{width,height:950},colorScheme,reducedMotion:'reduce'}),errors=[];
        page.on('pageerror',error=>errors.push(error.message));
        await page.route('**/api/v1',async route=>{
            if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'}});
            const packet=JSON.parse(route.request().postData());
            const data=packet.operation==='get_system_diagnostics'?fixture.diagnostics:packet.operation==='get_last_boot_log'?{boot_log:fixture.boot}:packet.operation==='get_alerts'?{alerts:[]}:packet.operation==='get_capabilities'?fixture.discovery:packet.operation==='get_configuration'?fixture.configuration:packet.operation==='validate_session'?{session_valid:true}:{resources:[],functions:[],procedures:[],events:{},clock_valid:true,unix_time:1800000000,rtc_available:true,sync_source:'rtc',last_sync_unix:1800000000,schedule_offset_minutes:0,schedule_unix_time:1800000000,wifi_sta_connected:true};
            return route.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify({request_id:packet.request_id,protocol_version:'0.1',status:'ok',data})});
        });
        // A slow cold module load previously left the destination ion-page-invisible.
        await page.route('**/src/pages/ControllerReports.tsx',async route=>{await new Promise(resolve=>setTimeout(resolve,600));await route.continue();});
        await page.addInitScript(({fixture,skin})=>{
            const controller=fixture.controller;
            localStorage.setItem('CapacitorStorage.prakiva.skin.v1',skin);
            localStorage.setItem(`CapacitorStorage.prakiva.controller-sync.v1.${controller.deviceId}`,JSON.stringify({deviceId:controller.deviceId,capabilities:fixture.discovery,configuration:fixture.configuration}));
            localStorage.setItem(`CapacitorStorage.prakiva.session.v1.${controller.deviceId}`,JSON.stringify({deviceId:controller.deviceId,sessionToken:'b'.repeat(64),ownerUserId:'owner'}));
            history.replaceState({usr:{controller},key:'dashboard',idx:0},'','/controller-dashboard');
        },{fixture,skin});
        await page.goto(`${base}/controller-dashboard`);
        await page.locator('#controller-menu-trigger').waitFor();await page.waitForTimeout(600);
        const openReports=async()=>{
            await page.locator('#controller-menu-trigger').click();
            await page.locator('ion-popover').getByText('Reports',{exact:true}).click();
            const report=page.locator('.reports-page:not(.ion-page-invisible):not(.ion-page-hidden)');
            await report.waitFor();await report.getByText('Your system, documented.',{exact:true}).waitFor();
            await page.waitForFunction(()=>{const page=document.querySelector('.reports-page');return page&&getComputedStyle(page).opacity==='1'&&!page.classList.contains('ion-page-invisible');});
        };
        await openReports();
        if(skin==='default'&&colorScheme==='light'&&width===1100){
            const reports=page.locator('.reports-page');
            await reports.getByRole('button',{name:'Prepare report',exact:true}).first().click();
            await reports.getByText('Diagnostics Summary is ready',{exact:true}).waitFor({timeout:30000});
            assert.equal(await reports.locator('.report-summary-group').count(),3);
            assert(await reports.locator('.report-summary-row.is-paired').count()>0);
            const downloaded=page.waitForEvent('download');
            await reports.getByRole('button',{name:'Save PDF',exact:true}).click();
            assert.match((await downloaded).suggestedFilename(),/diagnostics-summary/);
            await reports.locator('ion-segment-button').filter({hasText:'Detailed'}).click();
            await reports.getByRole('button',{name:'Prepare report',exact:true}).first().click();
            await reports.getByText('System Diagnostics is ready',{exact:true}).waitFor({timeout:30000});
            assert.equal(await reports.locator('.report-summary-group').count(),0);
        }
        await page.locator('.reports-page').getByRole('button',{name:'Back to dashboard',exact:true}).click();
        await page.waitForURL('**/controller-dashboard');await page.waitForTimeout(400);
        await openReports();await page.goBack();await page.waitForURL('**/controller-dashboard');await page.locator('#controller-menu-trigger').waitFor({state:'visible'});await page.waitForTimeout(400);
        // Navigate to the real policy editor with a synthetic enabled lighting channel.
        await page.evaluate(async fixture=>{
            const store=await import('/src/services/control-configuration-store.ts');
            store.ControlConfigurationStore.activateController(fixture.discovery.device_id,fixture.configuration.configuration.app_configuration);
            store.ControlConfigurationStore.setChannelPolicy('lighting','white','analog_curve');
            store.ControlConfigurationStore.setChannelPolicy('lighting','red','analog_curve');
            store.ControlConfigurationStore.save();
        },fixture);
        await page.locator('.actuator-tile').filter({hasText:'LIGHTING FIXTURE'}).click();
        const picker=page.locator('.control-policy-page .graph-color-picker').first();await picker.locator('summary').waitFor({timeout:10000}).catch(async error=>{console.log('COLOUR ROUTE',page.url(),await page.locator('body').innerText(),errors);throw error;});
        assert.equal(await picker.getAttribute('open'),null);
        const foldedHeight=(await picker.boundingBox()).height;assert(foldedHeight<60);
        await picker.locator('summary').click();const blue=picker.getByRole('button',{name:'Blue',exact:true});await blue.waitFor();await blue.click();
        assert.equal(await picker.getAttribute('open'),null);assert.match(await picker.locator('summary').textContent(),/Blue/);
        assert.equal(await picker.locator('.graph-color-current').evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(59, 130, 246)');
        await picker.locator('summary').click();assert.equal(await picker.getByRole('button',{name:'Blue',exact:true}).getAttribute('aria-pressed'),'true');await picker.locator('summary').click();
        const controls=page.locator('.curve-editor-controls'),channel=controls.locator('ion-select'),presentation=controls.getByRole('radiogroup',{name:'Presentation'});
        await presentation.waitFor();
        assert(!/Channel|Presentation|Knob|Graph/.test(await controls.innerText()),'Selectors retain accessible names without visible field labels or legends');
        const alignment=await controls.evaluate(el=>{const a=el.querySelector('.curve-channel-field').getBoundingClientRect(),b=el.querySelector('.curve-switch-housing').getBoundingClientRect();return Math.abs((a.top+a.height/2)-(b.top+b.height/2));});
        assert(alignment<2,'The physical switch housing and dropdown must share a vertical center');
        const channelBox=await channel.boundingBox(),presentationBox=await presentation.boundingBox();
        assert(channelBox.x+channelBox.width<=presentationBox.x+2,'Channel and presentation are adjacent, not full-width stacked rows');
        assert.equal(await controls.evaluate(el=>el.scrollWidth>el.clientWidth+2),false);
        await presentation.getByRole('radio',{name:'Knob',exact:true}).click();
        await page.locator('.prakiva-fixed-knob-panel').waitFor();
        assert(await presentation.evaluate(el=>{const thumb=el.querySelector('.curve-switch-thumb').getBoundingClientRect(),circle=el.querySelector('.curve-switch-mark-knob').getBoundingClientRect(),graph=el.querySelector('.curve-switch-mark-graph').getBoundingClientRect();return thumb.left<=circle.left&&thumb.right>=circle.right&&thumb.right<graph.left;}),'Left handle covers the circle and reveals the graph');
        await presentation.getByRole('radio',{name:'Knob',exact:true}).press('ArrowRight');
        await page.waitForFunction(()=>document.querySelector('[data-mode="graph"]')?.getAttribute('aria-checked')==='true');
        await presentation.getByRole('radio',{name:'Knob',exact:true}).click();
        await channel.evaluate(el=>el.dispatchEvent(new CustomEvent('ionChange',{detail:{value:'red'},bubbles:true})));
        await page.waitForFunction(()=>document.querySelector('[data-mode="graph"]')?.getAttribute('aria-checked')==='true');
        await channel.evaluate(el=>el.dispatchEvent(new CustomEvent('ionChange',{detail:{value:'white'},bubbles:true})));
        await page.waitForFunction(()=>document.querySelector('[data-mode="knob"]')?.getAttribute('aria-checked')==='true');
        if(colorScheme==='dark'){
            mkdirSync('node_modules/.cache/physical-slider-preview',{recursive:true});
            await page.locator('.curve-individual-card').screenshot({path:`node_modules/.cache/physical-slider-preview/${skin}-${width}-knob.png`});
        }
        await presentation.getByRole('radio',{name:'Knob',exact:true}).press('End');
        await page.waitForFunction(()=>document.querySelector('[data-mode="graph"]')?.getAttribute('aria-checked')==='true');
        assert(await presentation.evaluate(el=>{const thumb=el.querySelector('.curve-switch-thumb').getBoundingClientRect(),circle=el.querySelector('.curve-switch-mark-knob').getBoundingClientRect(),graph=el.querySelector('.curve-switch-mark-graph').getBoundingClientRect();return thumb.left<=graph.left&&thumb.right>=graph.right&&thumb.left>circle.right;}),'Right handle covers the graph and reveals the circle');
        if(skin==='aurora'){
            const palette=await page.evaluate(()=>({bg:getComputedStyle(document.body).getPropertyValue('--ion-background-color').trim(),fg:getComputedStyle(document.body).getPropertyValue('--ion-text-color').trim()}));
            assert.equal(palette.bg,'#17191e');assert.equal(palette.fg,'#f2eee6');
            mkdirSync('node_modules/.cache/aurora-preview',{recursive:true});
            await controls.scrollIntoViewIfNeeded();await page.screenshot({path:`node_modules/.cache/aurora-preview/curve-${width}-${colorScheme}.png`});
        }
        assert.deepEqual(errors,[]);await page.close();cases++;
    }
    console.log(`${cases} actual-router browser cases passed: cold Reports entry, visible page/back controls, repeated entry/browser Back, colour swatches, adjacent channel/switch controls, keyboard operation and independent per-channel presentation in all four themes.`);
}finally{await browser.close();}
