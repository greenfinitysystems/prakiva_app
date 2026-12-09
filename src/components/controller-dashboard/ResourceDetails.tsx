import { endpointHasData, endpointRequiredArguments } from '../../services/endpoint-contract';
import { useEffect, useRef, useState } from 'react';
import { IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonInput, IonModal, IonSpinner, IonText, IonTextarea, IonTitle, IonToolbar } from '@ionic/react';
import { getControllerResource, invokeControllerResource, type ResourceEntry } from '../../services/controller-resource-api';
import { isRecord } from '../../services/resource-bindings';

interface Props {
    id: string;
    address: string;
    port: number;
    token: string;
    savedDeclaration?: Record<string, unknown>;
    declaration?: Record<string, unknown>;
    invokeSupported: boolean;
    disabled: boolean;
    onClose: () => void;
}
const asRecord = (value: unknown): Record<string, unknown> => isRecord(value) ? value : {};
const displayValue = (value: unknown): string => value === null || value === undefined ? '—' : typeof value === 'object' ? JSON.stringify(value) : String(value);
const runtimeLabel = (key: string) => key === 'last_attempt_ms' ? 'Last attempt (ms since boot)' : key === 'last_success_ms' ? 'Last success (ms since boot)' : key.replace(/_/g, ' ');
function status(entry: ResourceEntry): { label: string; color: string } {
    const runtime = entry.runtime;
    if (!entry.registered) return { label: 'Pending activation', color: 'warning' };
    if (!runtime) return { label: 'Status unavailable', color: 'medium' };
    if (runtime.state === 'RETIRED') return { label: 'Retired until reboot', color: 'warning' };
    if (runtime.execution_enabled !== true) return { label: 'Not enabled', color: 'warning' };
    if (entry.direction === 'in' && runtime.has_business_data === false) return runtime.state === 'AVAILABLE' ? { label: 'Last request accepted', color: 'success' } : { label: 'Waiting for an incoming request', color: 'medium' };
    if (entry.direction === 'out' && runtime.has_business_data !== true) {
        if (runtime.busy) return { label: 'Busy', color: 'warning' };
        if (runtime.command_status === 'NONE') return { label: 'Idle / untested', color: 'medium' };
        return { label: `Last command: ${String(runtime.command_status)}`, color: runtime.command_status === 'SUCCEEDED' ? 'success' : 'danger' };
    }
    if (runtime.state === 'AVAILABLE' && runtime.valid === true) return { label: 'Available', color: 'success' };
    return { label: String(runtime.state ?? 'Unknown').replace(/_/g, ' '), color: runtime.state === 'NOT_STARTED' ? 'medium' : 'danger' };
}
const ResourceDetails: React.FC<Props> = ({ id, address, port, token, savedDeclaration, declaration, invokeSupported, disabled, onClose }) => {
    const [detail, setDetail] = useState<ResourceEntry | null>(null);
    const [revision, setRevision] = useState(0);
    const [busy, setBusy] = useState(!!savedDeclaration);
    const [error, setError] = useState('');
    const [sample, setSample] = useState('');
    const [commandValue, setCommandValue] = useState('');
    const [argumentText, setArgumentText] = useState('{}');
    const [commandMessage, setCommandMessage] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const submitLock = useRef(false);
    const alive = useRef(true);
    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
    useEffect(() => {
        if (!savedDeclaration) return;
        let active = true;
        setBusy(true); setError('');
        void getControllerResource(address, port, token, id).then(entry => {
            if (active) { setDetail(entry); setSample(new Date().toLocaleTimeString()); }
        }).catch((failure: unknown) => {
            if (active) setError(failure instanceof Error ? failure.message : String(failure));
        }).finally(() => { if (active) setBusy(false); });
        return () => { active = false; };
    }, [address, port, token, id, savedDeclaration, revision]);
    const refresh = () => { setBusy(true); setRevision(value => value + 1); };
    const activeField = typeof detail?.active_declaration?.command_field === 'string' ? detail.active_declaration.command_field : '';
    const commandNumber = Number(commandValue);
    const booleanCommand = isRecord(detail?.active_declaration?.arguments) && detail.active_declaration.arguments[activeField] === 'bool';
    let invocationArguments: Record<string, unknown> | null = null;
    try {
        const parsed: unknown = JSON.parse(argumentText);
        if (isRecord(parsed)) {
            invocationArguments = { ...parsed };
            if (activeField && commandValue.trim() !== '' && Number.isFinite(commandNumber)) invocationArguments[activeField] = detail?.active_declaration?.arguments && isRecord(detail.active_declaration.arguments) && detail.active_declaration.arguments[activeField] === 'bool' ? commandNumber !== 0 : commandNumber;
        }
    } catch { /* Invalid JSON disables invocation without sending a request. */ }
    const missingArguments = invocationArguments && detail?.active_declaration ? endpointRequiredArguments(detail.active_declaration, invocationArguments) : [];
    const canInvoke = invokeSupported && !!detail?.registered && detail.persisted && !!declaration && detail.direction === 'out' &&
        detail.runtime?.execution_enabled === true && detail.runtime.busy === false && !busy && !error && !disabled && !submitting &&
        invocationArguments !== null && Object.keys(invocationArguments).every(name => isRecord(detail?.active_declaration?.arguments) && Object.hasOwn(detail.active_declaration.arguments, name)) && missingArguments.length === 0 && (!activeField || (commandValue.trim() !== '' && Number.isFinite(commandNumber) && (!booleanCommand || commandNumber === 0 || commandNumber === 1)));
    const invoke = async () => {
        if (!canInvoke || submitLock.current) return;
        if (!window.confirm(`Invoke ${id}${activeField ? ` with ${commandNumber}` : ''}?`)) return;
        submitLock.current = true; setSubmitting(true); setCommandMessage('');
        try {
            const sequence = await invokeControllerResource(address, port, token, id, undefined, invocationArguments ?? undefined);
            if (alive.current) setCommandMessage(`Command #${sequence} accepted. Refresh to check execution.`);
        } catch (failure) {
            if (alive.current) setCommandMessage(`${failure instanceof Error ? failure.message : String(failure)} — refresh before retrying.`);
        } finally {
            submitLock.current = false;
            if (alive.current) { setSubmitting(false); refresh(); }
        }
    };
    const direction = detail?.direction ?? declaration?.direction ?? savedDeclaration?.direction;
    return <IonModal className="settings-page" isOpen onDidDismiss={onClose}>
        <IonHeader><IonToolbar><IonTitle>Resource details</IonTitle><IonButtons slot="end"><IonButton onClick={onClose}>Close</IonButton></IonButtons></IonToolbar></IonHeader>
        <IonContent className="ion-padding resource-details-content">
            <h2 style={{ overflowWrap: 'anywhere' }}>{id}</h2>
            {savedDeclaration ? <>
                <p>{sample ? `Snapshot: ${sample}${busy || error ? ' (previous snapshot)' : ''}` : busy ? 'Reading resource status…' : 'No runtime snapshot available.'}</p>
                <IonButton disabled={busy || submitting} onClick={refresh}>Refresh</IonButton>
            </> : <p>Local resource. Apply Configuration and reboot to activate it.</p>}
            {busy && <p role="status"><IonSpinner/> Loading resource status…</p>}
            {error && <IonText color="danger"><p role="alert">{error}</p></IonText>}
            {detail && <>
                <h3>Runtime</h3><IonText color={status(detail).color}><p>{status(detail).label}</p></IonText>
                {detail.registered && !detail.persisted && <IonText color="warning"><p>Pending removal after reboot.</p></IonText>}
                {detail.runtime ? <dl className="resource-detail-list">{Object.entries(detail.runtime).filter(([key]) => key !== 'values').map(([key, value]) => <div key={key}><dt>{runtimeLabel(key)}</dt><dd>{displayValue(value)}</dd></div>)}</dl> : <p>No active runtime snapshot.</p>}
                {endpointHasData(detail.active_declaration ?? detail.persisted_declaration ?? undefined) && <><h3>Cached business values</h3><dl className="resource-detail-list">{Object.entries(asRecord(detail.active_declaration?.returns ?? detail.persisted_declaration?.returns)).map(([name, type]) => <div key={name}><dt>{name} <small>({String(type)})</small></dt><dd>{detail.runtime?.valid === true ? displayValue(asRecord(detail.runtime.values)[name]) : 'Unavailable'}</dd></div>)}</dl></>}
                {direction === 'out' && invokeSupported && <><h3>Manual invocation</h3><p>Commands use the active declaration until reboot.</p>
                    {activeField && <IonInput type="number" label={activeField} labelPlacement="stacked" value={commandValue} onIonInput={event => setCommandValue(String(event.detail.value ?? ''))}/>}
                    {booleanCommand && <p>Use 0 or 1 for this boolean command argument.</p>}
                    <IonTextarea label="Invocation arguments JSON" labelPlacement="stacked" autoGrow value={argumentText} onIonInput={event => setArgumentText(String(event.detail.value ?? ''))}/>
                    {missingArguments.length > 0 && <p>Missing or invalid required arguments: {missingArguments.join(', ')}</p>}
                    <IonButton disabled={!canInvoke} onClick={() => void invoke()}>{submitting ? 'Submitting…' : 'Invoke'}</IonButton>
                    {commandMessage && <p role="status">{commandMessage}</p>}
                </>}
            </>}
            <section className="resource-diagnostics" aria-label="Diagnostic snapshots">
                {detail && <><details><summary>Raw runtime snapshot</summary><pre className="resource-json">{JSON.stringify(detail.runtime, null, 2)}</pre></details><details><summary>Active declaration</summary><pre className="resource-json">{JSON.stringify(detail.active_declaration, null, 2)}</pre></details></>}
                <details><summary>Saved declaration</summary><pre className="resource-json">{JSON.stringify(detail?.persisted_declaration ?? savedDeclaration ?? null, null, 2)}</pre></details>
                {declaration && JSON.stringify(declaration) !== JSON.stringify(savedDeclaration) && <details><summary>Local declaration</summary><pre className="resource-json">{JSON.stringify(declaration, null, 2)}</pre></details>}
            </section>
        </IonContent>
        <IonFooter className="resource-details-footer" aria-hidden="true"><div className="resource-details-endcap"/></IonFooter>
    </IonModal>;
};
export default ResourceDetails;
