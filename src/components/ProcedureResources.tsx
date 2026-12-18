import LuaEditor from './scripting/LuaEditor';
import type { FunctionDefinitions } from '../services/function-configuration';
import type { ResourceDeclarations } from '../services/resource-draft-store';
import type { FunctionCapabilities } from '../services/controller-api';
import { useConfirmation } from '../hooks/useConfirmation';
import { useEditorDismiss } from '../hooks/useEditorDismiss';
import { useState } from 'react';
import { IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonInput, IonItem, IonModal, IonSelect, IonSelectOption, IonTitle, IonToolbar } from '@ionic/react';
import { playCircleOutline } from 'ionicons/icons';
import { SettingsNotice, SettingsRows, SettingsSection } from './settings/SettingsLayout';
import { parseProcedures, type ProcedureDefinition, type ProcedureDefinitions } from '../services/procedure-configuration';
import type { ControllerCapability } from '../config/controller-capabilities';
interface Props { scriptFunctions:FunctionDefinitions; scriptEndpoints:ResourceDeclarations; scriptLimits:FunctionCapabilities|null; builtins?: ProcedureDefinitions; definitions: ProcedureDefinitions; onChange: (value: ProcedureDefinitions) => void; capabilities: ControllerCapability[]; functions: string[]; sensors: string[]; endpoints: string[]; outEndpoints?: string[]; actuators: string[]; usedBy?: (id: string)=>string }
const fresh = (): ProcedureDefinition => ({source: '-- Set declared channels, wait without blocking, then finish.\nctrl.wait(1000)', channels: [], max_run_ms: 60000, dependencies: [], sensor_dependencies: [], resource_dependencies: [], actuator_dependencies: [], endpoint_actions: []});
const ProcedureResources: React.FC<Props> = ({scriptFunctions,scriptEndpoints,scriptLimits,builtins={},definitions,onChange,capabilities,functions,sensors,endpoints,outEndpoints=[],actuators,usedBy}) => {
    const [editor,setEditor]=useState<{original: string|null; id: string; value: ProcedureDefinition}|null>(null), [error,setError]=useState('');
    const confirm=useConfirmation();
    const targets=capabilities.filter(c=>c.kind==='actuator').flatMap(c=>c.channels.filter(ch=>ch.command==='state'||ch.valueType!=='trigger').map(ch=>({id:`${c.id}.${ch.id}`,label:`${c.name} · ${ch.label}`})));
    const confirmDismiss=useEditorDismiss(editor,!!editor);
    const cancel=async()=>{if(await confirmDismiss())setEditor(null);};
    const accept=()=>{if(!editor)return;try{if(!editor.original&&(Object.hasOwn(definitions,editor.id)||Object.hasOwn(builtins,editor.id)))throw new Error('This procedure ID already exists.');const next=parseProcedures({...definitions,[editor.id]:editor.value});onChange(next);setError('');setEditor(null);}catch(e){setError(e instanceof Error?e.message:'Invalid procedure.');}};
    return <>
      {error&&!editor&&<SettingsNotice tone="error">{error}</SettingsNotice>}
      <div className="settings-save-banner"><div><strong>{Object.keys(definitions).length} of 8 user procedures</strong><span>Trigger an operation. It returns no values and owns its declared channels until completion or safe cancellation.</span></div><IonButton disabled={Object.keys(definitions).length>=8} onClick={()=>{setError('');setEditor({original:null,id:'',value:fresh()});}}>Add procedure</IonButton></div>
      {Object.entries({...builtins,...definitions}).map(([id,d])=><SettingsSection key={id} title={id} description={`${d.channels.length} channels · maximum ${d.max_run_ms/1000} s`} icon={playCircleOutline} collapsible>
        <SettingsRows rows={[
          ['Channels',d.channels.map(c=>`${c.capability_id}.${c.channel_id}`).join(', ')||'None'],
          ['Function dependencies',d.dependencies.join(', ')||'None'],['Sensor dependencies',d.sensor_dependencies.join(', ')||'None'],['Endpoint dependencies',d.resource_dependencies.join(', ')||'None'],['OUT actions',d.endpoint_actions.join(', ')||'None'],['Actuator dependencies',d.actuator_dependencies.join(', ')||'None'],
        ]}/><pre className="function-source-preview">{d.implementation==='native'?`Built-in C++ entry: ${d.entry_point}`:d.source}</pre><hr/>
        {d.implementation==='native'?<SettingsNotice>Built-in procedure. Its implementation and declarations are supplied by the firmware.</SettingsNotice>:<div className="resource-card-actions"><IonButton fill="outline" onClick={()=>{setError('');setEditor({original:id,id,value:structuredClone(d)});}}>Edit</IonButton><IonButton color="danger" fill="outline" onClick={async()=>{const users=usedBy?.(id);if(users){setError(`Cannot delete ${id}. Used by: ${users}.`);return;}setError('');if(await confirm('Delete procedure?',`Delete procedure ${id} from this page? Save Locally and Apply Configuration to confirm removal.`))onChange(Object.fromEntries(Object.entries(definitions).filter(([key])=>key!==id)));}}>Delete</IonButton></div>}
      </SettingsSection>)}
      {!Object.keys(definitions).length&&!Object.keys(builtins).length&&<SettingsNotice>Create a pulse, a lighting sequence or another bounded operation. Nothing runs automatically when a procedure is saved.</SettingsNotice>}
      <SettingsSection title="Procedure reference" description="Cooperative execution with exclusive channel ownership" icon={playCircleOutline} collapsible>
        <p>Procedures share one lifecycle. User scripts run in Lua; built-in procedures run registered cooperative C++ callbacks. Both use the same channel ownership, timeout and safe cleanup.</p>
        <p><code>ctrl.set("lighting", "white", 1.0)</code> commands a declared state channel. Values use the normalized 0–1 domain.</p>
        <p><code>ctrl.wait(1000)</code> pauses for one second while normal control continues. Declare every channel you will write; they are acquired together. A conflicting invocation returns busy without being queued.</p>
        <p><code>ctrl.fail("reason")</code> stops with an error and requests safe cleanup. <code>ctrl.invoke("endpoint", {"{ command = 1 }"})</code> returns an acceptance flag and reason. Declare OUT actions explicitly; accepted requests are not retried or retracted on cancellation.</p>
        <p>Snapshot globals match functions: <code>sensors</code>, <code>resources</code>, <code>functions</code>, <code>actuators</code>, <code>status</code> and <code>time</code>. Declare read dependencies first. Reads never initiate acquisition.</p>
        <p>For an ON pulse: set 1, wait, and set a completion value of 0. For an OFF pulse: set 0, wait, and complete at 1. Safe values apply on timeout, errors and cancellation. Policies resume after ownership is released.</p>
      </SettingsSection>
      <IonModal className="resource-editor-modal settings-page" isOpen={!!editor} canDismiss={confirmDismiss} onDidDismiss={()=>{setEditor(null);setError('');}}>
        <IonHeader><IonToolbar><IonTitle>{editor?.original?'Edit procedure':'New procedure'}</IonTitle><IonButtons slot="end"><IonButton onClick={()=>void cancel()}>Cancel</IonButton></IonButtons></IonToolbar></IonHeader>
        <IonContent className="ion-padding resource-editor function-editor">{editor&&<>
          {error&&<SettingsNotice tone="error">{error}</SettingsNotice>}
          <IonItem><IonInput label="Procedure ID" labelPlacement="stacked" readonly={!!editor.original} value={editor.id} onIonInput={e=>setEditor({...editor,id:e.detail.value??''})}/></IonItem>
          <IonItem><IonInput label="Maximum run time (seconds)" labelPlacement="stacked" type="number" min="0.001" max="86400" value={Number.isFinite(editor.value.max_run_ms)?editor.value.max_run_ms/1000:''} onIonInput={e=>setEditor({...editor,value:{...editor.value,max_run_ms:e.detail.value?.trim()?Math.round(Number(e.detail.value)*1000):NaN}})}/></IonItem>
          <IonItem><IonSelect label="Owned channels" labelPlacement="stacked" multiple value={editor.value.channels.map(c=>`${c.capability_id}.${c.channel_id}`)} onIonChange={e=>setEditor({...editor,value:{...editor.value,channels:(e.detail.value as string[]).map(id=>editor.value.channels.find(c=>`${c.capability_id}.${c.channel_id}`===id)??{capability_id:id.split('.')[0],channel_id:id.split('.')[1],safe_value:0})}})}>{targets.map(t=><IonSelectOption key={t.id} value={t.id}>{t.label}</IonSelectOption>)}</IonSelect></IonItem>
          {editor.value.channels.map((channel,index)=><div className="settings-save-banner" key={`${channel.capability_id}.${channel.channel_id}`}><div><strong>{channel.capability_id}.{channel.channel_id}</strong><IonInput label="Safe value (0–1)" labelPlacement="stacked" type="number" min="0" max="1" value={channel.safe_value} onIonInput={e=>setEditor({...editor,value:{...editor.value,channels:editor.value.channels.map((c,i)=>i===index?{...c,safe_value:Number(e.detail.value)}:c)}})}/><IonInput label="Completion value (optional, 0–1)" labelPlacement="stacked" type="number" min="0" max="1" value={channel.completion_value??''} onIonInput={e=>setEditor({...editor,value:{...editor.value,channels:editor.value.channels.map((c,i)=>{if(i!==index)return c;const rest={...c};delete rest.completion_value;return e.detail.value?{...rest,completion_value:Number(e.detail.value)}:rest;})}})}/></div></div>)}
          {([['dependencies','Function',functions],['sensor_dependencies','Sensor',sensors],['resource_dependencies','Endpoint',endpoints],['actuator_dependencies','Actuator reading',actuators],['endpoint_actions','OUT action',outEndpoints]] as const).map(([key,label,options])=><IonItem key={key}><IonSelect label={`${label} dependencies`} labelPlacement="stacked" multiple value={editor.value[key]} onIonChange={e=>setEditor({...editor,value:{...editor.value,[key]:e.detail.value}})}>{options.map(id=><IonSelectOption key={id} value={id}>{id}</IonSelectOption>)}</IonSelect></IonItem>)}
          <LuaEditor key={editor.original??'new-procedure'} value={editor.value.source} onChange={source=>setEditor({...editor,value:{...editor.value,source}})} declaration={editor.value} catalogue={{mode:'procedure',currentId:editor.id,functions:scriptFunctions,endpoints:scriptEndpoints,sensors:sensors.map(id=>({id,label:id})),actuators,capabilities,limits:scriptLimits,outActions:outEndpoints,returns:{}}} maxBytes={scriptLimits?.max_source_bytes??4096} onPermission={permission=>{if(permission.kind==='channels'){if(!editor.value.channels.some(c=>c.capability_id===permission.id&&c.channel_id===permission.channel))setEditor({...editor,value:{...editor.value,channels:[...editor.value.channels,{capability_id:permission.id,channel_id:permission.channel,safe_value:0}]}});}else setEditor({...editor,value:{...editor.value,[permission.kind]:[...new Set([...editor.value[permission.kind],permission.id])]}});}}/>
        </>}</IonContent>
        <IonFooter><IonToolbar><IonButtons slot="end"><IonButton disabled={!editor} onClick={accept}>Accept Changes</IonButton></IonButtons></IonToolbar></IonFooter>
      </IonModal>
    </>;
};
export default ProcedureResources;
