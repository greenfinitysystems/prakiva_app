import { useEditorDismiss } from '../hooks/useEditorDismiss';
import { useEffect, useState } from 'react';
import { IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonItem, IonLabel, IonModal, IonSelect, IonSelectOption, IonText, IonTitle, IonToolbar } from '@ionic/react';
import type { ResourceDeclarations } from '../services/resource-draft-store';
import { actuatorBindingValid, type RemoteActuatorBinding } from '../services/resource-bindings';
import { SettingsNotice } from './settings/SettingsLayout';

interface Props {
    isOpen: boolean;
    initial: RemoteActuatorBinding;
    resources: ResourceDeclarations;
    otherBindings: Record<string, RemoteActuatorBinding>;
    onDismiss: () => void;
    onSave: (binding: RemoteActuatorBinding) => void;
}
const RemoteActuatorEditor: React.FC<Props> = ({ isOpen, initial, resources, otherBindings, onDismiss, onSave }) => {
    const [resourceId, setResourceId] = useState(initial.resource_id);
    const [error, setError] = useState('');
    useEffect(() => { if (isOpen) { setResourceId(initial.resource_id); setError(''); } }, [isOpen, initial.resource_id]);
    const used = new Set(Object.values(otherBindings).map(binding => binding.resource_id));
    const eligible = Object.entries(resources).filter(([id]) => actuatorBindingValid({ resource_id: id }, resources));
    const confirmDismiss=useEditorDismiss({resourceId},isOpen,{resourceId:initial.resource_id});
    const cancel=async()=>{if(await confirmDismiss())onDismiss();};
    const save = () => {
        if (resourceId && (!actuatorBindingValid({ resource_id: resourceId }, resources) || used.has(resourceId))) {
            setError('Select an OUT resource with a command field that is not bound to another actuator.'); return;
        }
        onSave({ resource_id: resourceId });
    };
    return <IonModal className="resource-editor-modal settings-page" isOpen={isOpen} canDismiss={confirmDismiss} onDidDismiss={onDismiss}>
        <IonHeader><IonToolbar><IonTitle>Channel destination</IonTitle><IonButtons slot="end"><IonButton onClick={()=>void cancel()}>Cancel</IonButton></IonButtons></IonToolbar></IonHeader>
        <IonContent className="ion-padding resource-editor">
            <SettingsNotice>This binary or analog actuator sends state commands to an OUT endpoint. To run a procedure instead, edit the actuator in Controls, choose Value type → Trigger procedure, then select its procedure.</SettingsNotice>
            <IonText color="medium"><p>Select an OUT resource with a numeric command field. Manage its transport under Settings &gt; Resources. Accept Changes updates Controls; Save there, then Apply Configuration and reboot separately to activate the binding.</p></IonText>
            <SettingsNotice tone="warning">Choose a state-setting endpoint that is safe to call again. Recovery may resend the desired command; one-shot dispensing and other non-idempotent actions should not be bound as continuous actuator destinations.</SettingsNotice>
            {!eligible.length && <IonText><p>No eligible OUT resources. Add an OUT endpoint with a command field under Settings &gt; Resources first.</p></IonText>}
            <IonItem><IonLabel position="stacked">Resource</IonLabel><IonSelect value={resourceId} onIonChange={e => { setResourceId(String(e.detail.value ?? '')); setError(''); }}>
                <IonSelectOption value="">Not bound</IonSelectOption>
                {resourceId && !eligible.some(([id]) => id === resourceId) && <IonSelectOption value={resourceId} disabled>{resourceId} (unavailable)</IonSelectOption>}
                {eligible.map(([id]) => <IonSelectOption key={id} value={id} disabled={used.has(id)}>{id}{used.has(id) ? ' (already bound)' : ''}</IonSelectOption>)}
            </IonSelect></IonItem>
            {error && <IonText color="danger"><p>{error}</p></IonText>}
        </IonContent>
        <IonFooter><IonToolbar><IonButtons slot="end"><IonButton onClick={save}>Accept Changes</IonButton></IonButtons></IonToolbar></IonFooter>
    </IonModal>;
};
export default RemoteActuatorEditor;
