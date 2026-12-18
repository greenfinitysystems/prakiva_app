import { useEditorDismiss } from '../hooks/useEditorDismiss';
import { useEffect, useRef, useState } from 'react';
import { IonButton, IonButtons, IonContent, IonHeader, IonInput, IonItem, IonModal, IonSpinner, IonTitle, IonToolbar, useIonAlert } from '@ionic/react';
import { bluetoothOutline, searchOutline } from 'ionicons/icons';
import type { SavedController } from '../models/saved-controller';
import { bleRequest, parseBleStatus, parseBleConnections, BleConnectionDraftStore, type BleConnections, type BleConnection, type BleStatus, type BleDevice } from '../services/ble-connections';
import { ControllerSynchronizationStore } from '../services/controller-synchronization-store';
import { ResourceDraftStore } from '../services/resource-draft-store';
import { resourceDeclarations, isRecord } from '../services/resource-bindings';
import { markLocalConfigurationPending } from '../services/configuration-apply';
import { SettingsNotice, SettingsSection, SettingsRows } from './settings/SettingsLayout';

export default function BleConnectionsPanel({controller,onSaved}:{controller:SavedController;onSaved?:(id:string)=>void}) {
    const [supported,setSupported]=useState<boolean|null>(null);
    const [connections,setConnections]=useState<BleConnections>({}),[status,setStatus]=useState<BleStatus|null>(null);
    const [endpoints,setEndpoints]=useState<Record<string,Record<string,unknown>>>({});
    const [editor,setEditor]=useState<{id:string;name:string;original:string|null;device:BleConnection|null}|null>(null);
    const [devices,setDevices]=useState<BleDevice[]>([]),[tested,setTested]=useState('');
    const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[ready,setReady]=useState(false);
    const [confirm] = useIonAlert();
    const confirmDismiss=useEditorDismiss(editor,!!editor);
    const cancel=async()=>{if(!busy&&await confirmDismiss())setEditor(null);};
    const alive=useRef(true),generation=useRef(0);
    const deviceKey=(device:BleConnection|null)=>device?`${device.address.toLowerCase()}:${device.address_type}`:'';
    useEffect(()=>{
        alive.current=true;const version=++generation.current;
        void ControllerSynchronizationStore.load(controller.deviceId).then(async snapshot=>{
            if(!snapshot?.capabilities.operations.get_ble_status){setSupported(false);return;}
            setSupported(true);
            const config=snapshot.configuration.configuration??{};
            const next=parseBleStatus(await bleRequest(controller,'get_ble_status'));
            if(!alive.current||version!==generation.current)return;
            setConnections(BleConnectionDraftStore.get(controller.deviceId)??parseBleConnections(config.ble_connections));
            setEndpoints(ResourceDraftStore.get(controller.deviceId)??resourceDeclarations(config.user_resources));setStatus(next);setReady(true);
        }).catch(e=>{if(alive.current)setError(e instanceof Error?e.message:String(e));});
        return()=>{alive.current=false;generation.current=version+1;};
    },[controller]);
    const refresh=async()=>{try{const next=parseBleStatus(await bleRequest(controller,'get_ble_status'));if(alive.current)setStatus(next);}catch(e){if(alive.current)setError(e instanceof Error?e.message:String(e));}};
    const run=async(kind:'scan'|'test')=>{
        if(busy)return;setBusy(true);setError('');setNotice('');
        try{
            if(kind==='test'&&!editor?.device)throw new Error('Select a nearby device first.');
            const accepted=await bleRequest(controller,kind==='scan'?'start_ble_scan':'test_ble_connection',kind==='test'?{connection:editor!.device}:{});
            if(!Number.isSafeInteger(accepted.job_id))throw new Error('Invalid BLE job acknowledgement.');
            const version=generation.current;
            for(let count=0;count<40;++count){
                await new Promise(resolve=>window.setTimeout(resolve,750));
                if(!alive.current||version!==generation.current)return;
                const next=parseBleStatus(await bleRequest(controller,'get_ble_status'));setStatus(next);
                if(!next.job||next.job.job_id!==accepted.job_id)continue;
                if(next.job.done){
                    if(!next.job.success)throw new Error(next.job.error??'BLE operation failed.');
                    if(kind==='scan')setDevices(next.job.devices??[]);
                    else {setTested(deviceKey(editor!.device));setNotice('Connection, encryption and endpoint service verified.');}
                    return;
                }
            }
            throw new Error('BLE operation is still pending. Refresh its status before retrying.');
        }catch(e){if(alive.current)setError(e instanceof Error?e.message:String(e));}
        finally{if(alive.current)setBusy(false);}
    };
    const users=(id:string)=>Object.entries(endpoints).filter(([,endpoint])=>endpoint.protocol==='ble-json'&&isRecord(endpoint.ble)&&endpoint.ble.connection_id===id).map(([name])=>name);
    const stage=(next:BleConnections,id?:string)=>{
        BleConnectionDraftStore.set(controller.deviceId,next);markLocalConfigurationPending(controller.deviceId);setConnections(next);setEditor(null);
        setNotice('Saved locally. Apply Configuration from the dashboard, then reboot separately to activate the connection change.');if(id)onSaved?.(id);
    };
    const save=()=>{try{
        if(!editor?.device||tested!==deviceKey(editor.device))throw new Error('Test the selected device before accepting it.');
        if(!editor.original&&Object.hasOwn(connections,editor.id))throw new Error('Connection ID is already used.');
        stage(parseBleConnections({...connections,[editor.id]:{...editor.device,name:editor.name.trim()}}),editor.id);
    }catch(e){setError(e instanceof Error?e.message:String(e));}};
    if(supported===false)return <SettingsSection title="BLE connections" description="Optional nearby-device transport" icon={bluetoothOutline}><p className="settings-help">BLE is not included in this firmware build.</p></SettingsSection>;
    return <div className="ble-connections">
        {error&&<SettingsNotice tone="error">{error}</SettingsNotice>}{notice&&<SettingsNotice tone="success">{notice}</SettingsNotice>}
        <SettingsSection title="Saved BLE connections" description="Stable names link endpoints to nearby devices. Replacing a device keeps those endpoint connections intact." icon={bluetoothOutline} meta={`${Object.keys(connections).length} / 2`}>
            {Object.entries(connections).map(([id,connection])=><div className="ble-connection" key={id}><h3>{connection.name||id}</h3><SettingsRows rows={[["Connection ID",id],["Device",connection.address],["Runtime status",status?.connections[id]?.state??'Not active / awaiting Apply and reboot'],["Endpoints",users(id).join(', ')||'None']]}/><div className="ble-actions"><IonButton fill="outline" disabled={busy||!!editor} onClick={()=>{setEditor({id,name:connection.name,original:id,device:connection});setTested('');setError('');}}>Inspect / replace device</IonButton><IonButton color="danger" fill="outline" disabled={busy||users(id).length>0} onClick={()=>void confirm({header:'Delete connection?',message:`Delete unused connection ${id} from the local draft?`,buttons:[{text:'Keep',role:'cancel'},{text:'Delete',role:'destructive',handler:()=>{try{const next={...connections};delete next[id];stage(next);}catch(e){setError(e instanceof Error?e.message:String(e));}}}]})}>Delete</IonButton></div>{users(id).length>0&&<p className="settings-help">Remove endpoint references before deleting this connection.</p>}</div>)}
            {!Object.keys(connections).length&&<p>No BLE connections yet. Add a device, then select this connection in a BLE endpoint.</p>}
            <div className="ble-actions"><IonButton disabled={!ready||busy||!!editor||Object.keys(connections).length>=2} onClick={()=>{setEditor({id:'',name:'',original:null,device:null});setTested('');}}>Add connection</IonButton><IonButton fill="outline" disabled={!ready||busy} onClick={()=>void refresh()}>Refresh status</IonButton></div>
        </SettingsSection>
        <IonModal className="resource-editor-modal settings-page" isOpen={!!editor} canDismiss={()=>busy?Promise.resolve(false):confirmDismiss()} onDidDismiss={()=>setEditor(null)}><IonHeader><IonToolbar><IonTitle>BLE connection</IonTitle><IonButtons slot="end"><IonButton disabled={busy} onClick={()=>void cancel()}>Cancel</IonButton></IonButtons></IonToolbar></IonHeader><IonContent className="ion-padding resource-editor">{editor&&<SettingsSection title={editor.original?'Inspect / replace device':'New BLE connection'} description="The controller scans its surroundings. Test a replacement before accepting it." icon={searchOutline}>
            {error&&<SettingsNotice tone="error">{error}</SettingsNotice>}{notice&&<SettingsNotice>{notice}</SettingsNotice>}
            <IonItem><IonInput label="Connection ID" labelPlacement="stacked" readonly={!!editor.original} value={editor.id} onIonInput={e=>setEditor({...editor,id:e.detail.value??''})}/></IonItem>
            <IonItem><IonInput label="Display name" labelPlacement="stacked" value={editor.name} onIonInput={e=>setEditor({...editor,name:e.detail.value??''})}/></IonItem>
            <p className="settings-help">{editor.device?`Selected: ${editor.device.address}`:'Select a device below.'} Endpoints retain this connection ID when the physical device is replaced.</p>
            <IonButton disabled={busy} onClick={()=>void run('scan')}>{busy?<IonSpinner name="crescent"/>:'Scan nearby devices'}</IonButton>
            <div className="ble-scan-results">{devices.map(device=><button type="button" className={deviceKey(editor.device)===deviceKey(device)?'is-selected':''} key={deviceKey(device)} disabled={busy} onClick={()=>{setEditor({...editor,device:{name:device.name,address:device.address,address_type:device.address_type},name:editor.name||device.name});setTested('');}}><strong>{device.name||'Unnamed device'}</strong><span>{device.address} / {device.rssi} dBm</span><small>{device.compatible?'Prakiva endpoint service advertised':'Service not advertised; test to verify'}</small></button>)}</div>
            <p className="settings-help">Uses encrypted BLE and the endpoint secret key. Initial pairing uses Just Works; commission devices in a trusted environment. This version expects the documented Prakiva JSON GATT service and a stable BLE identity address.</p>
            <div className="ble-actions"><IonButton fill="outline" disabled={busy||!editor.device} onClick={()=>void run('test')}>Test device</IonButton><IonButton disabled={busy||!editor.device||tested!==deviceKey(editor.device)} onClick={save}>Save Locally</IonButton></div>
            <p className="settings-help">Save Locally stores this connection on this device. Apply Configuration from the dashboard and reboot the controller to activate it.</p>
        </SettingsSection>}</IonContent></IonModal>
    </div>;
}
