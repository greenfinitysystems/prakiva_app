import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { PDFDocument } from 'pdf-lib';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),require=createRequire(import.meta.url),cache=new Map(),calls=[],saved=[];
const expanded=JSON.parse(execFileSync(process.env.PRAKIVA_PYTHON||'python',[path.join(root,'../prakiva_firmware/scripts/product_spec.py'),path.join(root,'../prakiva_firmware/tools/tests/fixtures/aquarium-product.json')],{encoding:'utf8'}));
const discovery={...expanded,product_contract_version:3,interfaces:[],device_id:'a'.repeat(32),controller:{product:'Aquarium',firmware_version:'1.0',hardware_family:'ESP32-S3',flash_mb:16,psram_mb:8},operations:{get_wifi_status:true,get_time_status:true,get_system_timing:true,get_network_monitor:true,get_ota_status:true}};
const controller={deviceId:discovery.device_id,name:'My aquarium — pH & CO₂',address:'192.0.2.1',httpPort:8080};
const diagnostics=JSON.parse(readFileSync(path.join(root,'../prakiva_firmware/tools/tests/system-diagnostics.json'),'utf8'));
const memory=new Map();globalThis.localStorage={getItem:key=>memory.get(key)??null,setItem:(key,value)=>memory.set(key,value),removeItem:key=>memory.delete(key)};
const configuration={functions:{ready:{source:'local password="SCRIPT_SECRET"; return {ok=true}',returns:{ok:'bool'},dependencies:[],sensor_dependencies:[],actuator_dependencies:[],resource_dependencies:[]}},events:{month_end:{kind:'schedule',conditions:[{minute:0,hour:8,day_of_month:31,clamp_to_month_end:true}]},ready:{kind:'function',source:{kind:'function',id:'ready',field:'ok'}}},user_resources:{incoming:{direction:'in',protocol:'http-get',path:'sample',secret_key:'ENDPOINT_SECRET',returns:{value:'float'}},outgoing:{direction:'out',protocol:'http-get',endpoint_uri:'http://user:URL_SECRET@example.test/api?token=QUERY_SECRET#hidden',returns:{},arguments:{command:'float'},request:{headers:[{name:'Authorization',value:'HEADER_SECRET'}],body_template:'BODY_SECRET'}}},app_configuration:{controls:{lighting:{channelPolicies:{white:'analog_curve'},curves:[{id:'white',points:[{x:0,y:0},{x:8,y:20},{x:12,y:90},{x:18,y:20},{x:24,y:0}]}],inlineConfigurations:{}},heater:{channelPolicies:{output:'event_control'},inlineConfigurations:{output:{flip_event:'ready',flip_value:1,flop_event:'month_end',flop_value:0,initial_value:0}}}},presentation:{capabilityLabels:{},channelColors:{'lighting:white':'#3b82f6'}}}};
for(const endpoint of Object.values(configuration.user_resources))endpoint.contract_version=2;
Object.assign(configuration.app_configuration,{format:'prakiva-control-configuration',schemaVersion:1,updatedAt:'2026-12-14T00:00:00Z'});
for(const [id,control]of Object.entries(configuration.app_configuration.controls))Object.assign(control,{capabilityId:id,sensorWidgets:{},profilesByControlId:{},workspace:null,curves:control.curves??[]});
const envelope={storage:'littlefs',configuration_exists:true,configuration_timestamp:1800000000,configuration_revision:7,active_configuration_revision:6,reboot_required:true,activation_state:'pending_reboot',configuration};
const boot={schema_version:1,start_ms:0,reset_reason:'SOFTWARE',reset_reason_code:3,outcome:'ok',completed:true,truncated:true,elapsed_ms:1500,entries:[{elapsed_ms:50,level:'info',stage:'resources',message:'Ready; password=LOG_SECRET'},{elapsed_ms:1500,level:'warning',stage:'sensors',message:'Some sensors unavailable'}]};
let identity=discovery.device_id,missingBoot=false,unauthenticated=false;
class ApiError extends Error {constructor(message,options={}){super(message);this.code=options.code;}}
const api={ControllerApiError:ApiError,getControllerCapabilities:async()=>({...discovery,device_id:identity}),getControllerConfiguration:async()=>{calls.push('get_configuration');return envelope;},controllerRequest:async(_address,_port,operation,fields)=>{
    calls.push(operation);assert.equal(fields.session_token,'SESSION_SECRET');
    if(unauthenticated&&operation==='get_last_boot_log')throw new ApiError('Expired',{code:'UNAUTHENTICATED'});
    if(missingBoot&&operation==='get_last_boot_log')throw new Error('Unavailable');
    return {data:operation==='get_system_diagnostics'?diagnostics:operation==='get_last_boot_log'?{available:true,boot_log:boot}:operation==='get_alerts'?{alerts:[{id:1,timestamp:1800000000,source:'sensor',code:'INVALID',message:'Authorization: Bearer ALERT_SECRET'}]}:{wifi_type:'STA',wifi_status:'connected',password:'EXTRA_SECRET',controller_cycle_seconds:8}};
}};
function load(file){
    if(file.endsWith('controller-api.ts'))return api;
    if(file.endsWith('controller-session-store.ts'))return {ControllerSessionStore:{load:async()=>({sessionToken:'SESSION_SECRET'})}};
    if(cache.has(file))return cache.get(file).exports;
    const module={exports:{}};cache.set(file,module);
    const source=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}});
    new Function('require','module','exports',source.outputText)(name=>name.endsWith('?url')?'bundled-font':name==='@capacitor/core'?{Capacitor:{getPlatform:()=> 'android'},registerPlugin:()=>({saveDocument:async options=>{saved.push(options);return{saved:true};}})}:name.startsWith('.')?load(path.resolve(path.dirname(file),`${name}.ts`)):require(name),module,module.exports);
    return module.exports;
}
const reports=load(path.join(root,'src/services/controller-reports.ts'));
const {reportTimestamp}=load(path.join(root,'src/services/report-model.ts'));
assert.equal(reportTimestamp('2026-12-31T20:30:12Z','Asia/Kolkata'),'01 Jan 2027, 02:00:12 UTC+05:30');
assert.match(reportTimestamp('2026-07-10T12:00:00Z','America/New_York'),/08:00:00 UTC-04:00/);
assert.match(reportTimestamp('2026-01-10T12:00:00Z','America/New_York'),/07:00:00 UTC-05:00/);
assert.match(reportTimestamp('2026-01-10T12:00:00Z','invalid-zone'),/12:00:00 UTC(?:\+00:00)?$/);

