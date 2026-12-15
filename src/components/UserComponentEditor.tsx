import { useEditorDismiss } from '../hooks/useEditorDismiss';
import type { ControllerCapabilitiesDocument } from '../services/controller-api';
import { hardwareCatalogue, validateHardwareBinding } from '../services/hardware-configuration';
import { useState } from 'react';
import { IonButton, IonCheckbox, IonButtons, IonContent, IonFooter, IonHeader, IonInput, IonItem, IonModal, IonSelect, IonSelectOption, IonTitle, IonToolbar } from '@ionic/react';
import { SettingsNotice } from './settings/SettingsLayout';
import { parseUserComponents, type UserComponent } from '../services/user-component-configuration';
import '../theme/styles/pages/ResourcesPage.css';
interface Props { discovery?:ControllerCapabilitiesDocument; kind: 'sensor' | 'actuator'; id: string; value?: UserComponent; reserved: string[]; procedures?: string[]; onClose: () => void; onAccept: (id: string, value: UserComponent) => void }
export default function UserComponentEditor({ discovery, kind, id, value, reserved, procedures = [], onClose, onAccept }: Props) {
    const [name, setName] = useState(id);
    const [definition, setDefinition] = useState<UserComponent>(value ?? { capability_id: '', name: '', unit: kind === 'sensor' ? '' : '%', min: 0, max: 100, ...(kind === 'actuator' ? { value_type: 'analog' as const, safe_value: 0 } : {}) });
    const [error, setError] = useState('');
    const confirmDismiss=useEditorDismiss({name,definition});
    const cancel=async()=>{if(await confirmDismiss())onClose();};
    const catalogue=hardwareCatalogue(discovery);
    const driver=catalogue.drivers.find(d=>d.id===definition.hardware?.driver);
    const accept = () => {
        try {
            const componentId = name.trim();
            if (!id && reserved.includes(componentId)) throw new Error('This identifier is already used.');
            const next = { ...definition, capability_id: value?.capability_id ?? componentId };
            if(next.value_type!=='trigger')delete next.procedure_id;
            if(next.hardware&&discovery)validateHardwareBinding(discovery,next.hardware,kind==='sensor',next.value_type);
            const collection = kind === 'sensor' ? 'user_sensors' : 'user_actuators';
            const parsed = parseUserComponents({ [collection]: { [componentId]: next } });
            onAccept(componentId, parsed[collection][componentId]);
        } catch (failure) { setError(failure instanceof Error ? failure.message : 'Invalid component.'); }
    };
    const number = (key: 'min' | 'max' | 'safe_value', text: string | null | undefined) => setDefinition(previous => ({ ...previous, [key]: text?.trim() ? Number(text) : NaN }));
    return <IonModal className="resource-editor-modal settings-page" isOpen canDismiss={confirmDismiss} onDidDismiss={onClose}>
        <IonHeader><IonToolbar><IonTitle>{id ? 'Edit' : 'New'} {kind}</IonTitle><IonButtons slot="end"><IonButton onClick={()=>void cancel()}>Cancel</IonButton></IonButtons></IonToolbar></IonHeader>
        <IonContent className="ion-padding resource-editor">
            {error && <SettingsNotice tone="error">{error}</SettingsNotice>}
            <IonItem><IonInput label="Permanent ID" labelPlacement="stacked" readonly={!!id} value={name} maxlength={64} onIonInput={event => setName(event.detail.value ?? '')}/></IonItem>
            <p>Letters, digits and underscores; start with a letter or underscore. This ID is used in scripts and stays fixed after creation.</p>
            <IonItem><IonInput label="Name" labelPlacement="stacked" value={definition.name} onIonInput={event => setDefinition({ ...definition, name: event.detail.value ?? '' })}/></IonItem>
            {catalogue.drivers.some(d=>d.kind===kind)&&<><h3>Source / destination</h3><IonItem><IonSelect label="Connection" labelPlacement="stacked" value={definition.hardware?'hardware':'resource'} onIonChange={e=>{const next={...definition};delete next.hardware;if(e.detail.value==='hardware'){const d=catalogue.drivers.find(d=>d.kind===kind)!;next.hardware={driver:d.id,resources:{},settings:Object.fromEntries(Object.entries(d.settings).map(([k,v])=>[k,v.default]))};if(kind==='actuator'){next.value_type=d.value_type;next.min=0;next.max=d.value_type==='binary'?1:100;next.safe_value=0;}}setDefinition(next);}}><IonSelectOption value="resource">Existing resource / function / procedure</IonSelectOption><IonSelectOption value="hardware">Local hardware</IonSelectOption></IonSelect></IonItem>
            {definition.hardware&&<><IonItem><IonSelect label="Hardware driver" labelPlacement="stacked" value={definition.hardware.driver} onIonChange={e=>{const d=catalogue.drivers.find(d=>d.id===e.detail.value)!;setDefinition({...definition,hardware:{driver:d.id,resources:{},settings:Object.fromEntries(Object.entries(d.settings).map(([k,v])=>[k,v.default]))},...(kind==='actuator'?{value_type:d.value_type,min:0,max:d.value_type==='binary'?1:100,safe_value:0}:{})});}}>{catalogue.drivers.filter(d=>d.kind===kind).map(d=><IonSelectOption key={d.id} value={d.id}>{d.label}</IonSelectOption>)}</IonSelect></IonItem>
            {driver&&Object.entries(driver.resources).map(([port,role])=><IonItem key={port}><IonSelect label={`${port} / ${role.replaceAll('_',' ')}`} labelPlacement="stacked" value={definition.hardware!.resources[port]} onIonChange={e=>setDefinition({...definition,hardware:{...definition.hardware!,resources:{...definition.hardware!.resources,[port]:String(e.detail.value)}}})}>{catalogue.resources.filter(r=>r.capabilities.includes(role)).map(r=><IonSelectOption key={r.id} value={r.id}>GPIO {r.gpio} / {r.id}</IonSelectOption>)}</IonSelect></IonItem>)}
            {driver&&Object.entries(driver.settings).map(([key,schema])=><IonItem key={key}>{schema.type==='bool'?<IonCheckbox checked={definition.hardware!.settings[key]===true} onIonChange={e=>setDefinition({...definition,hardware:{...definition.hardware!,settings:{...definition.hardware!.settings,[key]:e.detail.checked}}})}>{key.replaceAll('_',' ')}</IonCheckbox>:schema.options?<IonSelect label={key.replaceAll('_',' ')} labelPlacement="stacked" value={definition.hardware!.settings[key]} onIonChange={e=>setDefinition({...definition,hardware:{...definition.hardware!,settings:{...definition.hardware!.settings,[key]:String(e.detail.value)}}})}>{schema.options.map(option=><IonSelectOption key={option} value={option}>{option}</IonSelectOption>)}</IonSelect>:<IonInput label={key.replaceAll('_',' ')} labelPlacement="stacked" type="number" min={schema.min} max={schema.max} value={Number.isFinite(definition.hardware!.settings[key])?definition.hardware!.settings[key] as number:''} onIonInput={e=>setDefinition({...definition,hardware:{...definition.hardware!,settings:{...definition.hardware!.settings,[key]:e.detail.value?.trim()?Number(e.detail.value):NaN}}})}/>}</IonItem>)}<p className="settings-help">Only product-declared resources are offered. Direction and driver changes activate after reboot. Shared outputs use last accepted command; procedures retain exclusive ownership while running.</p></>}
            </>}
            {kind === 'actuator' && <IonItem><IonSelect label="Value type" labelPlacement="stacked" disabled={!!definition.hardware} value={definition.value_type} onIonChange={event => setDefinition({ ...definition, value_type: event.detail.value, ...(event.detail.value !== 'analog' ? { min: 0, max: 1, unit: '', safe_value: 0 } : {}) })}><IonSelectOption value="analog">Analog</IonSelectOption><IonSelectOption value="binary">Binary (0 / 1)</IonSelectOption><IonSelectOption value="trigger">Trigger procedure</IonSelectOption></IonSelect></IonItem>}
            {definition.value_type === 'trigger' && <IonItem><IonSelect label="Procedure" labelPlacement="stacked" value={definition.procedure_id} onIonChange={e=>setDefinition({...definition,procedure_id:e.detail.value})}>{procedures.map(id=><IonSelectOption key={id} value={id}>{id}</IonSelectOption>)}</IonSelect></IonItem>}
            {kind === 'actuator' && <p>Choose Trigger procedure to run a Lua or built-in procedure. Binary and analog actuators send state commands to their selected local hardware or OUT endpoint.</p>}
            {definition.value_type !== 'trigger' && <><IonItem><IonInput label="Unit" labelPlacement="stacked" value={definition.unit} onIonInput={event => setDefinition({ ...definition, unit: event.detail.value ?? '' })}/></IonItem>
            <div className="component-range-fields">
                <IonInput type="number" label="Minimum" labelPlacement="stacked" readonly={definition.value_type === 'binary'} value={Number.isFinite(definition.min) ? definition.min : ''} onIonInput={event => number('min', event.detail.value)}/>
                <IonInput type="number" label="Maximum" labelPlacement="stacked" readonly={definition.value_type === 'binary'} value={Number.isFinite(definition.max) ? definition.max : ''} onIonInput={event => number('max', event.detail.value)}/>
            </div>
            </>}
            {definition.value_type === 'trigger' ? <p>Each trigger requests one invocation. Busy requests are skipped without queuing. Safe channel cleanup is defined by the procedure.</p> : kind === 'sensor' ? <p>The range defines display and calibration bounds; readings are not clamped. Choose a display widget after accepting. Resource-backed sensors need a source; hardware sensors read their assigned pin.</p> : <><IonItem><IonInput type="number" label="Driver safe value (destination units)" labelPlacement="stacked" value={Number.isFinite(definition.safe_value) ? definition.safe_value : ''} onIonInput={event => number('safe_value', event.detail.value)}/></IonItem><p>Channel policy commands use 0-1 and are mapped to this destination range. Local drivers initialize to this safe value. OUT destinations attempt it at startup and after command failure, retrying at most every five seconds; an unreachable peer cannot guarantee physical safety. Driver readback reports commands, not independent hardware feedback.</p><p>After accepting, select a control policy (and bind an OUT endpoint when local hardware is not selected) to show it on the dashboard. A read-only function cannot send actuator commands.</p></>}
            <SettingsNotice>Accept Changes updates this page. Save Locally stores the draft; Apply Configuration sends it to the controller; reboot separately to activate component changes. Existing components keep their history and calibration under their permanent IDs.</SettingsNotice>
        </IonContent><IonFooter><IonToolbar><IonButtons slot="end"><IonButton onClick={accept}>Accept Changes</IonButton></IonButtons></IonToolbar></IonFooter>
    </IonModal>;
}
