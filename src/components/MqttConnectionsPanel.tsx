import { useEffect, useState } from 'react';
import { IonAlert, IonButton, IonButtons, IonCheckbox, IonContent, IonFooter, IonHeader, IonInput, IonItem, IonModal, IonTextarea, IonTitle, IonToolbar } from '@ionic/react';
import { gitNetworkOutline } from 'ionicons/icons';
import type { SavedController } from '../models/saved-controller';
import { ControllerSynchronizationStore } from '../services/controller-synchronization-store';
import { ControllerSessionStore } from '../services/controller-session-store';
import { controllerRequest } from '../services/controller-api';
import { MqttConnectionDraftStore, parseMqttConnections, type MqttConnection, type MqttConnections } from '../services/mqtt-connections';
import { ResourceDraftStore } from '../services/resource-draft-store';
import { isRecord } from '../services/resource-bindings';
import { markLocalConfigurationPending } from '../services/configuration-apply';
import { useEditorDismiss } from '../hooks/useEditorDismiss';
import SecretInput from './settings/SecretInput';
import { SettingsNotice, SettingsSection, SettingsRows } from './settings/SettingsLayout';
const blank:MqttConnection={name:'',host:'',port:1883,tls:false,username:'',password:'',ca_certificate:''};
export default function MqttConnectionsPanel({controller}:{controller:SavedController}){
 const [connections,setConnections]=useState<MqttConnections>({}),[enabled,setEnabled]=useState<boolean|null>(null),[error,setError]=useState(''),[message,setMessage]=useState('');
 const [editor,setEditor]=useState<{id:string;original:string|null;value:MqttConnection}|null>(null),[deleting,setDeleting]=useState<string|null>(null),[status,setStatus]=useState<Record<string,unknown>>({});
 const confirmDismiss=useEditorDismiss(editor,!!editor);
 const cancel=async()=>{if(await confirmDismiss())setEditor(null);};
 useEffect(()=>{let alive=true;void ControllerSynchronizationStore.load(controller.deviceId).then(snapshot=>{if(!alive)return;setEnabled(snapshot?.capabilities.operations.get_mqtt_status===true);setConnections(MqttConnectionDraftStore.get(controller.deviceId)??parseMqttConnections(snapshot?.configuration.configuration?.mqtt_connections));}).catch(failure=>{if(alive)setError(String(failure));});return()=>{alive=false;};},[controller.deviceId]);
 const stage=(next:MqttConnections)=>{MqttConnectionDraftStore.set(controller.deviceId,next);markLocalConfigurationPending(controller.deviceId);setConnections(next);setMessage('Saved locally. Apply Configuration and reboot separately to activate broker changes.');};
 const save=()=>{try{if(!editor)return;if(editor.original===null&&Object.hasOwn(connections,editor.id))throw new Error('This connection ID already exists.');stage(parseMqttConnections({...connections,[editor.id]:editor.value}));setEditor(null);setError('');}catch(failure){setError(failure instanceof Error?failure.message:String(failure));}};
 const remove=async(id:string)=>{try{const snapshot=await ControllerSynchronizationStore.load(controller.deviceId);const endpoints=ResourceDraftStore.get(controller.deviceId)??snapshot?.configuration.configuration?.user_resources??{};if(isRecord(endpoints)&&Object.values(endpoints).some(e=>isRecord(e)&&e.protocol==='mqtt-json'&&isRecord(e.mqtt)&&e.mqtt.connection_id===id))throw new Error('This broker is referenced by an endpoint. Remove or change that endpoint first.');const next={...connections};delete next[id];stage(next);}catch(failure){setError(failure instanceof Error?failure.message:String(failure));}};
 const refresh=async()=>{try{const session=await ControllerSessionStore.load(controller.deviceId);if(!session)throw new Error('Sign in first.');const response=await controllerRequest(controller.address,controller.httpPort,'get_mqtt_status',{session_token:session.sessionToken});if(!isRecord(response.data.connections))throw new Error('Invalid MQTT status.');setStatus(response.data.connections);setError('');}catch(failure){setError(failure instanceof Error?failure.message:String(failure));}};
 const update=(key:keyof MqttConnection,value:string|number|boolean)=>setEditor(current=>current?{...current,value:{...current.value,[key]:value}}:null);
 return <div className="mqtt-connections"><SettingsSection title="MQTT brokers" description="Share stable broker connections between IN subscriptions and OUT publications." icon={gitNetworkOutline} meta={`${Object.keys(connections).length} / 2`}><p className="settings-help">A local broker needs no cloud or internet. MQTT 3.1.1 / QoS 0 / JSON payloads up to 1024 bytes.</p>
 {enabled===false?<SettingsNotice>MQTT is not included in this firmware. Select transports.mqtt in the product build.json and rebuild to enable it.</SettingsNotice>:<><IonButton fill="outline" disabled={!enabled||Object.keys(connections).length>=2} onClick={()=>{setError('');setEditor({id:'',original:null,value:{...blank}});}}>Add broker</IonButton><IonButton fill="clear" disabled={!enabled} onClick={()=>void refresh()}>Refresh MQTT status</IonButton>
 {Object.entries(connections).map(([id,connection])=><article className="mqtt-connection" key={id}><h3>{connection.name||id}</h3><SettingsRows rows={[["Connection ID",id],["Broker",`${connection.host}:${connection.port}`],["Security",connection.tls?'Verified TLS':'Plain TCP'],["Runtime status",isRecord(status[id])?String(status[id].state):'Not active / awaiting Apply and reboot']]}/><IonButton fill="outline" onClick={()=>{setError('');setEditor({id,original:id,value:{...connection}});}}>Edit</IonButton><IonButton fill="outline" color="danger" onClick={()=>setDeleting(id)}>Delete</IonButton></article>)}</>}
 {message&&<SettingsNotice>{message}</SettingsNotice>}{error&&<SettingsNotice tone="error">{error}</SettingsNotice>}
 {editor&&<IonModal isOpen className="settings-page resource-editor-modal" canDismiss={confirmDismiss} onDidDismiss={()=>setEditor(null)}><IonHeader><IonToolbar><IonTitle>{editor.original?'Edit':'New'} MQTT broker</IonTitle><IonButtons slot="end"><IonButton onClick={()=>void cancel()}>Cancel</IonButton></IonButtons></IonToolbar></IonHeader><IonContent className="ion-padding">
 <IonItem><IonInput label="Connection ID" labelPlacement="stacked" readonly={editor.original!==null} value={editor.id} onIonInput={event=>setEditor(current=>current?{...current,id:event.detail.value??''}:null)}/></IonItem>
 <IonItem><IonInput label="Display name" labelPlacement="stacked" value={editor.value.name} onIonInput={event=>update('name',event.detail.value??'')}/></IonItem>
 <IonItem><IonInput label="Broker host (DNS or IPv4)" labelPlacement="stacked" value={editor.value.host} onIonInput={event=>update('host',event.detail.value??'')}/></IonItem>
 <IonItem><IonInput label="Port" labelPlacement="stacked" type="number" min="1" max="65535" value={Number.isFinite(editor.value.port)?editor.value.port:''} onIonInput={event=>update('port',event.detail.value?.trim()?Number(event.detail.value):NaN)}/></IonItem>
 <IonItem><IonCheckbox checked={editor.value.tls} onIonChange={event=>{update('tls',event.detail.checked);update('port',event.detail.checked?8883:1883);}}>Verify broker with TLS</IonCheckbox></IonItem>
 <IonItem><IonInput label="Username (optional)" labelPlacement="stacked" value={editor.value.username??''} onIonInput={event=>update('username',event.detail.value??'')}/></IonItem>
 <IonItem><SecretInput label="Password (optional)" value={editor.value.password??''} onIonInput={event=>update('password',event.detail.value??'')}/></IonItem>
 {editor.value.tls&&<IonItem><IonTextarea label="Trusted CA certificate (PEM)" labelPlacement="stacked" autoGrow value={editor.value.ca_certificate??''} onIonInput={event=>update('ca_certificate',event.detail.value??'')}/></IonItem>}
 <p className="settings-help">TLS checks the broker certificate and hostname. Plain TCP does not encrypt credentials or data. Broker ACLs should limit each controller to its topics. Replacing this broker keeps the stable connection ID used by endpoints.</p>
 {error&&<SettingsNotice tone="error">{error}</SettingsNotice>}</IonContent><IonFooter><IonToolbar><IonButtons slot="end"><IonButton onClick={save}>Save Locally</IonButton></IonButtons></IonToolbar></IonFooter></IonModal>}
 <IonAlert isOpen={deleting!==null} header="Delete broker?" message="The connection is removed from the local draft. Apply and reboot are separate." buttons={[{text:'Cancel',role:'cancel'},{text:'Delete',role:'destructive',handler:()=>{if(deleting)void remove(deleting);}}]} onDidDismiss={()=>setDeleting(null)}/>
 </SettingsSection></div>;
}
