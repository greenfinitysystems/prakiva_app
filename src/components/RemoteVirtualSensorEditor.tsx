import { useEffect, useState } from 'react';
import { IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonItem, IonLabel, IonModal, IonSelect, IonSelectOption, IonText, IonTitle, IonToolbar } from '@ionic/react';
import type { ResourceDeclarations } from '../services/resource-draft-store';
import { numericReturnFields, sensorBindingValid, type RemoteSensorBinding } from '../services/resource-bindings';

interface Props {
    isOpen: boolean;
    initial: RemoteSensorBinding;
    resources: ResourceDeclarations;
    onDismiss: () => void;
    onSave: (binding: RemoteSensorBinding) => void;
}
const RemoteVirtualSensorEditor: React.FC<Props> = ({ isOpen, initial, resources, onDismiss, onSave }) => {
    const [resourceId, setResourceId] = useState(initial.resource_id);
    const [returnField, setReturnField] = useState(initial.return_field);
    const [error, setError] = useState('');
    useEffect(() => {
        if (!isOpen) return;
        setResourceId(initial.resource_id); setReturnField(initial.return_field); setError('');
    }, [isOpen, initial.resource_id, initial.return_field]);
    const eligible = Object.entries(resources).filter(([, resource]) => resource.direction === 'in' && numericReturnFields(resource).length > 0);
    const fields = numericReturnFields(resources[resourceId] ?? {});
    const save = () => {
        const binding = { resource_id: resourceId, return_field: returnField };
        if (resourceId && !sensorBindingValid(binding, resources)) { setError('Select an IN resource and a numeric return field.'); return; }
        onSave(resourceId ? binding : { resource_id: '', return_field: '' });
    };
    return <IonModal isOpen={isOpen} onDidDismiss={onDismiss}>
        <IonHeader><IonToolbar><IonTitle>Remote Sensor Binding</IonTitle><IonButtons slot="end"><IonButton onClick={onDismiss}>Close</IonButton></IonButtons></IonToolbar></IonHeader>
        <IonContent className="ion-padding">
            <IonText color="medium"><p>Select a resource managed in the dashboard Resources section. Save locally, then Apply Configuration and reboot to activate the binding.</p></IonText>
            {!eligible.length && <IonText><p>No IN resources with numeric returns. Add a resource in the dashboard first.</p></IonText>}
            <IonItem><IonLabel position="stacked">Resource</IonLabel><IonSelect value={resourceId} onIonChange={e => { setResourceId(String(e.detail.value ?? '')); setReturnField(''); setError(''); }}>
                <IonSelectOption value="">Not bound</IonSelectOption>
                {resourceId && !eligible.some(([id]) => id === resourceId) && <IonSelectOption value={resourceId} disabled>{resourceId} (unavailable)</IonSelectOption>}
                {eligible.map(([id]) => <IonSelectOption key={id} value={id}>{id}</IonSelectOption>)}
            </IonSelect></IonItem>
            <IonItem><IonLabel position="stacked">Return field</IonLabel><IonSelect value={returnField} disabled={!resourceId} onIonChange={e => setReturnField(String(e.detail.value ?? ''))}>
                {returnField && !fields.includes(returnField) && <IonSelectOption value={returnField} disabled>{returnField} (unavailable)</IonSelectOption>}
                {fields.map(name => <IonSelectOption key={name} value={name}>{name}</IonSelectOption>)}
            </IonSelect></IonItem>
            {error && <IonText color="danger"><p>{error}</p></IonText>}
        </IonContent>
        <IonFooter><IonToolbar><IonButtons slot="end"><IonButton onClick={save}>Save locally</IonButton></IonButtons></IonToolbar></IonFooter>
    </IonModal>;
};
export default RemoteVirtualSensorEditor;
