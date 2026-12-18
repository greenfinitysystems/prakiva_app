/** Goal-oriented creation produces ordinary controller-scoped drafts, never live commands. */
import type { SensorWidgetType } from '../config/controller-capabilities';
import type { ControllerSynchronizationSnapshot } from './controller-synchronization-store';
import { ControlConfigurationStore, type ControlConfigurationDocument, type StoredControlConfiguration } from './control-configuration-store';
import { UserComponentDraftStore, loadUserComponents, projectUserComponents, parseUserComponents, type UserComponents } from './user-component-configuration';
import { FunctionDraftStore, parseFunctions, validateFunctionGraph, type FunctionDefinitions } from './function-configuration';
import { ResourceDraftStore, type ResourceDeclarations } from './resource-draft-store';
import { resourceDeclarations, isRecord, actuatorBindingValid } from './resource-bindings';
import { SensorSourceConfigurationStore, parseSensorSources, type SensorSourceConfiguration } from './sensor-source-configuration-store';
import { RemoteActuatorConfigurationStore, parseRemoteActuators, type RemoteActuatorDraft } from './remote-actuator-configuration-store';
import { EventDraftStore, parseEvents, validateEvents, type EventDefinitions } from './event-configuration';
import { ProcedureDraftStore, parseProcedures, validateProcedureReferences, type ProcedureDefinitions } from './procedure-configuration';
import { validateEndpoint, validateEndpointResponseReferences } from './endpoint-contract';
import { effectiveSensorSources, validateResourceValuePolicies } from './channel-contract';
import { productSensors } from './product-definition';
import { validateConfigurationBudget } from './configuration-budget';
import { CONFIGURATION_SYNC_STATE_KEY, markLocalConfigurationPending } from './configuration-apply';
import { BleConnectionDraftStore, parseBleConnections, validateBleReferences, type BleConnections } from './ble-connections';
import { validateHardwareBinding, type HardwareBinding } from './hardware-configuration';

