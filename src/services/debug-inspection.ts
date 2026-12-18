import { debugRecord as record, type DebugState } from './controller-debug';
import type { DashboardDiagram, DiagramNode } from './dashboard-diagram';

export interface InspectionContext {
    state: DebugState; diagram: DashboardDiagram; configuration: Record<string, unknown>;
    sensorIds: Record<string, string>; channel: string; procedures: Record<string, unknown>;
    previousControl?: Pick<DebugState,'control_revision'|'control_traces'> | null;
}
export interface InspectionInput {
    node: DiagramNode; relationship: string; values: Record<string, unknown>;
    recorded: boolean; invalid: boolean; pinned: boolean; statusOnly: boolean; note: string;
}
export interface InspectionComparison { field: string; before: unknown; after: unknown; changed: boolean }
export interface ObjectInspection {
    title: string; explanation: string; outdated: boolean; evaluated: boolean; failed: boolean;
    inputs: InspectionInput[]; contextInputs: Record<string,unknown>; decision: Record<string,unknown>; outputs: Record<string, unknown>; comparisons: InspectionComparison[];
    comparisonLabel: string; destination: Record<string, unknown>; facts: Record<string, unknown>;
    upstream: { node: DiagramNode; path: string[] } | null; isolated: Record<string, unknown> | null;
}
const owns=(value:Record<string,unknown>,key:string)=>Object.prototype.hasOwnProperty.call(value,key);
const same=(left:unknown,right:unknown)=>JSON.stringify(left)===JSON.stringify(right);
function flatten(value:Record<string,unknown>,prefix=''):Record<string,unknown> {
    const result:Record<string,unknown>={};
    for(const [key,item] of Object.entries(value)) {
        const path=prefix?`${prefix}.${key}`:key;
        if(item!==null&&typeof item==='object'&&!Array.isArray(item)&&Object.keys(item).length)Object.assign(result,flatten(record(item),path));
        else result[path]=item;
    }
    return result;
}
const control=(node:DiagramNode)=>node.kind==='event'||node.kind==='actuator';
export function inspectionTrace(node:DiagramNode,ctx:InspectionContext):Record<string,unknown> {
    const key=node.kind==='sensor'?`sensor:${ctx.sensorIds[node.reference]??node.reference}`:
        node.kind==='actuator'?`actuator:${node.reference}:${ctx.channel}`:node.id;
    if(node.kind==='endpoint'&&record(ctx.state.last_call).id===node.reference)return record(ctx.state.last_call);
    return record(control(node)?record(ctx.state.control_traces)[key]??ctx.state.traces[key]:ctx.state.traces[key]);
}
export function inspectionValue(node:DiagramNode,ctx:InspectionContext,image=ctx.state.image):Record<string,unknown> {
    const root=record(image);
    if(node.kind==='sensor')return record(record(root.sensors)[ctx.sensorIds[node.reference]??node.reference]);
    if(node.kind==='endpoint')return record(record(root.resources)[node.reference]);
    if(node.kind==='function')return record(record(root.functions)[node.reference]);
    if(node.kind==='event')return record(record(root.events)[node.reference]);
    if(node.kind==='actuator') {
        const component=(node.capability?.channels.find(channel=>channel.id===ctx.channel)??node.capability?.channels[0])?.binding.component_id;
        return record(record(root.actuators)[component??node.reference]);
    }
    return {};
}
function actionOnly(node:DiagramNode,ctx:InspectionContext):boolean {
    const declaration=record(record(ctx.configuration.user_resources)[node.reference]);
    return node.kind==='endpoint'&&declaration.contract_version===2&&!Object.keys(record(declaration.returns)).length;
}
function invalid(node:DiagramNode,ctx:InspectionContext):boolean {
    if(node.unresolved&&!Object.keys(inspectionValue(node,ctx)).length)return true;
    if(node.kind==='endpoint'){if(actionOnly(node,ctx))return false;const status=record(record(record(ctx.state.image.status).endpoints)[node.reference]);return status.valid===false||status.received===false||(node.reference.startsWith('local:')&&inspectionValue(node,ctx).valid===false);}
    if(node.kind==='function')return inspectionTrace(node,ctx).valid===false;
    return inspectionValue(node,ctx).valid===false;
}
function identity(node:DiagramNode,ctx:InspectionContext):string[] {
    if(node.kind==='sensor')return [`sensors.${ctx.sensorIds[node.reference]??node.reference}`];
    if(node.kind==='endpoint')return [`resources.${node.reference}`,`status.endpoints.${node.reference}`];
    if(node.kind==='function')return [`functions.${node.reference}`];
    if(node.kind==='event')return [`events.${node.reference}`];
    if(node.kind==='actuator')return node.capability?.channels.length?node.capability.channels.map(channel=>`actuators.${channel.binding.component_id}`):[`actuators.${node.reference}`];
    return [];
}
function recordedReads(source:DiagramNode,trace:Record<string,unknown>,ctx:InspectionContext) {
    const inputs=record(trace.inputs),values:Record<string,unknown>={};let statusOnly=true;
    for(const prefix of identity(source,ctx)) {
        for(const [key,value] of Object.entries(inputs))if(key===prefix||key.startsWith(prefix+'.')) {
            values[key]=value;if(!prefix.startsWith('status.'))statusOnly=false;
        }
        let nested:unknown=inputs;
        for(const part of prefix.split('.'))nested=record(nested)[part];
        if(nested!==undefined){values[prefix]=nested;if(!prefix.startsWith('status.'))statusOnly=false;}
    }
    const sourceId=source.kind==='sensor'?ctx.sensorIds[source.reference]??source.reference:source.reference;
    for(const key of [sourceId,`function:${sourceId}`])if(owns(inputs,key)){values[key]=inputs[key];statusOnly=false;}
    // Threshold endpoint previews store their selected value under "source".
    if(source.kind==='endpoint'&&record(trace.settings).resource_id===source.reference&&owns(inputs,'source')){values.source=inputs.source;statusOnly=false;}
    return {values,statusOnly:Object.keys(values).length>0&&statusOnly};
}
function inputEdges(node:DiagramNode,ctx:InspectionContext) {
    const edges=ctx.diagram.edges.filter(edge=>edge.target===node.id);
    if(node.kind!=='actuator')return edges;
    const config=record(record(record(ctx.configuration.app_configuration).controls)[node.reference]);
    const trace=inspectionTrace(node,ctx),settings=Object.keys(record(trace.settings)).length?record(trace.settings):record(record(config.inlineConfigurations)[ctx.channel]);
    const policy=trace.policy??record(config.channelPolicies)[ctx.channel];
    const allowed=new Set<string>();
    if(policy==='event_control')for(const key of ['flip_event','flop_event'])if(settings[key])allowed.add(`event:${String(settings[key])}`);
    if(policy==='resource_value') {
        const id=record(settings.source).resource_id;
        if(typeof id==='string')allowed.add(id.startsWith('function:')?id:`endpoint:${id}`);
    }
    if(policy==='threshold_rules'||policy==='trigger') {
        if(typeof settings.resource_id==='string')allowed.add(`endpoint:${settings.resource_id}`);
        const sensor=String(settings.sensorComponentId??settings.sensorId??record(settings.sensor).sensorId??'');
        for(const candidate of ctx.diagram.nodes)if(candidate.kind==='sensor'&&(ctx.sensorIds[candidate.reference]===sensor||candidate.reference===sensor.split('.')[0]))allowed.add(candidate.id);
    }
    return edges.filter(edge=>{
        const source=ctx.diagram.nodes.find(candidate=>candidate.id===edge.source);
        if(source?.kind!=='procedure')return allowed.has(edge.source);
        const channels=record(ctx.procedures[source.reference]).channels;
        return Array.isArray(channels)&&channels.some(item=>record(item).capability_id===node.reference&&record(item).channel_id===ctx.channel);
    });
}
export function buildObjectInspection(node:DiagramNode,ctx:InspectionContext):ObjectInspection {
    const trace=inspectionTrace(node,ctx),evaluated=Object.keys(trace).length>0;
    const outdated=evaluated&&ctx.state.workflow_version===1&&node.kind!=='endpoint'&&(control(node)?!ctx.state.policies_ready:!ctx.state.inputs_ready);
    const failed=trace.valid===false;
    let title=evaluated?(failed?'Evaluation unavailable':'Evaluation recorded'):'Frozen snapshot';
    let explanation=typeof trace.reason==='string'?trace.reason:'';
    if(failed&&typeof trace.error==='string'&&trace.error)explanation=trace.error;
    if(node.kind==='function') {
        title=evaluated?(failed?'Function did not return a valid result':'Named values returned'):'Captured function values';
        explanation ||= evaluated?'The controller recorded these inputs and named outputs.':'No calculation record is available. These values come from the frozen image.';
    }else if(node.kind==='actuator') {
        title=!evaluated?'Policy not evaluated':trace.has_command===false?'No new command proposed':trace.safe_fallback===true?'Safe fallback proposed':failed?'Policy input unavailable':'Command preview';
        explanation ||= !evaluated?'Prepare inputs and evaluate policies in step 3.':trace.has_command===false?'No command was proposed by this evaluation.':trace.policy==='manual_binary'?`The recorded manual setting is ${record(trace.inputs).manual_on===true?'ON':'OFF'}.`:'The recorded policy settings and inputs produced this preview.';
    }else if(node.kind==='event') {
        title=!evaluated?'Event not evaluated':failed?'Event source unavailable':record(trace.outputs).flag===true?'Event fired':'Event did not fire';
        explanation ||= evaluated?'Inspect the recorded condition and event state below.':'Evaluate policies in step 3 to record the event decision.';
    }else if(node.kind==='procedure') {
        title='Procedure declaration';explanation='Procedures were idle at debug entry. Execution is paused; no procedure actions or waits are simulated.';
    }else if(node.kind==='sensor') {
        title=invalid(node,ctx)?'Reading unavailable':'Working reading';
        explanation ||= evaluated?'This derived reading was computed from the frozen inputs.':'This reading is a frozen input. Inspection does not acquire another sample.';
    }else {
        const status=record(record(record(ctx.state.image.status).endpoints)[node.reference]);
        title=actionOnly(node,ctx)?'Action-only endpoint':status.received===false?'No accepted sample yet':status.valid===false?'Cache unavailable or stale':'Frozen endpoint cache';
        explanation=actionOnly(node,ctx)?'This endpoint declares no business return values. Status and accepted calls can still be inspected. Only the separate Call endpoint action sends a real OUT request.':'These are cached business values. Only the separate Call endpoint action sends a real OUT request.';
    }
    const inputs=inputEdges(node,ctx).flatMap(edge=>{
        const source=ctx.diagram.nodes.find(candidate=>candidate.id===edge.source);if(!source)return [];
        const read=recordedReads(source,trace,ctx);
        if(node.kind==='endpoint'&&source.kind==='sensor') {
            const mappings=record(record(record(ctx.configuration.user_resources)[node.reference]).request).sensor_mappings;
            if(Array.isArray(mappings))for(const mapping of mappings) {
                const item=record(mapping),field=String(item.field??'');
                if(item.include!==false&&item.component_id===ctx.sensorIds[source.reference]&&owns(record(trace.inputs),field))read.values[field]=record(trace.inputs)[field];
            }
        }
        const recorded=Object.keys(read.values).length>0;
        const ids=[source.reference,ctx.sensorIds[source.reference],...(source.capability?.channels??[]).map(channel=>channel.binding.component_id)];
        const pinned=ctx.state.overrides.some(edit=>ids.includes(edit.id)&&((source.kind==='endpoint'&&['resources','endpoint_status'].includes(edit.collection))||(source.kind==='sensor'&&edit.collection==='sensors')||(source.kind==='event'&&edit.collection==='events')||(source.kind==='actuator'&&edit.collection==='actuators')));
        return [{node:source,relationship:edge.label,values:recorded?read.values:inspectionValue(source,ctx),recorded,invalid:invalid(source,ctx),pinned,statusOnly:read.statusOnly,
            note:node.kind==='endpoint'&&recorded?'Values sent by the last explicit OUT call; later edits do not rewrite that request.':source.kind==='procedure'?'Declared channel ownership; no procedure is running in debug.':recorded?(read.statusOnly?'Only endpoint status was read; an unavailable business cache may be handled by the script.':'Values recorded by the controller for this evaluation.'):'Declared connection. No read was recorded here; the snapshot values below are available inputs.'}];
    });
    const covered=new Set(inputs.flatMap(input=>input.recorded?Object.keys(flatten(input.values)):[]));
    const contextInputs=Object.fromEntries(Object.entries(flatten(record(trace.inputs))).filter(([key])=>!covered.has(key)));
    const decision:Record<string,unknown>={};
    const settings=record(trace.settings);
    for(const key of ['condition','threshold','rearm','fire_initial','every','conditions','manualOn','flip_event','flip_value','flop_event','flop_value','initial_value','source','safe_value','failure','failure_handling','low','high','sensorId','sensorComponentId','resource_id','return_field','points','curve','interpolation','grace_seconds'])if(owns(settings,key))decision[key]=settings[key];
    if(node.kind==='function'){const returns=record(record(record(ctx.configuration.functions)[node.reference]).returns);if(Object.keys(returns).length)decision['Declared return types']=returns;}
    if(node.kind==='endpoint') {
        const declaration=record(record(ctx.configuration.user_resources)[node.reference]);
        for(const key of ['direction','protocol','arguments','returns'])if(owns(declaration,key))decision[key]=declaration[key];
    }
    const working=inspectionValue(node,ctx),captured=inspectionValue(node,ctx,ctx.state.baseline);
    let outputs=Object.keys(record(trace.outputs)).length?record(trace.outputs):working;
    if(node.kind==='actuator')outputs=record(trace.outputs);
    if(node.kind==='endpoint')outputs=working;
    if(node.kind==='sensor')outputs=Object.fromEntries(['value','unit','valid'].filter(key=>owns(outputs,key)).map(key=>[key,outputs[key]]));
    let before=captured,after=working,comparisonLabel='Captured vs working image';
    if(node.kind==='actuator') {
        const previous=ctx.previousControl?record(record(ctx.previousControl.control_traces)[`actuator:${node.reference}:${ctx.channel}`]):{};
        before=record(previous.outputs);after=record(trace.outputs);comparisonLabel=ctx.previousControl?`Previous preview (revision ${ctx.previousControl.control_revision??'unknown'}) vs this preview`:'No previous preview in this app session';
        if(!ctx.previousControl)before={};
    }
    const metadata=node.kind==='sensor'?['timestamp','sample_id','age_ms','raw_value','status']:node.kind==='event'?['next_state']:[];
    const keys=[...new Set([...Object.keys(before),...Object.keys(after)])].filter(key=>!metadata.includes(key));
    const comparisons=(node.kind==='procedure'||(node.kind==='actuator'&&!ctx.previousControl)?[]:keys.map(field=>({field,before:before[field],after:after[field],changed:!same(before[field],after[field])})));
    // A declared path is a diagnostic lead, never proof that arbitrary Lua read it.
    const queue=inputs.map(input=>({node:input.node,path:[input.node.label,node.label]})),seen=new Set([node.id]);let upstream:ObjectInspection['upstream']=null;
    while(queue.length) {
        const item=queue.shift()!;if(seen.has(item.node.id))continue;seen.add(item.node.id);
        // Frozen caches and actuator state are terminal inputs, not newly executed policies/requests.
        const canFollow=item.node.kind==='function'||item.node.kind==='event'||(item.node.kind==='sensor'&&Object.keys(inspectionTrace(item.node,ctx)).length>0);
        const parents=(canFollow?ctx.diagram.edges:[]).filter(edge=>edge.target===item.node.id).flatMap(edge=>{const parent=ctx.diagram.nodes.find(candidate=>candidate.id===edge.source);return parent?[parent]:[];});
        if(invalid(item.node,ctx))upstream=item;
        for(const parent of parents)if(!seen.has(parent.id))queue.push({node:parent,path:[parent.label,...item.path]});
    }
    if(!failed&&!invalid(node,ctx)&&trace.safe_fallback!==true)upstream=null;
    const facts:Record<string,unknown>={};
    if(trace.duration_us!==undefined)facts['Evaluation time (microseconds)']=trace.duration_us;
    if(trace.policy!==undefined)facts.Policy=String(trace.policy).replaceAll('_',' ');
    if(node.kind==='endpoint'){const status=record(record(record(ctx.state.image.status).endpoints)[node.reference]);for(const key of ['received','valid','busy','state'])if(owns(status,key))facts[key]=status[key];}
    if(node.kind==='actuator'){const command=record(trace.outputs).command;if(typeof command==='number'&&Number.isFinite(command))facts['Preview command']=trace.value_type==='binary'||trace.value_type==='trigger'?(command>0?'ON':'OFF'):`${Number((command*100).toFixed(2))}%`;facts.Delivery='Preview only; no command sent';if(trace.safe_fallback!==undefined)facts['Safe fallback']=trace.safe_fallback;}
    if(node.kind==='actuator'&&!node.capability){facts['Captured actuator input']=captured;facts['Working actuator input']=working;}
    if(node.kind==='procedure') {
        const definition=record(ctx.procedures[node.reference]);
        facts.Implementation=definition.implementation??'lua';facts['Maximum run (ms)']=definition.max_run_ms;
        facts['Declared ownership']=Array.isArray(definition.channels)?definition.channels:[];
        facts['Permitted OUT actions']=definition.endpoint_actions??[];
    }
    const inspection=record(ctx.state.inspection);
    const isolated=node.kind==='function'&&inspection.id===node.reference?{revision:inspection.revision,current:inspection.revision===ctx.state.revision,trace:record(record(inspection.traces)[node.id])}:null;
    return {title,explanation,outdated,evaluated,failed,inputs,contextInputs,decision,outputs,comparisons,comparisonLabel,destination:record(trace.destination),facts,upstream,isolated};
}
