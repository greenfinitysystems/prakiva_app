/** PRAKIVA — Domain-independent dashboard icon vocabulary. */
import { IonIcon } from '@ionic/react';
import { pulseOutline, settingsOutline, gitNetworkOutline } from 'ionicons/icons';

type ComponentKind = 'sensor' | 'actuator' | 'resource-in' | 'resource-out';
const icons: Record<ComponentKind, string> = {
    sensor: pulseOutline,
    actuator: settingsOutline,
    'resource-in': gitNetworkOutline,
    'resource-out': gitNetworkOutline,
};

/** Category determines identity; the active skin determines appearance. */
export const ComponentIcon: React.FC<{ kind: ComponentKind }> = ({ kind }) => (
    <IonIcon className={`capability-component-icon component-icon-${kind}`} icon={icons[kind]} aria-hidden="true" />
);