export type QuickStartKind = 'display' | 'calculate' | 'input' | 'output' | 'threshold' | 'pulse' | 'external';
export interface QuickStartDraft {
    kind: QuickStartKind; name: string; id: string; widget: SensorWidgetType; unit: string; min: number; max: number;
    source: string; scale: number; offset: number; constant: number;
    target: string; hardware?: HardwareBinding; destination: string;
    lower: number; upper: number; onWhen: 'below' | 'above';
    duration: number; pause: number; repeats: number;
    direction: 'in' | 'out'; protocol: 'http-get' | 'http-post' | 'ble-json';
    url: string; path: string; secret: string; field: string; connection: string; interval: number; freshness: number;
}
export interface QuickStartModel {
    snapshot: ControllerSynchronizationSnapshot; controls: ControlConfigurationDocument; components: UserComponents;
    functions: FunctionDefinitions; resources: ResourceDeclarations; sources: SensorSourceConfiguration;
    destinations: Record<string, RemoteActuatorDraft>; events: EventDefinitions; procedures: ProcedureDefinitions; connections: BleConnections;
}
export interface ValueChoice { key: string; label: string; kind: 'sensor' | 'function' | 'endpoint'; id: string; field: string; type: string }
export interface QuickStartPlan { model: QuickStartModel; changes: string[]; chain: string[]; reboot: boolean; next: string; replaces?: string }
const clone = <T,>(v: T): T => structuredClone(v);
const identifier = (s: string) => /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(s) && !['__proto__', 'prototype', 'constructor'].includes(s);
const journalKey = (id: string) => `prakiva.quick-start-commit.v1.${id}`;
type Before = { key: string; value: string | null }[];
function restore(before: Before): void { for (const entry of before) { if (entry.value === null) localStorage.removeItem(entry.key); else localStorage.setItem(entry.key, entry.value); } }
/** Recover an interrupted multi-store local save before showing any guide. */
export function recoverQuickStart(deviceId: string): void {
    const raw = localStorage.getItem(journalKey(deviceId));
    if (!raw) return;
    const before: unknown = JSON.parse(raw);
    if (!Array.isArray(before) || !before.every(e => isRecord(e) && typeof e.key === 'string' && (e.value === null || typeof e.value === 'string'))) throw new Error('Quick Start recovery data is invalid. Review local configuration before applying.');
    // A journal is local data, so still restrict recovery to this controller's known stores.
    const allowed = new Set(draftKeys(deviceId));
    if (before.some(e => !allowed.has(e.key))) throw new Error('Quick Start recovery refers to an unrelated draft.');
    restore(before as Before); localStorage.removeItem(journalKey(deviceId));
}
function draftKeys(id: string) {
    return [UserComponentDraftStore.storageKey(id), FunctionDraftStore.storageKey(id), ResourceDraftStore.storageKey(id),
        SensorSourceConfigurationStore.storageKey(id), RemoteActuatorConfigurationStore.storageKey(id), EventDraftStore.storageKey(id),
        ProcedureDraftStore.storageKey(id), ControlConfigurationStore.storageKey(id), CONFIGURATION_SYNC_STATE_KEY];
}
export function loadQuickStart(snapshot: ControllerSynchronizationSnapshot): QuickStartModel {
    const id = snapshot.deviceId;
    const hadJournal = localStorage.getItem(journalKey(id)) !== null;
    recoverQuickStart(id);
    const config = snapshot.configuration.configuration ?? {};
    ControlConfigurationStore.activateController(id, config.app_configuration);
    if (hadJournal) ControlConfigurationStore.reloadSavedDocument();
    if (ControlConfigurationStore.hasUnsavedChanges()) throw new Error('Save or discard your open control-editor changes before starting Quick Start.');
    const components = loadUserComponents(snapshot.capabilities, config, id);
    const projected = projectUserComponents(snapshot.capabilities, components);
    return {
        snapshot: clone(snapshot), controls: ControlConfigurationStore.getSavedDocument(), components,
        functions: FunctionDraftStore.get(id) ?? parseFunctions(config.functions),
        resources: ResourceDraftStore.get(id) ?? resourceDeclarations(config.user_resources),
        sources: effectiveSensorSources(productSensors(projected), parseSensorSources(config.sensor_sources), SensorSourceConfigurationStore.getAll(id)),
        destinations: { ...parseRemoteActuators(config.remote_actuators), ...RemoteActuatorConfigurationStore.getAll(id) },
        events: EventDraftStore.get(id) ?? parseEvents(config.events), procedures: ProcedureDraftStore.get(id) ?? parseProcedures(config.procedures),
        connections: BleConnectionDraftStore.get(id) ?? parseBleConnections(config.ble_connections),
    };
}
export function quickStartFingerprint(model: QuickStartModel): string { return JSON.stringify(model); }
export function valueChoices(model: QuickStartModel): ValueChoice[] {
    const product = projectUserComponents(model.snapshot.capabilities, model.components);
    return [
        ...product.capabilities.filter(c => c.kind === 'sensor').flatMap(c => c.channels.map(ch => ({key: `sensor:${ch.binding.component_id}`, label: `${c.name} · ${ch.unit || 'value'}`, kind: 'sensor' as const, id: ch.binding.component_id, field: 'value', type: 'float'}))),
        ...Object.entries(model.functions).flatMap(([id,d]) => Object.entries(d.returns).filter(([,t]) => ['float','int'].includes(t)).map(([field,type]) => ({key:`function:${id}:${field}`,label:`${id} · ${field}`,kind:'function' as const,id,field,type}))),
        ...Object.entries(model.resources).flatMap(([id,d]) => Object.entries(isRecord(d.returns)?d.returns:{}).filter(([,t]) => ['float','int'].includes(String(t))).map(([field,t]) => ({key:`endpoint:${id}:${field}`,label:`${id} · ${field}`,kind:'endpoint' as const,id,field,type:String(t)}))),
    ];
}
export function stateChannels(model: QuickStartModel, binary = false) {
    return projectUserComponents(model.snapshot.capabilities, model.components).capabilities.filter(c => c.kind === 'actuator').flatMap(c => c.channels.filter(ch => ch.valueType !== 'trigger' && (!binary || ch.valueType === 'binary')).map(ch => ({key: `${c.id}:${ch.id}`,label:`${c.name} · ${ch.label}`,capability:c.id,channel:ch})));
}
export function suggestedId(name: string): string { return name.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9_]+/g,'_').replace(/^_+|_+$/g,'').replace(/^[0-9]/,'item_$&').slice(0,48) || 'my_item'; }
export function newQuickStart(kind: QuickStartKind): QuickStartDraft {
    return {kind,name:'',id:'',widget:'text',unit:'',min:0,max:100,source:'',scale:1,offset:0,constant:25,target:'',destination:'hardware',lower:20,upper:25,onWhen:'below',duration:1000,pause:500,repeats:1,direction:'in',protocol:'http-post',url:'',path:'',secret:'',field:'value',connection:'',interval:10,freshness:60};
}
function ensureNew(id: string, dictionaries: Record<string,unknown>[]): void {
    if (!identifier(id)) throw new Error('Use an ID starting with a letter, followed by letters, digits or underscores (up to 64 characters).');
    if (dictionaries.some(d => Object.hasOwn(d,id))) throw new Error(`The ID “${id}” is already used. Choose a different permanent ID.`);
}
function control(model: QuickStartModel, id: string): StoredControlConfiguration {
    return model.controls.controls[id] ??= {capabilityId:id,channelPolicies:{},sensorWidgets:{},curves:[],inlineConfigurations:{},workspace:null,profilesByControlId:{}};
}
function setPolicy(model: QuickStartModel, cap: string, ch: string, type: 'manual_binary'|'event_control', settings: Record<string,unknown>) {
    const entry = control(model,cap);entry.channelPolicies[ch]=type;entry.inlineConfigurations[ch]=settings;
}
function addSensor(model: QuickStartModel,d:QuickStartDraft,source?:{resource_id:string;return_field:string}) {
    if (d.widget === 'none') throw new Error('Choose a display so the sensor appears on your dashboard.');
    model.components.user_sensors[d.id]={capability_id:d.id,name:d.name.trim(),unit:d.unit,min:d.min,max:d.max,...(d.kind==='input'?{hardware:d.hardware}:{})};
    control(model,d.id).sensorWidgets.value=d.widget;
    if(source)model.sources[d.id]=source;
}
function requireUserCapacity(model: QuickStartModel, sensor: boolean): void {
    const caps = model.snapshot.capabilities.user_component_capabilities;
    const limit = isRecord(caps) ? caps[sensor?'max_sensors':'max_actuators'] : undefined;
    const count=Object.keys(model.components[sensor?'user_sensors':'user_actuators']).length;
    if(typeof limit!=='number'||count>=limit)throw new Error(sensor?'This controller has no room for another user sensor.':'This controller has no room for another user actuator.');
}
export function planQuickStart(base: QuickStartModel, d: QuickStartDraft): QuickStartPlan {
    const model=clone(base),product=projectUserComponents(model.snapshot.capabilities,model.components);
    const changes:string[]=[],chain:string[]=[];let reboot=false,replaces:string|undefined;
    const allIds=[Object.fromEntries(product.components.map(c=>[c.id,true])),Object.fromEntries(product.capabilities.map(c=>[c.id,true])),model.functions,model.resources,model.events,model.procedures, isRecord(product.procedures)?product.procedures:{}];
    if (d.kind!=='display') {ensureNew(d.id,allIds);if(!d.name.trim())throw new Error('Give this automation a name you will recognize.');}
    const measurement=['calculate','input','external'].includes(d.kind);
    if(measurement){requireUserCapacity(model,true);if(!Number.isFinite(d.min)||!Number.isFinite(d.max)||d.min>=d.max)throw new Error('Display maximum must be greater than minimum.');}
    if(d.kind==='display'){
        const [cap,ch]=d.target.split(':');const existing=product.capabilities.find(c=>c.id===cap&&c.kind==='sensor');
        if(!existing?.channels.some(c=>c.id===ch))throw new Error('Choose a sensor on this controller.');
        if(d.widget==='none')throw new Error('Choose a display.');control(model,cap).sensorWidgets[ch]=d.widget;
        changes.push(`Show ${existing.name} using the selected display`);chain.push(existing.name,'Dashboard display');
    }else if(d.kind==='calculate'){
        if(!product.operations?.get_functions||!product.function_capabilities)throw new Error('This controller does not advertise Lua functions.');
        const fn=`${d.id}_fn`;ensureNew(fn,allIds);
        const source=valueChoices(base).find(s=>s.key===d.source);
        if(d.source && !source)throw new Error('Choose an available numeric input.');
        if(![d.scale,d.offset,d.constant].every(Number.isFinite))throw new Error('Enter finite calculation values.');
        const read=source ? `${source.kind==='sensor'?'sensors':source.kind==='function'?'functions':'resources'}[${JSON.stringify(source.id)}][${JSON.stringify(source.field)}]` : String(d.constant);
        model.functions[fn]={source:`local input = ${read}\nreturn { value = input * (${d.scale}) + (${d.offset}) }`,returns:{value:'float'},dependencies:source?.kind==='function'?[source.id]:[],sensor_dependencies:source?.kind==='sensor'?[source.id]:[],resource_dependencies:source?.kind==='endpoint'?[source.id]:[],actuator_dependencies:[]};
        addSensor(model,d,{resource_id:`function:${fn}`,return_field:'value'});reboot=true;
        changes.push(`Create function ${fn} (value: float)`,`Create sensor ${d.name.trim()} and its source/display`);chain.push(source?.label??`Constant ${d.constant}`,`× ${d.scale} + ${d.offset}`,d.name.trim());
    }else if(d.kind==='input'){
        if(!d.hardware)throw new Error('Choose a driver and assign its approved input resource.');
        validateHardwareBinding(product,d.hardware,true,undefined);addSensor(model,d);reboot=true;
        changes.push(`Create hardware sensor ${d.name.trim()} (${d.hardware.driver})`);chain.push(Object.values(d.hardware.resources).join(', '),d.hardware.driver,d.name.trim());
    }else if(d.kind==='output'){
        requireUserCapacity(model,false);
        if(d.destination==='hardware'){
            if(!d.hardware)throw new Error('Choose a binary output driver and resource.');
            validateHardwareBinding(product,d.hardware,false,'binary');
        }else if(!actuatorBindingValid({resource_id:d.destination},model.resources))throw new Error('Choose an OUT endpoint with an actuator command argument and all required arguments supplied.');
        model.components.user_actuators[d.id]={capability_id:d.id,name:d.name.trim(),unit:'',min:0,max:1,value_type:'binary',safe_value:0,...(d.destination==='hardware'?{hardware:d.hardware}:{})};
        if(d.destination!=='hardware')model.destinations[d.id]={resource_id:d.destination};
        setPolicy(model,d.id,'output','manual_binary',{manualOn:false});reboot=true;
        changes.push(`Create binary actuator ${d.name.trim()}`, 'Configure Manual ON/OFF, initially OFF, safe value 0');chain.push('Manual OFF',d.name.trim(),d.destination==='hardware'?Object.values(d.hardware!.resources).join(', '):d.destination);
    }else if(d.kind==='threshold'||d.kind==='pulse'){
        const selected=stateChannels(base,d.kind==='pulse').find(c=>c.key===d.target);if(!selected)throw new Error('Choose a compatible actuator channel.');
        const {capability,channel}=selected;
        if(d.kind==='threshold'){
            if(!channel.supportedPolicies.includes('event_control')||!product.operations?.get_events)throw new Error('This channel does not support event control.');
            const source=valueChoices(base).find(s=>s.key===d.source);if(!source)throw new Error('Choose a numeric measurement to control from.');
            if(!Number.isFinite(d.lower)||!Number.isFinite(d.upper)||d.lower>=d.upper)throw new Error('Upper limit must be greater than lower limit.');
            const low=`${d.id}_low`,high=`${d.id}_high`;ensureNew(low,allIds);ensureNew(high,allIds);
            const ref={kind:source.kind,id:source.id,field:source.field};const rearm=d.lower/2+d.upper/2;
            model.events[low]={kind:'threshold',name:`${d.name.trim()} · low`,source:ref,condition:'below',threshold:d.lower,rearm,fire_initial:true};
            model.events[high]={kind:'threshold',name:`${d.name.trim()} · high`,source:ref,condition:'above',threshold:d.upper,rearm,fire_initial:true};
            replaces=control(model,capability).channelPolicies[channel.id];
            setPolicy(model,capability,channel.id,'event_control',{flip_event:d.onWhen==='below'?low:high,flop_event:d.onWhen==='below'?high:low,flip_value:1,flop_value:0,initial_value:0});
            changes.push(`Create events ${low} and ${high}`,`Set ${selected.label} to Event control (initially OFF)`);chain.push(source.label,`${d.lower} / ${d.upper}`,selected.label);
        }else{
            if(!product.operations?.get_procedures)throw new Error('This controller does not advertise procedures.');
            if(!Number.isInteger(d.duration)||d.duration<1||d.duration>60000||!Number.isInteger(d.pause)||d.pause<0||d.pause>60000||!Number.isInteger(d.repeats)||d.repeats<1||d.repeats>10)throw new Error('Pulse duration: 1–60000 ms; gap: 0–60000 ms; repetitions: 1–10.');
            model.procedures[d.id]={source:`for i = 1, ${d.repeats} do\n  ctrl.set(${JSON.stringify(capability)}, ${JSON.stringify(channel.id)}, 1.0)\n  ctrl.wait(${d.duration})\n  ctrl.set(${JSON.stringify(capability)}, ${JSON.stringify(channel.id)}, 0.0)\n  if i < ${d.repeats} then ctrl.wait(${d.pause}) end\nend`,max_run_ms:d.duration*d.repeats+d.pause*(d.repeats-1)+5000,channels:[{capability_id:capability,channel_id:channel.id,safe_value:0,completion_value:0}],dependencies:[],sensor_dependencies:[],resource_dependencies:[],actuator_dependencies:[],endpoint_actions:[]};
            changes.push(`Create procedure ${d.id}`,`Own ${selected.label}; safe/completion value 0; leave existing policy intact`);chain.push(`${d.repeats} pulse(s)`,selected.label,'Complete OFF; normal policy resumes');
        }
    }else{
        if(!product.operations?.get_resources)throw new Error('This controller does not advertise endpoints.');
        const endpoint=`${d.id}_source`;ensureNew(endpoint,allIds);
        const caps=product.user_resource_capabilities;
        if(!isRecord(caps)||!Array.isArray(caps.supported_protocols)||!caps.supported_protocols.includes(d.protocol))throw new Error('Choose a protocol supported by this controller.');
        if(typeof caps.max_instances!=='number'||Object.keys(model.resources).length>=caps.max_instances)throw new Error('This controller has no room for another endpoint.');
        if(!identifier(d.field))throw new Error('Choose a valid numeric business field name.');
        const declaration:Record<string,unknown>={contract_version:2,direction:d.direction,protocol:d.protocol,returns:{[d.field]:'float'},stale_after_seconds:d.freshness,flood_control_seconds:0};
        if(d.direction==='in')Object.assign(declaration,{path:d.path,secret_key:d.secret});
        else {declaration.arguments={};declaration.poll_interval_seconds=d.interval;
            if(!Number.isInteger(d.interval)||d.interval<1)throw new Error('Choose an automatic acquisition interval of at least one second.');
            if(d.protocol==='ble-json'){if(!Object.hasOwn(model.connections,d.connection))throw new Error('Choose a saved BLE peer from Connectivity.');declaration.ble={connection_id:d.connection,path:d.path,secret_key:d.secret};}
            else {declaration.endpoint_uri=d.url;if(d.secret)declaration.request={headers:{'X-Endpoint-Key':d.secret}};}
        }
        validateEndpoint(declaration);model.resources[endpoint]=declaration;addSensor(model,d,{resource_id:endpoint,return_field:d.field});reboot=true;
        changes.push(`Create ${d.direction} endpoint ${endpoint} (${d.protocol})`,`Create sensor ${d.name.trim()} from ${d.field}: float`);chain.push(d.direction==='in'?'External caller':'Remote service',endpoint,d.name.trim());
    }
    model.components=parseUserComponents(model.components);const projected=projectUserComponents(product,model.components);
    model.functions=parseFunctions(model.functions);model.events=parseEvents(model.events);model.procedures=parseProcedures(model.procedures);
    validateFunctionGraph(model.functions,model.sources);
    for(const d of Object.values(model.resources))validateEndpoint(d);
    validateEndpointResponseReferences(model.resources,model.functions);
    validateEvents(model.events,projected,model.functions,model.resources,model.controls);
    validateProcedureReferences(model.procedures,projected,model.functions,model.resources,model.destinations);
    const badPolicy=validateResourceValuePolicies(model.controls,model.resources,model.functions);if(badPolicy)throw new Error(badPolicy);
    const config={...model.snapshot.configuration.configuration,...model.components,functions:model.functions,user_resources:model.resources,sensor_sources:model.sources,remote_actuators:model.destinations,events:model.events,procedures:model.procedures,ble_connections:model.connections,app_configuration:model.controls};
    validateBleReferences(config);validateConfigurationBudget(config);
    return {model,changes,chain,reboot,next:d.kind==='pulse'?'After Apply, open the procedure tile to run it deliberately. It will not run when created.':d.kind==='output'?'After Apply and reboot, use the actuator policy screen for Manual ON/OFF.':d.kind==='external'?'After Apply and reboot, send or fetch a matching float field and wait for a controller cycle.':'After Apply, open the sensor or actuator to inspect its current result.',...(replaces?{replaces}:{})};
}
/** One recoverable local transaction; no controller request, Apply, reboot or output dispatch. */
export function saveQuickStart(base:QuickStartModel,plan:QuickStartPlan):void {
    const id=base.snapshot.deviceId;
    if(quickStartFingerprint(loadQuickStart(base.snapshot))!==quickStartFingerprint(base))throw new Error('Local configuration changed while this guide was open. Return to Quick Start and review it again.');
    const m=plan.model;
    const writes:[string,unknown][]=[
        [UserComponentDraftStore.storageKey(id),m.components],[FunctionDraftStore.storageKey(id),m.functions],
        [ResourceDraftStore.storageKey(id),m.resources],[SensorSourceConfigurationStore.storageKey(id),m.sources],
        [RemoteActuatorConfigurationStore.storageKey(id),m.destinations],[EventDraftStore.storageKey(id),m.events],
        [ProcedureDraftStore.storageKey(id),m.procedures],[ControlConfigurationStore.storageKey(id),{...m.controls,updatedAt:new Date().toISOString()}],
    ];
    const before:Before=draftKeys(id).map(key=>({key,value:localStorage.getItem(key)}));
    localStorage.setItem(journalKey(id),JSON.stringify(before));
    try{
        for(const [key,value]of writes)localStorage.setItem(key,JSON.stringify(value));
        markLocalConfigurationPending(id);localStorage.removeItem(journalKey(id));ControlConfigurationStore.reloadSavedDocument();
    }catch(failure){
        try{restore(before);localStorage.removeItem(journalKey(id));ControlConfigurationStore.reloadSavedDocument();}
        catch{throw new Error('The local save was interrupted. Reopen Quick Start to recover the previous drafts before applying configuration.');}
        throw failure;
    }
}
