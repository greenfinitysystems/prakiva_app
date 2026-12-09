import { useState } from 'react';
import { IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonInput, IonItem, IonModal, IonSelect, IonSelectOption, IonTitle, IonToolbar } from '@ionic/react';
import { SettingsNotice } from './settings/SettingsLayout';
import { parseUserComponents, type UserComponent } from '../services/user-component-configuration';
import '../theme/skins/default/styles/pages/ResourcesPage.css';
interface Props { kind: 'sensor' | 'actuator'; id: string; value?: UserComponent; reserved: string[]; procedures?: string[]; onClose: () => void; onAccept: (id: string, value: UserComponent) => void }
export default function UserComponentEditor({ kind, id, value, reserved, procedures = [], onClose, onAccept }: Props) {
    const [name, setName] = useState(id);
    const [definition, setDefinition] = useState<UserComponent>(value ?? { capability_id: '', name: '', unit: kind === 'sensor' ? '' : '%', min: 0, max: 100, ...(kind === 'actuator' ? { value_type: 'analog' as const, safe_value: 0 } : {}) });
    const [error, setError] = useState('');
    const accept = () => {
        try {
            const componentId = name.trim();
            if (!id && reserved.includes(componentId)) throw new Error('This identifier is already used.');
            const next = { ...definition, capability_id: value?.capability_id ?? componentId };
            const collection = kind === 'sensor' ? 'user_sensors' : 'user_actuators';
            const parsed = parseUserComponents({ [collection]: { [componentId]: next } });
            onAccept(componentId, parsed[collection][componentId]);
        } catch (failure) { setError(failure instanceof Error ? failure.message : 'Invalid component.'); }
    };
    const number = (key: 'min' | 'max' | 'safe_value', text: string | null | undefined) => setDefinition(previous => ({ ...previous, [key]: text?.trim() ? Number(text) : NaN }));
    return <IonModal className="resource-editor-modal settings-page" isOpen onDidDismiss={onClose}>
        <IonHeader><IonToolbar><IonTitle>{id ? 'Edit' : 'New'} {kind}</IonTitle><IonButtons slot="end"><IonButton onClick={onClose}>Cancel</IonButton></IonButtons></IonToolbar></IonHeader>
        <IonContent className="ion-padding resource-editor">
            {error && <SettingsNotice tone="error">{error}</SettingsNotice>}
            <IonItem><IonInput label="Permanent ID" labelPlacement="stacked" readonly={!!id} value={name} maxlength={64} onIonInput={event => setName(event.detail.value ?? '')}/></IonItem>
            <p>Letters, digits and underscores; start with a letter or underscore. This ID is used in scripts and stays fixed after creation.</p>
            <IonItem><IonInput label="Name" labelPlacement="stacked" value={definition.name} onIonInput={event => setDefinition({ ...definition, name: event.detail.value ?? '' })}/></IonItem>
            {kind === 'actuator' && <IonItem><IonSelect label="Value type" labelPlacement="stacked" value={definition.value_type} onIonChange={event => setDefinition({ ...definition, value_type: event.detail.value, ...(event.detail.value !== 'analog' ? { min: 0, max: 1, unit: '', safe_value: 0 } : {}) })}><IonSelectOption value="analog">Analog</IonSelectOption><IonSelectOption value="binary">Binary (0 / 1)</IonSelectOption><IonSelectOption value="trigger">Trigger procedure</IonSelectOption></IonSelect></IonItem>}
            {definition.value_type === 'trigger' && <IonItem><IonSelect label="Procedure" labelPlacement="stacked" value={definition.procedure_id} onIonChange={e=>setDefinition({...definition,procedure_id:e.detail.value})}>{procedures.map(id=><IonSelectOption key={id} value={id}>{id}</IonSelectOption>)}</IonSelect></IonItem>}
            {kind === 'actuator' && <p>Choose Trigger procedure to run a Lua or built-in procedure. Binary and analog actuators send state commands to an OUT endpoint.</p>}
            {definition.value_type !== 'trigger' && <><IonItem><IonInput label="Unit" labelPlacement="stacked" value={definition.unit} onIonInput={event => setDefinition({ ...definition, unit: event.detail.value ?? '' })}/></IonItem>
            <div className="component-range-fields">
                <IonInput type="number" label="Minimum" labelPlacement="stacked" readonly={definition.value_type === 'binary'} value={Number.isFinite(definition.min) ? definition.min : ''} onIonInput={event => number('min', event.detail.value)}/>
                <IonInput type="number" label="Maximum" labelPlacement="stacked" readonly={definition.value_type === 'binary'} value={Number.isFinite(definition.max) ? definition.max : ''} onIonInput={event => number('max', event.detail.value)}/>
            </div>
            </>}
            {definition.value_type === 'trigger' ? <p>Each trigger requests one invocation. Busy requests are skipped without queuing. Safe channel cleanup is defined by the procedure.</p> : kind === 'sensor' ? <p>The range defines display and calibration bounds; readings are not clamped. After accepting, configure its source and choose a display widget to show it on the dashboard.</p> : <><IonItem><IonInput type="number" label="Driver safe value (destination units)" labelPlacement="stacked" value={Number.isFinite(definition.safe_value) ? definition.safe_value : ''} onIonInput={event => number('safe_value', event.detail.value)}/></IonItem><p>Channel policy commands use 0-1 and are mapped to this destination range. The controller attempts this driver safe value at startup and after a command failure, retrying at most every five seconds. An unreachable endpoint cannot guarantee a physical safe state. Readback is unavailable until a command succeeds.</p><p>After accepting, bind an OUT endpoint and select a control policy to show it on the dashboard. A read-only function cannot send actuator commands.</p></>}
            <SettingsNotice>Accept Changes updates this page. Save and Apply store the declarations; reboot separately to activate component changes. Existing components keep their history and calibration under their permanent IDs.</SettingsNotice>
        </IonContent><IonFooter><IonToolbar><IonButtons slot="end"><IonButton onClick={accept}>Accept Changes</IonButton></IonButtons></IonToolbar></IonFooter>
    </IonModal>;
}
