import { useCallback, useEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonPage, IonSpinner, IonTitle, IonToolbar, useIonViewDidEnter, useIonViewWillLeave } from '@ionic/react';
import { arrowBack, bugOutline } from 'ionicons/icons';
import type { SavedController } from '../models/saved-controller';
import { getControllerCapabilities, getControllerConfiguration, type ControllerCapabilitiesDocument } from '../services/controller-api';
import { ControllerSessionStore } from '../services/controller-session-store';
import { DebugSnapshotError, debugRequest, debugRecord, debugValue, type DebugState } from '../services/controller-debug';
import { buildDashboardDiagram, arrangeDiagram, type DiagramNode, type DiagramPositions } from '../services/dashboard-diagram';
import { parseFunctions } from '../services/function-configuration';
import { productSensors } from '../services/product-definition';
import DashboardDiagram from '../components/controller-dashboard/DashboardDiagram';
import DebugCard from '../components/debug/DebugCard';
import { SettingsHero, SettingsNotice } from '../components/settings/SettingsLayout';
import '../theme/styles/pages/ControllerDebug.css';

function Values({value,labelFor}:{value:unknown;labelFor?:(key:string)=>string}){
    const rows=Object.entries(debugRecord(value));
    return rows.length?<dl className="debug-values">{rows.map(([key,v])=><div key={key}><dt>{labelFor?labelFor(key):key}</dt><dd>{v!==null&&typeof v==='object'?<Values value={v} labelFor={labelFor}/>:debugValue(v)}</dd></div>)}</dl>:<p className="debug-empty">No values recorded.</p>;
}
export default function ControllerDebug(){
    const controller=(useLocation().state as {controller?:SavedController}|null)?.controller,navigate=useNavigate();
    const [discovery,setDiscovery]=useState<ControllerCapabilitiesDocument|null>(null),[configuration,setConfiguration]=useState<Record<string,unknown>>({});
    const [debug,setDebug]=useState<DebugState|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[visible,setVisible]=useState(false);
    const [selected,setSelected]=useState<DiagramNode|null>(null),[channel,setChannel]=useState(''),[positions,setPositions]=useState<DiagramPositions>({});
    const [view,setView]=useState<'graph'|'readings'>(()=>window.innerWidth<800?'readings':'graph');
    const [activeStep,setActiveStep]=useState(2);
    const [openCards,setOpenCards]=useState<Record<string,boolean>>({capture:false,prepare:true,inputBrowser:true,sourceInspector:true,control:false,results:false,controlInspector:true});
    const setCard=(key:string,open:boolean)=>setOpenCards(previous=>previous[key]===open?previous:{...previous,[key]:open});
    const disclosure=(key:string,initial=false)=>({open:openCards[key]??initial,onToggle:(event:SyntheticEvent<HTMLDetailsElement>)=>{if(event.target===event.currentTarget)setCard(key,event.currentTarget.open);}});
    const openStage=(step:number)=>{setActiveStep(step);const key=['capture','prepare','control','results'][step-1];setCard(key,true);window.requestAnimationFrame(()=>document.getElementById(`debug-stage-${key}`)?.scrollIntoView({behavior:'smooth',block:'start'}));};
    const [argumentsDraft,setArgumentsDraft]=useState<Record<string,string>>({});
    const inspector=useRef<HTMLElement|null>(null);
    const [focus,setFocus]=useState(true),[needsExit,setNeedsExit]=useState(false);
    const [edit,setEdit]=useState<{collection:string;id:string;field:string;type:string;original:unknown}|null>(null),[editValue,setEditValue]=useState('');
    const pending=useRef(false),epoch=useRef(0),current=useRef(debug);current.current=debug;
    const load=useCallback(async()=>{
        if(!controller)return;const generation=++epoch.current;setBusy(true);setError('');setDiscovery(null);setDebug(null);setSelected(null);setPositions({});
        try{const session=await ControllerSessionStore.load(controller.deviceId);if(!session)throw new Error('Sign in first.');
            const d=await getControllerCapabilities(controller.address,controller.httpPort,session.sessionToken);
            if(d.device_id!==controller.deviceId)throw new Error('Controller identity changed. Reconnect first.');
            if(!d.operations.enter_debug)throw new Error('Update the controller firmware to use the debugger.');
            const config=await getControllerConfiguration(controller.address,controller.httpPort,session.sessionToken);
            const s=await debugRequest(controller,'get_debug');
            if(epoch.current===generation){setDiscovery(d);setConfiguration(config.configuration??{});setDebug(s);setNeedsExit(false);}
        }catch(failure){if(epoch.current===generation){setError(failure instanceof Error?failure.message:'Unable to open debugger.');if(failure instanceof DebugSnapshotError)setNeedsExit(true);}}
        finally{if(epoch.current===generation)setBusy(false);}
    },[controller]);
    useIonViewDidEnter(()=>{setVisible(true);void load();});
    useIonViewWillLeave(()=>{setVisible(false);epoch.current++;setEdit(null);});
    useEffect(()=>()=>{epoch.current++;},[]);
    const command=async(operation:string,args:Record<string,unknown>={})=>{
        if(!controller||pending.current)return null;pending.current=true;setBusy(true);setError('');const generation=epoch.current;
        try{const next=await debugRequest(controller,operation,{revision:current.current?.revision,...args});if(epoch.current===generation){current.current=next;setDebug(next);setNeedsExit(false);
            if(operation==='debug_override'){setActiveStep(args.collection==='events'?3:2);setCard(args.collection==='events'?'control':'prepare',true);}
            if(operation==='enter_debug'){setActiveStep(2);setCard('prepare',true);}
            if(operation==='debug_acquire'){setActiveStep(1);setCard('capture',true);}
            if(operation==='debug_fetch'){setActiveStep(2);setCard('prepare',true);}
            if(operation==='debug_evaluate'&&args.kind==='inputs'){setActiveStep(3);setCard('control',true);}
            if(operation==='debug_evaluate'&&args.kind==='policies'){
                setActiveStep(4);setCard('results',true);
                const node=diagram.nodes.find(n=>n.kind==='actuator')??diagram.nodes.find(n=>n.kind==='event');
                if(node){setSelected(node);setChannel(node.capability?.channels[0]?.id??'');}
            }
            return next;}return null;}
        catch(failure){if(epoch.current===generation){setError(failure instanceof Error?failure.message:'Debug operation failed.');if(failure instanceof DebugSnapshotError)setNeedsExit(true);}return null;}
        finally{pending.current=false;if(epoch.current===generation)setBusy(false);}
    };
    useEffect(()=>{
        if(!visible||!controller||!debug?.active)return;
        const timer=window.setInterval(async()=>{
            if(pending.current||document.visibilityState!=='visible')return;pending.current=true;const generation=epoch.current;
            try{const state=await debugRequest(controller,'debug_heartbeat');if(epoch.current===generation){if(current.current?.state==='ACQUIRING'&&state.state==='FROZEN'){setActiveStep(2);setCard('prepare',true);}current.current=state;setDebug(state);}}
            catch(failure){if(epoch.current===generation){setError(failure instanceof Error?failure.message:'Controller disconnected. Debug lease expires automatically.');if(failure instanceof DebugSnapshotError)setNeedsExit(true);}}
            finally{pending.current=false;}
        },debug.state==='ACQUIRING'||debug.state==='EXITING'?1000:10000);
        return ()=>window.clearInterval(timer);
    },[visible,controller,debug?.active,debug?.state]);
    const diagram=useMemo(()=>discovery?buildDashboardDiagram(discovery,configuration,parseFunctions(configuration.functions)):{nodes:[],edges:[]},[discovery,configuration]);
    const inputsReady=debug?.inputs_ready===true,policiesReady=debug?.policies_ready===true;
    const controlTraces=debugRecord(debug?.control_traces);
    const image=debugRecord(debug?.image),traces=debugRecord(debug?.traces);
    const allTraces={...traces,...controlTraces};
    const nodePayload=(node:DiagramNode,source=image,evaluations=allTraces):Record<string,unknown>=>{
        if(node.kind==='sensor'){const sensor=productSensors(discovery).find(s=>s.capability_id===node.capability?.id);return debugRecord(debugRecord(source.sensors)[sensor?.component_id??node.reference]);}
        if(node.kind==='endpoint')return debugRecord(debugRecord(source.resources)[node.resourceId??node.reference]);
        if(node.kind==='function')return debugRecord(debugRecord(source.functions)[node.functionId??node.reference]);
        if(node.kind==='event')return debugRecord(debugRecord(source.events)[node.eventId??node.reference]);
        if(node.kind==='actuator'){
            const outputs=Object.fromEntries((node.capability?.channels??[]).map(c=>[c.id,debugRecord(debugRecord(evaluations[`actuator:${node.reference}:${c.id}`]).outputs).command??debugRecord(debugRecord(source.actuators)[c.binding.component_id]).value]));
            return outputs;
        }
        return {};
    };
    const connectionValue=(node:DiagramNode)=>{
        const payload=nodePayload(node),fields=Object.keys(payload);
        if(node.kind==='event')return `${debugValue(payload.flag)}${payload.valid===false?' [invalid]':''}`;
        if(node.kind==='sensor')return `${debugValue(payload.value)} ${payload.unit??''}${payload.valid===false?' [invalid]':''}`;
        return fields.length>1?`${fields.length} fields`:debugValue(payload);
    };
    const nodeTrace=(node:DiagramNode)=>debugRecord(node.kind==='actuator'?controlTraces[`actuator:${node.reference}:${node.capability?.channels[0]?.id}`]:node.kind==='sensor'?traces[`sensor:${productSensors(discovery).find(sensor=>sensor.capability_id===node.reference)?.component_id}`]:allTraces[node.id]);
    const decorated={nodes:diagram.nodes.map(node=>{
        const record=nodeTrace(node),control=node.kind==='event'||node.kind==='actuator';
        const stale=control&&Object.keys(record).length>0&&!policiesReady;
        const overridden=debug?.overrides.some(edit=>edit.id===(node.kind==='sensor'?productSensors(discovery).find(sensor=>sensor.capability_id===node.reference)?.component_id:node.reference));
        return {...node,debugState:debug?.active?(stale?'stale':overridden?'overridden':record.valid===false?'error':record.valid===true?'evaluated':node.kind==='sensor'||node.kind==='endpoint'?'frozen':'pending') as DiagramNode['debugState']:undefined,
            description:debug?.active?`${stale?'Outdated preview / ':control&&Object.keys(record).length?'Preview / ':node.kind==='sensor'?(record.valid!==undefined?'Calculated / ':'Captured / '):node.kind==='endpoint'?'Cached / ':''}${debugValue(nodePayload(node))}`:node.description};
    }),edges:diagram.edges.map(edge=>{const source=diagram.nodes.find(node=>node.id===edge.source);return {...edge,label:debug?.active?`${edge.label} / ${source?connectionValue(source):'Unavailable'}`.slice(0,56):edge.label};})};
    const focused=useMemo(()=>{
        if(!focus)return diagram;
        const keep=new Set<string>();
        if(selected){const pending=[selected.id];keep.add(selected.id);while(pending.length){const id=pending.pop()!;for(const edge of diagram.edges)if(edge.source===id||edge.target===id){const other=edge.source===id?edge.target:edge.source;if(!keep.has(other)){keep.add(other);pending.push(other);}}}}
        else for(const edge of diagram.edges){keep.add(edge.source);keep.add(edge.target);}
        return keep.size?{nodes:diagram.nodes.filter(n=>keep.has(n.id)),edges:diagram.edges.filter(e=>keep.has(e.source)&&keep.has(e.target))}:diagram;
    },[diagram,focus,selected]);
    const focusedGraph={nodes:decorated.nodes.filter(n=>focused.nodes.some(f=>f.id===n.id)),edges:decorated.edges.filter(e=>focused.edges.some(f=>f.id===e.id))};
    const arranged=useMemo(()=>arrangeDiagram(focused),[focused]);
    const selectedImage=selected?nodePayload(selected):{};
    const traceKey=selected?.kind==='sensor'?`sensor:${productSensors(discovery).find(item=>item.capability_id===selected.reference)?.component_id}`:selected?.kind==='actuator'?`actuator:${selected.reference}:${channel}`:selected?.id??'';
    const lastCall=debugRecord(debug?.last_call);
    const trace=debugRecord((selected?.kind==='actuator'||selected?.kind==='event'?controlTraces[traceKey]:traces[traceKey])??(selected?.kind==='endpoint'&&lastCall.id===selected.reference?lastCall:undefined));
    const choose=(node:DiagramNode)=>{setSelected(node);setActiveStep(['actuator','event','procedure'].includes(node.kind)?4:2);setCard(['actuator','event','procedure'].includes(node.kind)?'results':'prepare',true);setCard(['actuator','event','procedure'].includes(node.kind)?'controlInspector':'sourceInspector',true);setPositions({});setChannel(node.capability?.channels[0]?.id??'');setEdit(null);setArgumentsDraft({});if(window.innerWidth<=1000)window.requestAnimationFrame(()=>inspector.current?.scrollIntoView({behavior:'smooth',block:'start'}));};
    const override=(collection:string,id:string,field:string,type:string,original:unknown)=>{setEdit({collection,id,field,type,original});setEditValue(type==='bool'?original===true?'true':'false':original===undefined?'':String(original));};
    const sensorId=selected?.kind==='sensor'?productSensors(discovery).find(s=>s.capability_id===selected.capability?.id)?.component_id:undefined;
    const actuatorComponent=selected?.kind==='actuator'?selected.capability?.channels.find(c=>c.id===channel)?.binding.component_id:undefined;
    const frozen=debugRecord(debug?.baseline);
    const readonly=busy||needsExit||debug?.state!=='FROZEN';

    const phased=debugRecord(discovery?.debug_capabilities).phased_workflow===true;
    const endpoint=debugRecord(debugRecord(configuration.user_resources)[selected?.reference??'']);
    const endpointRequest=debugRecord(endpoint.request),endpointStatus=debugRecord(debugRecord(debugRecord(image.status).endpoints)[selected?.reference??'']);
    const configuredArguments=new Set(Object.keys(debugRecord(endpointRequest.additional_json)));
    if(endpointRequest.include_controller_time===true)configuredArguments.add('controller_time');
    for(const mapping of Array.isArray(endpointRequest.sensor_mappings)?endpointRequest.sensor_mappings:[]){const m=debugRecord(mapping);if(m.include!==false&&typeof m.field==='string')configuredArguments.add(m.field);}
    const requestArguments=Object.entries(debugRecord(endpoint.arguments)).filter(([field])=>!configuredArguments.has(field));
    const recomputeInputs=()=>command('debug_evaluate',{kind:'inputs'});
    const applyEdit=async(andRecalculate=false)=>{
        if(!edit)return;
        const value=edit.type==='bool'?editValue==='true':edit.type==='string'?editValue:Number(editValue);
        if(edit.type!=='bool'&&edit.type!=='string'&&(!editValue.trim()||!Number.isFinite(value))){setError('Enter a finite numeric value.');return;}
        const result=await command('debug_override',{collection:edit.collection,id:edit.id,field:edit.field,value});
        if(result){setEdit(null);if(andRecalculate)await recomputeInputs();}
    };
    const captured=selected?nodePayload(selected,frozen,{}):{};
    const isPinned=!!selected&&debug?.overrides.some(o=>o.id===(sensorId??actuatorComponent??selected.reference));
    const related=selected?diagram.edges.filter(edge=>edge.source===selected.id||edge.target===selected.id):[];
    const changes=diagram.nodes.filter(n=>n.kind!=='actuator'&&n.kind!=='procedure').map(node=>{
        const old=nodePayload(node,frozen,{}),now=nodePayload(node);
        const pick=(v:Record<string,unknown>)=>node.kind==='sensor'?{value:v.value,valid:v.valid}:node.kind==='event'?{flag:v.flag,valid:v.valid}:v;
        return {node,old:pick(old),now:pick(now)};
    }).filter(row=>JSON.stringify(row.old)!==JSON.stringify(row.now));
    const human=(key:string)=>key.replace(/_/g,' ').replace(/^./,c=>c.toUpperCase());
    const primary=selected?.kind==='sensor'?`${debugValue(selectedImage.value)} ${selectedImage.unit??''}`:
        selected?.kind==='event'?(!Object.keys(trace).length?'Not evaluated':trace.valid===false?'Unavailable':debugRecord(trace.outputs).flag?'Fired':'Not fired'):
        selected?.kind==='actuator'?(trace.has_command===false?'Hold current command':debugRecord(trace.outputs).command===undefined?'Not evaluated':`${Math.round(Number(debugRecord(trace.outputs).command)*100)}% command`):'';
    const quality=selected?.kind==='endpoint'?endpointStatus.valid:selectedImage.valid;
    const friendlyLabels=Object.fromEntries(diagram.nodes.map(node=>[node.reference,node.label]));
    for(const sensor of productSensors(discovery))friendlyLabels[sensor.component_id]=discovery?.capabilities.find(c=>c.id===sensor.capability_id)?.name??sensor.component_id;
    const labelFor=(key:string)=>{const parts=key.split('.');return parts.map(part=>friendlyLabels[part]??human(part)).join(' / ');};
    const visibleOutputs=selected?.kind==='sensor'?{value:debugRecord(trace.outputs).value,unit:debugRecord(trace.outputs).unit,valid:debugRecord(trace.outputs).valid}:selected?.kind==='event'?{flag:debugRecord(trace.outputs).flag,valid:debugRecord(trace.outputs).valid,data:debugRecord(trace.outputs).data}:trace.outputs;
    const busyText=debug?.calling_endpoint?`Calling ${debug.calling_endpoint}`:debug?.state==='ACQUIRING'?'Acquiring a new snapshot':debug?.state==='EXITING'?'Resuming normal control':'Automatic control paused';

    const selectedIsControl=!!selected&&['actuator','event','procedure'].includes(selected.kind);
    const inspection=debugRecord(debug?.inspection);
    const hasPreviousControl=debug?.control_revision!==undefined&&debug.control_revision!==null;
    const stageStatus=[debug?.active?'Captured':'Not captured',inputsReady?'Prepared':'Needs recompute',policiesReady?'Evaluated':inputsReady?'Ready to evaluate':'Prepare inputs first',policiesReady?'Current':hasPreviousControl?'Outdated':'No results yet'];
    const capturedTime=debugRecord(frozen.clock).valid===true&&typeof debugRecord(frozen.clock).unix==='number'?new Date(Number(debugRecord(frozen.clock).unix)*1000).toLocaleString():'Controller time unavailable';
    const panel=debug?<aside ref={inspector} className="debug-inspector" aria-label="Object inspector">{selected?<>
                <header className="debug-inspector-heading"><span className="debug-kind">{selected.kind}</span><span className={`debug-status-pill ${isPinned?'is-overridden':quality===false?'is-invalid':''}`}>{selectedIsControl&&Object.keys(trace).length&&!policiesReady?'Outdated':isPinned?'Overridden':Object.keys(trace).length?'Evaluated':selected.kind==='endpoint'?'Cached':'Captured'}</span></header>
                {selected.kind==='actuator'&&(selected.capability?.channels.length??0)>1&&<label>Channel<select aria-label="Actuator channel" value={channel} onChange={e=>setChannel(e.target.value)}>{selected.capability?.channels.map(c=><option value={c.id} key={c.id}>{c.id}</option>)}</select></label>}
                {actuatorComponent&&<details className="debug-actuator-state" {...disclosure('actuatorState',true)}><summary>Actuator state snapshot / {channel}</summary><Values value={{captured:debugRecord(debugRecord(frozen.actuators)[actuatorComponent]).value,working:debugRecord(debugRecord(image.actuators)[actuatorComponent]).value}} labelFor={labelFor}/><p className="debug-note">The working state is an input for testing. Policy commands remain previews.</p></details>}
                {primary&&<section className="debug-reading-hero"><small>{selected.kind==='actuator'?'Policy result':selected.kind==='event'?'Event result':'Working reading'}</small><strong>{primary}</strong>{selected.kind==='sensor'&&<p>Captured: <b>{debugValue(captured.value)} {String(selectedImage.unit??'')}</b>{quality===false?' / Invalid reading':''}</p>}</section>}
                {(selected.kind==='function'||selected.kind==='endpoint')&&<section className="debug-value-cards">{Object.entries(selectedImage).map(([field,value])=><div key={field}><span>{human(field)}</span><strong>{debugValue(value)}</strong><small>Captured: {debugValue(captured[field])}</small></div>)}{!Object.keys(selectedImage).length&&<p>{selected.kind==='endpoint'&&!Object.keys(debugRecord(endpoint.returns)).length?'No return fields declared.':'No returned values are available.'}</p>}</section>}
                {selected.kind==='endpoint'&&<p className="debug-quality">{!Object.keys(debugRecord(endpoint.returns)).length?'Action-only / No return fields':`${endpointStatus.received?'Data received':'Not received yet'} / ${endpointStatus.valid?'Valid':'Unavailable or stale'}`} / {String(endpoint.protocol??selected.description).toUpperCase()}</p>}
                {!!trace.reason&&<p className="debug-explanation">{String(trace.reason)}</p>}
                {Object.keys(trace).length&&trace.valid===false?<SettingsNotice tone="error">{String(trace.error??trace.reason??'An input is unavailable. Inspect the connected source.')}</SettingsNotice>:null}
                
                {selectedIsControl&&Object.keys(trace).length>0&&!policiesReady&&<SettingsNotice tone="warning">Outdated result from revision {debug.control_revision}. Evaluate policies again after preparing the current inputs.</SettingsNotice>}
                <div className="debug-overrides">{sensorId&&<><button disabled={readonly} onClick={()=>override('sensors',sensorId,'value','float',selectedImage.value)}>Override value</button><button disabled={readonly} onClick={()=>override('sensors',sensorId,'valid','bool',selectedImage.valid)}>Change reading quality</button></>}{selected.kind==='event'&&<button disabled={readonly} onClick={()=>override('events',selected.reference,'flag','bool',selectedImage.flag)}>Force event flag</button>}{actuatorComponent&&<button disabled={readonly} onClick={()=>override('actuators',actuatorComponent,'value','float',debugRecord(debugRecord(image.actuators)[actuatorComponent]).value)}>Override captured state</button>}{selected.kind==='endpoint'&&Object.entries(debugRecord(endpoint.returns)).map(([field,type])=><button key={field} disabled={readonly} onClick={()=>override('resources',selected.reference,field,String(type),selectedImage[field])}>Override {field}</button>)}</div>
                {edit&&<form className="debug-edit" onSubmit={e=>{e.preventDefault();void applyEdit();}}><h3>Change {human(edit.field)}</h3><p>{edit.collection==='events'?'Changes the flag used by policy evaluation. Prepared sensor inputs are retained.':'Changes the working input. Recompute inputs before evaluating policies.'}</p><label>{edit.type==='bool'?<select aria-label="Override value" value={editValue} onChange={e=>setEditValue(e.target.value)}><option value="true">true</option><option value="false">false</option></select>:<input aria-label="Override value" required type={edit.type==='string'?'text':'number'} step={edit.type==='int'?'1':'any'} value={editValue} onChange={e=>setEditValue(e.target.value)}/>}</label><IonButton type="submit" disabled={readonly}>Apply override</IonButton>{edit.collection!=='events'&&<IonButton type="button" fill="outline" disabled={readonly||!phased} onClick={()=>void applyEdit(true)}>Apply &amp; recompute</IonButton>}<button type="button" onClick={()=>setEdit(null)}>Cancel</button></form>}
                {selected.kind==='endpoint'&&endpoint.direction==='out'&&<details className="debug-out-card" {...disclosure('outCall')}><summary>Real OUT request</summary><form className="debug-out-call" onSubmit={e=>{e.preventDefault();const args=Object.fromEntries(requestArguments.map(([field,type])=>[field,type==='bool'?(argumentsDraft[field]??'false')==='true':type==='string'?argumentsDraft[field]??'':Number(argumentsDraft[field])]));void command('debug_fetch',{id:selected.reference,arguments:args});}}><h3>Call OUT endpoint</h3><p>Sends one real request using the current debug inputs. Automatic control remains paused.</p>{requestArguments.map(([field,type])=><label key={field}>{human(field)}{type==='bool'?<select value={argumentsDraft[field]??'false'} onChange={e=>setArgumentsDraft({...argumentsDraft,[field]:e.target.value})}><option value="false">false</option><option value="true">true</option></select>:<input required type={type==='string'?'text':'number'} step={type==='int'?'1':'any'} value={argumentsDraft[field]??''} onChange={e=>setArgumentsDraft({...argumentsDraft,[field]:e.target.value})}/>}</label>)}<IonButton type="submit" disabled={readonly||!discovery?.operations.debug_fetch}>Call endpoint</IonButton>{lastCall.id===selected.reference&&<p>{debug.calling_endpoint?'Waiting for the request to complete':`Last call: ${debugRecord(lastCall.status).last_http_code??'no HTTP response'} / ${lastCall.valid?'completed':'failed'}`}</p>}</form></details>}
                {Object.keys(trace).length>0&&<details className="debug-flow-result" {...disclosure('flow',true)}><summary>{selected.kind==='endpoint'?'Request & response':'Inputs and result'}</summary><details {...disclosure('flowInputs')}><summary>{selected.kind==='endpoint'?'Sent values':'Inputs used'}</summary><Values value={trace.inputs} labelFor={labelFor}/></details><details {...disclosure('flowOutputs',true)}><summary>{selected.kind==='endpoint'?'Returned values':'Result'}</summary><Values value={visibleOutputs} labelFor={labelFor}/></details>{!!trace.destination&&<details {...disclosure('flowDestination')}><summary>Destination preview / not sent</summary><Values value={trace.destination}/></details>}</details>}
                {selected.kind==='procedure'&&<p className="debug-note">Procedure execution is not simulated. Follow its connections to inspect the input values.</p>}
                <details className="debug-related" {...disclosure('connections')}><summary>Follow the connections ({related.length})</summary>{(['target','source'] as const).map(direction=>{const edges=related.filter(e=>e[direction]===selected.id);return edges.length>0&&<div key={direction}><h4>{direction==='target'?'Reads from':'Feeds into'}</h4><div className="debug-connections">{edges.map(e=>{const other=diagram.nodes.find(n=>n.id===(direction==='target'?e.source:e.target));return other&&<button key={e.id} onClick={()=>choose(other)}><strong>{other.label}</strong><small>{connectionValue(diagram.nodes.find(n=>n.id===e.source)!)}</small></button>;})}</div></div>;})}{!related.length&&<p className="debug-note">No declared connections.</p>}</details>
                <details className="debug-technical" {...disclosure(`${selected.kind}:technical`)}><summary>Technical details</summary><code>{selected.reference}</code>{selected.kind==='function'&&<div className="debug-isolated-test"><p>Test this function against the current image without replacing prepared inputs or policy results.</p><IonButton disabled={readonly||!phased} onClick={()=>void command('debug_evaluate',{kind:'inspect_function',id:selected.reference})}>Evaluate this object</IonButton>{inspection.id===selected.reference&&<details open><summary>Isolated test result / revision {String(inspection.revision)}</summary><Values value={inspection.traces}/></details>}</div>}<h4>Working image</h4><Values value={selectedImage}/><h4>Captured image</h4><Values value={captured}/>{Object.keys(trace).length>0&&<><h4>Evaluation record</h4><Values value={trace}/></>}{selected.kind==='endpoint'&&<><h4>Endpoint status</h4><Values value={endpointStatus}/>{['valid','received'].map(field=><button key={field} disabled={readonly} onClick={()=>override('endpoint_status',selected.reference,field,'bool',endpointStatus[field])}>Override {field}</button>)}</>}</details>
                {debug.overrides.length>0&&<details className="debug-technical" {...disclosure('manualOverrides')}><summary>Manual overrides ({debug.overrides.length})</summary>{debug.overrides.map((o,i)=><p key={i}>{human(o.id)} / {human(o.field)}: <b>{debugValue(o.value)}</b></p>)}</details>}
            </>:<div className="debug-inspector-empty"><IonIcon icon={bugOutline}/><h2>Choose a starting point</h2><p>Select an object to inspect its values and connections. Input editing and policy evaluation are separate stages.</p><p>Use Readings for a compact list of values, or tap a node in the graph.</p></div>}</aside>:null;
    return <IonPage className="settings-page debug-page"><IonHeader><IonToolbar><IonButtons slot="start"><IonButton aria-label="Back to dashboard" onClick={()=>navigate('/controller-dashboard',{state:{controller}})}><IonIcon icon={arrowBack}/></IonButton></IonButtons><IonTitle>Debugger</IonTitle></IonToolbar></IonHeader><IonContent><main className="settings-shell">
        <SettingsHero controller={controller?.name??'PRAKIVA'} title="One step at a time." description="Capture inputs, experiment, evaluate control, then inspect the result. Every section can be folded." icon={bugOutline}/>
        {error&&<SettingsNotice tone="error">{error}</SettingsNotice>}
        {needsExit&&<SettingsNotice tone="warning">The controller is paused. <IonButton disabled={busy} onClick={()=>void command('exit_debug')}>Exit debug mode</IonButton></SettingsNotice>}
        {!debug?.active?<section className="debug-entry"><h2>Pause, inspect, experiment.</h2><p>Automatic control pauses and existing physical outputs hold their state. IN requests cannot change data. Running procedures and OUT requests must finish before entry.</p><div className="debug-entry-steps">{['Capture an input snapshot','Inspect, edit and recompute inputs','Evaluate policies without dispatch','Inspect channel inputs and outputs'].map((text,i)=><div key={text}><b>{i+1}</b><strong>{text}</strong></div>)}</div><IonButton disabled={busy||!discovery||needsExit} onClick={()=>void command('enter_debug')}>{busy?<IonSpinner name="crescent"/>:'Enter debug mode'}</IonButton><p className="debug-note">Exit resumes fresh acquisition. Without a heartbeat for five minutes, the controller drains pending requests and exits debug.</p></section>:<>
            <section className="debug-toolbar"><div><strong><span className="debug-led"/>{busyText}</strong><p>Snapshot {debug.cycle} / revision {debug.revision} / {debug.overrides.length} overrides</p></div><IonButton color="warning" disabled={busy||debug.state==='EXITING'} onClick={()=>void command('exit_debug')}>Exit debug</IonButton></section>
            <nav className="debug-step-strip" aria-label="Debug workflow">{['Capture','Inputs','Control','Results'].map((label,i)=><button key={label} className={`${activeStep===i+1?'is-active':''}${i===3&&hasPreviousControl&&!policiesReady?' is-outdated':''}`} aria-current={activeStep===i+1?'step':undefined} onClick={()=>openStage(i+1)}><b>{i+1}</b><span><strong>{label}</strong><small>{['Captured',inputsReady?'Ready':'Edited',policiesReady?'Done':inputsReady?'Ready':'Blocked',policiesReady?'Current':hasPreviousControl?'Outdated':'Pending'][i]}</small></span></button>)}</nav>
            {!phased&&<SettingsNotice tone="warning">Update the firmware to use separate input preparation and policy evaluation.</SettingsNotice>}
            {debug.error&&<SettingsNotice tone="error">{debug.error}</SettingsNotice>}
            <DebugCard id="debug-stage-capture" number={1} title="Capture inputs" description="Freeze a completed acquisition image." badge={stageStatus[0]} open={!!openCards.capture} onOpenChange={value=>setCard('capture',value)}>
                <div className="debug-stage-action"><div><p>Captured: <b>{capturedTime}</b></p><p>Capture a fresh snapshot to read hardware and collect due OUT results. This clears working overrides and starts another test cycle.</p></div><IonButton disabled={readonly} onClick={()=>void command('debug_acquire')}>Capture snapshot</IonButton></div>
                <details className="debug-baseline-record" {...disclosure('baseline')}><summary>Complete captured snapshot</summary><Values value={frozen}/></details>
            </DebugCard>
            <DebugCard id="debug-stage-prepare" number={2} title="Inspect & prepare inputs" description="Edit readings, then rebuild functions and derived sensor values." badge={stageStatus[1]} warning={!inputsReady} open={!!openCards.prepare} onOpenChange={value=>setCard('prepare',value)}>
                <div className="debug-stage-action"><div><strong>{inputsReady?'Inputs are prepared. Inspect them or continue to step 3.':'Inputs changed. Recompute before evaluating control.'}</strong><p>This step does not evaluate events or policies, read hardware, make network requests or send actuator commands.</p></div><IonButton disabled={readonly||!phased} onClick={()=>void recomputeInputs()}>Recompute inputs</IonButton></div>
                <div className="debug-secondary-actions"><IonButton fill="clear" disabled={readonly||!debug.overrides.length} onClick={()=>void command('debug_reset')}>Clear overrides</IonButton></div>
                {changes.length>0&&<details className="debug-change-list" {...disclosure('changes')}><summary>{changes.length} objects differ from the captured snapshot</summary><div className="debug-change-table"><table><thead><tr><th>Object</th><th>Captured</th><th>Working value</th></tr></thead><tbody>{changes.map(row=><tr key={row.node.id}><td><button onClick={()=>choose(row.node)}>{row.node.label}</button></td><td>{row.node.kind==='sensor'?debugValue(row.old.value):debugValue(row.old)}</td><td>{row.node.kind==='sensor'?debugValue(row.now.value):debugValue(row.now)}</td></tr>)}</tbody></table></div></details>}
                <div className="debug-workspace">
                    <DebugCard id="debug-input-browser" title="Explore objects & connections" description="Graph or compact readings list." open={!!openCards.inputBrowser} onOpenChange={value=>setCard('inputBrowser',value)}>
                        <section className="debug-canvas"><div className="debug-view-options"><div className="debug-view-switch"><button className={view==='graph'?'is-active':''} onClick={()=>setView('graph')}>Graph</button><button className={view==='readings'?'is-active':''} onClick={()=>setView('readings')}>Readings</button></div>{view==='graph'&&<label className="debug-focus"><input type="checkbox" checked={focus} onChange={e=>{setFocus(e.target.checked);setPositions({});}}/> Focus connections</label>}</div>
                {view==='graph'?<DashboardDiagram diagram={focusedGraph} positions={Object.keys(positions).length?{...arranged,...positions}:arranged} onPositionsChange={setPositions} onOpen={choose} disabled={busy}/>:<div className="debug-reading-list">{diagram.nodes.map(node=><button key={node.id} onClick={()=>choose(node)}><span><small>{node.kind}</small><strong>{node.label}</strong></span><b>{connectionValue(node)}</b></button>)}</div>}
                <details className="debug-object-list" {...disclosure('objectChooser')}><summary>Choose an object</summary>{diagram.nodes.map(n=><button key={n.id} onClick={()=>choose(n)}>{n.label}</button>)}</details>
            </section>
                    </DebugCard>
                    <DebugCard id="debug-source-inspector" title={selected&&!selectedIsControl?selected.label:'Input inspector'} description="Working values, captured values and editable inputs." open={!!openCards.sourceInspector} onOpenChange={value=>setCard('sourceInspector',value)}>
                        {!selectedIsControl?panel:<p className="debug-note">An event or actuator is selected. Its record is in step 4. Choose a sensor, function or endpoint to inspect inputs here.</p>}
                    </DebugCard>
                </div>
            </DebugCard>
            <DebugCard id="debug-stage-control" number={3} title="Evaluate control" description="Calculate events and channel commands using the prepared input image." badge={stageStatus[2]} warning={!inputsReady} open={!!openCards.control} onOpenChange={value=>setCard('control',value)}>
                <div className="debug-stage-action"><div><strong>{inputsReady?`Use prepared input revision ${debug.input_revision}.`:'Return to step 2 and recompute inputs first.'}</strong><p>Functions and sensor readings are not rerun. Event flags, policy decisions and destination commands are calculated as previews only.</p></div><IonButton disabled={readonly||!phased||!inputsReady} onClick={()=>void command('debug_evaluate',{kind:'policies'})}>Evaluate policies</IonButton></div>
            </DebugCard>
            <DebugCard id="debug-stage-results" number={4} title="Inspect outputs" description="Review events, actuator states, policy inputs and destination previews." badge={stageStatus[3]} warning={hasPreviousControl&&!policiesReady} open={!!openCards.results} onOpenChange={value=>setCard('results',value)}>
                {hasPreviousControl&&!policiesReady&&<SettingsNotice tone="warning">Previous results from revision {debug.control_revision} are retained for reference. They are outdated for revision {debug.revision}.</SettingsNotice>}
                {!hasPreviousControl&&<SettingsNotice>Evaluate policies in step 3 to create control results. Captured actuator states remain available for inspection.</SettingsNotice>}
                <div className="debug-workspace debug-output-workspace"><div className="debug-control-objects">{diagram.nodes.filter(node=>['actuator','event','procedure'].includes(node.kind)).map(node=><button key={node.id} onClick={()=>choose(node)}><span><small>{node.kind}</small><strong>{node.label}</strong></span><b>{node.kind==='procedure'?'Inspect connections':policiesReady?'Current':hasPreviousControl?'Outdated':'Captured'}</b></button>)}</div>
                    <DebugCard id="debug-control-inspector" title={selectedIsControl?selected!.label:'Control inspector'} description="Input conditions, result and destination." open={!!openCards.controlInspector} onOpenChange={value=>setCard('controlInspector',value)}>{selectedIsControl?panel:<p className="debug-note">Select an event or actuator to inspect its channels, captured state, inputs and outputs.</p>}</DebugCard>
                </div>
                <details className="debug-all-control-records" {...disclosure('allControlRecords')}><summary>All retained control records / revision {debug.control_revision??'none'}</summary><Values value={controlTraces}/></details>
            </DebugCard>
        </>}
    </main></IonContent></IonPage>;
}
