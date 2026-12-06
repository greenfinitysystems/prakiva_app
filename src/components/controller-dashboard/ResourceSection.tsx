import { useEffect, useMemo, useState } from 'react';
import { IonCard, IonCardContent, IonCol, IonGrid, IonIcon, IonRow, IonText } from '@ionic/react';
import { gitNetworkOutline } from 'ionicons/icons';
import { ComponentIcon } from './ComponentIcon';
import ResourceDetails from './ResourceDetails';
import { ResourceDraftStore } from '../../services/resource-draft-store';
import { resourceDeclarations } from '../../services/resource-bindings';

interface Props {
    invokeSupported: boolean;
    address: string;
    port: number;
    token: string;
    deviceId: string;
    savedResources: unknown;
    revisionKey: number;
    disabled: boolean;
}
/** Tiles use synchronized declarations only. Runtime reads belong to the opened dialog. */
const ResourceSection: React.FC<Props> = ({ invokeSupported, address, port, token, deviceId, savedResources, revisionKey, disabled }) => {
    const saved = useMemo(() => resourceDeclarations(savedResources), [savedResources]);
    const [draft, setDraft] = useState(() => ResourceDraftStore.get(deviceId));
    const [selected, setSelected] = useState<string | null>(null);
    useEffect(() => { setDraft(ResourceDraftStore.get(deviceId)); }, [deviceId, revisionKey]);
    const declarations = draft ?? saved;
    const ids = Array.from(new Set([...Object.keys(saved), ...Object.keys(declarations)]));
    return <>
        <h2 className="capability-section-title" aria-label="Resources" title="Resources">
            <IonIcon icon={gitNetworkOutline}/>
        </h2>
        {!ids.length && <IonText color="medium"><p>No endpoints yet. Manage endpoints in Settings &gt; Resources.</p></IonText>}
        <IonGrid className="capability-grid"><IonRow>{ids.map(id => {
            const declaration = declarations[id] ?? saved[id];
            const direction = String(declaration.direction ?? '');
            const protocol = String(declaration.protocol ?? '');
            return <IonCol key={id} size="6" size-sm="4" size-md="3"><IonCard button disabled={disabled} className="capability-tile resource-tile" onClick={() => setSelected(id)}><IonCardContent className="capability-tile-content">
                <ComponentIcon kind={direction === 'in' ? 'resource-in' : 'resource-out'}/>
                <div className="resource-tile-labels">
                    <IonText className="capability-name">{id.replace(/_/g, ' ').toUpperCase()}</IonText>
                    <IonText className="capability-meta">{direction.toUpperCase()} · {protocol.toUpperCase()}</IonText>
                    {draft && JSON.stringify(declarations[id]) !== JSON.stringify(saved[id]) && <IonText color="warning">{declarations[id] ? 'Local change' : 'Local removal'}</IonText>}
                </div>
            </IonCardContent></IonCard></IonCol>;
        })}</IonRow></IonGrid>
        {selected !== null && <ResourceDetails key={selected} id={selected} address={address} port={port} token={token}
            savedDeclaration={saved[selected]} declaration={declarations[selected]} invokeSupported={invokeSupported} disabled={disabled}
            onClose={() => setSelected(null)}/>}

    </>;
};
export default ResourceSection;
