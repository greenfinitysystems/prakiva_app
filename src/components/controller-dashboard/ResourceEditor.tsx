import { useState } from 'react';
import { IonButton, IonButtons, IonFooter, IonCheckbox, IonContent, IonHeader, IonInput, IonItem, IonLabel, IonModal, IonSelect, IonSelectOption, IonTextarea, IonTitle, IonToolbar, IonText } from '@ionic/react';
interface Mapping { component_id: string; field: string; include: boolean }
interface Props { id: string; declaration: Record<string, unknown>; sensors: {component_id:string;label:string}[]; protocols: string[]; reserved: string[]; editing: boolean; onSave: (id:string, declaration:Record<string,unknown>)=>void; onClose:()=>void }
const identifier = (s:string) => /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(s);
export default function ResourceEditor({id,declaration,sensors,protocols,reserved,editing,onSave,onClose}:Props) {
 const req = (declaration.request ?? {}) as Record<string,unknown>;
 const [name,setName]=useState(id);
 const [direction,setDirection]=useState(String(declaration.direction ?? 'in'));
 const [protocol,setProtocol]=useState(String(declaration.protocol ?? protocols[0] ?? 'http-get'));
 const [uri,setUri]=useState(String(declaration.endpoint_uri ?? ''));
 const [command,setCommand]=useState(String(declaration.command_field ?? ''));
 const [time,setTime]=useState(req.include_controller_time === true);
 const [maps,setMaps]=useState<Mapping[]>((req.sensor_mappings ?? []) as Mapping[]);
 const [extra,setExtra]=useState(JSON.stringify(req.additional_json ?? {},null,2));
 const [outputs,setOutputs]=useState(Object.entries((declaration.returns ?? {value:'float'}) as Record<string,string>).map(([name,type])=>({name,type})));
 const [error,setError]=useState('');
 const updateMap=(id:string,change:Partial<Mapping>)=>setMaps(old=>{const found=old.find(m=>m.component_id===id);return [...old.filter(m=>m.component_id!==id),{component_id:id,field:'',include:false,...found,...change}];});
 const save=()=>{try {
  const n=name.trim(), endpoint=uri.trim(), cmd=command.trim();
  if(!identifier(n)||(!editing&&reserved.includes(n))) throw Error('Invalid or duplicate Resource identifier.');
  if(!protocols.includes(protocol)||!/^http:\/\/[^\s]+$/.test(endpoint)||endpoint.length>256) throw Error('Select a supported protocol and an HTTP endpoint (maximum 256 characters).');
  const additional:unknown=JSON.parse(extra);
  if(!additional||typeof additional!=='object'||Array.isArray(additional)) throw Error('Static JSON must be an object.');
  const used=new Set(['controller_time']);
  if(direction==='out'&&cmd){if(!identifier(cmd)||used.has(cmd))throw Error('Invalid command field.');used.add(cmd);}
  for(const [k,v] of Object.entries(additional)){if(!k||used.has(k)||!['string','number','boolean'].includes(typeof v))throw Error('Static arguments must be unique scalar fields.');used.add(k);}
  const included=maps.filter(m=>m.include).map(m=>({...m,field:m.field.trim()}));
  if(included.length>12)throw Error('Maximum 12 sensor mappings.');
  for(const m of included){if(!m.field||m.field.length>80||used.has(m.field)||!sensors.some(s=>s.component_id===m.component_id))throw Error('Invalid or duplicate sensor argument.');used.add(m.field);}
  const request={include_controller_time:time,sensor_mappings:included,additional_json:additional};
  if(new TextEncoder().encode(JSON.stringify(request)).length>2048)throw Error('Request exceeds 2048 bytes.');
  const result:Record<string,unknown>={direction,protocol,endpoint_uri:endpoint,request};
  if(direction==='in') {const names=new Set<string>();if(!outputs.length||outputs.length>16)throw Error('Declare 1–16 outputs.');for(const o of outputs){if(!identifier(o.name)||names.has(o.name)||!['float','int','bool','string'].includes(o.type))throw Error('Invalid or duplicate output.');names.add(o.name);}result.returns=Object.fromEntries(outputs.map(o=>[o.name,o.type]));}
  else if(cmd)result.command_field=cmd;
  onSave(n,result);
 }catch(e){setError(e instanceof Error?e.message:String(e));}};
 return <IonModal className="resource-editor-modal settings-page" isOpen onDidDismiss={onClose}><IonHeader><IonToolbar><IonTitle>{editing?'Edit':'New'} endpoint</IonTitle><IonButtons slot="end"><IonButton onClick={onClose}>Cancel</IonButton></IonButtons></IonToolbar></IonHeader><IonContent className="ion-padding resource-editor">
 <IonItem><IonInput label="Endpoint ID" labelPlacement="stacked" value={name} readonly={editing} onIonInput={e=>setName(e.detail.value??'')}/></IonItem>
 <IonItem><IonSelect labelPlacement="stacked" label="Direction" value={direction} onIonChange={e=>setDirection(String(e.detail.value))}><IonSelectOption value="in">IN — acquire values</IonSelectOption><IonSelectOption value="out">OUT — execute command</IonSelectOption></IonSelect></IonItem>
 <IonItem><IonSelect labelPlacement="stacked" label="Protocol" value={protocol} onIonChange={e=>setProtocol(String(e.detail.value))}>{protocols.map(p=><IonSelectOption key={p} value={p}>{p.toUpperCase()}</IonSelectOption>)}</IonSelect></IonItem>
 <IonItem><IonInput label="Endpoint URI" labelPlacement="stacked" value={uri} onIonInput={e=>setUri(e.detail.value??'')}/></IonItem>
 {direction==='out'&&<IonItem><IonInput label="Command field (optional)" labelPlacement="stacked" value={command} onIonInput={e=>setCommand(e.detail.value??'')}/></IonItem>}
 <h3>Request arguments</h3><IonItem><IonCheckbox checked={time} onIonChange={e=>setTime(e.detail.checked)}>Include controller time</IonCheckbox></IonItem>
 {sensors.map(s=>{const m=maps.find(x=>x.component_id===s.component_id);return <IonItem key={s.component_id}><IonCheckbox slot="start" checked={m?.include??false} onIonChange={e=>updateMap(s.component_id,{include:e.detail.checked})}/><IonLabel position="stacked">{s.label}</IonLabel><IonInput placeholder="Argument name" value={m?.field??''} onIonInput={e=>updateMap(s.component_id,{field:e.detail.value??''})}/></IonItem>;})}
 <IonItem><IonTextarea label="Additional static JSON" labelPlacement="stacked" autoGrow value={extra} onIonInput={e=>setExtra(e.detail.value??'')}/></IonItem>
 {direction==='in'&&<><h3>Named returns</h3>{outputs.map((o,i)=><div className="function-return-row" key={i}><IonInput label="Variable name" labelPlacement="stacked" aria-label="Output name" value={o.name} onIonInput={e=>setOutputs(old=>old.map((x,j)=>j===i?{...x,name:e.detail.value??''}:x))}/><IonSelect label="Type" labelPlacement="stacked" aria-label="Output type" value={o.type} onIonChange={e=>setOutputs(old=>old.map((x,j)=>j===i?{...x,type:String(e.detail.value)}:x))}>{['float','int','bool','string'].map(t=><IonSelectOption key={t} value={t}>{t}</IonSelectOption>)}</IonSelect><IonButton color="danger" fill="clear" onClick={()=>setOutputs(old=>old.filter((_,j)=>j!==i))}>Remove</IonButton></div>)}<IonButton disabled={outputs.length>=16} onClick={()=>setOutputs(old=>[...old,{name:'',type:'float'}])}>Add output</IonButton></>}
 {error&&<IonText color="danger"><p>{error}</p></IonText>}<p className="function-save-explanation">Accept Changes updates this page only. Save stores your changes locally; Apply Configuration sends them to the controller. Reboot separately to activate endpoint changes.</p>
 </IonContent><IonFooter><IonToolbar><IonButtons slot="end"><IonButton onClick={save}>Accept Changes</IonButton></IonButtons></IonToolbar></IonFooter></IonModal>;
}
