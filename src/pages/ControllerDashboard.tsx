import { MqttConnectionDraftStore } from '../services/mqtt-connections';
import { startPolling } from '../services/polling';
import { BleConnectionDraftStore } from '../services/ble-connections';
import { debugRequest } from '../services/controller-debug';
import EventSection from '../components/controller-dashboard/EventSection';
import { parseEvents, EventDraftStore } from '../services/event-configuration';
import ProcedureSection from '../components/controller-dashboard/ProcedureSection';
import { ProcedureDraftStore, effectiveProcedures } from '../services/procedure-configuration';
import { productSensors, productActuators } from '../services/product-definition';
import { effectiveSensorSources } from '../services/channel-contract';
import { ResourceDraftStore } from '../services/resource-draft-store';
import { UserComponentDraftStore } from '../services/user-component-configuration';
import { FunctionDraftStore, parseFunctions } from '../services/function-configuration';
/**
 * PRAKIVA — ControllerDashboard
 * Page-level presentation and interaction for controller dashboard.
 */
import type { ControllerCapabilitiesDocument, RemoteActuatorDeclaration, SensorSourceDeclaration } from '../services/controller-api';
import { parseUserComponents, projectUserComponents } from '../services/user-component-configuration';
import { buildDashboardDiagram, type DiagramNode } from '../services/dashboard-diagram';
import DashboardViews, { type DiagramSource } from '../components/controller-dashboard/DashboardViews';
import ResourceDetails from '../components/controller-dashboard/ResourceDetails';
import { actuatorBindingValid, isRecord, resourceDeclarations, sensorBindingValid } from '../services/resource-bindings';
import { useEffect, useMemo, useState } from 'react';
import {
    IonBadge, IonButton, IonButtons, IonContent, IonGrid, IonHeader, IonIcon,
    IonPage, IonRow, IonText, IonTitle, IonToolbar, IonModal,
} from '@ionic/react';
import {
    homeOutline, settingsOutline, syncOutline, checkmarkCircleOutline, alertCircleOutline, pulseOutline,
} from 'ionicons/icons';
import { useLocation, useNavigate } from 'react-router-dom';
import type { SavedController } from '../models/saved-controller';
import { logoutOwner, validateOwnerSession } from '../services/controller-api';
import { applyAppConfigurationToController, previewAppConfigurationToController, type ConfigurationPreview } from '../services/controller-configuration-adapter';
import { ControllerSynchronizationStore } from '../services/controller-synchronization-store';
import { ControllerSessionStore } from '../services/controller-session-store';
import { RemoteActuatorConfigurationStore, parseRemoteActuators } from '../services/remote-actuator-configuration-store';
import { SensorSourceConfigurationStore, parseSensorSources } from '../services/sensor-source-configuration-store';
import { ControlConfigurationStore, isControlConfigurationDocument, type StoredControlConfiguration } from '../services/control-configuration-store';
import {
    getConfigurationSyncStatus, getControllerSyncRecord,
    markConfigurationApplied, markConfigurationApplying, markConfigurationApplyFailed,
    markLocalConfigurationPending, markConfigurationSynchronized,
    type ControllerSyncRecord, type ConfigurationSyncStatus, type ControllerConfigurationMetadata,
} from '../services/configuration-apply';
import { type ControlPolicy, type ControllerCapability, type SensorWidgetType, channelPolicyKey } from '../config/controller-capabilities';
import ActuatorTile from '../components/controller-dashboard/ActuatorTile';
import ResourceSection from '../components/controller-dashboard/ResourceSection';
import FunctionSection, { FunctionDetails } from '../components/controller-dashboard/FunctionSection';
import SensorTile from '../components/controller-dashboard/SensorTile';
import ControllerClock from '../components/controller-dashboard/ControllerClock';
import ControllerMenu from '../components/controller-dashboard/ControllerMenu';
import { collectControllerAlerts } from '../services/controller-alert-archive';
import DashboardDialogs from '../components/controller-dashboard/DashboardDialogs';
import { useDashboardNavigationGuard } from '../hooks/controller-dashboard/useDashboardNavigationGuard';
import '../theme/styles/pages/Home.css';
import '../theme/styles/pages/ControllerDashboard.css';

