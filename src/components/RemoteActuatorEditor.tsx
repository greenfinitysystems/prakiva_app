import { useEffect, useState } from 'react';
import { IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonItem, IonLabel, IonModal, IonSelect, IonSelectOption, IonText, IonTitle, IonToolbar } from '@ionic/react';
import type { ResourceDeclarations } from '../services/resource-draft-store';
import { actuatorBindingValid, type RemoteActuatorBinding } from '../services/resource-bindings';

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
    const save = () => {
        if (resourceId && (!actuatorBindingValid({ resource_id: resourceId }, resources) || used.has(resourceId))) {
            setError('Select an OUT resource with a command field that is not bound to another actuator.'); return;
        }
        onSave({ resource_id: resourceId });
    };
    return <IonModal isOpen={isOpen} onDidDismiss={onDismiss}>
        <IonHeader><IonToolbar><IonTitle>Remote Actuator Binding</IonTitle><IonButtons slot="end"><IonButton onClick={onDismiss}>Close</IonButton></IonButtons></IonToolbar></IonHeader>
        <IonContent className="ion-padding">
            <IonText color="medium"><p>Select an OUT resource with a numeric command field. Manage its transport in the dashboard Resources section. Apply Configuration and reboot to activate the binding.</p></IonText>
            {!eligible.length && <IonText><p>No eligible OUT resources. Add a resource with a command field in the dashboard first.</p></IonText>}
            <IonItem><IonLabel position="stacked">Resource</IonLabel><IonSelect value={resourceId} onIonChange={e => { setResourceId(String(e.detail.value ?? '')); setError(''); }}>
                <IonSelectOption value="">Not bound</IonSelectOption>
                {resourceId && !eligible.some(([id]) => id === resourceId) && <IonSelectOption value={resourceId} disabled>{resourceId} (unavailable)</IonSelectOption>}
                {eligible.map(([id]) => <IonSelectOption key={id} value={id} disabled={used.has(id)}>{id}{used.has(id) ? ' (already bound)' : ''}</IonSelectOption>)}
            </IonSelect></IonItem>
            {error && <IonText color="danger"><p>{error}</p></IonText>}
        </IonContent>
        <IonFooter><IonToolbar><IonButtons slot="end"><IonButton onClick={save}>Save locally</IonButton></IonButtons></IonToolbar></IonFooter>
    </IonModal>;
};
export default RemoteActuatorEditor;
