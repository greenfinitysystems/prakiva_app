import ProcedureIcon from './ProcedureIcon';
/** PRAKIVA — Domain-independent dashboard icon vocabulary. */
import { IonIcon } from '@ionic/react';
import { flashOutline, pulseOutline, settingsOutline, gitNetworkOutline } from 'ionicons/icons';

/** Render directly: Ionic's icon loader does not reliably retain custom SVG markup. */
export const FunctionIcon: React.FC<{ className?: string }> = ({ className = '' }) => (
    <svg className={`function-icon ${className}`} viewBox="0 0 32 32" fill="none" aria-hidden="true" focusable="false">
        <path d="M11 5c-4-1-4 3-5 9L4 25c-.3 2-1 3-3 2M2 13h10M17 6c-5 5-5 15 0 20M28 6c5 5 5 15 0 20M20 12l6 8M26 12l-6 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
);
type ComponentKind = 'sensor' | 'actuator' | 'resource-in' | 'resource-out' | 'function' | 'procedure' | 'event';
const icons: Record<ComponentKind, string> = {
    event: flashOutline,
    sensor: pulseOutline,
    actuator: settingsOutline,
    function: '', procedure: '',
    'resource-in': gitNetworkOutline,
    'resource-out': gitNetworkOutline,
};

/** Category determines identity; the active skin determines appearance. */
export const ComponentIcon: React.FC<{ kind: ComponentKind }> = ({ kind }) => (
    kind === 'procedure' ? <ProcedureIcon className="capability-component-icon"/> : kind === 'function' ? <FunctionIcon className="capability-component-icon component-icon-function"/> :
        <IonIcon className={`capability-component-icon component-icon-${kind}`} icon={icons[kind]} aria-hidden="true" />
);
