import { MqttConnectionDraftStore, parseMqttConnections, validateMqttReferences, type MqttConnections } from '../services/mqtt-connections';
import LuaEditor from '../components/scripting/LuaEditor';
import type { ScriptPermission } from '../services/lua-assistance';
import { usePageBack } from '../hooks/usePageBack';
import { useConfirmation } from '../hooks/useConfirmation';
import { useEditorDismiss } from '../hooks/useEditorDismiss';
import EventResources from '../components/EventResources';
import { EventDraftStore, parseEvents, validateEvents, type EventDefinitions } from '../services/event-configuration';
import ProcedureResources from '../components/ProcedureResources';
import { ProcedureDraftStore, parseProcedures, builtinProcedures, validateProcedureReferences, type ProcedureDefinitions } from '../services/procedure-configuration';
import { productSensors, productActuators } from '../services/product-definition';
import { validateResourceValuePolicies } from '../services/channel-contract';
import { parseFunctionRuntimeStatus, type FunctionRuntimeStatus } from '../services/function-runtime-status';
import { ControlConfigurationStore } from '../services/control-configuration-store';
import { validateEndpoint, validateEndpointResponseReferences } from '../services/endpoint-contract';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { IonAlert, IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonIcon, IonInput, IonItem, IonLabel, IonModal, IonPage, IonSelect, IonSelectOption, IonSegment, IonSegmentButton, IonTitle, IonToolbar, useIonViewDidEnter } from '@ionic/react';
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
import '../theme/styles/pages/ResourcesPage.css';

