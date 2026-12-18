import { MqttConnectionDraftStore, parseMqttConnections, type MqttConnections } from '../../services/mqtt-connections';
import SecretInput from '../settings/SecretInput';
import { useEditorDismiss } from '../../hooks/useEditorDismiss';
import type { FunctionDefinitions } from '../../services/function-configuration';
import type { SavedController } from '../../models/saved-controller';
import BleConnectionsPanel from '../BleConnectionsPanel';
import { BleConnectionDraftStore, parseBleConnections, type BleConnections } from '../../services/ble-connections';
import { ControllerSynchronizationStore } from '../../services/controller-synchronization-store';
import '../../theme/styles/pages/ConnectivityPage.css';
import { useEffect, useState } from 'react';
import { IonButton, IonButtons, IonFooter, IonCheckbox, IonContent, IonHeader, IonInput, IonItem, IonLabel, IonModal, IonSelect, IonSelectOption, IonTextarea, IonTitle, IonToolbar, IonText } from '@ionic/react';
import { normalizeEndpoint, validateEndpoint } from '../../services/endpoint-contract';
interface Mapping { component_id: string; field: string; include: boolean }
interface Field { name: string; type: string }
interface Props { functions?:FunctionDefinitions; controller?: SavedController; id: string; declaration: Record<string, unknown>; sensors: {component_id:string;label:string}[]; protocols: string[]; reserved: string[]; editing: boolean; onSave: (id:string, declaration:Record<string,unknown>)=>void; onClose:()=>void }
const identifier = (s:string) => /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(s);
const asRecord = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string,unknown> : {};
export default function ResourceEditor({functions={},controller,id,declaration,sensors,protocols,reserved,editing,onSave,onClose}:Props) {
 const initial = Object.keys(declaration).length ? normalizeEndpoint(declaration) : { direction: 'out', contract_version: 2 };
 const req = asRecord(initial.request);
 const mqttInitial=asRecord(initial.mqtt);
 const [mqttConnections,setMqttConnections]=useState<MqttConnections>({}),[mqttId,setMqttId]=useState(String(mqttInitial.connection_id??'')),[topic,setTopic]=useState(String(mqttInitial.topic??'')),[retain,setRetain]=useState(mqttInitial.retain===true),[acceptRetained,setAcceptRetained]=useState(mqttInitial.accept_retained===true);
 const [name,setName]=useState(id), [direction,setDirection]=useState(String(initial.direction));
 const [protocol,setProtocol]=useState(String(initial.protocol ?? protocols[0] ?? 'http-get'));
 const [connections,setConnections]=useState<BleConnections>({}),[connectionEditor,setConnectionEditor]=useState(false);
 const [connectionId,setConnectionId]=useState(String(asRecord(initial.ble).connection_id??''));
 const [remotePath,setRemotePath]=useState(String(asRecord(initial.ble).path??''));
 const [remoteKey,setRemoteKey]=useState(String(asRecord(initial.ble).secret_key??''));
 useEffect(()=>{let active=true;if(controller)void ControllerSynchronizationStore.load(controller.deviceId).then(snapshot=>{if(active){setConnections(BleConnectionDraftStore.get(controller.deviceId)??parseBleConnections(snapshot?.configuration.configuration?.ble_connections));setMqttConnections(MqttConnectionDraftStore.get(controller.deviceId)??parseMqttConnections(snapshot?.configuration.configuration?.mqtt_connections));}}).catch(e=>{if(active)setError(String(e));});return()=>{active=false;};},[controller]);
 const [uri,setUri]=useState(String(initial.endpoint_uri ?? ''));
 const [path,setPath]=useState(String(initial.path ?? ''));
 const [secret,setSecret]=useState(String(initial.secret_key ?? ''));
 const [command,setCommand]=useState(String(initial.command_field ?? ''));
 const [time,setTime]=useState(req.include_controller_time === true);
 const [maps,setMaps]=useState<Mapping[]>((req.sensor_mappings ?? []) as Mapping[]);
 const [extra,setExtra]=useState(JSON.stringify(req.additional_json ?? {},null,2));
 const [headers,setHeaders]=useState(JSON.stringify(req.headers ?? {},null,2));
 const [responseFunction,setResponseFunction]=useState(String(initial.response_function??''));
 const [response,setResponse]=useState(JSON.stringify(initial.response ?? {},null,2));
 const [outputs,setOutputs]=useState<Field[]>(Object.entries(asRecord(initial.returns)).map(([name,type])=>({name,type:String(type)})));
 const [args,setArgs]=useState<Field[]>(Object.entries(asRecord(initial.arguments)).map(([name,type])=>({name,type:String(type)})));
 const [poll,setPoll]=useState(Number(initial.poll_interval_seconds ?? 0));
 const [flood,setFlood]=useState(Number(initial.flood_control_seconds ?? 0));
 const [stale,setStale]=useState(Number(initial.stale_after_seconds ?? (Object.keys(declaration).length ? 0 : 60)));
 const [error,setError]=useState('');
 const confirmDismiss=useEditorDismiss({name,direction,protocol,mqttId,topic,retain,acceptRetained,connectionId,remotePath,remoteKey,uri,path,secret,command,time,maps,extra,headers,responseFunction,response,outputs,args,poll,flood,stale});
 const cancel=async()=>{if(await confirmDismiss())onClose();};
 const updateMap=(id:string,change:Partial<Mapping>)=>setMaps(old=>{const found=old.find(m=>m.component_id===id);return [...old.filter(m=>m.component_id!==id),{component_id:id,field:'',include:false,...found,...change}];});
 const fields=(items:Field[])=>{const names=new Set<string>();if(items.length>16)throw Error('Maximum 16 fields.');for(const item of items){if(!identifier(item.name)||names.has(item.name)||!['float','int','bool','string'].includes(item.type))throw Error('Field names must be valid and unique; select a supported type.');names.add(item.name);}return Object.fromEntries(items.map(item=>[item.name,item.type]));};
 const save=()=>{try {
  const n=name.trim(), cmd=command.trim();
  if(![flood,stale,...(direction==='out'?[poll]:[])].every(Number.isFinite))throw Error('Enter each timing value explicitly. Use 0 only for the behavior described beside the field.');
  if(!identifier(n)||(!editing&&reserved.includes(n))) throw Error('Invalid or duplicate endpoint identifier.');
  if(!protocols.includes(protocol))throw Error('Select a supported protocol.');
  const result:Record<string,unknown>={contract_version:2,direction,protocol,returns:fields(outputs),flood_control_seconds:flood,stale_after_seconds:stale};
  if(direction==='out') {
   const additional:unknown=JSON.parse(extra);
   if(!additional||typeof additional!=='object'||Array.isArray(additional)) throw Error('Static JSON must be an object.');
   const used=new Set(['controller_time']);
   if(cmd){if(!identifier(cmd)||used.has(cmd))throw Error('Invalid command field.');used.add(cmd);}
   for(const [k,v] of Object.entries(additional)){if(!k||used.has(k)||!['string','number','boolean'].includes(typeof v))throw Error('Static arguments must be unique scalar fields.');used.add(k);}
   const included=maps.filter(m=>m.include).map(m=>({...m,field:m.field.trim()}));
   if(included.length>12)throw Error('Maximum 12 sensor mappings.');
   for(const m of included){if(!m.field||m.field.length>80||used.has(m.field)||!sensors.some(s=>s.component_id===m.component_id))throw Error('Invalid or duplicate sensor argument.');used.add(m.field);}
   const request={include_controller_time:time,sensor_mappings:included,additional_json:additional,...(['ble-json','mqtt-json'].includes(protocol)?{}:{headers:JSON.parse(headers)})};
   if(new TextEncoder().encode(JSON.stringify(request)).length>2048)throw Error('Request exceeds 2048 bytes.');
   Object.assign(result,{request,arguments:fields(args),poll_interval_seconds:poll});
   if(protocol==='ble-json'){
    if(!Object.hasOwn(connections,connectionId))throw Error('Select a saved BLE connection.');
    result.ble={connection_id:connectionId,path:remotePath.trim(),secret_key:remoteKey};
   }else if(protocol!=='mqtt-json') result.endpoint_uri=uri.trim();
   if(cmd)result.command_field=cmd;
  } else if(protocol!=='mqtt-json') Object.assign(result,{path:path.trim()||`/${n}`,secret_key:secret,response:JSON.parse(response)});
  if(protocol==='mqtt-json'){if(!Object.hasOwn(mqttConnections,mqttId))throw Error('Create a broker in Connectivity first.');result.mqtt={connection_id:mqttId,topic,...(direction==='out'?{retain}:{accept_retained:acceptRetained})};}
  if(direction==='in'&&protocol!=='mqtt-json'&&responseFunction)result.response_function=responseFunction;
  validateEndpoint(result);onSave(n,result);
 }catch(e){setError(e instanceof Error?e.message:String(e));}};
 const fieldEditor=(items:Field[],setItems:React.Dispatch<React.SetStateAction<Field[]>>,label:string)=><>{items.map((o,i)=><div className="function-return-row" key={i}><IonInput label="Field name" labelPlacement="stacked" aria-label={`${label} name`} value={o.name} onIonInput={e=>setItems(old=>old.map((x,j)=>j===i?{...x,name:e.detail.value??''}:x))}/><IonSelect label="Type" labelPlacement="stacked" aria-label={`${label} type`} value={o.type} onIonChange={e=>setItems(old=>old.map((x,j)=>j===i?{...x,type:String(e.detail.value)}:x))}>{['float','int','bool','string'].map(t=><IonSelectOption key={t} value={t}>{t}</IonSelectOption>)}</IonSelect><IonButton color="danger" fill="clear" onClick={()=>setItems(old=>old.filter((_,j)=>j!==i))}>Remove</IonButton></div>)}<IonButton disabled={items.length>=16} onClick={()=>setItems(old=>[...old,{name:'',type:'float'}])}>Add {label}</IonButton></>;
 return <IonModal className="resource-editor-modal settings-page" isOpen canDismiss={confirmDismiss} onDidDismiss={onClose}><IonHeader><IonToolbar><IonTitle>{editing?'Edit':'New'} endpoint</IonTitle><IonButtons slot="end"><IonButton onClick={()=>void cancel()}>Cancel</IonButton></IonButtons></IonToolbar></IonHeader><IonContent className="ion-padding resource-editor">
 <IonItem><IonInput label="Endpoint ID" labelPlacement="stacked" value={name} readonly={editing} onIonInput={e=>setName(e.detail.value??'')}/></IonItem>
 <IonItem><IonSelect labelPlacement="stacked" label="Initiator / direction" value={direction} onIonChange={e=>{setDirection(String(e.detail.value));if(e.detail.value==='out'&&protocol==='mqtt-json')setOutputs([]);if(e.detail.value==='in'&&!['ble-json','mqtt-json'].includes(protocol))setProtocol('http-post');}}><IonSelectOption value="out">OUT — controller calls an external service</IonSelectOption><IonSelectOption value="in">IN — external caller contacts this controller</IonSelectOption></IonSelect></IonItem>
 <IonItem><IonSelect labelPlacement="stacked" label="Protocol" value={protocol} onIonChange={e=>{const next=String(e.detail.value);setProtocol(next);if(next==='mqtt-json'){setOutputs([]);setPoll(0);}}}>{protocols.map(p=><IonSelectOption key={p} value={p}>{p.toUpperCase()}</IonSelectOption>)}</IonSelect></IonItem>
 {protocol==='mqtt-json'?<><IonItem><IonSelect label="Saved MQTT broker" labelPlacement="stacked" value={mqttId} onIonChange={event=>setMqttId(String(event.detail.value??''))}>{Object.entries(mqttConnections).map(([id,value])=><IonSelectOption key={id} value={id}>{value.name||id}</IonSelectOption>)}</IonSelect></IonItem><IonItem><IonInput label="Exact MQTT topic" labelPlacement="stacked" value={topic} onIonInput={event=>setTopic(event.detail.value??'')}/></IonItem><IonItem><IonCheckbox checked={direction==='out'?retain:acceptRetained} onIonChange={event=>direction==='out'?setRetain(event.detail.checked):setAcceptRetained(event.detail.checked)}>{direction==='out'?'Retain published state':'Accept retained input'}</IonCheckbox></IonItem><p className="settings-help">Create or replace brokers in Settings &gt; Connectivity. IN subscribes and caches JSON. OUT publishes JSON without business return values. QoS 0 is best effort, has no offline replay and does not confirm physical actuation. Retained input may be old; enable only for state data, not one-shot commands.</p></>:direction==='out'?(protocol==='ble-json'?<><IonItem><IonSelect label="Saved BLE connection" labelPlacement="stacked" value={connectionId} onIonChange={e=>setConnectionId(String(e.detail.value??''))}>{Object.entries(connections).map(([id,value])=><IonSelectOption key={id} value={id}>{value.name||id}</IonSelectOption>)}</IonSelect></IonItem><IonButton fill="outline" disabled={!controller} onClick={()=>setConnectionEditor(true)}>Add / manage connections</IonButton><IonItem><IonInput label="Remote endpoint path" labelPlacement="stacked" placeholder="/temperature" value={remotePath} onIonInput={e=>setRemotePath(e.detail.value??'')}/></IonItem><IonItem><SecretInput label="Remote endpoint secret key" value={remoteKey} onIonInput={e=>setRemoteKey(e.detail.value??'')}/></IonItem></>:<IonItem><IonInput label="External endpoint URL" labelPlacement="stacked" value={uri} onIonInput={e=>setUri(e.detail.value??'')}/></IonItem>):<>
 <IonItem><IonInput label="Local endpoint path" labelPlacement="stacked" placeholder={`/${name||'my_endpoint'}`} value={path} onIonInput={e=>setPath(e.detail.value??'')}/></IonItem>
 <IonItem><SecretInput label="Endpoint secret key" autocomplete="off" value={secret} onIonInput={e=>setSecret(e.detail.value??'')}/><IonButton fill="clear" onClick={()=>{const bytes=crypto.getRandomValues(new Uint8Array(24));setSecret(Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join(''));}}>Generate</IonButton></IonItem>
 <p className="settings-help">{protocol==='ble-json'?'Accepts encrypted BLE JSON requests addressed to this path. The endpoint key authenticates the request.':<>Call http://controller-ip:8080{path||`/${name||'my_endpoint'}`} with the X-Endpoint-Key header. POST sends a JSON object; GET uses query fields. Requests update this endpoint cache only.</>}</p>
 <IonItem><IonSelect label="Reply with function values (optional)" labelPlacement="stacked" value={responseFunction} onIonChange={e=>setResponseFunction(String(e.detail.value??''))}><IonSelectOption value="">No function response</IonSelectOption>{Object.entries(functions).map(([id,d])=><IonSelectOption key={id} value={id}>{id} / {Object.keys(d.returns).join(', ')}</IonSelectOption>)}</IonSelect></IonItem><p className="settings-help">Returns this function's latest controller-cycle values alongside the acknowledgement. The request does not execute scripts or acquire data. Cached business fields below describe data received from the caller; leave them empty for a read-only feed.</p>
 <IonItem><IonTextarea label="Optional response JSON" labelPlacement="stacked" autoGrow value={response} onIonInput={e=>setResponse(e.detail.value??'')}/></IonItem></>}
 {protocol!=='mqtt-json'||direction==='in'?<><h3>Cached business fields</h3><p className="settings-help">{direction==='in'?'Declared fields are supplied by the external caller.':'Declared fields are read from the external response JSON.'} Without fields this endpoint is an interaction only and cannot be selected as an information source. Acknowledgements are not business data.</p>
 {fieldEditor(outputs,setOutputs,'cached field')}</>:null}
 {direction==='out'&&<><h3>Required invocation arguments</h3>{fieldEditor(args,setArgs,'argument')}<p className="settings-help">Every declared argument must come from the caller, fixed JSON, a sensor mapping or controller time. Functions and sensors only read the cache.</p>
 <IonItem><IonSelect label="Actuator command argument (optional)" labelPlacement="stacked" value={command} onIonChange={e=>setCommand(String(e.detail.value??''))}><IonSelectOption value="">None</IonSelectOption>{args.filter(a=>['float','int','bool'].includes(a.type)&&a.name).map(a=><IonSelectOption key={a.name} value={a.name}>{a.name}</IonSelectOption>)}</IonSelect></IonItem>
 <details className="resource-reference"><summary>Fixed arguments, sensor mappings and headers</summary><IonItem><IonCheckbox checked={time} onIonChange={e=>setTime(e.detail.checked)}>Include controller time</IonCheckbox></IonItem>
 {sensors.map(s=>{const m=maps.find(x=>x.component_id===s.component_id);return <IonItem key={s.component_id}><IonCheckbox slot="start" checked={m?.include??false} onIonChange={e=>updateMap(s.component_id,{include:e.detail.checked})}/><IonLabel position="stacked">{s.label}</IonLabel><IonInput placeholder="Argument name" value={m?.field??''} onIonInput={e=>updateMap(s.component_id,{field:e.detail.value??''})}/></IonItem>;})}
 <IonItem><IonTextarea label="Additional static JSON" labelPlacement="stacked" autoGrow value={extra} onIonInput={e=>setExtra(e.detail.value??'')}/></IonItem>
 {!['ble-json','mqtt-json'].includes(protocol)&&<><IonItem><IonTextarea label="HTTP headers JSON" labelPlacement="stacked" autoGrow value={headers} onIonInput={e=>setHeaders(e.detail.value??'')}/></IonItem><p className="settings-help">For a PRAKIVA IN endpoint use {`{"X-Endpoint-Key":"the-receiver-key"}`}. Other services can use Authorization or their own header. Credentials belong in headers, not query fields.</p></>}
 </details>
 {protocol!=='mqtt-json'&&<IonItem><IonInput label="Automatic acquisition interval (seconds; 0 disables)" labelPlacement="stacked" type="number" min="0" max="3600" value={Number.isFinite(poll)?poll:''} onIonInput={e=>setPoll(e.detail.value?.trim()?Number(e.detail.value):NaN)}/></IonItem>}</>}
 <h3>Endpoint timing</h3>
 <IonItem><IonInput label="Flood-control cooldown (seconds; 0 uses system default)" labelPlacement="stacked" type="number" min="0" max="3600" value={Number.isFinite(flood)?flood:''} onIonInput={e=>setFlood(e.detail.value?.trim()?Number(e.detail.value):NaN)}/></IonItem><p className="settings-help">The effective cooldown is at least the system setting. OUT requests also share system dispatch spacing; IN requests share the system admission limit.</p>
 <IonItem><IonInput label="Cache freshness limit (seconds; 0 never expires)" labelPlacement="stacked" type="number" min="0" max="86400" value={Number.isFinite(stale)?stale:''} onIonInput={e=>setStale(e.detail.value?.trim()?Number(e.detail.value):NaN)}/></IonItem><p className="settings-help">Choose a freshness limit when stale external data must stop being usable. Endpoint-follow policies use their configured safe value when data is unavailable.</p>
 {error&&<IonText color="danger"><p>{error}</p></IonText>}<p className="function-save-explanation">Accept Changes updates this page only. Save Locally stores changes on this device; Apply Configuration sends them to the controller. Reboot separately to activate endpoint changes.</p>
 {protocol==='ble-json'&&<p className="settings-help">BLE JSON messages are limited to 512 UTF-8 bytes, including the request envelope and key. Oversized requests are rejected. Endpoint edits activate after Apply and a separate reboot.</p>}
 {controller&&connectionEditor&&<IonModal isOpen className="settings-page resource-editor-modal" onDidDismiss={()=>{setConnectionEditor(false);if(controller)setConnections(current=>BleConnectionDraftStore.get(controller.deviceId)??current);}}><IonHeader><IonToolbar><IonTitle>BLE connections</IonTitle><IonButtons slot="end"><IonButton onClick={()=>setConnectionEditor(false)}>Done</IonButton></IonButtons></IonToolbar></IonHeader><IonContent className="ion-padding"><BleConnectionsPanel controller={controller} onSaved={id=>{setConnections(BleConnectionDraftStore.get(controller.deviceId)??{});setConnectionId(id);setConnectionEditor(false);}}/></IonContent></IonModal>}
 </IonContent><IonFooter><IonToolbar><IonButtons slot="end"><IonButton onClick={save}>Accept Changes</IonButton></IonButtons></IonToolbar></IonFooter></IonModal>;
}
