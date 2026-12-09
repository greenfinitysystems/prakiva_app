import { ProcedureDraftStore, effectiveProcedures } from '../services/procedure-configuration';
import { EventDraftStore, parseEvents } from '../services/event-configuration';
import { productSensors, productActuators } from '../services/product-definition';
import { effectiveSensorSources } from '../services/channel-contract';
import { useEffect, useMemo, useRef, useState } from 'react';
import { IonAlert, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonPage, IonText, IonTitle, IonToolbar, useIonViewDidEnter } from '@ionic/react';
import { arrowBack, optionsOutline, settingsOutline, pulseOutline, gitNetworkOutline } from 'ionicons/icons';
import { SettingsHero, SettingsNotice, SettingsSummary, SettingsSection, SettingsRows } from '../components/settings/SettingsLayout';
import { useLocation, useNavigate } from 'react-router-dom';
import type { SavedController } from '../models/saved-controller';
import { channelPolicyKey, type ControlPolicy, type SensorWidgetType } from '../config/controller-capabilities';
import { ControlConfigurationStore, setControllerCapabilities } from '../services/control-configuration-store';
import { ControllerSynchronizationStore } from '../services/controller-synchronization-store';
import { SensorSourceConfigurationStore, parseSensorSources, type SensorSourceConfiguration } from '../services/sensor-source-configuration-store';
import { markLocalConfigurationPending } from '../services/configuration-apply';
import { RemoteActuatorConfigurationStore, parseRemoteActuators, type RemoteActuatorDraft } from '../services/remote-actuator-configuration-store';
import { ResourceDraftStore, type ResourceDeclarations } from '../services/resource-draft-store';
import { actuatorBindingValid, isSensorBinding, resourceDeclarations, sensorBindingValid } from '../services/resource-bindings';
import RemoteActuatorEditor from '../components/RemoteActuatorEditor';
import SensorSourceEditor from '../components/SensorSourceEditor';
import UserComponentEditor from '../components/UserComponentEditor';
import { componentUsers } from '../services/configuration-references';
import { UserComponentDraftStore, loadUserComponents, projectUserComponents, type UserComponents } from '../services/user-component-configuration';
import type { ControllerCapabilitiesDocument, RemoteActuatorDeclaration, SensorSourceDeclaration } from '../services/controller-api';
import ControlsConfigurationModal from '../components/controller-dashboard/ControlsConfigurationModal';
import { FunctionDraftStore, parseFunctions, type FunctionDefinitions } from '../services/function-configuration';

