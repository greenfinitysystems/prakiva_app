// Real Home route with local saved records and mocked controller responses.
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PRAKIVA_PLAYWRIGHT_MODULE||'playwright');
const fixture=JSON.parse(readFileSync('node_modules/.cache/reports-fixture.json','utf8'));
const browser=await chromium.launch({headless:true,...(process.env.PRAKIVA_BROWSER?{executablePath:process.env.PRAKIVA_BROWSER}:{})});
const luminance=rgb=>rgb.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
const contrast=(a,b)=>{const x=luminance(a.match(/[\d.]+/g).map(Number)),y=luminance(b.match(/[\d.]+/g).map(Number));return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
const base=process.env.PRAKIVA_UI_URL||'http://127.0.0.1:5211';
try {
 for(const skin of ['default','instrument','digital','aurora'])for(const colorScheme of ['light','dark'])for(const width of [390,1100]){
  const page=await browser.newPage({viewport:{width,height:1050},colorScheme,reducedMotion:'reduce'}),errors=[],assets=[],operations=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.url().includes('/assets/landing/'))assets.push({url:r.url(),status:r.status()});});
  const first={protocolVersion:'0.1',hardwareFamily:'ESP32-S3',firmwareVersion:'0.1.0',...fixture.controller,name:'Prakiva One',product:'Aquarium environment'},second={protocolVersion:'0.1',hardwareFamily:'ESP32-S3',firmwareVersion:'0.1.0',...fixture.controller,deviceId:'2'.repeat(32),name:'Prakiva Two · greenhouse & propagation bench',address:'192.168.29.15',product:'Custom environmental controller'};
  await page.route('**/api/v1',async route=>{
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'}});
   const packet=JSON.parse(route.request().postData());operations.push(packet.operation);
   const data=packet.operation==='get_device_info'?{device_id:first.deviceId}:packet.operation==='validate_session'?{session_valid:true}:packet.operation==='get_capabilities'?fixture.discovery:packet.operation==='get_configuration'?fixture.configuration:{resources:[],functions:[],procedures:[],events:{},clock_valid:true,unix_time:1800000000};
   await route.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},contentType:'application/json',body:JSON.stringify({request_id:packet.request_id,protocol_version:'0.1',status:'ok',data})});
  });
  await page.addInitScript(({skin,first,second,fixture})=>{
   localStorage.setItem('CapacitorStorage.prakiva.skin.v1',skin);
   localStorage.setItem('CapacitorStorage.prakiva.saved_controllers.v1',JSON.stringify([first,second]));
   localStorage.setItem(`CapacitorStorage.prakiva.session.v1.${first.deviceId}`,JSON.stringify({deviceId:first.deviceId,sessionToken:'b'.repeat(64),ownerUserId:'owner'}));
   localStorage.setItem(`CapacitorStorage.prakiva.controller-sync.v1.${first.deviceId}`,JSON.stringify({deviceId:first.deviceId,capabilities:fixture.discovery,configuration:fixture.configuration}));
   history.replaceState({usr:null,key:'home',idx:0},'','/home');
  },{skin,first,second,fixture});
  await page.goto(base);
  const home=page.locator('.landing-page:not(.ion-page-hidden):not(.ion-page-invisible)');
  await home.getByText('Ready to open',{exact:true}).waitFor();await home.getByText('Connect or sign in',{exact:true}).waitFor();
  assert.equal(await home.locator('.landing-controller-card').count(),2);
  const colors=await home.evaluate(el=>{const card=el.querySelector('.landing-controller-card'),hero=el.querySelector('.landing-hero');return {card:getComputedStyle(card).backgroundColor,cardText:getComputedStyle(el.querySelector('.landing-controller-name')).color,muted:getComputedStyle(el.querySelector('.landing-controller-product')).color,hero:getComputedStyle(hero).backgroundColor,heroText:getComputedStyle(el.querySelector('.landing-hero h1')).color};});
  assert(contrast(colors.card,colors.cardText)>=4.5,JSON.stringify({skin,colorScheme,colors}));
  assert(contrast(colors.card,colors.muted)>=4.5,JSON.stringify({skin,colorScheme,colors}));
  assert(contrast(colors.hero,colors.heroText)>=4.5,JSON.stringify({skin,colorScheme,colors}));
  assert.equal(await home.evaluate(el=>el.scrollWidth>el.clientWidth+2),false);
  const imageName=skin==='default'?(colorScheme==='dark'?'aurora':'default'):skin==='instrument'?'analog':skin;
  await page.waitForFunction(name=>performance.getEntriesByType('resource').some(e=>e.name.endsWith(`/assets/landing/hero-${name}.jpg`)),imageName);
  assert(assets.some(a=>a.url.endsWith(`hero-${imageName}.jpg`)&&a.status===200));
  await home.getByRole('button',{name:`Remove ${first.name}`,exact:true}).click();
  const confirmation=page.locator('ion-alert').filter({hasText:'Remove controller?'});await confirmation.getByRole('button',{name:'Cancel',exact:true}).click();await confirmation.waitFor({state:'hidden'});
  assert.equal(await home.locator('.landing-controller-card').count(),2,'Cancel cannot remove a controller or open it');
  mkdirSync('node_modules/.cache/home-ui',{recursive:true});await page.screenshot({path:`node_modules/.cache/home-ui/${skin}-${colorScheme}-${width}.png`});
  if(skin==='default'&&colorScheme==='light'&&width===390){
   await page.evaluate(async first=>{const {ControllerSessionStore}=await import('/src/services/controller-session-store.ts');await ControllerSessionStore.save({deviceId:first.deviceId,sessionToken:'b'.repeat(64),ownerUserId:'owner'});},first);
   await home.getByRole('button',{name:`Open ${first.name}`,exact:true}).click();await page.waitForURL('**/controller-dashboard');
   await page.goBack();await page.waitForURL('**/home');await home.getByRole('button',{name:'Add controller',exact:true}).click();await page.waitForURL('**/discovery');
  }
  assert.deepEqual(errors,[]);assert(!operations.some(op=>['set_configuration','reset_controller','logout'].includes(op)));
  await page.close();
 }
 // Empty and corrupt local storage stay actionable, with no automatic data deletion.
 const page=await browser.newPage({viewport:{width:320,height:950},reducedMotion:'reduce'});
 await page.addInitScript(()=>{localStorage.setItem('CapacitorStorage.prakiva.saved_controllers.v1','broken');history.replaceState({usr:null,key:'empty',idx:0},'','/home');});
 await page.goto(base);await page.getByRole('button',{name:'Try again',exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>localStorage.getItem('CapacitorStorage.prakiva.saved_controllers.v1')),'broken');
 await page.evaluate(()=>localStorage.setItem('CapacitorStorage.prakiva.saved_controllers.v1','[]'));
 await page.getByRole('button',{name:'Try again',exact:true}).click();await page.locator('.landing-empty').waitFor();
 assert.equal(await page.locator('.landing-page').evaluate(el=>el.scrollWidth>el.clientWidth+2),false);
 await page.close();
 console.log('17 Home browser cases passed: four themed local hero assets, phone/tablet layouts, saved controllers and status, separate remove/cancel, unlocked dashboard entry, discovery, and 320px empty/error recovery.');
} finally { await browser.close(); }
