// Real session storage and Home/Login logic; native authentication is mocked.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const preferences=new Map();
let failWrite=false;
const controller={deviceId:'a'.repeat(32),name:'Aquarium',address:'192.168.29.13',httpPort:8080};
const token='1'.repeat(64),nextToken='2'.repeat(64);
const saved={deviceId:controller.deviceId,sessionToken:token,ownerUserId:'owner'};
const key=`prakiva.session.v1.${controller.deviceId}`;
preferences.set(key,JSON.stringify(saved));
const compile=file=>ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
function runtime(){
    const cache=new Map();
    function load(file){
        if(cache.has(file))return cache.get(file).exports;
        const module={exports:{}};cache.set(file,module);
        const require=name=>name==='@capacitor/preferences'?{Preferences:{
            get:async({key})=>({value:preferences.get(key)??null}),
            set:async({key,value})=>{if(failWrite)throw new Error('Storage failed');preferences.set(key,value);},
            remove:async({key})=>preferences.delete(key),
        }}:load(path.resolve(path.dirname(file),name+'.ts'));
        new Function('require','module','exports',compile(file))(require,module,module.exports);return module.exports;
    }
    return {store:load(path.join(root,'src/services/controller-session-store.ts')).ControllerSessionStore,
        events:load(path.join(root,'src/services/controller-session-events.ts'))};
}
let app=runtime();assert(!app.store.isUnlocked(controller.deviceId,token));
await app.store.load(controller.deviceId);assert(!app.store.isUnlocked(controller.deviceId,token),'Reading preferences never unlocks');
await app.store.save(saved);assert(app.store.isUnlocked(controller.deviceId,token));
assert(!app.store.isUnlocked('another-device',token));
await app.store.save({...saved,sessionToken:nextToken});
assert(!app.store.isUnlocked(controller.deviceId,token)&&app.store.isUnlocked(controller.deviceId,nextToken));
assert(!await app.store.clearIfMatching(controller.deviceId,token));assert(app.store.isUnlocked(controller.deviceId,nextToken));
app.events.reportSessionInvalidation({address:controller.address,httpPort:8080,sessionToken:token});assert(app.store.isUnlocked(controller.deviceId,nextToken));
app.events.reportSessionInvalidation({address:controller.address,httpPort:8080,sessionToken:nextToken});assert(!app.store.isUnlocked(controller.deviceId,nextToken));
await app.store.save(saved);app=runtime();assert(!app.store.isUnlocked(controller.deviceId,token),'A new app run has no unlock proof');
failWrite=true;await assert.rejects(app.store.save(saved));failWrite=false;assert(!app.store.isUnlocked(controller.deviceId,token));
await app.store.save(saved);await app.store.clear(controller.deviceId);assert(!app.store.isUnlocked(controller.deviceId,token));
preferences.set(key,JSON.stringify(saved));app=runtime();