type RuntimeStatus = FunctionRuntimeStatus;
const empty = (): FunctionDefinition => ({ source: 'return { value = 0 }', returns: { value: 'float' }, dependencies: [], sensor_dependencies: [], resource_dependencies: [], actuator_dependencies: [] });
const ResourcesPage: React.FC = () => {
    const navigate = useNavigate(), location = useLocation();
    const route = location.state as { controller?: SavedController; functionId?: string } | null;
    const controller = route?.controller;
    const requestedFunction = route?.functionId;
    const [mqttConnections,setMqttConnections]=useState<MqttConnections>({});
    const [events,setEvents]=useState<EventDefinitions>({});
    const [procedures, setProcedures] = useState<ProcedureDefinitions>({});
    const [builtins, setBuiltins] = useState<ProcedureDefinitions>({});
    const [procedureProduct,setProcedureProduct]=useState<import('../services/controller-api').ControllerCapabilitiesDocument|null>(null);
    const [procedureCapabilities, setProcedureCapabilities] = useState<import('../config/controller-capabilities').ControllerCapability[]>([]);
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
    const confirmEditorDismiss = useEditorDismiss({editor,fields}, editor !== null);
    const cancelEditor = async () => { if (await confirmEditorDismiss()) setEditor(null); };
    const [editorError, setEditorError] = useState('');
    const [leave, setLeave] = useState(false), [busy, setBusy] = useState(false);
    const [statusRebootRequired, setStatusRebootRequired] = useState(false);
    const [status, setStatus] = useState<RuntimeStatus[] | null>(null);
    const baseline = useRef('');
    const dirty = ready && JSON.stringify({ definitions, endpoints, procedures, events }) !== baseline.current;
    const deviceId = controller?.deviceId;
    useIonViewDidEnter(() => setRevision(v => v + 1));
    useEffect(() => {
        if (!deviceId) return;
        let active = true;
        void ControllerSynchronizationStore.load(deviceId).then(snapshot => {
            if (!active) return;
            if (!snapshot) throw new Error('Reconnect to the controller to load its resources.');
            const config = snapshot.configuration.configuration;
            setMqttConnections(MqttConnectionDraftStore.get(deviceId)??parseMqttConnections(config?.mqtt_connections));
            const proposed = projectUserComponents(snapshot.capabilities, loadUserComponents(snapshot.capabilities, config, deviceId));
            setActuatorBindings(Object.fromEntries(Object.entries({ ...parseRemoteActuators(config?.remote_actuators), ...RemoteActuatorConfigurationStore.getAll(deviceId) }).filter(([id]) => productActuators(proposed)?.some(actuator => actuator.component_id === id))));
            setActuatorIds(proposed.function_capabilities?.actuator_ids ?? []);
            const functions = FunctionDraftStore.get(deviceId) ?? parseFunctions(config?.functions);
            const declarations = ResourceDraftStore.get(deviceId) ?? resourceDeclarations(config?.user_resources);
            const procedureDefinitions = ProcedureDraftStore.get(deviceId) ?? parseProcedures(config?.procedures);
            setBuiltins(builtinProcedures(snapshot.capabilities));
            setProcedures(procedureDefinitions);setProcedureCapabilities(proposed.capabilities);setProcedureProduct(proposed);
            const eventDefinitions=EventDraftStore.get(deviceId)??parseEvents(config?.events);setEvents(eventDefinitions);
            setDefinitions(functions); setEndpoints(declarations); baseline.current = JSON.stringify({ definitions: functions, endpoints: declarations, procedures: procedureDefinitions, events:eventDefinitions });
            const rawLimits = snapshot.capabilities.user_resource_capabilities;
            setEndpointLimits(isRecord(rawLimits) && typeof rawLimits.max_instances === 'number' && Number.isSafeInteger(rawLimits.max_instances) && Array.isArray(rawLimits.supported_protocols) && rawLimits.supported_protocols.every(protocol => typeof protocol === 'string') ? { max_instances: rawLimits.max_instances, supported_protocols: rawLimits.supported_protocols as string[] } : null);
            setEndpointSupported(snapshot.capabilities.operations?.get_resources === true);
            if (requestedFunction && Object.hasOwn(functions, requestedFunction)) {
                const definition = functions[requestedFunction];
                setFields(Object.entries(definition.returns).map(([name, type]) => ({ name, type })));
                setTab('functions');
                setEditor({ original: requestedFunction, id: requestedFunction, value: { ...definition } });
            }
            setBindings(Object.fromEntries(Object.entries({ ...parseSensorSources(config?.sensor_sources), ...SensorSourceConfigurationStore.getAll(deviceId) }).filter(([id]) => productSensors(proposed)?.some(sensor => sensor.component_id === id))));
            setLimits(snapshot.capabilities.operations?.get_functions ? snapshot.capabilities.function_capabilities ?? null : null);
            setSensors(productSensors(proposed)?.map(sensor => sensor.component_id) ?? []);
            setSensorOptions(productSensors(proposed)?.map(sensor => ({ component_id: sensor.component_id, label: proposed.capabilities.find(capability => capability.id === sensor.capability_id)?.name ?? sensor.component_id })) ?? []);
            setError(''); setReady(true);
        }).catch(e => { if (active) setError(e instanceof Error ? e.message : String(e)); });
        return () => { active = false; };
    }, [deviceId, revision, requestedFunction]);
    const close = () => navigate('/controller-dashboard', { state: { controller } });
    usePageBack('/resources', () => dirty ? setLeave(true) : close(), dirty);
    const save = () => {
        if (!controller || !ready) return false;
        try {
            const parsed = parseFunctions(definitions);
            for (const endpoint of Object.values(endpoints)) validateEndpoint(endpoint);
            validateEndpointResponseReferences(endpoints,definitions);
            validateMqttReferences({mqtt_connections:MqttConnectionDraftStore.get(controller.deviceId)??mqttConnections,user_resources:endpoints});
            if (Object.values(endpoints).filter(e => e.direction === 'in'&&e.protocol!=='mqtt-json').some((entry, index, entries) => entries.findIndex(other => other.path === entry.path) !== index)) throw new Error('Incoming endpoint paths must be unique.');
            validateFunctionGraph(parsed, bindings);
            for (const [id, definition] of Object.entries(parsed)) {
                for (const endpoint of definition.resource_dependencies) if (!Object.hasOwn(endpoints, endpoint)) throw new Error(`Function ${id} uses a missing endpoint: ${endpoint}.`);
                for (const sensor of definition.sensor_dependencies) if (!sensors.includes(sensor)) throw new Error(`Function ${id} uses missing sensor ${sensor}.`);
                for (const actuator of definition.actuator_dependencies) if (!actuatorIds.includes(actuator)) throw new Error(`Function ${id} uses missing actuator ${actuator}.`);
            }
            for (const [sensor, binding] of Object.entries(bindings)) if (binding.resource_id && !binding.resource_id.includes(':') && !endpoints[binding.resource_id]) throw new Error(`Sensor ${sensor} uses a removed endpoint.`);
            for (const [sensor, binding] of Object.entries(bindings)) if (binding.resource_id && !sensorBindingValid(binding, endpoints, parsed, limits?.local_resources ?? [])) throw new Error(`Sensor ${sensor} uses a removed or incompatible return field.`);
            for (const [actuator, binding] of Object.entries(actuatorBindings)) if (binding.resource_id && !actuatorBindingValid(binding, endpoints)) throw new Error(`Actuator ${actuator} uses a removed endpoint.`);
            for (const entry of Object.values(bindings)) if (entry.resource_id.startsWith('function:') && !['float', 'int', 'bool'].includes(parsed[entry.resource_id.slice(9)]?.returns[entry.return_field] ?? '')) throw new Error('A sensor still uses a removed function or return field. Update its source in Controls first.');
            const commandError=validateResourceValuePolicies(ControlConfigurationStore.load(),endpoints,parsed);
            if(commandError)throw new Error(commandError);
            if(procedureProduct)validateEvents(events,procedureProduct,parsed,endpoints,ControlConfigurationStore.load());
            if(procedureProduct)validateProcedureReferences(procedures,procedureProduct,parsed,endpoints,actuatorBindings);
            FunctionDraftStore.set(controller.deviceId, parsed); markLocalConfigurationPending(controller.deviceId);
            ResourceDraftStore.set(controller.deviceId, endpoints);
            ProcedureDraftStore.set(controller.deviceId, procedures);
            EventDraftStore.set(controller.deviceId, events);
            baseline.current = JSON.stringify({ definitions: parsed, endpoints, procedures, events }); setDefinitions(parsed); setError('');
            setNotice('Saved locally. Apply Configuration from the dashboard to send these resources to the controller.'); return true;
        } catch (e) { setError(e instanceof Error ? e.message : 'Could not save resources.'); return false; }
    };
    const confirm = useConfirmation();
    const remove = async (kind: 'function' | 'endpoint', id: string) => {
        const users = Object.entries(events).filter(([,d])=>d.kind==='in_received'?kind==='endpoint'&&d.endpoint_id===id:(d.kind==='threshold'||d.kind==='function')&&d.source.kind===(kind==='endpoint'?'endpoint':'function')&&d.source.id===id).map(([name])=>`event ${name}`);
        users.push(...resourceUsers(kind, id, definitions, bindings, actuatorBindings, ControlConfigurationStore.load(),endpoints));
        for (const [name, definition] of Object.entries({...builtins,...procedures})) if ((kind === 'function' ? definition.dependencies : [...definition.resource_dependencies,...definition.endpoint_actions]).includes(id)) users.push(`procedure ${name}`);
        if (users.length) { setError(`Cannot delete ${id}. Used by: ${users.join(', ')}. Remove or change those references first.`); return; }
        if (!await confirm('Delete resource?',`Delete ${kind} ${id} from this page? Save Locally and Apply Configuration to confirm removal.`)) return;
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
            setStatus(parseFunctionRuntimeStatus(response.data.functions)); setStatusRebootRequired(response.data.reboot_required === true);
        } catch (e) { setError(e instanceof Error ? e.message : 'Could not refresh function status.'); }
        finally { setBusy(false); }
    };
    return <IonPage className="settings-page resources-page">
        <IonHeader><IonToolbar><IonButtons slot="start"><IonButton aria-label="Back to dashboard" onClick={() => dirty ? setLeave(true) : close()}><IonIcon icon={arrowBack}/></IonButton></IonButtons><IonTitle>Resources</IonTitle><IonButtons slot="end"><IonButton disabled={!ready || !dirty} onClick={save}>Save Locally</IonButton></IonButtons></IonToolbar></IonHeader>
        <IonContent className="settings-content"><div className="settings-shell">
            <SettingsHero controller={controller?.name ?? 'PRAKIVA'} title="Resources" description="Manage connections, calculations, shared events and procedures in one place." icon={gitNetworkOutline}/>
            <IonSegment className="settings-tabs resource-tabs" value={tab} onIonChange={event => setTab(String(event.detail.value))}>
                <IonSegmentButton value="endpoints"><IonLabel>Endpoints</IonLabel></IonSegmentButton>
                <IonSegmentButton value="functions"><IonLabel>Functions</IonLabel></IonSegmentButton>
                <IonSegmentButton value="events"><IonLabel>Events</IonLabel></IonSegmentButton>
                <IonSegmentButton value="procedures"><IonLabel>Procedures</IonLabel></IonSegmentButton>
            </IonSegment>
            {!controller && <SettingsNotice>Open Resources from the controller settings menu.</SettingsNotice>}
            {error && <SettingsNotice tone="error">{error}</SettingsNotice>}{notice && <SettingsNotice tone="success">{notice}</SettingsNotice>}
            {ready && <>
                <div hidden={tab!=='events'} className="resource-tab-panel" role="region" aria-label="Events"><EventResources functions={definitions} definitions={events} onChange={setEvents} document={ControlConfigurationStore.load()} incoming={Object.keys(endpoints).filter(id=>endpoints[id].direction==='in')} sources={[...sensorOptions.map(s=>({label:`Sensor: ${s.label}`,source:{kind:'sensor' as const,id:s.component_id,field:'value'}})),...Object.entries(definitions).flatMap(([id,d])=>Object.entries(d.returns).filter(([,type])=>['float','int'].includes(type)).map(([field])=>({label:`Function: ${id}.${field}`,source:{kind:'function' as const,id,field}}))),...Object.entries(endpoints).flatMap(([id,d])=>Object.entries((d.returns??{}) as Record<string,string>).filter(([,type])=>['float','int'].includes(type)).map(([field])=>({label:`Endpoint: ${id}.${field}`,source:{kind:'endpoint' as const,id,field}})))]}/></div>
                <div className="settings-save-banner"><div><strong>{dirty ? 'Unsaved changes' : 'Local resource configuration'}</strong><span>Accept Changes updates this page. Save Locally stores the draft; Apply Configuration sends it to the controller.</span></div></div>
                <div hidden={tab !== 'endpoints'} className="resource-tab-panel" role="region" aria-label="Endpoints">
                    <div className="settings-save-banner"><div><strong>{Object.keys(endpoints).length} of {endpointLimits?.max_instances ?? 0} endpoints</strong><span>IN accepts external calls; OUT initiates calls. Business returns depend on protocol; MQTT OUT publishes only. Endpoint changes take effect after Apply and a separate reboot.</span></div><IonButton disabled={!endpointSupported || !endpointLimits || preparing || Object.keys(endpoints).length >= endpointLimits.max_instances} onClick={() => void addEndpoint()}>{preparing ? 'Preparing...' : 'Add endpoint'}</IonButton></div>
                    {!Object.keys(endpoints).length && <SettingsNotice>No endpoints yet. Add an endpoint to connect an external service.</SettingsNotice>}
                    {Object.entries(endpoints).map(([id, endpoint]) => <SettingsSection key={id} title={id} description={`${String(endpoint.direction).toUpperCase()} / ${String(endpoint.protocol).toUpperCase()}`} icon={gitNetworkOutline} collapsible>
                        <SettingsRows rows={[
                            [endpoint.protocol==='mqtt-json'?'MQTT broker / topic':endpoint.direction === 'in' ? 'Local path' : 'External URL', endpoint.protocol==='mqtt-json'?`${String(isRecord(endpoint.mqtt)?endpoint.mqtt.connection_id:'')} / ${String(isRecord(endpoint.mqtt)?endpoint.mqtt.topic:'')}`:String(endpoint.direction === 'in' ? endpoint.path ?? '' : endpoint.endpoint_uri ?? '')],
                            ['Cached business fields', isRecord(endpoint.returns) ? Object.entries(endpoint.returns).map(([name, type]) => `${name}: ${String(type)}`).join(', ') : 'None'],
                            ['Command field', String(endpoint.command_field ?? 'None')],
                            ['Invocation arguments', isRecord(endpoint.arguments) ? Object.entries(endpoint.arguments).map(([name, type]) => `${name}: ${String(type)}`).join(', ') || 'None' : 'None'],
                            ['Authentication', endpoint.protocol==='mqtt-json'?'Broker credentials / topic ACLs':endpoint.direction === 'in' ? 'X-Endpoint-Key header (key in editor)' : 'Configured by external service'],
                            ['Automatic acquisition', Number(endpoint.poll_interval_seconds) > 0 ? `${String(endpoint.poll_interval_seconds)} s; subject to flood control` : 'Disabled'],
                        ]}/>
                        <details className="resource-reference"><summary>Request reference</summary><pre className="function-source-preview">{JSON.stringify(endpoint.request ?? {}, null, 2)}</pre></details>
                        <div className="resource-card-actions"><IonButton fill="outline" onClick={() => setEndpointEditor(id)}>Edit</IonButton><IonButton color="danger" fill="solid" onClick={() => remove('endpoint', id)}>Delete</IonButton></div>
                    </SettingsSection>)}
                </div>
                <div hidden={tab !== 'functions'} className="resource-tab-panel" role="region" aria-label="Functions">
                {!limits && <SettingsNotice>Functions are not supported by this controller firmware.</SettingsNotice>}
                <div className="settings-save-banner"><div><strong>{dirty ? 'Unsaved changes' : `${Object.keys(definitions).length} of ${limits?.max_instances} functions`}</strong><span>Functions can exist without a consumer. Only functions needed by a bound sensor run automatically.</span></div><IonButton disabled={!limits || Object.keys(definitions).length >= limits.max_instances} onClick={() => edit(null)}><IonIcon icon={addOutline} slot="start"/>Add function</IonButton></div>
                {!Object.keys(definitions).length && <SettingsNotice>Create a function, declare its return fields, then select one as a sensor source or float channel command in Controls.</SettingsNotice>}
                {Object.entries(definitions).map(([id, definition]) => <SettingsSection key={id} title={id} description={Object.entries(definition.returns).map(([name, type]) => `${name}: ${type}`).join(' · ')} icon={codeSlashOutline} collapsible meta={`${Object.keys(definition.returns).length} outputs`}>
                    <pre className="function-source-preview">{definition.source}</pre><SettingsRows rows={[
                        ['Function dependencies', definition.dependencies.join(', ') || 'None'], ['Sensor dependencies', definition.sensor_dependencies.join(', ') || 'None'], ['Actuator dependencies', definition.actuator_dependencies.join(', ') || 'None'], ['Endpoint dependencies', definition.resource_dependencies.join(', ') || 'None'],
                    ]}/><div className="resource-card-actions"><IonButton fill="outline" onClick={() => edit(id)}>Edit</IonButton><IonButton fill="solid" color="danger" onClick={() => remove('function', id)}>Delete</IonButton></div>
                </SettingsSection>)}
                <SettingsSection title="Snapshot reference" description="All inputs are read-only. Reading them never starts acquisition." icon={gitNetworkOutline} collapsible>
                    <p><code>sensors.&lt;component_id&gt;.value</code>, <code>.valid</code>, <code>.timestamp</code>, <code>.unit</code></p>
                    <p><code>actuators.&lt;component_id&gt;.value</code> (numeric), <code>.state</code> (nonzero/on), <code>.valid</code>; <code>resources.&lt;endpoint_id&gt;.&lt;return_field&gt;</code></p>
                    <p><code>status.endpoints.&lt;endpoint_id&gt;.received</code>, <code>.valid</code>, <code>.busy</code>, <code>.state</code> are frozen, read-only endpoint status. Declare the endpoint under Endpoint dependencies, including action-only endpoints. Status reads never initiate requests.</p>
                    <p><code>received</code> means at least one valid business-data sample since boot; <code>valid</code> means the cached business data is currently usable and fresh. Action-only endpoints always have both flags false. <code>busy</code> does not invalidate an existing fresh sample. Diagnostic <code>state</code> can indicate STALE, RETIRED or UNAVAILABLE; use <code>valid</code> for control decisions.</p>
                    <pre className="function-source-preview">{'if not status.endpoints.heater_1.valid then\n    return { command = 0.0 }\nend\nreturn { command = resources.heater_1.value and 1.0 or 0.0 }'}</pre>
                    <p><code>functions.&lt;id&gt;.&lt;return_field&gt;</code>; <code>clock.unix</code>, <code>clock.hour</code>, <code>clock.minute</code>, <code>clock.second</code>, <code>clock.year</code>, <code>clock.month</code>, <code>clock.day</code>, <code>clock.weekday</code>, <code>clock.valid</code></p>
                    <p>Actuator channel commands use declared float returns: 0 is zero output and 1 is full output. Finite values are clamped to 0-1; binary channels turn ON for any positive command. Convert boolean/integer fields explicitly in a function, for example <code>{'return { command = resources.heater.value and 1.0 or 0.0 }'}</code>. Declare the endpoint dependency and a float command return.</p><p>Declare every sensor, actuator, endpoint and function read by the script. Missing or invalid values cause an error; zero and false remain valid.</p>
                    <p><code>clock.unix</code> is UTC seconds captured with this process image. Date/time fields use the controller scheduling offset; weekday is Monday 1 through Sunday 7. Check <code>clock.valid</code>. A sensor timestamp is its own acquisition time; zero means unknown.</p>
                    <p>Inputs stay frozen during evaluation. Statistics combine supplied values from this image; they do not read history or acquire samples. Use +, -, *, /, %, and ^ for arithmetic. <code>math.pi</code> is available with the extended built-in library. Built-in calls reject missing, nonnumeric or non-finite inputs.</p>
                    <p>Sensor IDs: {sensors.join(', ') || 'None'}</p><p>Actuator IDs: {actuatorIds.join(', ') || 'None'}</p><p>Endpoint IDs: {resources.join(', ') || 'None'}</p>
                </SettingsSection>
                <SettingsSection title="Built-in reference" description="Published by the installed controller firmware" icon={codeSlashOutline} collapsible>
                    {limits?.builtins?.map(method => <div className="builtin-reference" key={`${method.collection}.${method.name}`}><code>{method.collection}.{method.signature}</code><p>{method.description}</p></div>)}
                    {!limits?.builtins && <p>This firmware exposes the original math.abs, min, max, floor, ceil and sqrt helpers. Update firmware to discover extended helpers.</p>}
                    <p>Collections are read-only. Use util for developer-supplied helpers; procedure actions use ctrl. Existing platform/procedure aliases remain supported for saved scripts. util.random uses an explicit seed, has no shared state, and is not cryptographic. Use clock.unix as the seed to vary by image time. Check clock.valid first.</p>
                </SettingsSection>
                <SettingsSection title="Controller status" description="Refresh shows the active controller configuration, independently of your local draft." icon={refreshOutline} collapsible>
                    <IonButton disabled={busy} onClick={() => void refresh()}>{busy ? 'Refreshing…' : 'Refresh status'}</IonButton>
                    {statusRebootRequired && <SettingsNotice tone="warning">Saved topology changes need a separate reboot. The status below belongs to the configuration currently running.</SettingsNotice>}
                    {status && <SettingsNotice>Last fetched snapshot; refresh again for current status.</SettingsNotice>}
                    {status?.map(item => <div key={item.id}><h3>{item.id} · {item.state}</h3><p>{item.error || (item.state === 'DORMANT' ? 'No active consumer.' : `${(item.duration_us / 1000).toFixed(2)} ms`)}</p>{item.values && <SettingsRows rows={Object.entries(item.values).map(([name, value]) => [name, String(value)] as const)}/>}{item.last_successful_image_id !== undefined && <p>Last successful snapshot: {item.last_successful_image_id || 'None since activation'}</p>}{item.last_valid_values && <><SettingsNotice tone="warning">Historical values from the last successful evaluation.</SettingsNotice><SettingsRows rows={Object.entries(item.last_valid_values).map(([name,value])=>[name,String(value)] as const)}/></>}</div>)}
                </SettingsSection>
                </div>
                <div hidden={tab !== 'procedures'} className="resource-tab-panel" role="region" aria-label="Procedures"><ProcedureResources builtins={builtins} usedBy={id=>procedureProduct?.components.filter(c=>c.procedure_id===id).map(c=>c.id).join(', ')??''} definitions={procedures} onChange={setProcedures} capabilities={procedureCapabilities} functions={Object.keys(definitions)} sensors={sensors} endpoints={resources} scriptFunctions={definitions} scriptEndpoints={endpoints} scriptLimits={limits} outEndpoints={resources.filter(id=>endpoints[id].direction==='out'&&!Object.values(actuatorBindings).some(b=>b.resource_id===id))} actuators={actuatorIds}/></div>
            </>}
        </div></IonContent>
        {endpointEditor !== null && endpointLimits && <ResourceEditor functions={definitions} controller={controller} key={endpointEditor} id={endpointEditor} declaration={endpoints[endpointEditor] ?? {}} editing={endpointEditor !== ''} sensors={sensorOptions} protocols={endpointLimits.supported_protocols} reserved={[...reserved, ...sensors, ...actuatorIds, ...Object.keys(endpoints)]} onClose={() => setEndpointEditor(null)} onSave={(id, declaration) => { setEndpoints(previous => ({ ...previous, [id]: declaration })); setEndpointEditor(null); }}/>}
        <IonModal className="resource-editor-modal settings-page" isOpen={editor !== null} canDismiss={confirmEditorDismiss} onDidDismiss={() => setEditor(null)}>
            <IonHeader><IonToolbar><IonTitle>{editor?.original ? 'Edit function' : 'New function'}</IonTitle><IonButtons slot="end"><IonButton onClick={() => void cancelEditor()}>Cancel</IonButton></IonButtons></IonToolbar></IonHeader>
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
                    <h3>Input declarations</h3><p>These declarations build the execution order and detect cycles. Select other functions used by this script. Declare every sensor, actuator and endpoint whose values or status it reads (IN or OUT). These declarations also prevent deleting objects that are still used.</p>
                    <IonItem><IonLabel position="stacked">Function dependencies</IonLabel><IonSelect multiple value={editor.value.dependencies} onIonChange={e => setEditor({ ...editor, value: { ...editor.value, dependencies: e.detail.value as string[] } })}>{Object.keys(definitions).filter(id => id !== editor.id).map(id => <IonSelectOption key={id} value={id}>{id}</IonSelectOption>)}</IonSelect></IonItem>
                    <IonItem><IonLabel position="stacked">Sensor dependencies</IonLabel><IonSelect multiple value={editor.value.sensor_dependencies} onIonChange={e => setEditor({ ...editor, value: { ...editor.value, sensor_dependencies: e.detail.value as string[] } })}>{sensors.map(id => <IonSelectOption key={id} value={id}>{id}</IonSelectOption>)}</IonSelect></IonItem>
                    <IonItem><IonSelect multiple label="Actuator dependencies" labelPlacement="stacked" value={editor.value.actuator_dependencies} onIonChange={e => setEditor({ ...editor, value: { ...editor.value, actuator_dependencies: e.detail.value as string[] } })}>{actuatorIds.map(id => <IonSelectOption key={id} value={id}>{id}</IonSelectOption>)}</IonSelect></IonItem>
                    <IonItem><IonSelect multiple label="Endpoint dependencies" labelPlacement="stacked" value={editor.value.resource_dependencies} onIonChange={e => setEditor({ ...editor, value: { ...editor.value, resource_dependencies: e.detail.value as string[] } })}>{Object.keys(endpoints).map(id => <IonSelectOption key={id} value={id}>{id}</IonSelectOption>)}</IonSelect></IonItem>
                    <h3>Script</h3>
                    <LuaEditor key={editor.original??'new-function'} value={editor.value.source} onChange={source=>setEditor({...editor,value:{...editor.value,source}})} declaration={{...editor.value,returns:Object.fromEntries(fields.filter(f=>f.name).map(f=>[f.name,f.type]))}} catalogue={{mode:'function',currentId:editor.id,functions:definitions,endpoints,sensors:sensorOptions.map(s=>({id:s.component_id,label:s.label})),actuators:actuatorIds,capabilities:procedureCapabilities,limits,returns:Object.fromEntries(fields.filter(f=>f.name).map(f=>[f.name,f.type]))}} maxBytes={limits?.max_source_bytes??4096} onPermission={(permission:ScriptPermission)=>{if(permission.kind==='channels'||permission.kind==='endpoint_actions')return;setEditor({...editor,value:{...editor.value,[permission.kind]:[...new Set([...editor.value[permission.kind],permission.id])]}});}}/>
                </>}
                <p className="function-save-explanation">Accept Changes updates this page only. Save stores your changes locally; Apply Configuration on the dashboard sends them to the controller.</p>
            </IonContent><IonFooter><IonToolbar><IonButtons slot="end"><IonButton onClick={acceptEditor}>Accept Changes</IonButton></IonButtons></IonToolbar></IonFooter>
        </IonModal>
        <IonAlert isOpen={leave} onDidDismiss={() => setLeave(false)} header="Unsaved resources" message="Save your resource changes before leaving?" buttons={[{ text: 'Save and leave', handler: () => { if (save()) close(); } }, { text: 'Discard and leave', role: 'destructive', handler: close }, { text: 'Stay', role: 'cancel' }]}/>
    </IonPage>;
};
export default ResourcesPage;
