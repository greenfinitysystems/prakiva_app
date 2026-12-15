// Real Settings selection/persistence and shared sensor components; no controller writes.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PRAKIVA_PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,...(process.env.PRAKIVA_BROWSER?{executablePath:process.env.PRAKIVA_BROWSER}:{})});
const luminance=rgb=>rgb.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
const contrast=(a,b)=>{const x=luminance(a.match(/[\d.]+/g).map(Number)),y=luminance(b.match(/[\d.]+/g).map(Number));return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
try {
 for(const colorScheme of ['light','dark'])for(const width of [320,390,1100]){
  const page=await browser.newPage({viewport:{width,height:1100},colorScheme,reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>history.replaceState({usr:null,key:'theme',idx:0},'','/settings'));
  await page.goto(process.env.PRAKIVA_UI_URL||'http://127.0.0.1:5211');
  assert.equal(await page.locator('ion-radio').count(),4);
  await page.locator('ion-radio[value="aurora"]').click();
  await page.waitForFunction(()=>document.documentElement.dataset.prakivaSkin==='aurora');
  await page.reload();
  await page.waitForFunction(()=>document.documentElement.dataset.prakivaSkin==='aurora');
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('ion-palette-dark')),false);
  await page.evaluate(async()=>{
   const reactModule=await import('/node_modules/.vite/deps/react.js'),domModule=await import('/node_modules/.vite/deps/react-dom_client.js');
   const React=reactModule.default??reactModule,createRoot=(domModule.default??domModule).createRoot;
   const {default:Widget}=await import('/src/components/sensor-widgets/SensorWidgetRenderer.tsx');
   const mount=document.createElement('div');mount.id='theme-widget-preview';mount.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:16px;padding:14px;';
   document.querySelector('ion-content').append(mount);
   createRoot(mount).render(React.createElement(React.Fragment,null,...['gauge','linear','text','percentage'].map((widget,i)=>React.createElement(Widget,{key:widget,widget,title:'Water temperature',min:0,max:100,value:43.2,unit:'C',precision:1,status:i===3?'stale':'valid'}))));
  });
  const widgets=page.locator('#theme-widget-preview');await widgets.locator('.sensor-lcd-screen').first().waitFor();
  const colors=await widgets.evaluate(el=>{
   const style=selector=>getComputedStyle(el.querySelector(selector));
   return {face:style('.prakiva-dial-face').fill,label:style('.prakiva-dial-number').fill,lcd:style('.sensor-lcd-screen').backgroundColor,ink:style('.sensor-lcd-screen').color};
  });
  assert(contrast(colors.face,colors.label)>=4.5,JSON.stringify(colors));
  assert(contrast(colors.lcd,colors.ink)>=4.5,JSON.stringify(colors));
  assert.equal(await widgets.evaluate(el=>el.scrollWidth>el.clientWidth+2),false);
  mkdirSync('node_modules/.cache/aurora-preview',{recursive:true});
  await widgets.scrollIntoViewIfNeeded();await page.screenshot({path:`node_modules/.cache/aurora-preview/widgets-${width}-${colorScheme}.png`});
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Six Aurora browser cases passed: actual theme selection, restart persistence, fixed palette in light/dark system modes, all four sensor widgets, readable dial/display contrast and 320/390/1100px layouts.');
} finally { await browser.close(); }