const same=(a,b)=>a&&b&&a.length===b.length&&a.every((value,index)=>Object.is(value,b[index]));
const settle=()=>new Promise(resolve=>setImmediate(resolve));
let pathname='/home',prompts=0,synchronizations=0,replacements=0,valid=true;
const navigation=[];
function page(name){
    const slots=[];let cursor=0,tree;
    const memo=(factory,deps)=>{const index=cursor++;if(!same(slots[index]?.deps,deps))slots[index]={deps,value:factory()};return slots[index].value;};
    const react={
        useState(initial){const index=cursor++;if(!(index in slots))slots[index]=typeof initial==='function'?initial():initial;return[slots[index],value=>{slots[index]=typeof value==='function'?value(slots[index]):value;}];},
        useRef:value=>memo(()=>({current:value}),[]),useMemo:memo,useCallback:(callback,deps)=>memo(()=>callback,deps),
        useEffect(callback,deps){const index=cursor++;if(!same(slots[index]?.deps,deps)){slots[index]?.cleanup?.();slots[index]={deps,cleanup:callback()};}},
    };
    const navigate=(destination,options)=>{navigation.push({destination,options});pathname=destination;};
    const require=module=>{
        if(module.endsWith('settings/SecretInput'))return{default:'SecretInput'};
        if(module==='react')return react;
        if(module==='react/jsx-runtime')return{jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})};
        if(module==='@ionic/react')return new Proxy({useIonViewWillEnter(callback,deps=[]){react.useCallback(callback,deps);}},{get:(target,key)=>target[key]??key});
        if(module==='react-router-dom')return{useLocation:()=>({pathname,state:{controller}}),useNavigate:()=>navigate};
        if(module==='@capacitor/core')return{Capacitor:{getPlatform:()=> 'android'}};
        if(module==='@capacitor/app')return{App:{}};
        if(module==='ionicons/icons'||module.endsWith('.css'))return{};
        if(module.endsWith('controller-session-store'))return{ControllerSessionStore:app.store};
        if(module.endsWith('controller-store'))return{ControllerStore:{loadAll:async()=>[controller]}};
        if(module.endsWith('controller-api'))return{
            ControllerApiError:class extends Error{},getDeviceInfo:async()=>({device_id:controller.deviceId}),validateOwnerSession:async()=>valid,
            authenticateOwner:async()=>({session_token:token,device_id:controller.deviceId}),
        };
        if(module.endsWith('controller-biometric-vault'))return{ControllerBiometricVault:{has:async()=>true,available:async()=>true,get:async()=>{++prompts;return{userId:'owner',password:'password'};}}};
        if(module.endsWith('controller-synchronization'))return{synchronizeControllerAfterLogin:async()=>{++synchronizations;return{capabilities:{capabilities:[]},configuration:{configuration_exists:true,configuration:{app_configuration:{}}}};}};
        if(module.endsWith('control-configuration-store'))return{isControlConfigurationDocument:()=>true,ControlConfigurationStore:{activateController(){},replaceWithControllerDocument(){++replacements;}}};
        throw new Error(`Unexpected import: ${module}`);
    };
    const module={exports:{}};
    new Function('require','module','exports','window',compile(path.join(root,`src/pages/${name}.tsx`)))(require,module,module.exports,{setTimeout:()=>0,clearTimeout:()=>{}});
    return{render(){cursor=0;tree=module.exports.default();return tree;},async flush(){for(let i=0;i<8;++i){this.render();await settle();}return tree;}};
}
function find(tree,predicate){if(!tree||typeof tree!=='object')return null;if(predicate(tree))return tree;for(const child of [tree.props?.children].flat(Infinity)){const result=find(child,predicate);if(result)return result;}return null;}
const login=page('ControllerLogin');await login.flush();assert.equal(prompts,0,'Inactive cached login cannot prompt');
const home=page('Home');let homeTree=await home.flush();find(homeTree,node=>node.props?.className==='prakiva-controller-item').props.onClick();await settle();
assert.equal(pathname,'/controller-login','A fresh run validates and synchronizes the saved session without a credential prompt');
await login.flush();assert.equal(prompts,0);assert.equal(pathname,'/controller-dashboard');assert(app.store.isUnlocked(controller.deviceId,token));
assert.equal(synchronizations,1);assert.equal(replacements,1);
pathname='/home';await login.flush();homeTree=await home.flush();find(homeTree,node=>node.props?.className==='prakiva-controller-item').props.onClick();await settle();
assert.equal(pathname,'/controller-dashboard');await login.flush();
assert.equal(prompts,0,'Home/theme navigation never prompts again');assert.equal(synchronizations,1,'Ordinary navigation preserves local drafts');assert.equal(replacements,1);
await app.store.clear(controller.deviceId);pathname='/home';await home.flush();assert(!app.store.isUnlocked(controller.deviceId,token));
// A second controller keeps its own authenticated token while switching back and forth.
const second={deviceId:'b'.repeat(32),sessionToken:nextToken,ownerUserId:'owner'};
await app.store.save(saved);await app.store.save(second);
assert(app.store.isUnlocked(saved.deviceId,token));assert(app.store.isUnlocked(second.deviceId,nextToken));
await app.store.clear(second.deviceId);assert(app.store.isUnlocked(saved.deviceId,token));assert(!app.store.isUnlocked(second.deviceId,nextToken));
// Missing credentials still trigger biometric login to mint a replacement session.
await app.store.clear(controller.deviceId);pathname='/home';await login.flush();pathname='/controller-login';await login.flush();
assert.equal(prompts,1);assert.equal(pathname,'/controller-dashboard');assert(app.store.isUnlocked(controller.deviceId,token));
console.log('Session unlock passed: saved-token reuse after fresh launch, independent controllers, biometric login when missing, Home/theme return without re-prompt/resync, logout, invalidation, replacement-token races and failed persistence.');