type PolicyMap = Record<string, ControlPolicy>;
type WidgetMap = Record<string, SensorWidgetType>;
interface Draft {
    definitions: UserComponents;
    policies: PolicyMap;
    labels: Record<string, string>;
    sensorWidgets: WidgetMap;
    sensorPrecision: Record<string,number>;
    remoteDrafts: Record<string, RemoteActuatorDraft>;
    sensorDrafts: SensorSourceConfiguration;
}
const ControlsConfigurationPage: React.FC = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const controller = (location.state as { controller?: SavedController } | null)?.controller;
    const [discovery, setDiscovery] = useState<ControllerCapabilitiesDocument | null>(null);
    const [definitions, setDefinitions] = useState<UserComponents>({ user_sensors: {}, user_actuators: {} });
    const [eventDefinitions,setEventDefinitions]=useState<import('../services/event-configuration').EventDefinitions>({});
    const [procedureIds,setProcedureIds]=useState<string[]>([]);
    const [componentEditor, setComponentEditor] = useState<{ kind: 'sensor' | 'actuator'; id: string } | null>(null);
    const proposed = useMemo(() => discovery ? projectUserComponents(discovery, definitions) : null, [discovery, definitions]);
    const capabilities = proposed?.capabilities ?? [];
    const sensorDeclarations = productSensors(proposed) ?? [];
    const remoteDeclarations = productActuators(proposed) ?? [];
    const [policies, setPolicies] = useState<PolicyMap>({});
    const [labels, setLabels] = useState<Record<string, string>>({});
    const [sensorWidgets, setSensorWidgets] = useState<WidgetMap>({});
    const [sensorPrecision, setSensorPrecision] = useState<Record<string,number>>({});
    const [error, setError] = useState('');
    const [previousParameters, setPreviousParameters] = useState<Record<string, Record<string, unknown>>>({});
    const [localResources, setLocalResources] = useState<import('../services/controller-api').LocalSourceResource[]>([]);
    const [functions, setFunctions] = useState<FunctionDefinitions>({});
    const [actuatorEditor, setActuatorEditor] = useState<RemoteActuatorDeclaration | null>(null);
    const [sensorEditor, setSensorEditor] = useState<SensorSourceDeclaration | null>(null);
    const [resources, setResources] = useState<ResourceDeclarations>({});
    const [remoteDrafts, setRemoteDrafts] = useState<Record<string, RemoteActuatorDraft>>({});
    const [sensorDrafts, setSensorDrafts] = useState<SensorSourceConfiguration>({});
    const [showLeaveAlert, setShowLeaveAlert] = useState(false);
    const [ready, setReady] = useState(false);
    const [entryRevision, setEntryRevision] = useState(0);
    useIonViewDidEnter(() => { setReady(false); setEntryRevision(previous => previous + 1); });
    const baseline = useRef('');
    const draftFingerprint = () => JSON.stringify({ definitions, policies, labels, sensorWidgets, sensorPrecision, remoteDrafts, sensorDrafts });
    const isDirty = ready && draftFingerprint() !== baseline.current;
    const controllerId = controller?.deviceId;

    useEffect(() => {
        if (!controllerId) return;
        let active = true;
        void ControllerSynchronizationStore.load(controllerId).then(snapshot => {
            if (!active) return;
            if (!snapshot) { setError('Controller capabilities are unavailable. Return to the dashboard and reconnect.'); return; }
            const config = snapshot.configuration.configuration;
            setEventDefinitions(EventDraftStore.get(controllerId)??parseEvents(config?.events));
            setProcedureIds(Object.keys(effectiveProcedures(snapshot.capabilities, ProcedureDraftStore.get(controllerId) ?? config?.procedures)));
            const userComponents = loadUserComponents(snapshot.capabilities, config, controllerId);
            const projected = projectUserComponents(snapshot.capabilities, userComponents);
            const catalogue = projected.capabilities;
            setDiscovery(snapshot.capabilities); setDefinitions(userComponents);
            setPreviousParameters(SensorSourceConfigurationStore.legacyParameterDrafts(controllerId));
            setLocalResources(snapshot.capabilities.function_capabilities?.local_resources ?? []);
            setFunctions(FunctionDraftStore.get(controllerId) ?? parseFunctions(config?.functions));
            setControllerCapabilities(catalogue);
            setResources(ResourceDraftStore.get(controllerId) ?? resourceDeclarations(config?.user_resources));
            const widgets: WidgetMap = {};
            const precision: Record<string,number> = {};
            for (const capability of catalogue.filter(item => item.kind === 'sensor')) {
                const configured = ControlConfigurationStore.getControl(capability.id).sensorWidgets ?? {};
                for (const channel of capability.channels) { widgets[`${capability.id}:${channel.id}`] = configured[channel.id] ?? 'none'; precision[`${capability.id}:${channel.id}`] = ControlConfigurationStore.getControl(capability.id).sensorPrecision?.[channel.id] ?? 1; }
            }
            const initial: Draft = {
                definitions: userComponents,
                policies: ControlConfigurationStore.getChannelPolicies(),
                labels: ControlConfigurationStore.getCapabilityLabels(),
                sensorWidgets: widgets,
                sensorPrecision: precision,
                remoteDrafts: Object.fromEntries(Object.entries({ ...parseRemoteActuators(config?.remote_actuators), ...RemoteActuatorConfigurationStore.getAll(controllerId) }).filter(([id]) => productActuators(projected)?.some(actuator => actuator.component_id === id))),
                sensorDrafts: Object.fromEntries(Object.entries(effectiveSensorSources(productSensors(projected) ?? [], parseSensorSources(config?.sensor_sources), SensorSourceConfigurationStore.getAll(controllerId))).filter(([id]) => productSensors(projected)?.some(sensor => sensor.component_id === id))),
            };
            setPolicies(initial.policies); setLabels(initial.labels); setSensorWidgets(initial.sensorWidgets); setSensorPrecision(initial.sensorPrecision);
            setRemoteDrafts(initial.remoteDrafts); setSensorDrafts(initial.sensorDrafts);
            setError(''); baseline.current = JSON.stringify(initial); setReady(true);
        }).catch(e => { if (active) setError(e instanceof Error ? e.message : 'Could not load controller configuration.'); });
        return () => { active = false; };
    }, [controllerId, entryRevision]);

    const close = () => navigate('/controller-dashboard', { state: { controller } });
    const discard = () => {
        if (baseline.current) {
            const original = JSON.parse(baseline.current) as Draft;
            setDefinitions(original.definitions); setPolicies(original.policies); setLabels(original.labels); setSensorWidgets(original.sensorWidgets); setSensorPrecision(original.sensorPrecision);
            setRemoteDrafts(original.remoteDrafts); setSensorDrafts(original.sensorDrafts);
        }
        setActuatorEditor(null); setSensorEditor(null);
        setShowLeaveAlert(false); setReady(false); close();
    };
    const requestClose = () => { if (isDirty) setShowLeaveAlert(true); else close(); };
    const save = (leaveAfter = true): boolean => {
        if (!controller || !ready) return false;
        try {
            // Validate the complete local transaction before changing any persistent store.
            const used = new Set<string>();
            for (const declaration of remoteDeclarations) {
                const binding = remoteDrafts[declaration.component_id];
                if (!binding?.resource_id) continue;
                if (!actuatorBindingValid(binding, resources) || used.has(binding.resource_id)) throw new Error(`Select a valid, exclusive OUT resource for ${declaration.capability_id}.`);
                used.add(binding.resource_id);
            }
            for (const declaration of sensorDeclarations.filter(d => d.resource_binding === 'in')) {
                const binding = sensorDrafts[declaration.component_id];
                if (isSensorBinding(binding) && binding.resource_id && !sensorBindingValid(binding, resources, functions, localResources)) throw new Error(`Select a valid resource or function field for ${declaration.capability_id}.`);
            }
            setControllerCapabilities(capabilities);
            const oldPolicies = ControlConfigurationStore.getChannelPolicies();
            for (const capability of capabilities) {
                for (const channel of capability.channels) {
                    if (capability.kind === 'actuator') {
                        const key = channelPolicyKey(capability.id, channel.id);
                        if ((oldPolicies[key] ?? '') !== (policies[key] ?? '')) ControlConfigurationStore.setChannelPolicy(capability.id, channel.id, policies[key]);
                    } else {
                        const key = `${capability.id}:${channel.id}`;
                        const existing = ControlConfigurationStore.getControl(capability.id).sensorWidgets?.[channel.id] ?? 'none';
                        if (existing !== (sensorWidgets[key] ?? 'none')) ControlConfigurationStore.setSensorWidget(capability.id, channel.id, sensorWidgets[key] ?? 'none');
                        if ((ControlConfigurationStore.getControl(capability.id).sensorPrecision?.[channel.id] ?? 1) !== (sensorPrecision[key] ?? 1)) ControlConfigurationStore.setSensorPrecision(capability.id, channel.id, sensorPrecision[key] ?? 1);
                    }
                }
                if ((ControlConfigurationStore.getCapabilityLabels()[capability.id] ?? '') !== (labels[capability.id] ?? '')) ControlConfigurationStore.setCapabilityLabel(capability.id, labels[capability.id] ?? '');
            }
            const original = JSON.parse(baseline.current) as Draft;
            for (const [id, entry] of Object.entries(sensorDrafts)) {
                if (JSON.stringify(original.sensorDrafts[id]) !== JSON.stringify(entry)) SensorSourceConfigurationStore.setEntry(controller.deviceId, id, entry);
            }
            for (const [id, entry] of Object.entries(remoteDrafts)) {
                if (JSON.stringify(original.remoteDrafts[id]) !== JSON.stringify(entry)) RemoteActuatorConfigurationStore.setEntry(controller.deviceId, id, entry);
            }
            for (const id of Object.keys(original.sensorDrafts)) if (!Object.hasOwn(sensorDrafts, id)) SensorSourceConfigurationStore.removeEntry(controller.deviceId, id);
            for (const id of Object.keys(original.remoteDrafts)) if (!Object.hasOwn(remoteDrafts, id)) RemoteActuatorConfigurationStore.removeEntry(controller.deviceId, id);
            UserComponentDraftStore.set(controller.deviceId, definitions);
            const changed = isDirty;
            ControlConfigurationStore.save(); baseline.current = draftFingerprint();
            if (changed) markLocalConfigurationPending(controller.deviceId);
            if(leaveAfter)close();return true;
        } catch (e) { setError(e instanceof Error ? e.message : 'Could not save controls.');return false; }
    };
    const removeComponent = (kind: 'sensor' | 'actuator', capabilityId: string) => {
        const collection = kind === 'sensor' ? 'user_sensors' : 'user_actuators';
        const found = Object.entries(definitions[collection]).find(([, definition]) => definition.capability_id === capabilityId);
        if (!found) return;
        const [id] = found;
        const document = ControlConfigurationStore.load();
        const users = componentUsers(id, capabilityId, functions, resources, document);
        for(const [name,event] of Object.entries(controllerId?EventDraftStore.get(controllerId)??eventDefinitions:eventDefinitions))if(event.kind==='threshold'&&event.source.kind==='sensor'&&event.source.id===id)users.push(`event ${name}`);
        if (users.length) { setError(`Cannot delete ${id}. Used by: ${users.join(', ')}. Remove those references and save first.`); return; }
        const consequence = kind === 'sensor' ? 'Its history column and calibration will be removed at reboot; other sensor history is preserved.' : 'Apply attempts the configured safe command at its old endpoint and stops normal commands. Delivery depends on endpoint availability.';
        if (!window.confirm(`Delete ${kind} ${id}? Save, Apply and reboot to remove it. ${consequence}`)) return;
        setDefinitions(previous => ({ ...previous, [collection]: Object.fromEntries(Object.entries(previous[collection]).filter(([key]) => key !== id)) }));
        setSensorDrafts(previous => Object.fromEntries(Object.entries(previous).filter(([key]) => key !== id)));
        setRemoteDrafts(previous => Object.fromEntries(Object.entries(previous).filter(([key]) => key !== id)));
    };
    const sensorInitial = sensorEditor ? sensorDrafts[sensorEditor.component_id] : undefined;
    return <IonPage className="settings-page">
        <IonHeader><IonToolbar>
            <IonButtons slot="start"><IonButton fill="clear" onClick={requestClose} aria-label="Back to dashboard"><IonIcon slot="icon-only" icon={arrowBack} /></IonButton></IonButtons>
            <IonTitle>Controls</IonTitle><IonButtons slot="end"><IonButton onClick={()=>save()} disabled={!controller || !ready}>Save</IonButton></IonButtons>
        </IonToolbar></IonHeader>
        {!controller ? <IonContent className="ion-padding"><IonText color="danger">Controller context is missing.</IonText><IonButton onClick={() => navigate('/home', { replace: true })}>Home</IonButton></IonContent> : <>
            <IonContent className="settings-content"><div className="settings-shell">
            <SettingsHero controller={controller.name} title="Controls" description="Configure how equipment operates and how sensors appear." icon={optionsOutline}/>
            {error && <SettingsNotice tone="error">{error}</SettingsNotice>}
            {!ready && !error && <SettingsNotice loading>Loading controller capabilities...</SettingsNotice>}
            {ready && <>
                <SettingsSummary compact items={[
                    { label: 'Actuators', value: capabilities.filter(capability => capability.kind === 'actuator').length, icon: settingsOutline },
                    { label: 'Sensors', value: capabilities.filter(capability => capability.kind === 'sensor').length, icon: pulseOutline },
                    { label: 'Resources', value: Object.keys(resources).length, icon: gitNetworkOutline },
                ]}/>
                <div className="settings-save-banner"><div><strong>{isDirty ? 'Unsaved changes' : 'Local configuration'}</strong><span>Save here, then Apply Configuration from the dashboard.</span></div><IonButton size="small" onClick={()=>save()} disabled={!isDirty}>Save changes</IonButton></div>
            </>}
            {ready && Object.keys(previousParameters).length > 0 && <SettingsSection title="Previous parameter drafts" description="Retained for review after the sensor source upgrade." icon={pulseOutline} collapsible>
                <SettingsNotice tone="warning">Saved controller settings have moved into Lua functions. Compare these previous local values with those functions before applying. Restore from Controller discards these older drafts.</SettingsNotice>
                {Object.entries(previousParameters).map(([id, values]) => <div key={id}><h3>{id}</h3><SettingsRows rows={Object.entries(values).map(([key, value]) => [key, String(value)] as const)}/></div>)}
            </SettingsSection>}
            {ready && <SettingsNotice>New, changed or deleted user components take effect after Save, Apply Configuration and a separate reboot. Built-in hardware components remain developer-managed.</SettingsNotice>}
            {ready && <ControlsConfigurationModal key={entryRevision}
                capabilities={capabilities} labels={labels} policies={policies} sensorWidgets={sensorWidgets}
                sensorPrecision={sensorPrecision} onChangeSensorPrecision={(key,precision)=>setSensorPrecision(previous=>({...previous,[key]:precision}))}
                sensorDeclarations={sensorDeclarations} sensorSources={sensorDrafts} actuatorBindings={remoteDrafts} resources={resources} pendingChanges={isDirty}
                onEditPolicy={(capability,channelId)=>{if(save(false))navigate(`/control-editor/${encodeURIComponent(capability.id)}`,{state:{controller,capability,capabilities,sensorDeclarations,resources,sensorSources:sensorDrafts,functions,focusChannel:channelId}});}}
                remoteActuators={remoteDeclarations}
                userComponentLimits={discovery?.user_component_capabilities}
                onAddComponent={kind => setComponentEditor({ kind, id: '' })}
                onEditComponent={(kind, capabilityId) => { const entry = Object.entries(definitions[kind === 'sensor' ? 'user_sensors' : 'user_actuators']).find(([, value]) => value.capability_id === capabilityId); if (entry) setComponentEditor({ kind, id: entry[0] }); }}
                onDeleteComponent={removeComponent}
                onConfigureActuator={setActuatorEditor}
                onConfigureSensor={id => {
                    const declaration = sensorDeclarations.find(d => d.capability_id === id);
                    if (!declaration || declaration.source_editable===false) return;
                    setSensorEditor(declaration);
                }}
                onSaveLabel={(id, value) => setLabels(previous => ({ ...previous, [id]: value }))}
                onChangePolicy={(capability, channelId, policy) => {
                    const key = channelPolicyKey(capability.id, channelId);
                    setPolicies(previous => { const next = { ...previous }; if (policy) next[key] = policy; else delete next[key]; return next; });
                }}
                onChangeSensorWidget={(capability, channelId, widget) => setSensorWidgets(previous => ({ ...previous, [`${capability.id}:${channelId}`]: widget }))}
            />}
            </div></IonContent>
            {actuatorEditor && <RemoteActuatorEditor isOpen initial={remoteDrafts[actuatorEditor.component_id] ?? { resource_id: '' }} resources={resources}
                otherBindings={Object.fromEntries(Object.entries(remoteDrafts).filter(([id]) => id !== actuatorEditor.component_id))}
                onDismiss={() => setActuatorEditor(null)} onSave={binding => {
                    setRemoteDrafts(previous => ({ ...previous, [actuatorEditor.component_id]: binding })); setActuatorEditor(null);
                }}/>}
            {sensorEditor && <SensorSourceEditor isOpen resources={resources} functions={functions} localResources={localResources}
                initial={isSensorBinding(sensorInitial) ? sensorInitial : { resource_id: '', return_field: '' }}
                onDismiss={() => setSensorEditor(null)} onSave={binding => {
                    setSensorDrafts(previous => ({ ...previous, [sensorEditor.component_id]: binding })); setSensorEditor(null);
                }}/>}
            <IonAlert isOpen={showLeaveAlert} onDidDismiss={() => setShowLeaveAlert(false)} header="Unsaved configuration" message="Save your changes before leaving Controls?"
                buttons={[{ text: 'Save and Leave', handler: ()=>save() }, { text: 'Discard and Leave', role: 'destructive', handler: discard }, { text: 'Stay', role: 'cancel' }]}/>
        </>}
        {componentEditor && <UserComponentEditor procedures={procedureIds} key={`${componentEditor.kind}:${componentEditor.id}`} kind={componentEditor.kind} id={componentEditor.id} value={definitions[componentEditor.kind === 'sensor' ? 'user_sensors' : 'user_actuators'][componentEditor.id]} reserved={[...capabilities.map(capability => capability.id), ...sensorDeclarations.map(sensor => sensor.component_id), ...(discovery?.function_capabilities?.actuator_ids ?? []), ...Object.keys(definitions.user_actuators), ...Object.keys(definitions.user_sensors), ...Object.keys(resources)]} onClose={() => setComponentEditor(null)} onAccept={(id, value) => { setDefinitions(previous => ({ ...previous, [componentEditor.kind === 'sensor' ? 'user_sensors' : 'user_actuators']: { ...previous[componentEditor.kind === 'sensor' ? 'user_sensors' : 'user_actuators'], [id]: value } }));
                if (componentEditor.kind === 'actuator') setPolicies(previous => { const next = { ...previous }; const key = channelPolicyKey(value.capability_id, 'output'); if ((next[key] === 'analog_curve' && value.value_type === 'binary') || (next[key] === 'binary_curve' && value.value_type === 'analog')) delete next[key]; return next; });
                setComponentEditor(null); }}/>}
    </IonPage>;
};
export default ControlsConfigurationPage;
