import { useEffect, useRef, useState } from 'react';
import { IonAlert, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonPage, IonText, IonTitle, IonToolbar, useIonViewDidEnter } from '@ionic/react';
import { arrowBack, optionsOutline, settingsOutline, pulseOutline, gitNetworkOutline } from 'ionicons/icons';
import { SettingsHero, SettingsNotice, SettingsSummary } from '../components/settings/SettingsLayout';
import { useLocation, useNavigate } from 'react-router-dom';
import type { SavedController } from '../models/saved-controller';
import { channelPolicyKey, type ControlPolicy, type ControllerCapability, type SensorWidgetType } from '../config/controller-capabilities';
import { ControlConfigurationStore, setControllerCapabilities } from '../services/control-configuration-store';
import { ControllerSynchronizationStore } from '../services/controller-synchronization-store';
import { VirtualSensorConfigurationStore, parseVirtualSensors, type VirtualSensorConfiguration } from '../services/virtual-sensor-configuration-store';
import { markLocalConfigurationPending } from '../services/configuration-apply';
import { RemoteActuatorConfigurationStore, parseRemoteActuators, type RemoteActuatorDraft } from '../services/remote-actuator-configuration-store';
import { ResourceDraftStore, type ResourceDeclarations } from '../services/resource-draft-store';
import { actuatorBindingValid, isSensorBinding, resourceDeclarations, sensorBindingValid } from '../services/resource-bindings';
import RemoteActuatorEditor from '../components/RemoteActuatorEditor';
import RemoteVirtualSensorEditor from '../components/RemoteVirtualSensorEditor';
import VirtualSensorParameterEditor from '../components/VirtualSensorParameterEditor';
import type { RemoteActuatorDeclaration, VirtualSensorDeclaration } from '../services/controller-api';
import ControlsConfigurationModal from '../components/controller-dashboard/ControlsConfigurationModal';

