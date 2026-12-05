import { useEffect, useMemo, useRef, useState } from 'react';
import { IonButton, IonCard, IonCardContent, IonCol, IonGrid, IonIcon, IonRow, IonText } from '@ionic/react';
import { gitNetworkOutline, addOutline } from 'ionicons/icons';
import { ComponentIcon } from './ComponentIcon';
import ResourceEditor from './ResourceEditor';
import ResourceDetails from './ResourceDetails';
import { ResourceDraftStore, type ResourceDeclarations } from '../../services/resource-draft-store';
import { resourceDeclarations } from '../../services/resource-bindings';
import { getControllerResources } from '../../services/controller-resource-api';

interface Props {
    invokeSupported: boolean;
    address: string;
    port: number;
    token: string;
    deviceId: string;
    savedResources: unknown;
    limits: { max_instances: number; supported_protocols: string[] } | null;
    sensors: { component_id: string; label: string }[];
    revisionKey: number;
    disabled: boolean;
    onPending: () => void;
}
/** Tiles use synchronized declarations only. Runtime reads belong to the opened dialog. */
const ResourceSection: React.FC<Props> = ({ invokeSupported, address, port, token, deviceId, savedResources, limits, sensors, revisionKey, disabled, onPending }) => {
    const saved = useMemo(() => resourceDeclarations(savedResources), [savedResources]);
    const [draft, setDraft] = useState(() => ResourceDraftStore.get(deviceId));
    const [editor, setEditor] = useState<string | null>(null);
    const [selected, setSelected] = useState<string | null>(null);
    const [reserved, setReserved] = useState<string[]>([]);
    const [creating, setCreating] = useState(false);
    const [error, setError] = useState('');
    const createLock = useRef(false);
    const alive = useRef(true);
    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
    useEffect(() => { setDraft(ResourceDraftStore.get(deviceId)); }, [deviceId, revisionKey]);
    const declarations = draft ?? saved;
    const ids = Array.from(new Set([...Object.keys(saved), ...Object.keys(declarations)]));
    const stage = (next: ResourceDeclarations) => { ResourceDraftStore.set(deviceId, next); setDraft(next); onPending(); };
    const canEdit = !!limits && !disabled && !creating;
    const add = async () => {
        if (!canEdit || createLock.current) return;
        createLock.current = true; setCreating(true); setError('');
        try {
            // Fetch reserved product identifiers only after an explicit Add action.
            const catalogue = await getControllerResources(address, port, token);
            if (alive.current) { setReserved(catalogue.filter(entry => entry.origin === 'product').map(entry => entry.id)); setEditor(''); }
        } catch (failure) {
            if (alive.current) setError(failure instanceof Error ? failure.message : 'Could not prepare the resource editor.');
        } finally {
            createLock.current = false;
            if (alive.current) setCreating(false);
        }
    };
    return <>
        <h2 className="capability-section-title" aria-label="Resources" title="Resources">
            <IonIcon icon={gitNetworkOutline}/>
            {limits && <IonButton fill="clear" size="small" disabled={!canEdit || Object.keys(declarations).length >= limits.max_instances} onClick={() => void add()} aria-label="Add Resource"><IonIcon icon={addOutline} slot="icon-only"/></IonButton>}
        </h2>
        {creating && <IonText color="medium"><p role="status">Preparing resource editor…</p></IonText>}
        {error && <IonText color="danger"><p role="alert">{error}</p></IonText>}
        {!ids.length && <IonText color="medium"><p>No user-defined Resources.</p></IonText>}
        <IonGrid className="capability-grid"><IonRow>{ids.map(id => {
            const declaration = declarations[id] ?? saved[id];
            const direction = String(declaration.direction ?? '');
            const protocol = String(declaration.protocol ?? '');
            return <IonCol key={id} size="6" size-sm="4" size-md="3"><IonCard button className="capability-tile resource-tile" onClick={() => setSelected(id)}><IonCardContent className="capability-tile-content">
                <ComponentIcon kind={direction === 'in' ? 'resource-in' : 'resource-out'}/>
                <div className="resource-tile-labels">
                    <IonText className="capability-name">{id.replace(/_/g, ' ')}</IonText>
                    <IonText className="capability-meta">{direction.toUpperCase()} · {protocol.toUpperCase()}</IonText>
                    {draft && JSON.stringify(declarations[id]) !== JSON.stringify(saved[id]) && <IonText color="warning">{declarations[id] ? 'Local change' : 'Local removal'}</IonText>}
                </div>
            </IonCardContent></IonCard></IonCol>;
        })}</IonRow></IonGrid>
        {selected !== null && <ResourceDetails key={selected} id={selected} address={address} port={port} token={token}
            savedDeclaration={saved[selected]} declaration={declarations[selected]} invokeSupported={invokeSupported} disabled={disabled}
            canEdit={canEdit} onClose={() => setSelected(null)}
            onEdit={() => { setEditor(selected); setSelected(null); }}
            onDelete={() => {
                if (!window.confirm(`Delete ${selected}? Apply and reboot to activate removal.`)) return;
                const next = { ...declarations }; delete next[selected]; stage(next); setSelected(null);
            }}/>}
        {editor !== null && limits && <ResourceEditor key={editor} id={editor} declaration={declarations[editor] ?? {}} editing={editor !== ''}
            sensors={sensors} protocols={limits.supported_protocols} reserved={[...reserved, ...sensors.map(sensor => sensor.component_id), ...Object.keys(declarations)]}
            onClose={() => setEditor(null)} onSave={(id, value) => { stage({ ...declarations, [id]: value }); setEditor(null); }}/>}
    </>;
};
export default ResourceSection;