const definition=await reports.collectControllerReport(controller,'definition',()=>{});
const mqttConfig=structuredClone(configuration);
mqttConfig.mqtt_connections={local:{name:'Local broker',host:'192.0.2.20',port:1883,tls:false,username:'MQTT_USERNAME_SECRET',password:'MQTT_PASSWORD_SECRET',ca_certificate:'MQTT_CA_SECRET'}};
mqttConfig.user_resources.mqtt_feed={contract_version:2,direction:'in',protocol:'mqtt-json',mqtt:{connection_id:'local',topic:'lab/temperature'},returns:{value:'float'}};
const mqttDefinition=load(path.join(root,'src/services/report-definition.ts')).buildDefinitionReport(controller,discovery,{...envelope,configuration:mqttConfig},'2026-12-17T12:00:00Z','2026-12-17T12:00:00Z');
for(const secret of ['MQTT_USERNAME_SECRET','MQTT_PASSWORD_SECRET','MQTT_CA_SECRET'])assert(!JSON.stringify(mqttDefinition).includes(secret));
assert(JSON.stringify(mqttDefinition).includes('lab/temperature'));

assert.equal(definition.kind,'definition');assert.match(definition.coverage.join(' '),/pending reboot/);
assert(definition.sections.some(section=>section.chart?.points.length===5));
assert(definition.sections.some(section=>section.topology?.edges.some(edge=>edge.source==='function:ready'&&edge.target==='event:ready')));
assert.match(JSON.stringify(definition),/last day/);
for(const secret of ['SCRIPT_SECRET','ENDPOINT_SECRET','URL_SECRET','QUERY_SECRET','HEADER_SECRET','BODY_SECRET','SESSION_SECRET'])assert(!JSON.stringify(definition).includes(secret),secret);
const diagnostic=await reports.collectControllerReport(controller,'diagnostics',()=>{});
assert(diagnostic.sections.some(section=>section.meter));assert(diagnostic.sections.some(section=>section.bars));
assert(diagnostic.sections.some(section=>section.title==='Boot timeline'&&section.rows.length===2));
for(const secret of ['LOG_SECRET','ALERT_SECRET','EXTRA_SECRET','SESSION_SECRET'])assert(!JSON.stringify(diagnostic).includes(secret),secret);
assert(!calls.some(operation=>/acknowledge|set_|start_|clear|invoke/.test(operation)),'Reports must be read-only');
missingBoot=true;const partial=await reports.collectControllerReport(controller,'diagnostics',()=>{});assert.match(partial.coverage.join(' '),/Boot log: unavailable/);
unauthenticated=true;await assert.rejects(()=>reports.collectControllerReport(controller,'diagnostics',()=>{}),/Expired/);unauthenticated=false;
identity='b'.repeat(32);await assert.rejects(()=>reports.collectControllerReport(controller,'definition',()=>{}),/identity/);identity=discovery.device_id;
missingBoot=false;
const summary=await reports.collectControllerReport(controller,'diagnostics',()=>{},'summary');
assert.equal(summary.format,'summary');assert.equal(summary.summaryGroups.length,3);
assert(summary.summaryGroups.some(group=>group.rows.some(row=>row.length===2)));
assert(!JSON.stringify(summary).includes('LOG_SECRET'));
const {generateReportPdf}=load(path.join(root,'src/services/report-pdf.ts'));
writeFileSync(path.join(root,'node_modules/.cache/reports-fixture.json'),JSON.stringify({discovery,configuration:envelope,controller,boot,diagnostics}));
const fontBytes={logo:new Uint8Array(readFileSync(path.join(root,'public/assets/prakiva_logo.png'))),regular:new Uint8Array(readFileSync(path.join(root,'src/assets/report-fonts/NotoSans-Regular.ttf'))),bold:new Uint8Array(readFileSync(path.join(root,'src/assets/report-fonts/NotoSans-Bold.ttf')))};
const output=process.env.PRAKIVA_REPORT_TEST_OUTPUT??path.join(root,'node_modules/.cache/prakiva-report-tests');mkdirSync(output,{recursive:true});
for(const report of [definition,diagnostic,summary]){
    const result=await generateReportPdf(report,fontBytes),pdf=await PDFDocument.load(result.bytes);
    assert.equal(pdf.getPageCount(),result.pageCount);assert(result.pageCount>=(report.format==='summary'?3:4));assert.equal(pdf.getAuthor(),'PRAKIVA');
    assert(pdf.getPages().every(page=>[595,842].includes(Math.round(page.getWidth()))));
    assert.equal(pdf.getPages().reduce((sum,page)=>sum+(page.node.Annots()?.size()??0),0),report.format==='summary'?0:report.sections.length,'Detailed sections have clickable contents links');
    writeFileSync(path.join(output,`${report.format==='summary'?'summary':report.kind}.pdf`),result.bytes);writeFileSync(path.join(output,`${report.format==='summary'?'summary':report.kind}.json`),JSON.stringify(report));
}
// Stress the page breaker with a cell longer than a page and a title with non-ASCII glyphs.
const stress=structuredClone(diagnostic);stress.controllerName='Very long controller name '.repeat(4);stress.sections.push({title:'Long cell / Ω CO₂ °C',rows:[['Long identifier','long_word_'.repeat(500)],['Following row','TAIL_MARKER'] ]});
const stressResult=await generateReportPdf(stress,fontBytes);writeFileSync(path.join(output,'stress.pdf'),stressResult.bytes);assert(stressResult.pageCount>4);
const saver=load(path.join(root,'src/services/android-document-save.ts'));await saver.savePdfDocument(new Blob([new Uint8Array([37,80,68,70])],{type:'application/pdf'}),'report.pdf');assert.equal(saved[0].mimeType,'application/pdf');assert.equal(saved[0].filename,'report.pdf');assert.equal(saved[0].base64,'JVBERg==');
console.log('Reports passed: read-only collection, device identity, saved/reboot scope, redaction, graphs, partial failures, authenticated errors, embedded-font PDFs, long-cell pagination and Android PDF MIME.');

await assert.rejects(()=>saver.savePdfDocument(new Blob([]),'empty.pdf'),/1 byte/);
await assert.rejects(()=>saver.savePdfDocument(new Blob([new Uint8Array(16*1024*1024+1)]),'oversized.pdf'),/16 MiB/);
assert.equal(saved.length,1,'Invalid documents never open the native picker');