/** Data contract for dashboard state. */
interface DashboardState { controller?: SavedController }
/** Data contract for policy map. */
type PolicyMap = Record<string, ControlPolicy>;
/** Data contract for label map. */
type LabelMap = Record<string, string>;
/** Sensor channel key using capabilityId, channelId. */
const sensorChannelKey = (capabilityId: string, channelId: string) => `${capabilityId}:${channelId}`;
/** Render controller dashboard using the supplied properties and local state. */
const ControllerDashboard: React.FC = () => {
    const location = useLocation();
    const navigate = useNavigate();
    // Keep the controller reference stable across ordinary dashboard renders.
    // A new router state still supplies a new controller when navigation changes.
    const controller = useMemo(
        () => (location.state as DashboardState | null)?.controller,
        [location.state],
    );
    const [resourceRevision, setResourceRevision] = useState(0);
    const [debugPaused,setDebugPaused]=useState(false);

    const [discovery, setDiscovery] = useState<ControllerCapabilitiesDocument | null>(null);
    useEffect(()=>{
        if(location.pathname !== '/controller-dashboard'||!controller||!discovery?.operations.get_debug)return;
        let active=true;
        const read=()=>debugRequest(controller,'get_debug').then(s=>{if(active)setDebugPaused(s.active);}).catch(()=>{});
        const stop=startPolling(read,10000);
        return ()=>{active=false;stop();};
    },[controller,discovery,location.pathname]);

    const [diagramSelection, setDiagramSelection] = useState<{ node: DiagramNode; source: DiagramSource } | null>(null);
    const [resourceInvokeSupported,setResourceInvokeSupported]=useState(false);
    const [connectivitySupported,setConnectivitySupported]=useState(false);
    const [resourcesSupported, setResourcesSupported] = useState(false);
    const [functionsSupported, setFunctionsSupported] = useState(false);
    const [passwordChangeSupported, setPasswordChangeSupported] = useState(false);
    const [checking, setChecking] = useState(true);
    const [error, setError] = useState('');
    const [sessionToken, setSessionToken] = useState('');
    const [loggingOut, setLoggingOut] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [controlSnapshot, setControlSnapshot] = useState<Record<string, StoredControlConfiguration>>({});
    const [policies, setPolicies] = useState<PolicyMap>({});
    const [configurationRebootRequired, setConfigurationRebootRequired] = useState(false);
    const [configurationStartupFailed, setConfigurationStartupFailed] = useState(false);
    const [savedConfiguration, setSavedConfiguration] = useState<Record<string, unknown>>({});
    const [remoteDeclarations, setRemoteDeclarations] = useState<RemoteActuatorDeclaration[]>([]);
    const [sensorWidgets, setSensorWidgets] = useState<Record<string, SensorWidgetType>>({});
    const [sensorDeclarations, setVirtualDeclarations] = useState<SensorSourceDeclaration[]>([]);
    const [labels, setLabels] = useState<LabelMap>({});
    const [capabilities, setCapabilities] = useState<ControllerCapability[]>([]);
    const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
    const [applyRecord, setApplyRecord] = useState<ControllerSyncRecord | null>(() => controller ? getControllerSyncRecord(controller.deviceId) : null);
    const [controllerMetadata, setControllerMetadata] = useState<ControllerConfigurationMetadata | null>(null);
    const [syncConflictOpen, setSyncConflictOpen] = useState(false);
    const [applyBusy, setApplyBusy] = useState(false);
    const [applyConfirmOpen, setApplyConfirmOpen] = useState(false);
    const [applyPreview, setApplyPreview] = useState<ConfigurationPreview | null>(null);
    const [applyResultOpen, setApplyResultOpen] = useState(false);
    const [applyResultMessage, setApplyResultMessage] = useState('');
    const [saveError, setSaveError] = useState('');



    // Best-effort polling only after login; no changes to authentication or scheduler.
    useEffect(() => {
        if (!controller || !sessionToken || checking) return;
        let running = true;
        /** Poll. */
        const poll = () => { if (running) void collectControllerAlerts(controller).catch(() => {}); };
        poll();
        const timer = window.setInterval(poll, 60_000);
        return () => { running = false; window.clearInterval(timer); };
    }, [controller, sessionToken, checking]);

    useEffect(() => {
        if (location.pathname !== '/controller-dashboard' || !capabilities.length) return;
        /** Refresh draft. */
        const refreshDraft = () => {
            setHasUnsavedChanges(ControlConfigurationStore.hasUnsavedChanges());
            if (controller) setApplyRecord(getControllerSyncRecord(controller.deviceId));
            setControlSnapshot(Object.fromEntries(capabilities.map(capability => [capability.id, ControlConfigurationStore.getControl(capability.id)])));
            setPolicies(ControlConfigurationStore.getChannelPolicies());
            const widgets: Record<string, SensorWidgetType> = {};
            for (const capability of capabilities.filter(c => c.kind === 'sensor')) {
                const configured = ControlConfigurationStore.getControl(capability.id).sensorWidgets ?? {};
                for (const channel of capability.channels) widgets[sensorChannelKey(capability.id, channel.id)] = configured[channel.id] ?? 'none';
            }
            setSensorWidgets(widgets);
            setLabels(ControlConfigurationStore.getCapabilityLabels());
        };
        refreshDraft();
        return ControlConfigurationStore.subscribe(refreshDraft);
    }, [controller, capabilities, location.pathname]);

    useEffect(() => {
        /** On sync state changed using event. */
        const onSyncStateChanged = (event: Event) => {
            const detail = (event as CustomEvent<{ controllerId?: string }>).detail;
            if (controller && detail?.controllerId === controller.deviceId) {
                setApplyRecord(getControllerSyncRecord(controller.deviceId));
            }
        };
        window.addEventListener('prakiva:configuration-sync-state-changed', onSyncStateChanged);
        return () => window.removeEventListener('prakiva:configuration-sync-state-changed', onSyncStateChanged);
    }, [controller]);


    const {
        requestLeave,
        leaveAlertOpen,
        onLeaveAlertDismiss,
        saveAndLeave,
        discardAndLeave,
    } = useDashboardNavigationGuard({
        controller,
        hasCapabilities: capabilities.length > 0,
        navigate,
        pathname: location.pathname,
        search: location.search,
        hash: location.hash,
        onSaveError: setSaveError,
    });

    const applyStatus: ConfigurationSyncStatus = applyRecord
        ? getConfigurationSyncStatus(applyRecord, controllerMetadata)
        : 'not-configured';
    const applyStatusLabel = hasUnsavedChanges
        ? 'You have unsaved changes'
        : applyStatus === 'up-to-date' ? 'Settings are up to date'
            : applyStatus === 'apply-pending' ? 'Saved settings need applying'
                : applyStatus === 'applying' ? 'Sending settings…'
                    : applyStatus === 'checking' ? 'Checking your controller…'
                        : applyStatus === 'conflict' ? 'Both copies have changed'
                            : applyStatus === 'failed' ? 'Couldn’t update controller settings'
                                : 'No settings saved on controller';
    const applyStatusColor = hasUnsavedChanges || applyStatus === 'apply-pending' || applyStatus === 'not-configured' || applyStatus === 'conflict'
        ? 'warning'
        : applyStatus === 'failed' ? 'danger'
            : applyStatus === 'applying' || applyStatus === 'checking' ? 'primary' : 'success';
    const applyStatusIcon = applyStatus === 'up-to-date' && !hasUnsavedChanges
        ? checkmarkCircleOutline
        : applyStatus === 'failed' ? alertCircleOutline : syncOutline;

    /** Replace local from controller using document. */
    const replaceLocalFromController = (document: Parameters<typeof ControlConfigurationStore.replaceWithControllerDocument>[0]) => {
        ControlConfigurationStore.replaceWithControllerDocument(document);
        setHasUnsavedChanges(false);
        setPolicies(ControlConfigurationStore.getChannelPolicies());
        setLabels(ControlConfigurationStore.getCapabilityLabels());
    };

    /** Begin apply. */
    const beginApply = async () => {
        setApplyConfirmOpen(false);
        if (!controller) return;
        if (ControlConfigurationStore.hasUnsavedChanges()) {
            setApplyResultMessage('You have changes that haven’t been saved yet. Save or discard them before applying your settings.');
            setApplyResultOpen(true);
            return;
        }
        let document;
        try { document = ControlConfigurationStore.getSavedDocument(); }
        catch (e) {
            console.error('[Prakiva] Could not read saved settings:', e);
            setApplyResultMessage('We couldn’t read your saved settings. Please save them again and retry.');
            setApplyResultOpen(true);
            return;
        }
        setApplyBusy(true);
        setApplyRecord(markConfigurationApplying(controller.deviceId));
        try {
            if(!applyPreview)throw new Error('Review the configuration before applying.');
            const result = await applyAppConfigurationToController(controller, sessionToken, document, applyPreview);
            setSavedConfiguration(result.configuration); setConfigurationRebootRequired(result.rebootRequired);
            setConfigurationStartupFailed(false);
            const configurationUpdatedAt = new Date(result.configurationTimestamp * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
            setResourceRevision(v=>v+1);
            setApplyRecord(markConfigurationApplied(controller.deviceId, configurationUpdatedAt));
            setControllerMetadata({ configuration_exists: true, configuration_updated_at: configurationUpdatedAt, clock_valid: true });
            const previousSnapshot = await ControllerSynchronizationStore.load(controller.deviceId);
            if (previousSnapshot) {
                await ControllerSynchronizationStore.save({
                    ...previousSnapshot,
                    configuration: {
                        storage: 'littlefs',
                        configuration_exists: true,
                        configuration_timestamp: result.configurationTimestamp,
                        configuration_revision:result.configurationRevision,
                        active_configuration_revision:result.activeConfigurationRevision,
                        reboot_required: result.rebootRequired,
                        configuration: result.configuration,
                    },
                });
            }
            setApplyResultMessage(result.rebootRequired ? 'Your settings have been saved and verified. Component or endpoint topology changes require a separate reboot from Maintenance. The remaining active topology continues until reboot; retiring actuator destinations attempt their configured safe commands.' : 'Your settings have been saved, verified and applied. Sensor sources, functions and policies are active.');
        } catch (e) {
            const message = e instanceof Error ? e.message : 'Unknown error';
            setApplyRecord(markConfigurationApplyFailed(controller.deviceId, message));
            console.error('[Prakiva] Applying controller settings failed:', e);
            setApplyResultMessage(`Configuration could not be confirmed. Your local drafts were kept. ${message}`);
        } finally {
            setApplyBusy(false);
            setApplyResultOpen(true);
        }
    };

    /** Choose controller configuration. */
    const chooseControllerConfiguration = async () => {
        if (!controller) return;
        setSyncConflictOpen(false);
        try {
            const snapshot = await ControllerSynchronizationStore.load(controller.deviceId);
            const remoteDocument = snapshot?.configuration.configuration?.app_configuration;
            if (!snapshot || !snapshot.configuration.configuration_exists || !isControlConfigurationDocument(remoteDocument)) {
                throw new Error('The controller does not have a readable saved settings document.');
            }
            ResourceDraftStore.clear(controller.deviceId);
            BleConnectionDraftStore.clear(controller.deviceId); MqttConnectionDraftStore.clear(controller.deviceId);
            FunctionDraftStore.clear(controller.deviceId);
            ProcedureDraftStore.clear(controller.deviceId);
            EventDraftStore.clear(controller.deviceId);
            UserComponentDraftStore.clear(controller.deviceId);
            setResourceRevision(v=>v+1);
            replaceLocalFromController(remoteDocument);
            SensorSourceConfigurationStore.replaceFromController(
                controller.deviceId,
                snapshot.configuration.configuration?.sensor_sources,
            );
            RemoteActuatorConfigurationStore.replaceFromController(
                controller.deviceId,
                snapshot.configuration.configuration?.remote_actuators,
            );
            const timestamp = snapshot.configuration.configuration_timestamp;
            const controllerTimestamp = typeof timestamp === 'number' && timestamp > 0
                ? new Date(timestamp * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z') : null;
            const record = markConfigurationSynchronized(controller.deviceId, controllerTimestamp);
            setApplyRecord(record);
            setControllerMetadata({ configuration_exists: true, configuration_updated_at: controllerTimestamp, clock_valid: true });
            setApplyResultMessage('Your controller’s saved settings have been restored to this phone.');
        } catch (e) {
            console.error('[Prakiva] Could not restore settings from controller:', e);
            setApplyResultMessage('We couldn’t retrieve the saved settings from your controller. Please reconnect and try again.');
        }
        setApplyResultOpen(true);
    };

    const requestApplyPreview = async () => {
        if(!controller||applyBusy)return;
        setApplyBusy(true);setApplyPreview(null);
        try {
            if(ControlConfigurationStore.hasUnsavedChanges())throw new Error('Save or discard local edits before applying.');
            const preview=await previewAppConfigurationToController(controller,sessionToken,ControlConfigurationStore.getSavedDocument());
            setApplyPreview(preview);setApplyConfirmOpen(true);
        } catch(error) {
            setApplyResultMessage(`Could not prepare configuration. ${error instanceof Error?error.message:String(error)}`);setApplyResultOpen(true);
        } finally {setApplyBusy(false);}
    };
    /** Choose phone configuration. */
    const choosePhoneConfiguration = () => {
        if (!controller) return;
        setApplyRecord(markLocalConfigurationPending(controller.deviceId));
        setSyncConflictOpen(false);
        void requestApplyPreview();
    };

    /** Open apply action. */
    const openApplyAction = () => {
        setMenuOpen(false);
        if (hasUnsavedChanges) {
            setApplyResultMessage('You have changes that haven’t been saved yet. Save or discard them before applying your settings.');
            setApplyResultOpen(true);
            return;
        }
        void requestApplyPreview();
    };

    useEffect(() => {
        if (location.pathname !== '/controller-dashboard') return;
        let active = true;
        /** Load. */
        const load = async () => {
            if (!controller) { navigate('/home', { replace: true }); return; }
            setChecking(true); setError(''); setResourcesSupported(false);setConnectivitySupported(false); setFunctionsSupported(false);
            try {
                const session = await ControllerSessionStore.load(controller.deviceId);
                if (!session) { navigate('/controller-login', { replace: true, state: { controller } }); return; }
                const valid = await validateOwnerSession(controller.address, controller.httpPort, session.sessionToken);
                if (!active) return;
                if (!valid) {
                    await ControllerSessionStore.clearIfMatching(controller.deviceId, session.sessionToken);
                    navigate('/controller-login', { replace: true, state: { controller } });
                    return;
                }
                setSessionToken(session.sessionToken);
                // Capabilities and firmware configuration were fetched after login. Read the
                // stored controller snapshot for the live catalogue and controller-issued status.
                const snapshot = await ControllerSynchronizationStore.load(controller.deviceId);
                if (snapshot && active) {
                    setDiscovery(snapshot.capabilities);
                    ControlConfigurationStore.activateController(controller.deviceId, snapshot.configuration.configuration?.app_configuration);
                    setCapabilities(snapshot.capabilities.capabilities);
                    setPasswordChangeSupported(snapshot.capabilities.operations?.change_owner_password === true);
                    setResourcesSupported(snapshot.capabilities.operations?.get_resources === true);setConnectivitySupported(snapshot.capabilities.operations?.get_ble_status === true || snapshot.capabilities.operations?.get_mqtt_status === true);
                    setFunctionsSupported(snapshot.capabilities.operations?.get_functions === true && snapshot.capabilities.function_capabilities !== undefined);
                    setResourceInvokeSupported(snapshot.capabilities.operations?.invoke_resource === true);
                    setVirtualDeclarations(productSensors(snapshot.capabilities) ?? []);
                    setRemoteDeclarations(productActuators(snapshot.capabilities) ?? []);
                    setSavedConfiguration(snapshot.configuration.configuration ?? {});
                    setConfigurationRebootRequired(snapshot.configuration.reboot_required === true);setConfigurationStartupFailed(snapshot.configuration.activation_state === 'startup_failed');
                    const exists = snapshot.configuration.configuration_exists;
                    const unixTimestamp = snapshot.configuration.configuration_timestamp;
                    const timestamp = exists && typeof unixTimestamp === 'number' && unixTimestamp > 0
                        ? new Date(unixTimestamp * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z')
                        : null;
                    setControllerMetadata({ configuration_exists: exists, configuration_updated_at: timestamp, clock_valid: true });
                    // Returning from an editor re-enters this effect. Do not let the
                    // last-login snapshot clear a locally saved change that is waiting
                    // to be applied to the controller.
                    const currentRecord = getControllerSyncRecord(controller.deviceId);
                    if (currentRecord.applyPending || ControlConfigurationStore.hasUnsavedChanges()) {
                        setApplyRecord(currentRecord);
                    } else {
                        setApplyRecord(markConfigurationSynchronized(controller.deviceId, timestamp));
                    }
                } else {
                    setCapabilities([]);
                    setPasswordChangeSupported(false);
                    setVirtualDeclarations([]);
                    setError('Your controller information isn’t available right now. Please sign in again to reconnect.');
                    setApplyRecord(getControllerSyncRecord(controller.deviceId));
                }
            } catch (e) {
                if (active) console.error('[Prakiva] Could not load the controller dashboard:', e);
                if (active) setError('We couldn’t connect to your controller. Check the connection and try again.');
            } finally { if (active) setChecking(false); }
        };
        void load();
        return () => { active = false; };
    }, [location.pathname, controller, navigate]);

    // Dashboard visibility is based on committed configuration, not a default
    // inferred from the firmware's list of supported options.
    const { resources, functions, remoteBindings, sensorSources, savedResources, savedFunctions, phoneDiscovery, phoneConfiguration, phoneDiagram, savedDiagram } = useMemo(() => {
        const resources = controller ? (ResourceDraftStore.get(controller.deviceId) ?? resourceDeclarations(savedConfiguration.user_resources)) : {};
        const functions = controller ? (FunctionDraftStore.get(controller.deviceId) ?? parseFunctions(savedConfiguration.functions)) : {};
        const remoteBindings = { ...parseRemoteActuators(savedConfiguration.remote_actuators), ...(controller ? RemoteActuatorConfigurationStore.getAll(controller.deviceId) : {}) };
        const sensorSources = effectiveSensorSources(sensorDeclarations,parseSensorSources(savedConfiguration.sensor_sources),controller ? SensorSourceConfigurationStore.getAll(controller.deviceId) : {});
        const savedResources = resourceDeclarations(savedConfiguration.user_resources);
        const savedFunctions = parseFunctions(savedConfiguration.functions);
        const savedDiscovery = discovery ? projectUserComponents(discovery, parseUserComponents(savedConfiguration)) : null;
        const phoneDiscovery = discovery ? projectUserComponents(discovery, (controller ? UserComponentDraftStore.get(controller.deviceId) : null) ?? parseUserComponents(savedConfiguration)) : null;
        const phoneConfiguration = { ...savedConfiguration, events: controller ? EventDraftStore.get(controller.deviceId) ?? savedConfiguration.events ?? {} : {}, procedures: controller ? ProcedureDraftStore.get(controller.deviceId) ?? savedConfiguration.procedures ?? {} : {}, user_resources: resources, sensor_sources: sensorSources, remote_actuators: remoteBindings,
            app_configuration: { controls: controlSnapshot } };
        const phoneDiagram = phoneDiscovery ? buildDashboardDiagram(phoneDiscovery, phoneConfiguration, functions, labels) : { nodes: [], edges: [] };
        const savedLabels = isRecord(savedConfiguration.app_configuration) && isRecord(savedConfiguration.app_configuration.presentation) && isRecord(savedConfiguration.app_configuration.presentation.capabilityLabels)
            ? Object.fromEntries(Object.entries(savedConfiguration.app_configuration.presentation.capabilityLabels).filter((entry): entry is [string, string] => typeof entry[1] === 'string')) : {};
        const savedDiagram = savedDiscovery ? buildDashboardDiagram(savedDiscovery, savedConfiguration, savedFunctions, savedLabels) : { nodes: [], edges: [] };
        return { resources, functions, remoteBindings, sensorSources, savedResources, savedFunctions, phoneDiscovery, phoneConfiguration, phoneDiagram, savedDiagram };
    }, [controller, savedConfiguration, sensorDeclarations, discovery, labels, controlSnapshot]);
    const actuators = capabilities.filter(item =>
        item.kind === 'actuator' && item.channels.some(channel => {
            const key = channelPolicyKey(item.id, channel.id);
            const policy = policies[key];
            if (!policy || !channel.supportedPolicies.includes(policy)) return false;
            const remote = remoteDeclarations.find(d => d.capability_id === item.id && d.channel_id === channel.id);
            return !remote || actuatorBindingValid(remoteBindings[remote.component_id], resources);
        })
    );

    const sensors = capabilities.filter(item =>
        item.kind === 'sensor' && item.channels.some(channel => {
            if (!sensorWidgets[sensorChannelKey(item.id, channel.id)] ||
                sensorWidgets[sensorChannelKey(item.id, channel.id)] === 'none') return false;
            const declaration = sensorDeclarations.find(d => d.capability_id === item.id);
            return declaration?.resource_binding !== 'in' || sensorBindingValid(sensorSources[declaration.component_id] ?? declaration.default_source, resources, functions, sensorDeclarations.flatMap(d => d.default_source ? [{ id: d.default_source.resource_id, kind: 'local' as const, returns: { value: 'float' } }] : []));
        })
    );

    /** Logout. */
    const logout = async () => {
        if (!controller) return;
        setMenuOpen(false); setLoggingOut(true); setError('');
        try {
            if (sessionToken) await logoutOwner(controller.address, controller.httpPort, sessionToken);
        } catch (e) {
            console.error('[Prakiva] Controller sign-out could not be confirmed:', e);
            setError('We couldn’t confirm sign-out from your controller. Please try again.');
        } finally {
            await ControllerSessionStore.clear(controller.deviceId);
            navigate('/home', { replace: true });
            setLoggingOut(false);
        }
    };

    /** Open policy using capability. */
    const openPolicy = (capability: ControllerCapability) => {
        navigate(`/control-editor/${encodeURIComponent(capability.id)}`, { state: { controller, capability: { ...capability, name: displayName(capability) }, capabilities, sensorDeclarations, resources, sensorSources, functions } });
    };

    /** Display name using capability. */
    const displayName = (capability: ControllerCapability) => labels[capability.id]?.trim() || capability.name;

    const openDiagramNode = (node: DiagramNode, source: DiagramSource) => {
        if (node.capability && node.kind === 'actuator') {
            navigate(`/control-editor/${encodeURIComponent(node.capability.id)}`, { state: { controller, capability: { ...node.capability, name: node.label }, capabilities: phoneDiscovery?.capabilities ?? capabilities, sensorDeclarations: productSensors(phoneDiscovery) ?? sensorDeclarations, resources, sensorSources, functions } });
            return;
        }
        if (node.capability && node.kind === 'sensor' && node.capability.channels[0]) {
            const channel = node.capability.channels[0];
            navigate(`/sensor-detail/${encodeURIComponent(node.capability.id)}/${encodeURIComponent(channel.id)}`, { state: { controller, capability: { ...node.capability, name: node.label }, channel, capabilities: phoneDiscovery?.capabilities ?? capabilities } });
            return;
        }
        setDiagramSelection({ node, source });
    };
    const selectedEvent = diagramSelection?.node.eventId;
    const selectedProcedure = diagramSelection?.node.procedureId;
    const selectedFunction = diagramSelection?.node.functionId;
    const selectedFunctions = diagramSelection?.source === 'controller' ? savedFunctions : functions;
    const selectedResource = diagramSelection?.node.resourceId;
    const selectedResources = diagramSelection?.source === 'controller' ? savedResources : resources;

    if (!controller) return <IonPage><IonContent className="ion-padding"><p>Controller context is missing.</p><IonButton onClick={() => navigate('/home', { replace: true })}>Go to Home</IonButton></IonContent></IonPage>;

    return <IonPage>
        <IonHeader><IonToolbar>
            <IonButtons slot="start"><IonButton fill="clear" aria-label="Home" onClick={() => requestLeave(() => navigate('/home'))}><IonIcon icon={homeOutline} /></IonButton></IonButtons>
            <IonTitle>{controller.name}</IonTitle>
            <IonButtons slot="end">
                <IonButton className="configuration-menu-button" fill="clear" aria-label={`Apply configuration: ${applyStatusLabel}`} title={`Apply configuration — ${applyStatusLabel}`} onClick={openApplyAction} disabled={applyBusy}>
                    <IonIcon icon={applyBusy ? syncOutline : applyStatusIcon} color={applyStatusColor} className={applyBusy ? 'configuration-sync-spinning' : undefined} />
                    {hasUnsavedChanges && <IonBadge color="warning" className="configuration-status-dot"> </IonBadge>}
                </IonButton>
                <IonButton id="controller-menu-trigger" fill="clear" aria-label="Controller settings" onClick={() => setMenuOpen(true)}><IonIcon icon={settingsOutline} /></IonButton>
            </IonButtons>
        </IonToolbar></IonHeader>
        <ControllerMenu
            isOpen={menuOpen}
            onDidDismiss={() => setMenuOpen(false)}
            applyBusy={applyBusy}
            applyStatusColor={applyStatusColor}
            loggingOut={loggingOut}
            onQuickStart={() => { setMenuOpen(false); requestLeave(() => navigate('/quick-start', { state: { controller } })); }}
            onControls={() => {
                setMenuOpen(false);
                requestLeave(() => navigate('/controls-configuration', { state: { controller } }));
            }}
            onSystemTiming={() => { setMenuOpen(false); requestLeave(() => navigate('/system-timing', { state: { controller } })); }}
            onConnectivity={connectivitySupported?()=>{setMenuOpen(false);requestLeave(()=>navigate('/connectivity',{state:{controller}}));}:undefined}
            onResources={resourcesSupported || functionsSupported ? () => { setMenuOpen(false); requestLeave(() => navigate('/resources', { state: { controller } })); } : undefined}
            onWifi={() => {
                setMenuOpen(false);
                requestLeave(() => navigate('/wifi-configuration', { state: { controller } }));
            }}
            onTime={() => {
                setMenuOpen(false);
                requestLeave(() => navigate('/time-configuration', { state: { controller } }));
            }}
            onNetworkMonitor={() => {
                setMenuOpen(false);
                requestLeave(() => navigate('/controller-network-alerts', { state: { controller } }));
            }}
            onDiagnostics={() => {
                setMenuOpen(false);
                requestLeave(() => navigate('/controller-diagnostics', { state: { controller } }));
            }}
            onDebug={discovery?.operations.enter_debug?()=>{setMenuOpen(false);requestLeave(()=>navigate('/controller-debug',{state:{controller}}));}:undefined}
            onReports={() => { setMenuOpen(false); requestLeave(() => navigate('/controller-reports', { state: { controller } })); }}
            onMaintenance={() => { setMenuOpen(false); requestLeave(() => navigate('/controller-maintenance', { state: { controller } })); }}
            onChangePassword={passwordChangeSupported && !checking ? () => { setMenuOpen(false); requestLeave(() => navigate('/controller-change-password', { state: { controller } })); } : undefined}
            onApply={openApplyAction}
            onLogout={() => {
                setMenuOpen(false);
                requestLeave(() => { void logout(); });
            }}
        />
        <IonContent className="prakiva-home ion-padding capability-dashboard">
            {debugPaused&&<div role="status" className="settings-notice settings-notice-warning"><span>Debug mode is active. Automatic control is paused; existing outputs are held.</span><IonButton size="small" onClick={()=>navigate('/controller-debug',{state:{controller}})}>Open debugger</IonButton></div>}
            {configurationStartupFailed && <IonText color="danger"><p role="alert">Controller startup reported a runtime failure. Saved settings may not be fully active. Check Diagnostics before operating equipment.</p></IonText>}
            {configurationRebootRequired && <IonText color="primary"><p role="status">Saved component or endpoint changes are pending. Reboot from Maintenance to activate them; the remaining active topology is still running. Retiring actuator destinations attempt their safe commands.</p></IonText>}
            {error && <IonText color="danger"><p>{error}</p></IonText>}
            {saveError && <IonText color="danger"><p>{saveError}</p></IonText>}

            <ControllerClock address={controller.address} httpPort={controller.httpPort} sessionToken={sessionToken} active={location.pathname === '/controller-dashboard'} />
            {!checking && sessionToken && <IonButton fill="outline" className="dashboard-quick-start" onClick={() => requestLeave(() => navigate('/quick-start', { state: { controller } }))}>Quick Start</IonButton>}
            {!checking && <DashboardViews controller={controller} token={sessionToken} revisionKey={resourceRevision} key={controller.deviceId} deviceId={controller.deviceId} phoneDiagram={phoneDiagram} savedDiagram={savedDiagram} rebootRequired={configurationRebootRequired} disabled={applyBusy || !sessionToken} onOpen={openDiagramNode}>
            <h2 className="capability-section-title" aria-label="Actuators" title="Actuators"><IonIcon icon={settingsOutline} aria-hidden="true" /></h2>
            <IonGrid className="capability-grid">
                <IonRow>
                    {actuators.map(capability => (
                        <ActuatorTile
                            key={capability.id}
                            displayName={displayName(capability)}
                            onSelect={() => openPolicy(capability)}
                        />
                    ))}
                </IonRow>
            </IonGrid>

            <h2 className="capability-section-title" aria-label="Sensors" title="Sensors"><IonIcon icon={pulseOutline} aria-hidden="true" /></h2>
            <IonGrid className="capability-grid">
                <IonRow>
                    {sensors.flatMap(capability => capability.channels.filter(channel => sensorWidgets[sensorChannelKey(capability.id, channel.id)] && sensorWidgets[sensorChannelKey(capability.id, channel.id)] !== 'none').map(channel => {
                        const key = sensorChannelKey(capability.id, channel.id);
                        return (
                            <SensorTile
                                key={key}
                                displayName={displayName(capability)}
                                onSelect={() => navigate(
                                    `/sensor-detail/${encodeURIComponent(capability.id)}/${encodeURIComponent(channel.id)}`,
                                    {
                                        state: {
                                            controller,
                                            capability: { ...capability, name: displayName(capability) },
                                            channel,
                                            capabilities,
                                        },
                                    },
                                )}
                            />
                        );
                    }))}
                </IonRow>
            </IonGrid>
            {resourcesSupported && !checking && sessionToken && <ResourceSection savedResources={savedConfiguration.user_resources} invokeSupported={resourceInvokeSupported} key={`${controller.deviceId}:${sessionToken}`} address={controller.address} port={controller.httpPort} token={sessionToken} deviceId={controller.deviceId} revisionKey={resourceRevision} disabled={applyBusy} />}
            {functionsSupported && !checking && sessionToken && <FunctionSection definitions={functions} saved={parseFunctions(savedConfiguration.functions)} address={controller.address} port={controller.httpPort} token={sessionToken} disabled={applyBusy}/>}
            {!checking && sessionToken && <EventSection definitions={parseEvents(phoneConfiguration.events)} saved={parseEvents(savedConfiguration.events)} address={controller!.address} port={controller!.httpPort} token={sessionToken} disabled={applyBusy}/>}
            {!checking && sessionToken && <ProcedureSection definitions={controller ? effectiveProcedures(discovery,ProcedureDraftStore.get(controller.deviceId) ?? savedConfiguration.procedures) : {}} saved={effectiveProcedures(discovery,savedConfiguration.procedures)} address={controller!.address} port={controller!.httpPort} token={sessionToken} disabled={applyBusy}/>}
            </DashboardViews>}
            {checking && <div className="dashboard-status dashboard-status-footer"><IonText color="medium">Checking controller session…</IonText></div>}
        </IonContent>

        {selectedEvent && sessionToken && controller && <EventSection key={selectedEvent} initialSelection={selectedEvent} onClose={()=>setDiagramSelection(null)} definitions={parseEvents(diagramSelection?.source==='controller'?savedConfiguration.events:phoneConfiguration.events)} saved={parseEvents(savedConfiguration.events)} address={controller.address} port={controller.httpPort} token={sessionToken} disabled={applyBusy}/>}
        {selectedProcedure && sessionToken && controller && <ProcedureSection key={selectedProcedure} initialSelection={selectedProcedure} onClose={()=>setDiagramSelection(null)} definitions={diagramSelection?.source==='controller'?effectiveProcedures(discovery,savedConfiguration.procedures):effectiveProcedures(discovery,ProcedureDraftStore.get(controller.deviceId)??savedConfiguration.procedures)} saved={effectiveProcedures(discovery,savedConfiguration.procedures)} address={controller.address} port={controller.httpPort} token={sessionToken} disabled={applyBusy}/>}
        {selectedFunction && selectedFunctions[selectedFunction] && <FunctionDetails key={selectedFunction} id={selectedFunction} definition={selectedFunctions[selectedFunction]}
            changed={JSON.stringify(selectedFunctions[selectedFunction]) !== JSON.stringify(savedFunctions[selectedFunction])} address={controller.address} port={controller.httpPort} token={sessionToken} onClose={() => setDiagramSelection(null)}/>}
        {selectedResource && <ResourceDetails key={selectedResource} id={selectedResource} savedDeclaration={savedResources[selectedResource]} declaration={selectedResources[selectedResource]}
            address={controller.address} port={controller.httpPort} token={sessionToken} invokeSupported={false} disabled={applyBusy} onClose={() => setDiagramSelection(null)}/>}
        {diagramSelection && !selectedEvent && !selectedProcedure && !selectedFunction && !selectedResource && <IonModal className="settings-page" isOpen onDidDismiss={() => setDiagramSelection(null)}><IonHeader><IonToolbar><IonTitle>Declared reference</IonTitle><IonButtons slot="end"><IonButton onClick={() => setDiagramSelection(null)}>Close</IonButton></IonButtons></IonToolbar></IonHeader>
            <IonContent className="ion-padding"><h2 style={{ fontSize: '1.1rem', overflowWrap: 'anywhere' }}>{diagramSelection.node.reference}</h2><p>{diagramSelection.node.description}</p><p>{diagramSelection.node.unresolved ? 'This reference is preserved exactly as declared. The controller does not publish a matching capability mapping, or the declaration is missing from this configuration. It has not been linked by guessing its name.' : 'This is a raw local acquisition source. Its selected return field supplies the connected sensor before calibration. It has no separate endpoint configuration.'}</p></IonContent></IonModal>}

        <DashboardDialogs
            controllerName={controller.name}
            applyConfirmOpen={applyConfirmOpen}
            applyPreviewMessage={applyPreview?.summary.join('\n\n')}
            onApplyConfirmDismiss={() => setApplyConfirmOpen(false)}
            onApplyConfirm={beginApply}
            syncConflictOpen={syncConflictOpen}
            onSyncConflictDismiss={() => setSyncConflictOpen(false)}
            onChooseController={chooseControllerConfiguration}
            onChoosePhone={choosePhoneConfiguration}
            applyResultOpen={applyResultOpen}
            applyResultMessage={applyResultMessage}
            onApplyResultDismiss={() => setApplyResultOpen(false)}
            leaveAlertOpen={leaveAlertOpen}
            onLeaveAlertDismiss={onLeaveAlertDismiss}
            onSaveAndLeave={saveAndLeave}
            onDiscardAndLeave={discardAndLeave}
        />

    </IonPage>;
};

export default ControllerDashboard;
