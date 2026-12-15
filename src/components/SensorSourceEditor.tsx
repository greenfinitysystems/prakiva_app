import { useEditorDismiss } from '../hooks/useEditorDismiss';
import { useEffect, useState } from 'react';
import { IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonItem, IonLabel, IonModal, IonSelect, IonSelectOption, IonText, IonTitle, IonToolbar } from '@ionic/react';
import { pulseOutline, gitNetworkOutline } from 'ionicons/icons';
import { SettingsHero, SettingsSection, SettingsNotice } from './settings/SettingsLayout';
import '../theme/styles/pages/SensorDetailPage.css';
import type { ResourceDeclarations } from '../services/resource-draft-store';
import { numericReturnFields, sensorBindingValid, type RemoteSensorBinding } from '../services/resource-bindings';
import type { LocalSourceResource } from '../services/controller-api';
import type { FunctionDefinitions } from '../services/function-configuration';

interface Props {
    isOpen: boolean;
    initial: RemoteSensorBinding;
    resources: ResourceDeclarations;
    functions?: FunctionDefinitions;
    localResources?: LocalSourceResource[];
    onDismiss: () => void;
    onSave: (binding: RemoteSensorBinding) => void;
}
const SensorSourceEditor: React.FC<Props> = ({ isOpen, initial, resources, functions = {}, localResources = [], onDismiss, onSave }) => {
    const [resourceId, setResourceId] = useState(initial.resource_id ?? '');
    const [returnField, setReturnField] = useState(initial.return_field);
    const [error, setError] = useState('');
    useEffect(() => {
        if (!isOpen) return;
        setResourceId(initial.resource_id ?? ''); setReturnField(initial.return_field); setError('');
    }, [isOpen, initial.resource_id, initial.return_field]);
    const eligible: [string, Record<string, unknown>][] = [
        ...localResources.map((source): [string, Record<string, unknown>] => [source.id, { returns: source.returns }]),
        ...Object.entries(resources).filter(([, resource]) => numericReturnFields(resource).length > 0).map(([id, resource]): [string, Record<string, unknown>] => [id, resource]),
        ...Object.entries(functions).filter(([, definition]) => numericReturnFields({ returns: definition.returns }).length > 0).map(([id, definition]): [string, Record<string, unknown>] => [`function:${id}`, { returns: definition.returns }]),
    ];
    const fields = numericReturnFields(eligible.find(([id]) => id === resourceId)?.[1] ?? {});
    const confirmDismiss=useEditorDismiss({resourceId,returnField},isOpen,{resourceId:initial.resource_id??'',returnField:initial.return_field});
    const cancel=async()=>{if(await confirmDismiss())onDismiss();};
    const save = () => {
        const binding = { resource_id: resourceId, return_field: returnField };
        if (resourceId && !sensorBindingValid(binding, resources, functions, localResources)) { setError('Select a resource or function and a numeric return field.'); return; }
        onSave(resourceId ? binding : { resource_id: '', return_field: '' });
    };
    return <IonModal className="resource-editor-modal settings-page" isOpen={isOpen} canDismiss={confirmDismiss} onDidDismiss={onDismiss}>
        <IonHeader><IonToolbar><IonTitle>Sensor Source</IonTitle><IonButtons slot="end"><IonButton onClick={()=>void cancel()}>Cancel</IonButton></IonButtons></IonToolbar></IonHeader>
        <IonContent className="settings-content"><div className="settings-shell">
            <SettingsHero controller="Sensor configuration" title="Measurement source" description="Choose a local reading, an endpoint or a reusable function output." icon={pulseOutline}/>
            <SettingsSection title="Source binding" description="Choose where the measurement comes from, then select a named numeric output." icon={gitNetworkOutline}>

            {!eligible.length && <IonText><p>No sources with numeric returns. Add an endpoint or a function first.</p></IonText>}
            <IonItem><IonLabel position="stacked">Source</IonLabel><IonSelect value={resourceId} onIonChange={e => { setResourceId(String(e.detail.value ?? '')); setReturnField(''); setError(''); }}>
                <IonSelectOption value="">Not bound</IonSelectOption>
                {resourceId && !eligible.some(([id]) => id === resourceId) && <IonSelectOption value={resourceId} disabled>{resourceId} (unavailable)</IonSelectOption>}
                {eligible.map(([id]) => <IonSelectOption key={id} value={id}>{id.startsWith('function:') ? `Function: ${id.slice(9)}` : id.startsWith('local:') ? `${localResources.find(source => source.id === id)?.kind === 'simulator' ? 'Simulator' : 'Local'}: ${id.slice(6)}` : `Endpoint: ${id}`}</IonSelectOption>)}
            </IonSelect></IonItem>
            <IonItem><IonLabel position="stacked">Return field</IonLabel><IonSelect value={returnField} disabled={!resourceId} onIonChange={e => setReturnField(String(e.detail.value ?? ''))}>
                {returnField && !fields.includes(returnField) && <IonSelectOption value={returnField} disabled>{returnField} (unavailable)</IonSelectOption>}
                {fields.map(name => <IonSelectOption key={name} value={name}>{name}</IonSelectOption>)}
            </IonSelect></IonItem>
            </SettingsSection>
            {error && <SettingsNotice tone="error">{error}</SettingsNotice>}
            <SettingsNotice>Accept Changes updates Controls. Save there, then Apply Configuration. Source-only changes activate live when boot topology is unchanged; component and endpoint changes need a separate reboot.</SettingsNotice>
        </div></IonContent>
        <IonFooter><IonToolbar><IonButtons slot="end"><IonButton onClick={save}>Accept Changes</IonButton></IonButtons></IonToolbar></IonFooter>
    </IonModal>;
};
export default SensorSourceEditor;
