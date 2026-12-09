import { useEffect, useState } from 'react';
import { IonButton, IonButtons, IonCard, IonCardContent, IonCol, IonContent, IonGrid, IonHeader, IonIcon, IonModal, IonRow, IonText, IonTitle, IonToolbar } from '@ionic/react';
import { flashOutline } from 'ionicons/icons';
import { controllerRequest } from '../../services/controller-api';
import type { EventDefinitions } from '../../services/event-configuration';
import { isRecord } from '../../services/resource-bindings';
import { SettingsNotice, SettingsRows } from '../settings/SettingsLayout';
interface Props {definitions:EventDefinitions;saved:EventDefinitions;address:string;port:number;token:string;disabled:boolean;initialSelection?:string;onClose?:()=>void}
export default function EventSection({definitions,saved,address,port,token,disabled,initialSelection,onClose}:Props) {
    const [selected,setSelected]=useState<string|null>(initialSelection??null),[status,setStatus]=useState<Record<string,unknown>|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0),[image,setImage]=useState('');
    const [pendingReboot,setPendingReboot]=useState(false);
    useEffect(()=>{if(!selected)return;let active=true;setBusy(true);setStatus(null);setError('');void controllerRequest(address,port,'get_events',{session_token:token}).then(response=>{if(!active)return;setPendingReboot(response.data.reboot_required===true);const events=response.data.events;if(!isRecord(events))throw new Error('Invalid event snapshot.');setStatus(isRecord(events[selected])?events[selected]:null);setImage(String(response.data.image_id??''));}).catch(e=>{if(active)setError(e instanceof Error?e.message:String(e));}).finally(()=>{if(active)setBusy(false);});return()=>{active=false;};},[selected,address,port,token,revision]);
    const changed=selected&&JSON.stringify(definitions[selected])!==JSON.stringify(saved[selected]);
    return <section className="function-section">
        {!initialSelection&&Object.keys(definitions).length>0&&<><h2 className="capability-section-title" title="Events"><IonIcon icon={flashOutline}/></h2><IonGrid className="capability-grid"><IonRow>{Object.entries(definitions).map(([id,d])=><IonCol key={id} size="6" size-sm="4" size-md="3"><IonCard button disabled={disabled} className="capability-tile function-tile" onClick={()=>setSelected(id)}><IonCardContent className="capability-tile-content"><IonIcon className="capability-component-icon" icon={flashOutline}/><div className="resource-tile-labels"><IonText className="capability-name">{(d.name||id).replace(/_/g,' ').toUpperCase()}</IonText><IonText className="capability-meta">{d.kind.replace('_',' ')}</IonText></div></IonCardContent></IonCard></IonCol>)}</IonRow></IonGrid></>}
        <IonModal className="settings-page" isOpen={selected!==null} onDidDismiss={()=>{setSelected(null);onClose?.();}}><IonHeader><IonToolbar><IonTitle>Event</IonTitle><IonButtons slot="end"><IonButton onClick={()=>{setSelected(null);onClose?.();}}>Close</IonButton></IonButtons></IonToolbar></IonHeader><IonContent className="settings-content"><div className="settings-shell">
            <div className="function-details-identity"><IonIcon className="function-icon" icon={flashOutline}/><div><p>Sampled event</p><h2>{selected?definitions[selected]?.name||selected:''}</h2></div></div><p className="function-snapshot-time">{image?`Controller cycle image: ${image}`:'No event snapshot yet.'}</p><IonButton disabled={busy} onClick={()=>setRevision(v=>v+1)}>Refresh</IonButton>
            {pendingReboot&&<SettingsNotice tone="warning">Saved topology changes are waiting for a separate reboot. This snapshot describes the currently active configuration.</SettingsNotice>}
            {error&&<SettingsNotice tone="error">{error}</SettingsNotice>}{changed&&<SettingsNotice tone="warning">This declaration has local changes. Save and Apply before comparing its runtime status.</SettingsNotice>}
            {status?<><SettingsRows rows={[["Triggered this cycle",status.flag===true?'Yes':'No'],['Source valid',status.valid===true?'Yes':'No']]}/><pre className="function-source-preview">{JSON.stringify(status.data??{},null,2)}</pre></>:!busy&&<SettingsNotice>This event is not present in the current controller snapshot. Save and Apply its declaration first.</SettingsNotice>}
            <SettingsNotice>This is one completed controller-cycle snapshot. Refresh may miss a flag from an earlier cycle; flags are shared and are never consumed. Edit declarations in Settings → Resources → Events.</SettingsNotice>
        </div></IonContent></IonModal>
    </section>;
}
