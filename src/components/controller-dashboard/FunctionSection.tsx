import { useEffect, useState } from 'react';
import { IonButton, IonButtons, IonCard, IonCardContent, IonCol, IonContent, IonGrid, IonHeader, IonModal, IonRow, IonText, IonTitle, IonToolbar } from '@ionic/react';
import { listOutline, gitNetworkOutline, codeSlashOutline, pulseOutline } from 'ionicons/icons';
import type { FunctionDefinitions } from '../../services/function-configuration';
import { controllerRequest } from '../../services/controller-api';
import { isRecord } from '../../services/resource-bindings';
import { SettingsNotice, SettingsRows, SettingsSection } from '../settings/SettingsLayout';
import { ComponentIcon, FunctionIcon } from './ComponentIcon';
import '../../theme/skins/default/styles/pages/ResourcesPage.css';

interface Props {
    definitions: FunctionDefinitions; saved: FunctionDefinitions;
    address: string; port: number; token: string; disabled: boolean;
}
interface Status { state: string; error: string; duration: number; values?: Record<string, unknown> }
export function FunctionDetails({ id, definition, changed, address, port, token, onClose }: {
    id: string; definition: FunctionDefinitions[string]; changed: boolean;
    address: string; port: number; token: string; onClose: () => void;
}) {
    const [status, setStatus] = useState<Status | null>(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [pendingReboot, setPendingReboot] = useState(false);
    const [sample, setSample] = useState('');
    const [revision, setRevision] = useState(0);
    useEffect(() => {
        let active = true;
        setBusy(true); setError('');
        void controllerRequest(address, port, 'get_functions', { session_token: token }).then(response => {
            if (!active) return;
            setSample(new Date().toLocaleTimeString()); setPendingReboot(response.data.reboot_required === true);
            if (!Array.isArray(response.data.functions)) throw new Error('Invalid function status response.');
            const item: unknown = response.data.functions.find((entry: unknown) => isRecord(entry) && entry.id === id);
            if (item === undefined) { setStatus(null); return; }
            if (!isRecord(item) || !['DORMANT', 'PENDING', 'OK', 'ERROR'].includes(String(item.state)) || typeof item.error !== 'string' || typeof item.duration_us !== 'number' || !Number.isFinite(item.duration_us) || (item.values !== undefined && !isRecord(item.values))) throw new Error('Invalid function status response.');
            setStatus({ state: String(item.state), error: item.error, duration: item.duration_us, values: isRecord(item.values) ? item.values : undefined });
        }).catch(failure => { if (active) setError(failure instanceof Error ? failure.message : 'Could not read function status.'); }).finally(() => { if (active) setBusy(false); });
        return () => { active = false; };
    }, [address, port, token, id, revision]);
    return <IonModal className="settings-page" isOpen onDidDismiss={onClose}>
        <IonHeader><IonToolbar><IonTitle>Function</IonTitle><IonButtons slot="end"><IonButton onClick={onClose}>Close</IonButton></IonButtons></IonToolbar></IonHeader>
        <IonContent className="settings-content function-details-content"><div className="settings-shell">
            <div className="function-details-identity"><FunctionIcon/><div><p>Lua function</p><h2>{id}</h2></div></div>
            <p className="function-snapshot-time">{sample ? `Snapshot fetched: ${sample}${busy || error ? ' (previous snapshot)' : ''}` : busy ? 'Reading function status...' : 'No status snapshot available.'}</p>
            <IonButton disabled={busy} onClick={() => setRevision(v => v + 1)}>Refresh</IonButton>
            {pendingReboot && <SettingsNotice tone="warning">Saved topology changes require a separate reboot. Status belongs to the configuration currently running.</SettingsNotice>}
            {changed && <SettingsNotice tone="warning">Local changes are shown here. Runtime status belongs to the active controller version.</SettingsNotice>}
            <SettingsSection title="Return declarations" icon={listOutline}><SettingsRows rows={Object.entries(definition.returns)}/></SettingsSection>
            <SettingsSection title="Input declarations" icon={gitNetworkOutline} collapsible><SettingsRows rows={[
                ['Functions', definition.dependencies.join(', ') || 'None'], ['Sensors', definition.sensor_dependencies.join(', ') || 'None'], ['Endpoints', definition.resource_dependencies.join(', ') || 'None'], ['Actuators', definition.actuator_dependencies.join(', ') || 'None'],
            ]}/></SettingsSection>
            <SettingsSection title="Script" icon={codeSlashOutline} collapsible><pre className="function-source-preview">{definition.source}</pre></SettingsSection>
            <SettingsSection title="Controller status" icon={pulseOutline}>
            {busy && <SettingsNotice loading>Reading status…</SettingsNotice>}
            {error && <SettingsNotice tone="error">{error} Previous results, if shown, are from an earlier snapshot.</SettingsNotice>}
            {!busy && !error && !status && !pendingReboot && <SettingsNotice>This function is not active on the controller. Save and Apply Configuration to send it.</SettingsNotice>}
            {status && <><SettingsRows rows={[
                ['State', status.state], ['Execution time', `${(status.duration / 1000).toFixed(2)} ms`],
            ]}/>{status.error && <SettingsNotice tone="error">{status.error}</SettingsNotice>}
            {status.values && <SettingsRows rows={Object.entries(status.values).map(([name, value]) => [name, String(value)] as const)}/>}</>}
            </SettingsSection>
        </div></IonContent>
    </IonModal>;
}
/** Runtime reads belong exclusively to the opened details dialog. */
const FunctionSection: React.FC<Props> = ({ definitions, saved, address, port, token, disabled }) => {
    const [selected, setSelected] = useState<string | null>(null);
    return <section aria-label="Functions">
        <h2 className="capability-section-title" aria-label="Functions" title="Functions"><FunctionIcon/></h2>
        {!Object.keys(definitions).length && <IonText color="medium"><p>No functions yet. Manage functions in Settings &gt; Resources.</p></IonText>}
        <IonGrid className="capability-grid"><IonRow>{Object.entries(definitions).map(([id, definition]) => <IonCol key={id} size="6" size-sm="4" size-md="3">
            <IonCard button disabled={disabled} className="capability-tile function-tile" onClick={() => setSelected(id)}><IonCardContent className="capability-tile-content">
                <ComponentIcon kind="function"/><div className="resource-tile-labels"><IonText className="capability-name">{id.replace(/_/g, ' ').toUpperCase()}</IonText>
                    <IonText className="capability-meta">{Object.keys(definition.returns).length} named outputs</IonText>{JSON.stringify(definition) !== JSON.stringify(saved[id]) && <IonText color="warning">Local change</IonText>}
                </div>
            </IonCardContent></IonCard>
        </IonCol>)}</IonRow></IonGrid>
        {selected && definitions[selected] && <FunctionDetails key={selected} id={selected} definition={definitions[selected]} changed={JSON.stringify(definitions[selected]) !== JSON.stringify(saved[selected])}
            address={address} port={port} token={token} onClose={() => setSelected(null)}/>}
    </section>;
};
export default FunctionSection;
