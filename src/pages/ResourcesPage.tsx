import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { IonAlert, IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonIcon, IonInput, IonItem, IonLabel, IonModal, IonPage, IonSelect, IonSelectOption, IonSegment, IonSegmentButton, IonTextarea, IonTitle, IonToolbar, useIonViewDidEnter } from '@ionic/react';
import { addOutline, arrowBack, codeSlashOutline, gitNetworkOutline, refreshOutline } from 'ionicons/icons';
import { SettingsHero, SettingsNotice, SettingsRows, SettingsSection } from '../components/settings/SettingsLayout';
import type { SavedController } from '../models/saved-controller';
import { FunctionDraftStore, parseFunctions, validateFunctionGraph, type FunctionDefinition, type FunctionDefinitions, type FunctionReturnType } from '../services/function-configuration';
import { ControllerSynchronizationStore } from '../services/controller-synchronization-store';
import { ControllerSessionStore } from '../services/controller-session-store';
import { controllerRequest, type FunctionCapabilities } from '../services/controller-api';
import { resourceUsers } from '../services/configuration-references';
import { RemoteActuatorConfigurationStore, parseRemoteActuators, type RemoteActuatorDraft } from '../services/remote-actuator-configuration-store';
import { loadUserComponents, projectUserComponents } from '../services/user-component-configuration';
import { markLocalConfigurationPending } from '../services/configuration-apply';
import { parseSensorSources, SensorSourceConfigurationStore, type SensorSourceConfiguration } from '../services/sensor-source-configuration-store';
import ResourceEditor from '../components/controller-dashboard/ResourceEditor';
import { ResourceDraftStore, type ResourceDeclarations } from '../services/resource-draft-store';
import { getControllerResources } from '../services/controller-resource-api';
import { isRecord, resourceDeclarations, sensorBindingValid, actuatorBindingValid } from '../services/resource-bindings';
import '../theme/skins/default/styles/pages/ResourcesPage.css';