type PolicyMap = Record<string, ControlPolicy>;
type WidgetMap = Record<string, SensorWidgetType>;
interface Draft {
    policies: PolicyMap;
    labels: Record<string, string>;
    sensorWidgets: WidgetMap;
    remoteDrafts: Record<string, RemoteActuatorDraft>;
    sensorDrafts: VirtualSensorConfiguration;
}
const ControlsConfigurationPage: React.FC = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const controller = (location.state as { controller?: SavedController } | null)?.controller;
    const [capabilities, setCapabilities] = useState<ControllerCapability[]>([]);
    const [policies, setPolicies] = useState<PolicyMap>({});
    const [labels, setLabels] = useState<Record<string, string>>({});
    const [sensorWidgets, setSensorWidgets] = useState<WidgetMap>({});
    const [error, setError] = useState('');
    const [actuatorEditor, setActuatorEditor] = useState<RemoteActuatorDeclaration | null>(null);
    const [sensorEditor, setSensorEditor] = useState<VirtualSensorDeclaration | null>(null);
    const [localSensorEditor, setLocalSensorEditor] = useState<VirtualSensorDeclaration | null>(null);
    const [virtualDeclarations, setVirtualDeclarations] = useState<VirtualSensorDeclaration[]>([]);
    const [remoteDeclarations, setRemoteDeclarations] = useState<RemoteActuatorDeclaration[]>([]);
    const [resources, setResources] = useState<ResourceDeclarations>({});
    const [remoteDrafts, setRemoteDrafts] = useState<Record<string, RemoteActuatorDraft>>({});
    const [sensorDrafts, setSensorDrafts] = useState<VirtualSensorConfiguration>({});
    const [showLeaveAlert, setShowLeaveAlert] = useState(false);
    const [ready, setReady] = useState(false);
    const [entryRevision, setEntryRevision] = useState(0);
    useIonViewDidEnter(() => { setReady(false); setEntryRevision(previous => previous + 1); });
    const baseline = useRef('');
    const draftFingerprint = () => JSON.stringify({ policies, labels, sensorWidgets, remoteDrafts, sensorDrafts });
    const isDirty = ready && draftFingerprint() !== baseline.current;
    const controllerId = controller?.deviceId;

    useEffect(() => {
        if (!controllerId) return;
        let active = true;
        void ControllerSynchronizationStore.load(controllerId).then(snapshot => {
            if (!active) return;
            if (!snapshot) { setError('Controller capabilities are unavailable. Return to the dashboard and reconnect.'); return; }
            const catalogue = snapshot.capabilities.capabilities;
            const config = snapshot.configuration.configuration;
            setControllerCapabilities(catalogue);
            setCapabilities(catalogue);
            setVirtualDeclarations(snapshot.capabilities.virtual_sensors ?? []);
            setRemoteDeclarations(snapshot.capabilities.remote_actuators ?? []);
            setResources(ResourceDraftStore.get(controllerId) ?? resourceDeclarations(config?.user_resources));
            const widgets: WidgetMap = {};
            for (const capability of catalogue.filter(item => item.kind === 'sensor')) {
                const configured = ControlConfigurationStore.getControl(capability.id).sensorWidgets ?? {};
                for (const channel of capability.channels) widgets[`${capability.id}:${channel.id}`] = configured[channel.id] ?? 'none';
            }
            const initial: Draft = {
                policies: ControlConfigurationStore.getChannelPolicies(),
                labels: ControlConfigurationStore.getCapabilityLabels(),
                sensorWidgets: widgets,
                remoteDrafts: { ...parseRemoteActuators(config?.remote_actuators), ...RemoteActuatorConfigurationStore.getAll(controllerId) },
                sensorDrafts: { ...parseVirtualSensors(config?.virtual_sensors), ...VirtualSensorConfigurationStore.getAll(controllerId) },
            };
            setPolicies(initial.policies); setLabels(initial.labels); setSensorWidgets(initial.sensorWidgets);
            setRemoteDrafts(initial.remoteDrafts); setSensorDrafts(initial.sensorDrafts);
            setError(''); baseline.current = JSON.stringify(initial); setReady(true);
        }).catch(e => { if (active) setError(e instanceof Error ? e.message : 'Could not load controller configuration.'); });
        return () => { active = false; };
    }, [controllerId, entryRevision]);

    const close = () => navigate('/controller-dashboard', { state: { controller } });
    const discard = () => {
        if (baseline.current) {
            const original = JSON.parse(baseline.current) as Draft;
            setPolicies(original.policies); setLabels(original.labels); setSensorWidgets(original.sensorWidgets);
            setRemoteDrafts(original.remoteDrafts); setSensorDrafts(original.sensorDrafts);
        }
        setActuatorEditor(null); setSensorEditor(null); setLocalSensorEditor(null);
        setShowLeaveAlert(false); setReady(false); close();
    };
    const requestClose = () => { if (isDirty) setShowLeaveAlert(true); else close(); };
    const save = () => {
        if (!controller || !ready) return;
        try {
            // Validate the complete local transaction before changing any persistent store.
            const used = new Set<string>();
            for (const declaration of remoteDeclarations) {
                const binding = remoteDrafts[declaration.component_id];
                if (!binding?.resource_id) continue;
                if (!actuatorBindingValid(binding, resources) || used.has(binding.resource_id)) throw new Error(`Select a valid, exclusive OUT resource for ${declaration.capability_id}.`);
                used.add(binding.resource_id);
            }
            for (const declaration of virtualDeclarations.filter(d => d.resource_binding === 'in')) {
                const binding = sensorDrafts[declaration.component_id];
                if (isSensorBinding(binding) && binding.resource_id && !sensorBindingValid(binding, resources)) throw new Error(`Select a valid IN resource and return field for ${declaration.capability_id}.`);
            }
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
                    }
                }
                if ((ControlConfigurationStore.getCapabilityLabels()[capability.id] ?? '') !== (labels[capability.id] ?? '')) ControlConfigurationStore.setCapabilityLabel(capability.id, labels[capability.id] ?? '');
            }
            const original = JSON.parse(baseline.current) as Draft;
            for (const [id, entry] of Object.entries(sensorDrafts)) {
                if (JSON.stringify(original.sensorDrafts[id]) !== JSON.stringify(entry)) VirtualSensorConfigurationStore.setEntry(controller.deviceId, id, entry);
            }
            for (const [id, entry] of Object.entries(remoteDrafts)) {
                if (JSON.stringify(original.remoteDrafts[id]) !== JSON.stringify(entry)) RemoteActuatorConfigurationStore.setEntry(controller.deviceId, id, entry);
            }
            const changed = isDirty;
            ControlConfigurationStore.save(); baseline.current = draftFingerprint();
            if (changed) markLocalConfigurationPending(controller.deviceId);
            close();
        } catch (e) { setError(e instanceof Error ? e.message : 'Could not save controls.'); }
    };
    const sensorInitial = sensorEditor ? sensorDrafts[sensorEditor.component_id] : undefined;
    const localInitial = localSensorEditor ? sensorDrafts[localSensorEditor.component_id] : undefined;
    return <IonPage className="settings-page">
        <IonHeader><IonToolbar>
            <IonButtons slot="start"><IonButton fill="clear" onClick={requestClose} aria-label="Back to dashboard"><IonIcon slot="icon-only" icon={arrowBack} /></IonButton></IonButtons>
            <IonTitle>Controls</IonTitle><IonButtons slot="end"><IonButton onClick={save} disabled={!controller || !ready}>Save</IonButton></IonButtons>
        </IonToolbar></IonHeader>
        {!controller ? <IonContent className="ion-padding"><IonText color="danger">Controller context is missing.</IonText><IonButton onClick={() => navigate('/home', { replace: true })}>Home</IonButton></IonContent> : <>
            <IonContent className="settings-content"><div className="settings-shell">
            <SettingsHero controller={controller.name} title="Controls" description="Configure how equipment operates and how sensors appear." icon={optionsOutline}/>
            {error && <SettingsNotice tone="error">{error}</SettingsNotice>}
            {!ready && !error && <SettingsNotice loading>Loading controller capabilities…</SettingsNotice>}
            {ready && <>
                <SettingsSummary compact items={[
                    { label: 'Actuators', value: capabilities.filter(capability => capability.kind === 'actuator').length, icon: settingsOutline },
                    { label: 'Sensors', value: capabilities.filter(capability => capability.kind === 'sensor').length, icon: pulseOutline },
                    { label: 'Resources', value: Object.keys(resources).length, icon: gitNetworkOutline },
                ]}/>
                <div className="settings-save-banner"><div><strong>{isDirty ? 'Unsaved changes' : 'Local configuration'}</strong><span>Save here, then Apply Configuration from the dashboard.</span></div><IonButton size="small" onClick={save} disabled={!isDirty}>Save changes</IonButton></div>
            </>}
            {ready && <ControlsConfigurationModal key={entryRevision}
                capabilities={capabilities} labels={labels} policies={policies} sensorWidgets={sensorWidgets}
                remoteSensors={virtualDeclarations.filter(d => d.resource_binding === 'in').map(d => d.capability_id)}
                remoteActuators={remoteDeclarations}
                onConfigureActuator={setActuatorEditor}
                onConfigureSensor={id => {
                    const declaration = virtualDeclarations.find(d => d.capability_id === id);
                    if (!declaration) return;
                    if (declaration.resource_binding === 'in') setSensorEditor(declaration);
                    else setLocalSensorEditor(declaration);
                }}
                virtualSensorParameters={Object.fromEntries(virtualDeclarations.map(d => [d.capability_id, Object.keys(d.parameters ?? {}).length > 0]))}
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
            {localSensorEditor && <VirtualSensorParameterEditor isOpen declaration={localSensorEditor}
                initialValues={localInitial && 'parameters' in localInitial ? localInitial.parameters : {}}
                onDismiss={() => setLocalSensorEditor(null)} onSave={parameters => {
                    setSensorDrafts(previous => ({ ...previous, [localSensorEditor.component_id]: { parameters } })); setLocalSensorEditor(null);
                }}/>}
            {sensorEditor && <RemoteVirtualSensorEditor isOpen resources={resources}
                initial={isSensorBinding(sensorInitial) ? sensorInitial : { resource_id: '', return_field: '' }}
                onDismiss={() => setSensorEditor(null)} onSave={binding => {
                    setSensorDrafts(previous => ({ ...previous, [sensorEditor.component_id]: binding })); setSensorEditor(null);
                }}/>}
            <IonAlert isOpen={showLeaveAlert} onDidDismiss={() => setShowLeaveAlert(false)} header="Unsaved configuration" message="Save your changes before leaving Controls?"
                buttons={[{ text: 'Save and Leave', handler: save }, { text: 'Discard and Leave', role: 'destructive', handler: discard }, { text: 'Stay', role: 'cancel' }]}/>
        </>}
    </IonPage>;
};
export default ControlsConfigurationPage;
