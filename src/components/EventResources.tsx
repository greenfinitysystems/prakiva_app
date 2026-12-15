import { useConfirmation } from '../hooks/useConfirmation';
import { useEditorDismiss } from '../hooks/useEditorDismiss';
import EventScheduleEditor from './EventScheduleEditor';
import type { FunctionDefinitions } from '../services/function-configuration';
import { scheduleConditionSummary } from '../services/event-configuration';
import { useState } from 'react';
import { IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonInput, IonItem, IonModal, IonSelect, IonSelectOption, IonTitle, IonToggle, IonToolbar } from '@ionic/react';
import { flashOutline } from 'ionicons/icons';
import { SettingsNotice, SettingsRows, SettingsSection } from './settings/SettingsLayout';
import { eventUsers, parseEvents, type EventDefinition, type EventDefinitions, type EventSource } from '../services/event-configuration';
import type { ControlConfigurationDocument } from '../services/control-configuration-store';
interface Props { functions: FunctionDefinitions; definitions: EventDefinitions; onChange:(value:EventDefinitions)=>void; sources:{label:string;source:EventSource}[]; incoming:string[]; document:ControlConfigurationDocument }
const fresh=(kind:string):EventDefinition=>kind==='threshold'?{kind,source:{kind:'sensor',id:'',field:'value'},condition:'above',threshold:1,rearm:0.9,fire_initial:true}:kind==='in_received'?{kind,endpoint_id:''}:kind==='schedule'?{kind,conditions:[{hour:12,minute:0}]}:kind==='function'?{kind,source:{kind:'function',id:'',field:''}}:{kind:'cycles',every:1};
export default function EventResources({functions,definitions,onChange,sources,incoming,document}:Props) {
    const [editor,setEditor]=useState<{original:string|null;id:string;value:EventDefinition}|null>(null),[error,setError]=useState('');
    const update=(patch:Record<string,unknown>)=>{if(editor)setEditor({...editor,value:{...editor.value,...patch} as EventDefinition});};
    const confirmDismiss=useEditorDismiss(editor,!!editor);
    const cancel=async()=>{if(await confirmDismiss())setEditor(null);};
    const accept=()=>{if(!editor)return;try{if(!editor.original&&Object.hasOwn(definitions,editor.id))throw new Error('This event ID already exists.');onChange(parseEvents({...definitions,[editor.id]:editor.value}));setEditor(null);setError('');}catch(e){setError(e instanceof Error?e.message:String(e));}};
    const confirm=useConfirmation();
    const remove=async(id:string)=>{const users=eventUsers(id,document);if(users.length){setError(`Used by ${users.join(', ')}. Change those policies first.`);return;}if(await confirm('Delete event?',`Delete event ${id} from this page? Save Locally and Apply Configuration to confirm removal.`))onChange(Object.fromEntries(Object.entries(definitions).filter(([key])=>key!==id)));};
    return <>
        {!editor&&error&&<SettingsNotice tone="error">{error}</SettingsNotice>}
        <div className="settings-save-banner"><div><strong>{Object.keys(definitions).length} of 24 events</strong><span>Shared occurrences evaluated once per controller cycle. Unused events cause no actuator actions.</span></div><IonButton disabled={Object.keys(definitions).length>=24} onClick={()=>{setError('');setEditor({original:null,id:'',value:fresh('threshold')});}}>Add event</IonButton></div>
        {Object.entries(definitions).map(([id,d])=><SettingsSection key={id} title={d.name||id} description={`${id} · ${d.kind.replace('_',' ')}`} icon={flashOutline} collapsible>
            <SettingsRows rows={d.kind==='threshold'?[['Source',`${d.source.kind} · ${d.source.id}.${d.source.field}`],['Trigger',`${d.condition} ${d.threshold}`],['Rearm',`${d.condition==='above'?'At or below':'At or above'} ${d.rearm}`],['Initially satisfied',d.fire_initial?'Fire':'Establish baseline']]:d.kind==='in_received'?[['IN endpoint',d.endpoint_id]]:d.kind==='cycles'?[['Interval',`Every ${d.every} controller cycles`]]:d.kind==='function'?[['Boolean field',`${d.source.id}.${d.source.field}`],['Trigger','Every cycle while true']]:d.conditions.map((row,index)=>[`Condition ${index+1}`,scheduleConditionSummary(row)] as const)}/>
            <p>Used by: {eventUsers(id,document).join(', ')||'No policies'}</p><hr/><div className="resource-card-actions"><IonButton fill="outline" onClick={()=>{setError('');setEditor({original:id,id,value:structuredClone(d)});}}>Edit</IonButton><IonButton color="danger" fill="outline" onClick={()=>remove(id)}>Delete</IonButton></div>
        </SettingsSection>)}
        <SettingsNotice>All consumers see the same read-only flag for the complete cycle. Thresholds fire once, then wait for their rearm threshold. IN events combine accepted calls within a cycle and carry the latest payload. Schedules skip missed occurrences and do not fire on startup. Procedures cannot emit events in this version.</SettingsNotice>
        <IonModal className="resource-editor-modal settings-page" isOpen={!!editor} canDismiss={confirmDismiss} onDidDismiss={()=>setEditor(null)}><IonHeader><IonToolbar><IonTitle>{editor?.original?'Edit event':'New event'}</IonTitle><IonButtons slot="end"><IonButton onClick={()=>void cancel()}>Cancel</IonButton></IonButtons></IonToolbar></IonHeader>
        <IonContent className="ion-padding resource-editor">{editor&&<>
            {error&&<SettingsNotice tone="error">{error}</SettingsNotice>}
            <IonItem><IonInput label="Permanent ID" labelPlacement="stacked" readonly={!!editor.original} value={editor.id} onIonInput={e=>setEditor({...editor,id:e.detail.value??''})}/></IonItem>
            <IonItem><IonInput label="Display name (optional)" labelPlacement="stacked" value={editor.value.name??''} onIonInput={e=>update({name:e.detail.value??''})}/></IonItem>
            <IonItem><IonSelect label="Event type" labelPlacement="stacked" value={editor.value.kind} onIonChange={e=>setEditor({...editor,value:{...fresh(String(e.detail.value)),name:editor.value.name}})}>{[['threshold','Threshold crossing'],['in_received','IN endpoint accepted'],['cycles','Every N controller cycles'],['schedule','Schedule'],['function','Function condition']].map(([id,label])=><IonSelectOption key={id} value={id}>{label}</IonSelectOption>)}</IonSelect></IonItem>
            {editor.value.kind==='threshold'&&<>
                <IonItem><IonSelect label="Source" labelPlacement="stacked" value={JSON.stringify(editor.value.source)} onIonChange={e=>update({source:JSON.parse(String(e.detail.value)) as EventSource})}>{sources.map(s=><IonSelectOption key={JSON.stringify(s.source)} value={JSON.stringify(s.source)}>{s.label}</IonSelectOption>)}</IonSelect></IonItem>
                <IonItem><IonSelect label="Condition" labelPlacement="stacked" value={editor.value.condition} onIonChange={e=>update({condition:e.detail.value})}><IonSelectOption value="above">Rises above (&gt;)</IonSelectOption><IonSelectOption value="below">Falls below (&lt;)</IonSelectOption></IonSelect></IonItem>
                {(['threshold','rearm'] as const).map(key=><IonItem key={key}><IonInput label={key==='threshold'?'Trigger threshold':'Rearm threshold (inclusive)'} labelPlacement="stacked" type="number" value={editor.value.kind==='threshold'?editor.value[key]:0} onIonInput={e=>update({[key]:e.detail.value?.trim()?Number(e.detail.value):NaN})}/></IonItem>)}
                <IonItem><IonToggle checked={editor.value.fire_initial} onIonChange={e=>update({fire_initial:e.detail.checked})}>Fire if initially satisfied</IonToggle></IonItem>
                <SettingsNotice>Above events rearm at or below the rearm threshold; below events rearm at or above it. Invalid readings neither fire nor rearm.</SettingsNotice>
            </>}
            {editor.value.kind==='in_received'&&<IonItem><IonSelect label="IN endpoint" labelPlacement="stacked" value={editor.value.endpoint_id} onIonChange={e=>update({endpoint_id:e.detail.value})}>{incoming.map(id=><IonSelectOption key={id} value={id}>{id}</IonSelectOption>)}</IonSelect></IonItem>}
            {editor.value.kind==='cycles'&&<IonItem><IonInput label="Every N cycles" labelPlacement="stacked" type="number" min="1" value={Number.isFinite(editor.value.every)?editor.value.every:''} onIonInput={e=>update({every:e.detail.value?.trim()?Number(e.detail.value):NaN})}/></IonItem>}
            {editor.value.kind==='function'&&<>
                <IonItem><IonSelect label="Boolean function field" labelPlacement="stacked" value={JSON.stringify(editor.value.source)} placeholder="Choose a Boolean return value" onIonChange={e=>update({source:JSON.parse(String(e.detail.value)) as EventSource})}>{Object.entries(functions).flatMap(([id,d])=>Object.entries(d.returns).filter(([,type])=>type==='bool').map(([field])=><IonSelectOption key={`${id}.${field}`} value={JSON.stringify({kind:'function',id,field})}>{id}.{field}</IonSelectOption>))}</IonSelect></IonItem>
                <SettingsNotice>Fires every controller cycle while the selected value is valid and true. An always-true function fires every cycle. Failed or unavailable values do not fire. Define any edge or repeat logic in your function.</SettingsNotice>
            </>}
            {editor.value.kind==='schedule'&&<EventScheduleEditor conditions={editor.value.conditions} onChange={conditions=>update({conditions})}/>}

        </>}</IonContent><IonFooter><IonToolbar><IonButtons slot="end"><IonButton onClick={accept}>Accept Changes</IonButton></IonButtons></IonToolbar></IonFooter></IonModal>
    </>;
}