interface RuntimeStatus { id: string; state: string; error: string; duration_us: number; values?: Record<string, unknown> }
const empty = (): FunctionDefinition => ({ source: 'return { value = 0 }', returns: { value: 'float' }, dependencies: [], sensor_dependencies: [], resource_dependencies: [], actuator_dependencies: [] });
const ResourcesPage: React.FC = () => {
    const navigate = useNavigate(), location = useLocation();
    const route = location.state as { controller?: SavedController; functionId?: string } | null;
    const controller = route?.controller;
    const requestedFunction = route?.functionId;
    const [definitions, setDefinitions] = useState<FunctionDefinitions>({});
    const [actuatorBindings, setActuatorBindings] = useState<Record<string, RemoteActuatorDraft>>({});
    const [actuatorIds, setActuatorIds] = useState<string[]>([]);
    const [bindings, setBindings] = useState<SensorSourceConfiguration>({});
    const [sensors, setSensors] = useState<string[]>([]);
    const [sensorOptions, setSensorOptions] = useState<{ component_id: string; label: string }[]>([]);
    const [endpoints, setEndpoints] = useState<ResourceDeclarations>({});
    const resources = Object.keys(endpoints);
    const [tab, setTab] = useState('endpoints');
    const [endpointLimits, setEndpointLimits] = useState<{ max_instances: number; supported_protocols: string[] } | null>(null);
    const [endpointSupported, setEndpointSupported] = useState(false);
    const [endpointEditor, setEndpointEditor] = useState<string | null>(null);
    const [reserved, setReserved] = useState<string[]>([]);
    const [preparing, setPreparing] = useState(false);
    const [limits, setLimits] = useState<FunctionCapabilities | null>(null);
    const [ready, setReady] = useState(false), [revision, setRevision] = useState(0);
    const [error, setError] = useState(''), [notice, setNotice] = useState('');
    const [editor, setEditor] = useState<{ original: string | null; id: string; value: FunctionDefinition } | null>(null);
    const [fields, setFields] = useState<{ name: string; type: FunctionReturnType }[]>([]);
    const [editorError, setEditorError] = useState('');
    const [leave, setLeave] = useState(false), [busy, setBusy] = useState(false);
    const [statusRebootRequired, setStatusRebootRequired] = useState(false);
    const [status, setStatus] = useState<RuntimeStatus[] | null>(null);
    const baseline = useRef('');
    const dirty = ready && JSON.stringify({ definitions, endpoints }) !== baseline.current;
    const deviceId = controller?.deviceId;
    useIonViewDidEnter(() => setRevision(v => v + 1));
    useEffect(() => {
        if (!deviceId) return;
        let active = true;
        void ControllerSynchronizationStore.load(deviceId).then(snapshot => {
            if (!active) return;
            if (!snapshot) throw new Error('Reconnect to the controller to load its resources.');
            const config = snapshot.configuration.configuration;
            const proposed = projectUserComponents(snapshot.capabilities, loadUserComponents(snapshot.capabilities, config, deviceId));
            setActuatorBindings(Object.fromEntries(Object.entries({ ...parseRemoteActuators(config?.remote_actuators), ...RemoteActuatorConfigurationStore.getAll(deviceId) }).filter(([id]) => proposed.remote_actuators?.some(actuator => actuator.component_id === id))));
            setActuatorIds(proposed.function_capabilities?.actuator_ids ?? []);
            const functions = FunctionDraftStore.get(deviceId) ?? parseFunctions(config?.functions);
            const declarations = ResourceDraftStore.get(deviceId) ?? resourceDeclarations(config?.user_resources);
            setDefinitions(functions); setEndpoints(declarations); baseline.current = JSON.stringify({ definitions: functions, endpoints: declarations });
            const rawLimits = snapshot.capabilities.user_resource_capabilities;
            setEndpointLimits(isRecord(rawLimits) && typeof rawLimits.max_instances === 'number' && Number.isSafeInteger(rawLimits.max_instances) && Array.isArray(rawLimits.supported_protocols) && rawLimits.supported_protocols.every(protocol => typeof protocol === 'string') ? { max_instances: rawLimits.max_instances, supported_protocols: rawLimits.supported_protocols as string[] } : null);
            setEndpointSupported(snapshot.capabilities.operations?.get_resources === true);
            if (requestedFunction && Object.hasOwn(functions, requestedFunction)) {
                const definition = functions[requestedFunction];
                setFields(Object.entries(definition.returns).map(([name, type]) => ({ name, type })));
                setTab('functions');
                setEditor({ original: requestedFunction, id: requestedFunction, value: { ...definition } });
            }
            setBindings(Object.fromEntries(Object.entries({ ...parseSensorSources(config?.sensor_sources), ...SensorSourceConfigurationStore.getAll(deviceId) }).filter(([id]) => proposed.sensor_sources?.some(sensor => sensor.component_id === id))));
            setLimits(snapshot.capabilities.operations?.get_functions ? snapshot.capabilities.function_capabilities ?? null : null);
            setSensors(proposed.sensor_sources?.map(sensor => sensor.component_id) ?? []);
            setSensorOptions(proposed.sensor_sources?.map(sensor => ({ component_id: sensor.component_id, label: proposed.capabilities.find(capability => capability.id === sensor.capability_id)?.name ?? sensor.component_id })) ?? []);
            setError(''); setReady(true);
        }).catch(e => { if (active) setError(e instanceof Error ? e.message : String(e)); });
        return () => { active = false; };
    }, [deviceId, revision, requestedFunction]);
    const close = () => navigate('/controller-dashboard', { state: { controller } });
    const save = () => {
        if (!controller || !ready) return false;
        try {
            const parsed = parseFunctions(definitions);
            validateFunctionGraph(parsed, bindings);
            for (const [id, definition] of Object.entries(parsed)) {
                for (const endpoint of definition.resource_dependencies) if (endpoints[endpoint]?.direction !== 'in') throw new Error(`Function ${id} uses missing IN endpoint ${endpoint}.`);
                for (const sensor of definition.sensor_dependencies) if (!sensors.includes(sensor)) throw new Error(`Function ${id} uses missing sensor ${sensor}.`);
                for (const actuator of definition.actuator_dependencies) if (!actuatorIds.includes(actuator)) throw new Error(`Function ${id} uses missing actuator ${actuator}.`);
            }
            for (const [sensor, binding] of Object.entries(bindings)) if (binding.resource_id && !binding.resource_id.includes(':') && !endpoints[binding.resource_id]) throw new Error(`Sensor ${sensor} uses a removed endpoint.`);
            for (const [sensor, binding] of Object.entries(bindings)) if (binding.resource_id && !sensorBindingValid(binding, endpoints, parsed, limits?.local_resources ?? [])) throw new Error(`Sensor ${sensor} uses a removed or incompatible return field.`);
            for (const [actuator, binding] of Object.entries(actuatorBindings)) if (binding.resource_id && !actuatorBindingValid(binding, endpoints)) throw new Error(`Actuator ${actuator} uses a removed endpoint.`);
            for (const entry of Object.values(bindings)) if (entry.resource_id.startsWith('function:') && !['float', 'int', 'bool'].includes(parsed[entry.resource_id.slice(9)]?.returns[entry.return_field] ?? '')) throw new Error('A sensor still uses a removed function or return field. Update its source in Controls first.');
            FunctionDraftStore.set(controller.deviceId, parsed); markLocalConfigurationPending(controller.deviceId);
            ResourceDraftStore.set(controller.deviceId, endpoints);
            baseline.current = JSON.stringify({ definitions: parsed, endpoints }); setDefinitions(parsed); setError('');
            setNotice('Saved locally. Apply Configuration from the dashboard to send these resources to the controller.'); return true;
        } catch (e) { setError(e instanceof Error ? e.message : 'Could not save resources.'); return false; }
    };
    const remove = (kind: 'function' | 'endpoint', id: string) => {
        const users = resourceUsers(kind, id, definitions, bindings, actuatorBindings);
        if (users.length) { setError(`Cannot delete ${id}. Used by: ${users.join(', ')}. Remove or change those references first.`); return; }
        if (!window.confirm(`Delete ${kind} ${id}? Save and Apply to confirm removal.`)) return;
        if (kind === 'function') setDefinitions(previous => Object.fromEntries(Object.entries(previous).filter(([key]) => key !== id)));
        else setEndpoints(previous => Object.fromEntries(Object.entries(previous).filter(([key]) => key !== id)));
    };
    const addEndpoint = async () => {
        if (!controller || preparing) return;
        setPreparing(true); setError('');
        try {
            const session = await ControllerSessionStore.load(controller.deviceId);
            if (!session) throw new Error('Reconnect to the controller.');
            const catalogue = await getControllerResources(controller.address, controller.httpPort, session.sessionToken);
            setReserved(catalogue.filter(entry => entry.origin === 'product').map(entry => entry.id)); setEndpointEditor('');
        } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not prepare endpoint editor.'); }
        finally { setPreparing(false); }
    };
    const edit = (id: string | null) => {
        const definition = id ? definitions[id] : empty();
        setFields(Object.entries(definition.returns).map(([name, type]) => ({ name, type })));
        setEditor({ original: id, id: id ?? '', value: { ...definition } }); setEditorError('');
    };
    const acceptEditor = () => {
        if (!editor) return;
        try {
            if (!editor.original && Object.hasOwn(definitions, editor.id)) throw new Error('This function ID already exists.');
            if (new Set(fields.map(field => field.name)).size !== fields.length) throw new Error('Return field names must be unique.');
            const next = parseFunctions({ ...definitions, [editor.id]: { ...editor.value, returns: Object.fromEntries(fields.map(field => [field.name, field.type])) } });
            validateFunctionGraph(next, bindings); setDefinitions(next); setEditor(null); setNotice('');
        } catch (e) { setEditorError(e instanceof Error ? e.message : 'Invalid function.'); }
    };
    const refresh = async () => {
        if (!controller) return;
        setBusy(true); setError('');
        try {
            const session = await ControllerSessionStore.load(controller.deviceId);
            if (!session) throw new Error('Reconnect to the controller.');
            const response = await controllerRequest(controller.address, controller.httpPort, 'get_functions', { session_token: session.sessionToken });
            if (!Array.isArray(response.data.functions) || !response.data.functions.every(item => isRecord(item) && typeof item.id === 'string' && ['DORMANT', 'PENDING', 'OK', 'ERROR'].includes(String(item.state)) && typeof item.error === 'string' && typeof item.duration_us === 'number' && Number.isFinite(item.duration_us) && (item.values === undefined || isRecord(item.values)))) throw new Error('Invalid function status response.');
            setStatus(response.data.functions as RuntimeStatus[]); setStatusRebootRequired(response.data.reboot_required === true);
        } catch (e) { setError(e instanceof Error ? e.message : 'Could not refresh function status.'); }
        finally { setBusy(false); }
    };
    return <IonPage className="settings-page resources-page">
        <IonHeader><IonToolbar><IonButtons slot="start"><IonButton aria-label="Back to dashboard" onClick={() => dirty ? setLeave(true) : close()}><IonIcon icon={arrowBack}/></IonButton></IonButtons><IonTitle>Resources</IonTitle><IonButtons slot="end"><IonButton disabled={!ready || !dirty} onClick={save}>Save</IonButton></IonButtons></IonToolbar></IonHeader>
        <IonContent className="settings-content"><div className="settings-shell">
            <SettingsHero controller={controller?.name ?? 'PRAKIVA'} title="Resources" description="Manage endpoint connections and reusable calculations in one place." icon={gitNetworkOutline}/>
            <IonSegment className="settings-tabs resource-tabs" value={tab} onIonChange={event => setTab(String(event.detail.value))}>
                <IonSegmentButton value="endpoints"><IonLabel>Endpoints</IonLabel></IonSegmentButton>
                <IonSegmentButton value="functions"><IonLabel>Functions</IonLabel></IonSegmentButton>
                <IonSegmentButton value="procedures"><IonLabel>Procedures</IonLabel></IonSegmentButton>
            </IonSegment>
            {!controller && <SettingsNotice>Open Resources from the controller settings menu.</SettingsNotice>}
            {error && <SettingsNotice tone="error">{error}</SettingsNotice>}{notice && <SettingsNotice tone="success">{notice}</SettingsNotice>}
            {ready && <>
                <div className="settings-save-banner"><div><strong>{dirty ? 'Unsaved changes' : 'Local resource configuration'}</strong><span>Accept Changes updates this page. Save stores the draft; Apply Configuration sends it to the controller.</span></div></div>
                <div hidden={tab !== 'endpoints'} className="resource-tab-panel" role="region" aria-label="Endpoints">
                    <div className="settings-save-banner"><div><strong>{Object.keys(endpoints).length} of {endpointLimits?.max_instances ?? 0} endpoints</strong><span>Connections acquire named values or send commands. Endpoint changes take effect after Apply and a separate reboot.</span></div><IonButton disabled={!endpointSupported || !endpointLimits || preparing || Object.keys(endpoints).length >= endpointLimits.max_instances} onClick={() => void addEndpoint()}>{preparing ? 'Preparing...' : 'Add endpoint'}</IonButton></div>
                    {!Object.keys(endpoints).length && <SettingsNotice>No endpoints yet. Add an endpoint to connect an external service.</SettingsNotice>}
                    {Object.entries(endpoints).map(([id, endpoint]) => <SettingsSection key={id} title={id} description={`${String(endpoint.direction).toUpperCase()} / ${String(endpoint.protocol).toUpperCase()}`} icon={gitNetworkOutline} collapsible>
                        <SettingsRows rows={[
                            ['Endpoint URI', String(endpoint.endpoint_uri ?? '')],
                            ['Named returns', isRecord(endpoint.returns) ? Object.entries(endpoint.returns).map(([name, type]) => `${name}: ${String(type)}`).join(', ') : 'None'],
                            ['Command field', String(endpoint.command_field ?? 'None')],
                        ]}/>
                        <details className="resource-reference"><summary>Request reference</summary><pre className="function-source-preview">{JSON.stringify(endpoint.request ?? {}, null, 2)}</pre></details>
                        <div className="resource-card-actions"><IonButton fill="outline" onClick={() => setEndpointEditor(id)}>Edit</IonButton><IonButton color="danger" fill="solid" onClick={() => remove('endpoint', id)}>Delete</IonButton></div>
                    </SettingsSection>)}
                </div>
                <div hidden={tab !== 'functions'} className="resource-tab-panel" role="region" aria-label="Functions">
                {!limits && <SettingsNotice>Functions are not supported by this controller firmware.</SettingsNotice>}
                <div className="settings-save-banner"><div><strong>{dirty ? 'Unsaved changes' : `${Object.keys(definitions).length} of ${limits?.max_instances} functions`}</strong><span>Functions can exist without a consumer. Only functions needed by a bound sensor run automatically.</span></div><IonButton disabled={!limits || Object.keys(definitions).length >= limits.max_instances} onClick={() => edit(null)}><IonIcon icon={addOutline} slot="start"/>Add function</IonButton></div>
                {!Object.keys(definitions).length && <SettingsNotice>Create a function, declare its return fields, then select one as a sensor source in Controls.</SettingsNotice>}
                {Object.entries(definitions).map(([id, definition]) => <SettingsSection key={id} title={id} description={Object.entries(definition.returns).map(([name, type]) => `${name}: ${type}`).join(' · ')} icon={codeSlashOutline} collapsible meta={`${Object.keys(definition.returns).length} outputs`}>
                    <pre className="function-source-preview">{definition.source}</pre><SettingsRows rows={[
                        ['Function dependencies', definition.dependencies.join(', ') || 'None'], ['Sensor dependencies', definition.sensor_dependencies.join(', ') || 'None'], ['Actuator dependencies', definition.actuator_dependencies.join(', ') || 'None'], ['Endpoint dependencies', definition.resource_dependencies.join(', ') || 'None'],
                    ]}/><div className="resource-card-actions"><IonButton fill="outline" onClick={() => edit(id)}>Edit</IonButton><IonButton fill="solid" color="danger" onClick={() => remove('function', id)}>Delete</IonButton></div>
                </SettingsSection>)}
                <SettingsSection title="Snapshot reference" description="All inputs are read-only. Reading them never starts acquisition." icon={gitNetworkOutline} collapsible>
                    <p><code>sensors.&lt;component_id&gt;.value</code>, <code>.valid</code>, <code>.timestamp</code>, <code>.unit</code></p>
                    <p><code>actuators.&lt;component_id&gt;.value</code> (numeric), <code>.state</code> (nonzero/on), <code>.valid</code>; <code>resources.&lt;endpoint_id&gt;.&lt;return_field&gt;</code></p>
                    <p><code>functions.&lt;id&gt;.&lt;return_field&gt;</code>; <code>clock.unix</code>, <code>clock.hour</code>, <code>clock.minute</code>, <code>clock.second</code>, <code>clock.year</code>, <code>clock.month</code>, <code>clock.day</code>, <code>clock.weekday</code>, <code>clock.valid</code></p>
                    <p>Declare every sensor, actuator, endpoint and function read by the script. Missing or invalid values cause an error; zero and false remain valid.</p>
                    <p><code>clock.unix</code> is UTC seconds captured with this process image. Date/time fields use the controller scheduling offset; weekday is Monday 1 through Sunday 7. Check <code>clock.valid</code>. A sensor timestamp is its own acquisition time; zero means unknown.</p>
                    <p>Inputs stay frozen during evaluation. Statistics combine supplied values from this image; they do not read history or acquire samples. Use +, -, *, /, %, and ^ for arithmetic. <code>math.pi</code> is available with the extended built-in library. Built-in calls reject missing, nonnumeric or non-finite inputs.</p>
                    <p>Sensor IDs: {sensors.join(', ') || 'None'}</p><p>Actuator IDs: {actuatorIds.join(', ') || 'None'}</p><p>Endpoint IDs: {resources.join(', ') || 'None'}</p>
                </SettingsSection>
                <SettingsSection title="Built-in reference" description="Published by the installed controller firmware" icon={codeSlashOutline} collapsible>
                    {limits?.builtins?.map(method => <div className="builtin-reference" key={`${method.collection}.${method.name}`}><code>{method.collection}.{method.signature}</code><p>{method.description}</p></div>)}
                    {!limits?.builtins && <p>This firmware exposes the original math.abs, min, max, floor, ceil and sqrt helpers. Update firmware to discover extended helpers.</p>}
                    <p>Collections are read-only. platform.random uses an explicit seed, has no shared state, and is not cryptographic. Use clock.unix as the seed to vary by image time. Check clock.valid first.</p>
                </SettingsSection>
                <SettingsSection title="Controller status" description="Refresh shows the active controller configuration, independently of your local draft." icon={refreshOutline} collapsible>
                    <IonButton disabled={busy} onClick={() => void refresh()}>{busy ? 'Refreshing…' : 'Refresh status'}</IonButton>
                    {statusRebootRequired && <SettingsNotice tone="warning">Saved topology changes need a separate reboot. The status below belongs to the configuration currently running.</SettingsNotice>}
                    {status && <SettingsNotice>Last fetched snapshot; refresh again for current status.</SettingsNotice>}
                    {status?.map(item => <div key={item.id}><h3>{item.id} · {item.state}</h3><p>{item.error || (item.state === 'DORMANT' ? 'No active consumer.' : `${(item.duration_us / 1000).toFixed(2)} ms`)}</p>{item.values && <SettingsRows rows={Object.entries(item.values).map(([name, value]) => [name, String(value)] as const)}/>}</div>)}
                </SettingsSection>
                </div>
                <div hidden={tab !== 'procedures'} className="resource-tab-panel" role="region" aria-label="Procedures"><SettingsSection title="Procedures" description="Planned for a future release" icon={codeSlashOutline}><p>Procedures will have their own editor here when supported. No procedure is created or executed in this release.</p></SettingsSection></div>
            </>}
        </div></IonContent>
        {endpointEditor !== null && endpointLimits && <ResourceEditor key={endpointEditor} id={endpointEditor} declaration={endpoints[endpointEditor] ?? {}} editing={endpointEditor !== ''} sensors={sensorOptions} protocols={endpointLimits.supported_protocols} reserved={[...reserved, ...sensors, ...actuatorIds, ...Object.keys(endpoints)]} onClose={() => setEndpointEditor(null)} onSave={(id, declaration) => { setEndpoints(previous => ({ ...previous, [id]: declaration })); setEndpointEditor(null); }}/>}
        <IonModal className="resource-editor-modal settings-page" isOpen={editor !== null} onDidDismiss={() => setEditor(null)}>
            <IonHeader><IonToolbar><IonTitle>{editor?.original ? 'Edit function' : 'New function'}</IonTitle><IonButtons slot="end"><IonButton onClick={() => setEditor(null)}>Cancel</IonButton></IonButtons></IonToolbar></IonHeader>
            <IonContent className="ion-padding resource-editor function-editor">
                {editorError && <SettingsNotice tone="error">{editorError}</SettingsNotice>}
                {editor && <>
                    <IonInput label="Function ID" labelPlacement="stacked" value={editor.id} readonly={editor.original !== null} maxlength={64} onIonInput={e => setEditor({ ...editor, id: String(e.detail.value ?? '') })}/>
                    <p>Declare outputs and dependencies first, then write the script. Maximum source: {limits?.max_source_bytes} UTF-8 bytes.</p><h3>Return declarations</h3>
                    {fields.map((field, index) => <div className="function-return-row" key={index}>
                        <IonInput aria-label={`Return field ${index + 1}`} label="Variable name" labelPlacement="stacked" placeholder="Field name" value={field.name} onIonInput={e => setFields(previous => previous.map((entry, i) => i === index ? { ...entry, name: String(e.detail.value ?? '') } : entry))}/>
                        <IonSelect aria-label={`Return type ${index + 1}`} label="Type" labelPlacement="stacked" value={field.type} onIonChange={e => setFields(previous => previous.map((entry, i) => i === index ? { ...entry, type: e.detail.value as FunctionReturnType } : entry))}>{['float', 'int', 'bool', 'string'].map(type => <IonSelectOption key={type} value={type}>{type}</IonSelectOption>)}</IonSelect>
                        <IonButton fill="clear" color="danger" aria-label={`Remove return ${index + 1}`} onClick={() => setFields(previous => previous.filter((_, i) => i !== index))}>Remove</IonButton>
                    </div>)}
                    <IonButton fill="outline" disabled={!limits || fields.length >= limits.max_return_fields} onClick={() => setFields(previous => [...previous, { name: '', type: 'float' }])}>Add return field</IonButton>
                    <h3>Input declarations</h3><p>These declarations build the execution order and detect cycles. Select other functions used by this script. Declare every sensor, actuator and IN endpoint it reads. These declarations also prevent deleting objects that are still used.</p>
                    <IonItem><IonLabel position="stacked">Function dependencies</IonLabel><IonSelect multiple value={editor.value.dependencies} onIonChange={e => setEditor({ ...editor, value: { ...editor.value, dependencies: e.detail.value as string[] } })}>{Object.keys(definitions).filter(id => id !== editor.id).map(id => <IonSelectOption key={id} value={id}>{id}</IonSelectOption>)}</IonSelect></IonItem>
                    <IonItem><IonLabel position="stacked">Sensor dependencies</IonLabel><IonSelect multiple value={editor.value.sensor_dependencies} onIonChange={e => setEditor({ ...editor, value: { ...editor.value, sensor_dependencies: e.detail.value as string[] } })}>{sensors.map(id => <IonSelectOption key={id} value={id}>{id}</IonSelectOption>)}</IonSelect></IonItem>
                    <IonItem><IonSelect multiple label="Actuator dependencies" labelPlacement="stacked" value={editor.value.actuator_dependencies} onIonChange={e => setEditor({ ...editor, value: { ...editor.value, actuator_dependencies: e.detail.value as string[] } })}>{actuatorIds.map(id => <IonSelectOption key={id} value={id}>{id}</IonSelectOption>)}</IonSelect></IonItem>
                    <IonItem><IonSelect multiple label="Endpoint dependencies" labelPlacement="stacked" value={editor.value.resource_dependencies} onIonChange={e => setEditor({ ...editor, value: { ...editor.value, resource_dependencies: e.detail.value as string[] } })}>{Object.entries(endpoints).filter(([, value]) => value.direction === 'in').map(([id]) => <IonSelectOption key={id} value={id}>{id}</IonSelectOption>)}</IonSelect></IonItem>
                    <h3>Script</h3>
                    <IonTextarea className="function-code-input" label="Lua function body" labelPlacement="stacked" rows={12} spellCheck={false} value={editor.value.source} onIonInput={e => setEditor({ ...editor, value: { ...editor.value, source: String(e.detail.value ?? '') } })}/>
                </>}
                <p className="function-save-explanation">Accept Changes updates this page only. Save stores your changes locally; Apply Configuration on the dashboard sends them to the controller.</p>
            </IonContent><IonFooter><IonToolbar><IonButtons slot="end"><IonButton onClick={acceptEditor}>Accept Changes</IonButton></IonButtons></IonToolbar></IonFooter>
        </IonModal>
        <IonAlert isOpen={leave} onDidDismiss={() => setLeave(false)} header="Unsaved resources" message="Save your resource changes before leaving?" buttons={[{ text: 'Save and leave', handler: () => { if (save()) close(); } }, { text: 'Discard and leave', role: 'destructive', handler: close }, { text: 'Stay', role: 'cancel' }]}/>
    </IonPage>;
};
export default ResourcesPage;
