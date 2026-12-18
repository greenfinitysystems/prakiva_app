import type { SavedController } from '../models/saved-controller';
import type { ControllerCapabilitiesDocument, ControllerConfigurationReadResult } from './controller-api';
import type { ControllerReport, ReportChart, ReportSection } from './report-model';
import { dateTime, human, record, text } from './report-model';
import { parseFunctions } from './function-configuration';
import { parseEvents, scheduleConditionSummary } from './event-configuration';
import { effectiveProcedures } from './procedure-configuration';
import { buildDashboardDiagram } from './dashboard-diagram';
import { productSensors } from './product-definition';
import { projectUserComponents, parseUserComponents } from './user-component-configuration';
import { POLICY_LABELS } from '../config/control-policies';

const list = (values: string[]) => values.length ? values.join(', ') : 'None';
const widgets:Record<string,string>={gauge:'Circular gauge',linear:'Edgewise panel meter',text:'Digital display',percentage:'Percentage display',none:'Hidden'};
const fields = (value: unknown) => Object.entries(record(value)).map(([name,type])=>`${name}: ${text(type)}`).join(', ') || 'None (interaction only)';
const ref = (value: unknown) => {const source=record(value);return source.resource_id ? `${text(source.resource_id)}.${text(source.return_field)}` : 'Not bound';};
/** Endpoint addresses are descriptive only. Never publish URL credentials, query values or fragments. */
export function reportEndpointAddress(value: unknown): string {
    if(typeof value!=='string'||!value)return 'Not configured';
    try {const url=new URL(value);return `${url.protocol}//${url.host}${url.pathname}${url.search?' [query values omitted]':''}`;}
    catch{return 'Address omitted (not a valid absolute URL)';}
}
function chartFor(value: unknown, title: string, min: number, max: number, color: unknown, unit: string, binary: boolean): ReportChart|undefined {
    const curve=record(value);
    if(!Array.isArray(curve.points))return;
    const points=curve.points.filter((point):point is {x:number;y:number}=>typeof record(point).x==='number'&&Number.isFinite(record(point).x)&&typeof record(point).y==='number'&&Number.isFinite(record(point).y)).map(point=>({x:point.x,y:point.y}));
    if(!points.length)return;
    return {title,points,min,max,color:typeof color==='string'&&/^#[0-9a-f]{6}$/i.test(color)?color:'#247c78',unit,binary};
}
export function buildDefinitionReport(controller: SavedController, discovery: ControllerCapabilitiesDocument, envelope: ControllerConfigurationReadResult, generatedAt: string, captureStartedAt: string): ControllerReport {
    const config=record(envelope.configuration), product=projectUserComponents(discovery,parseUserComponents(config));
    const app=record(config.app_configuration), controls=record(app.controls), labels=record(record(app.presentation).capabilityLabels), colors=record(record(app.presentation).channelColors);
    const functions=parseFunctions(config.functions), events=parseEvents(config.events), procedures=effectiveProcedures(product,config.procedures), endpoints=record(config.user_resources);
    const name=(id:string,fallback:string)=>typeof labels[id]==='string'?String(labels[id]):fallback;
    const sections: ReportSection[]=[{title:'Configuration record',description:'This report describes saved declarations, not live sensor readings or physical output feedback.',rows:[['Platform version',text(discovery.controller.firmware_version)],['Product version',text(discovery.controller.product_version)],['Configuration stored',text(envelope.configuration_exists)],['Saved at (UTC)',dateTime(envelope.configuration_timestamp)],['Saved revision',text(envelope.configuration_revision)],['Active revision',text(envelope.active_configuration_revision)],['Activation state',text(envelope.activation_state)],['Reboot required',text(envelope.reboot_required??false)],['Source','Controller-saved configuration; local drafts excluded']]}];
    const sensors=productSensors(product);
    for(const cap of product.capabilities.filter(cap=>cap.kind==='sensor'))for(const channel of cap.channels){
        const declaration=sensors.find(sensor=>sensor.capability_id===cap.id&&sensor.channel_id===channel.id), component=product.components.find(c=>c.id===channel.binding.component_id), control=record(controls[cap.id]);
        const source=record(config.sensor_sources)[channel.binding.component_id]??declaration?.default_source;
        sections.push({title:`Sensor / ${name(cap.id,cap.name)}`,rows:[['Channel',`${channel.label} (${cap.id}.${channel.id})`],['Component',channel.binding.component_id],['Implementation',`${component?.user_defined?'User-defined':'Built-in'} / ${component?.driver??'Not published'}`],['Source',ref(source)],['Source editable',text(declaration?.source_editable??false)],['Display',(widgets[String(record(control.sensorWidgets)[channel.id])]??'Not enabled')],['Precision',text(record(control.sensorPrecision)[channel.id]??'Default')],['Range',`${text(channel.min)} to ${text(channel.max)} ${channel.unit??''}`]]});
    }
    for(const cap of product.capabilities.filter(cap=>cap.kind==='actuator'))for(const channel of cap.channels){
        const control=record(controls[cap.id]), policy=record(control.channelPolicies)[channel.id], settings=record(record(control.inlineConfigurations)[channel.id]), component=product.components.find(c=>c.id===channel.binding.component_id);
        const remote=record(record(config.remote_actuators)[channel.binding.component_id]);
        const destination=component?.procedure_id?`Procedure: ${text(component.procedure_id)}`:remote.resource_id?`OUT endpoint: ${text(remote.resource_id)}`:`Local hardware: ${component?.driver??'Not published'} (${channel.binding.component_id})`;
        const rows=[['Channel',`${channel.label} (${cap.id}.${channel.id})`],['Value type',channel.valueType],['Destination',destination],['GPIO resources',component?.resources?Object.entries(component.resources).map(([port,id])=>`${port}: ${id}`).join(', '):'None'],['Policy',typeof policy==='string'?POLICY_LABELS[policy as keyof typeof POLICY_LABELS]??human(policy):'Not enabled'],['Physical range',channel.valueType==='trigger'?'Invocation (no analog range)':channel.min===undefined||channel.max===undefined?channel.valueType==='binary'?'ON / OFF':'Not published':`${channel.min} to ${channel.max} ${channel.unit??''}`]];
        if(policy==='event_control')rows.push(['Flip',`${text(settings.flip_event)} → ${text(settings.flip_value)}`],['Flop',settings.flop_event?`${text(settings.flop_event)} → ${text(settings.flop_value)}`:'None'],['Initial state command',text(settings.initial_value)],['Conflict resolution','Flop wins when both events fire']);
        else if(policy==='resource_value')rows.push(['Command source',ref(settings.source)],['Unavailable / stale command',text(settings.safe_value)]);
        else if(policy==='manual_binary')rows.push(['Manual state',settings.manualOn?'ON':'OFF']);
        else if(policy==='threshold_rules'){for(const key of ['sensorId','resource_id','return_field','lowThreshold','highThreshold','lowAction','highAction','failure_mode','failure_grace_seconds','safe_value'])if(settings[key]!==undefined)rows.push([human(key),text(settings[key])]);}
        else if(policy==='trigger')rows.push(['Execution','Manual invocation; busy requests are not queued']);
        const curves=Array.isArray(control.curves)?control.curves:[];
        const curve=policy==='analog_curve'?curves.find(curve=>record(curve).id===channel.id):policy==='binary_curve'?settings.curve:undefined;
        const chart=chartFor(curve,`${channel.label} / daily command profile`,channel.min??0,channel.max??1,colors[`${cap.id}:${channel.id}`]??record(curve).color,channel.unit??'',channel.valueType==='binary');
        sections.push({title:`Actuator / ${name(cap.id,cap.name)} / ${channel.label}`,rows,chart,notes:[channel.valueType==='trigger'?'Trigger requests use the procedure ownership and safe-cleanup lifecycle.':'Policy commands use 0-1. Binary zero is OFF; positive is ON. Physical scaling belongs to the destination driver.']});
    }
    for(const [id,raw]of Object.entries(endpoints)){
        const endpoint=record(raw);
        sections.push({title:`Endpoint / ${id}`,rows:[['Direction',endpoint.direction==='in'?'IN / external caller initiates':'OUT / controller initiates'],['Protocol',text(endpoint.protocol)],['Address / local path',endpoint.protocol==='mqtt-json'?`${text(record(endpoint.mqtt).connection_id)} / ${text(record(endpoint.mqtt).topic)}`:endpoint.direction==='in'?text(endpoint.path):endpoint.protocol==='ble-json'?`${text(record(endpoint.ble).connection_id)} / ${text(record(endpoint.ble).path)}`:reportEndpointAddress(endpoint.endpoint_uri)],['Named returns',fields(endpoint.returns)],['Snapshot response function',text(endpoint.response_function??'None')],['Required arguments',fields(endpoint.arguments)],['Command argument',text(endpoint.command_field??'None')],['Periodic acquisition (seconds)',text(endpoint.poll_interval_seconds??0)],['Flood control (seconds)',text(endpoint.flood_control_seconds??'System default')],['Freshness (seconds)',text(endpoint.stale_after_seconds??'Default')]],notes:['Business values are cached. Reading a source never initiates acquisition. Credentials, HTTP headers, query values and request bodies are excluded.']});
    }
    for(const [id,definition]of Object.entries(functions))sections.push({title:`Function / ${id}`,rows:[['Named returns',fields(definition.returns)],['Functions read',list(definition.dependencies)],['Sensors read',list(definition.sensor_dependencies)],['Actuators read',list(definition.actuator_dependencies)],['Endpoints read',list(definition.resource_dependencies)]],notes:['Read-only evaluation against the completed process image. Raw script source is excluded.']});
    for(const [id,definition]of Object.entries(events)){
        const rows:string[][]=[['Event type',human(definition.kind)]];
        if(definition.kind==='schedule')rows.push(...definition.conditions.map((row,index)=>[`OR condition ${index+1}`,scheduleConditionSummary(row)]));
        else if(definition.kind==='function')rows.push(['Boolean field',`${definition.source.id}.${definition.source.field}`],['Firing behavior','Every cycle with a valid true result']);
        else if(definition.kind==='threshold')rows.push(['Source',`${definition.source.kind}: ${definition.source.id}.${definition.source.field}`],['Condition',`${definition.condition} ${definition.threshold}`],['Rearm',String(definition.rearm)],['Initially satisfied',definition.fire_initial?'Fire':'Establish baseline']);
        else if(definition.kind==='cycles')rows.push(['Interval',`Every ${definition.every} controller cycles`]);
        else rows.push(['Accepted IN endpoint',definition.endpoint_id]);
        sections.push({title:`Event / ${definition.name||id}`,description:id,rows,notes:['Flags are shared and read-only for the whole controller cycle; consumers do not consume an event.']});
    }
    for(const [id,definition]of Object.entries(procedures))sections.push({title:`Procedure / ${id}`,rows:[['Implementation',definition.implementation==='native'?`Built-in C++ / ${definition.entry_point}`:'User Lua'],['Maximum runtime',`${definition.max_run_ms} ms`],['Functions read',list(definition.dependencies)],['Sensors read',list(definition.sensor_dependencies)],['Actuators read',list(definition.actuator_dependencies)],['Endpoints read',list(definition.resource_dependencies)],['OUT actions',list(definition.endpoint_actions)],...definition.channels.map(channel=>['Owned channel',`${channel.capability_id}.${channel.channel_id} / safe ${channel.safe_value} / completion ${channel.completion_value??'hold'}`])],notes:['Cooperative execution can span controller cycles. Channel ownership, timeout and cleanup remain enforced. Raw script source is excluded.']});
    const graph=buildDashboardDiagram(product,config,functions,Object.fromEntries(Object.entries(labels).filter((pair):pair is [string,string]=>typeof pair[1]==='string')));
    for(const [id,broker] of Object.entries(record(config.mqtt_connections))){const b=record(broker);sections.push({title:`MQTT broker / ${id}`,rows:[['Name',text(b.name)],['Host',text(b.host)],['Port',text(b.port)],['TLS',text(b.tls)],['Delivery','MQTT 3.1.1 / QoS 0 / no offline replay']],notes:['Username, password and certificates are excluded. A successful publication does not confirm physical actuation.']});}
    sections.splice(1,0,{title:'Object inventory',description:'Declared objects, grouped by responsibility.',bars:[{label:'Sensors',value:product.capabilities.filter(c=>c.kind==='sensor').length,unit:'objects'},{label:'Actuators',value:product.capabilities.filter(c=>c.kind==='actuator').length,unit:'objects'},{label:'Endpoints',value:Object.keys(endpoints).length,unit:'objects'},{label:'Functions',value:Object.keys(functions).length,unit:'objects'},{label:'Events',value:Object.keys(events).length,unit:'objects'},{label:'Procedures',value:Object.keys(procedures).length,unit:'objects'}]},{title:'System connections',description:'Connections follow declared data, event and command dependencies. Cross-page relationships are listed in the connection index.',topology:{nodes:graph.nodes.map(node=>({id:node.id,label:node.label,kind:node.kind})),edges:graph.edges.map(edge=>({source:edge.source,target:edge.target,label:edge.label}))}});
    sections.push({title:'Connection index',columns:['From','To','Relationship'],rows:graph.edges.map(edge=>[`${graph.nodes.find(node=>node.id===edge.source)?.label??edge.source} (${edge.source})`,`${graph.nodes.find(node=>node.id===edge.target)?.label??edge.target} (${edge.target})`,edge.label])});
    const hardware=Array.isArray(product.resources)?product.resources:[];
    if(hardware.length)sections.push({title:'Local hardware resources',columns:['Resource','Type','Published wiring'],rows:hardware.map(raw=>{const resource=record(raw);return [text(resource.id),text(resource.type),['gpio','direction','sda_gpio','scl_gpio','pwm_channel','resolution_bits','frequency_hz'].filter(key=>resource[key]!==undefined).map(key=>`${human(key)}: ${text(resource[key])}`).join(' / ')||'See product wiring'];})});
    const counts=[['Sensors',product.capabilities.filter(c=>c.kind==='sensor').length],['Actuators',product.capabilities.filter(c=>c.kind==='actuator').length],['Endpoints',Object.keys(endpoints).length],['Automation objects',Object.keys(functions).length+Object.keys(procedures).length+Object.keys(events).length]] as const;
    return {kind:'definition',title:'System Definition',subtitle:'A field guide to the sensors, channels and automation behind your system.',controllerName:controller.name,deviceId:controller.deviceId,generatedAt,captureStartedAt,scope:'Controller-saved definition / local drafts excluded',metrics:counts.map(([label,value])=>({label,value:String(value)})),sections,coverage:[envelope.reboot_required?'Saved topology is pending reboot. Discovery describes the current runtime; user declarations are projected from saved configuration for this document.':'Saved configuration and published capabilities were read from the controller.',...(!envelope.configuration_exists?['No configuration is stored. Built-in declarations are shown; user policies are not assumed.']:[]),'Definitions do not establish current readings, output feedback or successful physical actions.','Raw scripts, passwords, endpoint keys, HTTP headers, request bodies and URL query values are excluded.']};
}
