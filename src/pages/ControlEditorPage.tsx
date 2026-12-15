import CurvePresentationSwitch from '../components/control-editors/CurvePresentationSwitch';
import { startPolling } from '../services/polling';
import GraphColorPicker, { GRAPH_COLORS } from '../components/GraphColorPicker';
import { EventDraftStore, parseEvents, validateEventPolicies, type EventDefinitions } from '../services/event-configuration';
import { ControllerSynchronizationStore } from '../services/controller-synchronization-store';
import { validateResourceValuePolicies } from '../services/channel-contract';
/**
 * PRAKIVA — ControlEditorPage
 * Page-level presentation and interaction for control editor page.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { SettingsHero, SettingsSection, SettingsSummary, SettingsNotice } from '../components/settings/SettingsLayout';
import { arrowBack, optionsOutline, layersOutline } from 'ionicons/icons';
import { IonAlert, IonButton, IonButtons, IonCard, IonCardContent, IonContent, IonHeader, IonIcon, IonInput, IonItem, IonLabel, IonNote, IonPage, IonSelect, IonSelectOption, IonText, IonTitle, IonToolbar, useIonViewWillEnter, useIonViewWillLeave } from '@ionic/react';
import CurveEditor, { type CurveAxis, type CurveDefinition } from '../components/CurveEditor';
import { POLICY_LABELS } from '../config/control-policies';
import { type CapabilityChannel, type ControlPolicy, type ControllerCapability, channelPolicyKey } from '../config/controller-capabilities';
import { ControlConfigurationStore } from '../services/control-configuration-store';
import { ControlProfileStore } from '../services/control-profile-store';
import { markLocalConfigurationPending } from '../services/configuration-apply';
import { getTimeStatus, invokeActuatorProcedure, getActuatorExecutionState } from '../services/controller-api';
import { ControllerSessionStore } from '../services/controller-session-store';
import type { SavedController } from '../models/saved-controller';
import type { ControlProfile } from '../models/control-profile';
import InlineChannelEditor from '../components/control-editors/InlineChannelEditor';
import FixedValueKnob from '../components/control-editors/FixedValueKnob';
import { validateTriggerRangeConfiguration } from '../config/trigger-validation';
import { configuredThresholdSensors, validateThresholdConfigurations } from '../config/threshold-validation';
import type { SensorSourceDeclaration } from '../services/controller-api';
import { SensorSourceConfigurationStore } from '../services/sensor-source-configuration-store';
import type { SensorSourceConfiguration } from '../services/sensor-source-configuration-store';
import { ResourceDraftStore, type ResourceDeclarations } from '../services/resource-draft-store';
import { FunctionDraftStore, type FunctionDefinitions } from '../services/function-configuration';
import '../theme/styles/pages/ControlEditorPage.css';
/** Data contract for route state. */
interface RouteState { functions?: FunctionDefinitions; sensorDeclarations?: SensorSourceDeclaration[]; resources?: ResourceDeclarations; sensorSources?: SensorSourceConfiguration; controller?: SavedController; capabilities?: ControllerCapability[]; capability?: ControllerCapability; policy?: ControlPolicy; channel?: CapabilityChannel }
const palette = GRAPH_COLORS.map(([color])=>color);
const BINARY_AXIS: CurveAxis = { label: 'Output state', min: 0, max: 1, ticks: [0, 1], formatTick: value => value >= 0.5 ? 'ON' : 'OFF' };
const X_AXIS: CurveAxis = { label: 'Time of day', min: 0, max: 24, unit: 'hours', ticks: [0, 3, 6, 9, 12, 15, 18, 21, 24], formatTick: v => `${String(v === 24 ? 0 : v).padStart(2, '0')}:00` };
/** Render control editor page using the supplied properties and local state. */
const ControlEditorPage: React.FC = () => {
    const { capabilityId } = useParams<{ capabilityId: string }>(); const location = useLocation(); const navigate = useNavigate(); const [search] = useSearchParams();
    const route = location.state as RouteState | null;
    const controller = route?.controller;
    const controllerDeviceId = controller?.deviceId;
    const [events,setEvents]=useState<EventDefinitions>({});
    useEffect(()=>{let active=true;if(controllerDeviceId)void ControllerSynchronizationStore.load(controllerDeviceId).then(snapshot=>{if(active)setEvents(EventDraftStore.get(controllerDeviceId)??parseEvents(snapshot?.configuration.configuration?.events));});return()=>{active=false;};},[controllerDeviceId,location.key]);
    const controllerAddress = controller?.address;
    const controllerHttpPort = controller?.httpPort;
    const [aquariumTime, setAquariumTime] = useState<Date | null>(null);
    const editorPrefix = `/control-editor/${encodeURIComponent(capabilityId ?? '')}`;
    const isActiveEditorRoute = location.pathname === editorPrefix || location.pathname.startsWith(editorPrefix + '/');
    // Use the controller's schedule-adjusted clock for the curve NOW marker.
    // Anchor the controller timestamp to the phone's monotonic passage of time between refreshes.
    useEffect(() => {
        if (!isActiveEditorRoute || !controllerDeviceId || !controllerAddress || controllerHttpPort == null) return;
        let active = true;
        let baseScheduleUnix = 0;
        let basePhoneMillis = 0;
        /** Refresh. */
        const refresh = async () => {
            if (!controllerDeviceId || !controllerAddress || controllerHttpPort == null) { setAquariumTime(null); return; }
            try {
                const session = await ControllerSessionStore.load(controllerDeviceId);
                if (!session) return;
                const status = await getTimeStatus(controllerAddress, controllerHttpPort, session.sessionToken);
                if (!active || !status.clock_valid) return;
                baseScheduleUnix = status.schedule_unix_time;
                basePhoneMillis = performance.now();
                setAquariumTime(new Date(baseScheduleUnix * 1000));
            } catch (error) {
                console.warn('[Prakiva] Could not refresh aquarium clock for curve editor:', error);
            }
        };
        const stopRefresh = startPolling(refresh, 60_000);
        const stopTicks = startPolling(() => {
            if (!active || !baseScheduleUnix) return;
            setAquariumTime(new Date((baseScheduleUnix + (performance.now() - basePhoneMillis) / 1000) * 1000));
        }, 5_000);
        return () => { active = false; stopRefresh(); stopTicks(); };
    }, [controllerDeviceId, controllerAddress, controllerHttpPort, isActiveEditorRoute]);
    /** Invoke manual operation using capabilityId, channelId. */
    const invokeManualOperation = async (capabilityId: string, channelId: string) => {
        if (!controller) throw new Error('Controller connection is unavailable.');
        const session = await ControllerSessionStore.load(controller.deviceId);
        if (!session) throw new Error('Controller session is unavailable. Please log in again.');
        await invokeActuatorProcedure(controller.address, controller.httpPort, session.sessionToken, capabilityId, channelId);
    };
    /** Read execution state using capabilityId, channelId. */
    const readExecutionState = async (capabilityId: string, channelId: string): Promise<'IDLE' | 'RUNNING'> => {
        if (!controller) throw new Error('Controller connection is unavailable.');
        const session = await ControllerSessionStore.load(controller.deviceId);
        if (!session) throw new Error('Controller session is unavailable. Please log in again.');
        return getActuatorExecutionState(controller.address, controller.httpPort, session.sessionToken, capabilityId, channelId);
    };
    const availableCapabilities = route?.capabilities ?? (route?.capability ? [route.capability] : []);
    const resourceInputs = (controller ? ResourceDraftStore.get(controller.deviceId) : null) ?? route?.resources ?? {};
    const functionInputs = (controller ? FunctionDraftStore.get(controller.deviceId) : null) ?? route?.functions ?? {};
    const sensorInputs = { ...route?.sensorSources, ...(controller ? SensorSourceConfigurationStore.getAll(controller.deviceId) : {}) };
    const thresholdSensors = configuredThresholdSensors(ControlConfigurationStore.load(), availableCapabilities, route?.sensorDeclarations ?? [], sensorInputs, resourceInputs, functionInputs);
    const parent = availableCapabilities.find(c => c.id === capabilityId);
    const channelId = search.get('channel');
    const selectedChannel = route?.channel ?? parent?.channels.find(c => c.id === channelId);
    const capability = useMemo(() => channelId && parent && selectedChannel
        ? { ...parent, id: `${parent.id}.${selectedChannel.id}`, name: selectedChannel.label, channels: [selectedChannel] }
        : (route && route.capability?.id === capabilityId ? route.capability : parent),
    [channelId, parent, selectedChannel, route, capabilityId]);
    // Snapshot this editor's own configuration when its route becomes active.
    // Other pending changes (such as sensor widget selections) are outside this scope.
    const editorBaseline = useRef<ReturnType<typeof ControlConfigurationStore.getControlEditorSnapshot> | null>(null);
    const editorActive = useRef(false);
    const editorCapabilityId = capability?.id;
    const hasEditorChanges = useCallback(() => {
        if (!editorActive.current || !editorCapabilityId || !editorBaseline.current) return false;
        return JSON.stringify(ControlConfigurationStore.getControlEditorSnapshot(editorCapabilityId)) !== JSON.stringify(editorBaseline.current);
    }, [editorCapabilityId]);
    const [policies, setPolicies] = useState<Record<string, ControlPolicy>>(() => ControlConfigurationStore.getChannelPolicies());
    const [colors, setColors] = useState<Record<string, string>>(() => ControlConfigurationStore.getChannelColors());
    const readCurves = useCallback((): CurveDefinition[] => {
        if (!capability) return [];
        try {
            const saved = ControlConfigurationStore.getControl(capability.id).curves;
            if (Array.isArray(saved) && saved.length) return saved as CurveDefinition[];
        } catch { /* The store reports malformed data; retain safe editor defaults. */ }
        const currentPolicies = ControlConfigurationStore.getChannelPolicies();
        const currentColors = ControlConfigurationStore.getChannelColors();
        return capability.channels.filter(c => c.valueType === 'analog' && currentPolicies[channelPolicyKey(capability.id, c.id)] === 'analog_curve').map((c, i) => ({ id: c.id, label: c.label, color: currentColors[channelPolicyKey(capability.id, c.id)] ?? palette[i % palette.length], points: [{ x: 0, y: c.min ?? 0 }, { x: 7, y: c.min ?? 0 }, { x: 10, y: c.max ?? 100 }, { x: 16, y: c.max ?? 100 }, { x: 20, y: c.min ?? 0 }, { x: 24, y: c.min ?? 0 }] }));
    }, [capability]);
    const [curves, setCurves] = useState<CurveDefinition[]>(readCurves);
    const [selectedAnalogChannel, setSelectedAnalogChannel] = useState<string>(() => capability?.channels.find(c => c.valueType === 'analog')?.id ?? '');
    const [fixedModes, setFixedModes] = useState<Record<string, boolean>>(() => {
        const modes = capability ? ControlConfigurationStore.getControl(capability.id).workspace?.fixedValueModes : undefined;
        return modes && typeof modes === 'object' && !Array.isArray(modes) ? modes as Record<string, boolean> : {};
    });
    const [selectedBinaryChannel, setSelectedBinaryChannel] = useState<string>(() => capability?.channels.find(c => c.valueType === 'binary')?.id ?? '');
    const controlId = capability ? `control_${capability.id}` : '';
    const [customProfiles, setCustomProfiles] = useState<ControlProfile[]>(() => capability
        ? ControlProfileStore.getCustomProfiles(controlId, capability.id, capability.channels)
        : []);
    const [inlineConfigs, setInlineConfigs] = useState<Record<string, Record<string, unknown>>>(() => capability ? ControlConfigurationStore.getControl(capability.id).inlineConfigurations : {});
    const [selectedProfile, setSelectedProfile] = useState('');
    const [profileName, setProfileName] = useState('');
    const [profileNotice, setProfileNotice] = useState("Profiles are part of this control configuration and are included when you save this editor.");
    const [leaveAlertOpen, setLeaveAlertOpen] = useState(false);
    const [leaveError, setLeaveError] = useState('');
    const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);

    useIonViewWillEnter(() => {
        editorActive.current = true;
        editorBaseline.current = capability ? ControlConfigurationStore.getControlEditorSnapshot(capability.id) : null;
        setLeaveAlertOpen(false); setLeaveError(''); setPendingLeave(null);
        setPolicies(ControlConfigurationStore.getChannelPolicies());
        setColors(ControlConfigurationStore.getChannelColors());
        setCurves(readCurves());
        if (capability) {
            const control = ControlConfigurationStore.getControl(capability.id);
            setInlineConfigs(control.inlineConfigurations);
            const modes = control.workspace?.fixedValueModes;
            setFixedModes(modes && typeof modes === 'object' && !Array.isArray(modes) ? modes as Record<string, boolean> : {});
            setCustomProfiles(ControlProfileStore.getCustomProfiles(controlId, capability.id, capability.channels));
        }
        setSelectedProfile(''); setProfileName('');
    }, [capability, controlId, readCurves]);
    useIonViewWillLeave(() => {
        editorActive.current = false;
        setLeaveAlertOpen(false); setLeaveError(''); setPendingLeave(null);
    }, []);

    useEffect(() => {
        /** On before unload using event. */
        const onBeforeUnload = (event: BeforeUnloadEvent) => {
            if (!hasEditorChanges()) return;
            event.preventDefault();
            event.returnValue = '';
        };
        window.addEventListener('beforeunload', onBeforeUnload);
        return () => window.removeEventListener('beforeunload', onBeforeUnload);
    }, [hasEditorChanges]);

    // IonRouterOutlet keeps inactive pages mounted. Only the page currently
    // visible may register global back-navigation handlers.
    useEffect(() => {
        if (!location.pathname.startsWith('/control-editor/')) return;
        /** On hardware back using event. */
        const onHardwareBack = (event: Event) => {
            if (!editorActive.current) return;
            const backEvent = event as CustomEvent<{ register: (priority: number, handler: () => void) => void }>;
            backEvent.detail?.register(101, () => {
                /** Leave. */
                const leave = () => { editorActive.current = false; navigate(-1); };
                if (hasEditorChanges()) {
                    setPendingLeave(() => leave);
                    setLeaveAlertOpen(true);
                } else leave();
            });
        };
        document.addEventListener('ionBackButton', onHardwareBack);
        return () => document.removeEventListener('ionBackButton', onHardwareBack);
    }, [location.pathname, navigate, hasEditorChanges]);

    useEffect(() => {
        if (!location.pathname.startsWith('/control-editor/')) return;
        /** On browser back using event. */
        const onBrowserBack = (event: PopStateEvent) => {
            if (!hasEditorChanges()) return;
            event.stopImmediatePropagation();
            // Restore the current entry while the user decides. The intended
            // destination is now two entries back (the attempted pop + this push).
            window.history.pushState(window.history.state, '', `${location.pathname}${location.search}${location.hash}`);
            setPendingLeave(() => () => navigate(-2));
            setLeaveAlertOpen(true);
        };
        window.addEventListener('popstate', onBrowserBack, true);
        return () => window.removeEventListener('popstate', onBrowserBack, true);
    }, [location.pathname, location.search, location.hash, navigate, hasEditorChanges]);

    const displayName = useMemo(() => {
        try {
            const labels = ControlConfigurationStore.getCapabilityLabels();
            return (capability ? labels[capability.id]?.trim() : undefined)
                || capability?.name
                || 'Control';
        } catch {
            return capability?.name || 'Control';
        }
    }, [capability]);
    // IonRouterOutlet retains the editor while another page is becoming active.
    // Its route state may already be cleared during that transition, so do not
    // render a missing-capability error for an editor page that is no longer active.
    const isActiveControlEditorRoute = location.pathname.startsWith('/control-editor/');
    if (!isActiveControlEditorRoute) return <IonPage />;

    if (!capability) return <IonPage><IonContent className="ion-padding"><IonText color="danger">Capability not found.</IonText><IonButton onClick={() => navigate('/controller-dashboard')}>Return</IonButton></IonContent></IonPage>;
    const analogChannels = capability.channels.filter(c => c.valueType === 'analog' && policies[channelPolicyKey(capability.id, c.id)] === 'analog_curve');
    const binaryCurveChannels = capability.channels.filter(c => c.valueType === 'binary' && policies[channelPolicyKey(capability.id, c.id)] === 'binary_curve');
    // Inline policy editors also apply to numeric actuator channels (for example,
    // a remote actuator using manual ON/OFF or sensor thresholds).
    const inlinePolicyChannels = capability.channels.filter(c => {
        const policy = policies[channelPolicyKey(capability.id, c.id)];
        return (c.valueType !== 'trigger' || policy === 'event_control') && !!policy && policy !== 'analog_curve' && policy !== 'binary_curve';
    });
    const binaryCurves: CurveDefinition[] = binaryCurveChannels.map(channel => {
        const saved = inlineConfigs[channel.id]?.curve as CurveDefinition | undefined;
        return {
            id: channel.id, label: channel.label,
            color: colors[channelPolicyKey(capability.id, channel.id)] ?? (saved?.color && saved.color !== '#22c55e' ? saved.color : 'var(--prakiva-binary-curve-color, #22c55e)'),
            points: Array.isArray(saved?.points) ? saved.points.map(point => ({ ...point })) : [
                { x: 0, y: 0 }, { x: 7, y: 0 }, { x: 10, y: 1 }, { x: 17, y: 0 }, { x: 24, y: 0 },
            ],
        };
    });
    const activeBinaryChannel = binaryCurveChannels.find(c => c.id === selectedBinaryChannel) ?? binaryCurveChannels[0];
    const activeBinaryCurve = binaryCurves.find(c => c.id === activeBinaryChannel?.id);
    /** Update binary curve using changed. */
    const updateBinaryCurve = (changed: CurveDefinition[]) => {
        if (!activeBinaryChannel) return;
        const nextCurve = changed.find(curve => curve.id === activeBinaryChannel.id);
        if (!nextCurve) return;
        setInlineConfigs(current => {
            const next = { ...current, [activeBinaryChannel.id]: { ...(current[activeBinaryChannel.id] ?? {}), curve: nextCurve } };
            ControlConfigurationStore.saveInlineConfigurations(capability.id, next);
            return next;
        });
        setSelectedProfile(''); setProfileName('');
    };
    // Trigger channels invoke procedures, not binary hardware outputs.
    // Keep their editor separate so they never fall through the binary editor path.
    const triggerChannels = capability.channels.filter(c => c.valueType === 'trigger' &&
        policies[channelPolicyKey(capability.id, c.id)] === 'trigger');
    const analogGroups = Object.values(analogChannels.reduce<Record<string, typeof analogChannels>>((groups, channel) => { const key = `${channel.unit ?? ''}|${channel.min ?? 0}|${channel.max ?? 100}`; (groups[key] ??= []).push(channel); return groups; }, {}));
    /** Axis for using group. */
    const axisFor = (group: typeof analogChannels): CurveAxis => { const min = group[0]?.min ?? 0, max = group[0]?.max ?? 100; return { label: group[0]?.unit ? `Output (${group[0].unit})` : 'Output', min, max, unit: group[0]?.unit, ticks: [min, min + (max - min) * .25, min + (max - min) * .5, min + (max - min) * .75, max] }; };
    /** Save curves using next. */
    const saveCurves = (next: CurveDefinition[]) => { setCurves(next); ControlConfigurationStore.saveCurves(capability.id, next); };
    const activeAnalogChannel = analogChannels.find(c => c.id === selectedAnalogChannel) ?? analogChannels[0];
    const activeAnalogCurve = activeAnalogChannel ? curves.find(c => c.id === activeAnalogChannel.id) : undefined;
    /** Set fixed mode using channelId, enabled. */
    const setFixedMode = (channelId: string, enabled: boolean) => {
        const next = { ...fixedModes, [channelId]: enabled };
        setFixedModes(next);
        const workspace = ControlConfigurationStore.getControl(capability.id).workspace ?? {};
        ControlConfigurationStore.saveWorkspace(capability.id, { ...workspace, fixedValueModes: next });
        if (enabled) {
            const channel = analogChannels.find(item => item.id === channelId);
            const current = curves.find(item => item.id === channelId);
            if (channel) {
                const value = current?.points.length && current.points.every(point => Math.abs(point.y - current.points[0].y) < 1e-7)
                    ? current.points[0].y : (channel.min ?? 0);
                const curve = { id: channelId, label: channel.label, color: current?.color ?? '#3a9d82', points: [{ x: 0, y: value }, { x: 24, y: value }] };
                saveCurves([...curves.filter(item => item.id !== channelId), curve]);
            }
        }
    };
    /** Update fixed value using channelId, value. */
    const updateFixedValue = (channelId: string, value: number) => {
        const channel = analogChannels.find(item => item.id === channelId);
        if (!channel) return;
        const existing = curves.find(item => item.id === channelId);
        saveCurves([...curves.filter(item => item.id !== channelId), {
            id: channelId, label: channel.label, color: existing?.color ?? '#3a9d82',
            points: [{ x: 0, y: value }, { x: 24, y: value }],
        }]);
        setSelectedProfile(''); setProfileName('');
    };
    /** Load profile using value. */
    const loadProfile = (value: string) => {
        const profile = customProfiles.find(item => item.profileId === value);
        if (!profile) return;

        const nextCurves = [...curves];
        const nextInline = { ...inlineConfigs };
        const nextPolicies = { ...policies };
        let restored = 0;
        for (const savedChannel of profile.channels) {
            const channel = capability.channels.find(candidate => candidate.id === savedChannel.channelId);
            if (!channel) continue;
            const policy = savedChannel.policy as ControlPolicy;
            if (!channel.supportedPolicies.includes(policy)) continue;
            if (channel.supportedPolicies.includes(policy)) {
                nextPolicies[channelPolicyKey(capability.id, channel.id)] = policy;
                try { ControlConfigurationStore.setChannelPolicy(capability.id, channel.id, policy); } catch (error) { console.error('Could not restore channel policy.', error); }
            }
            const config = savedChannel.configuration ?? {};
            // The policy determines the editor's state owner. A binary_curve
            // also contains a `curve`, but it belongs in inlineConfigurations,
            // not in the analogue curves collection.
            if (policy === 'analog_curve') {
                const curve = (config as { curve?: CurveDefinition | null }).curve;
                if (curve && Array.isArray(curve.points)) {
                    const normalized = { ...curve, id: channel.id, label: channel.label, points: curve.points.map(point => ({ ...point })) };
                    const existingIndex = nextCurves.findIndex(item => item.id === channel.id);
                    if (existingIndex >= 0) nextCurves[existingIndex] = normalized; else nextCurves.push(normalized);
                    restored += 1;
                }
            } else {
                nextInline[channel.id] = JSON.parse(JSON.stringify(config)) as Record<string, unknown>;
                restored += 1;
            }
        }
        if (!restored) { setProfileNotice('This profile has no channel configurations compatible with this control.'); return; }
        setPolicies(nextPolicies); setInlineConfigs(nextInline); setCurves(nextCurves);
        try {
            ControlConfigurationStore.saveCurves(capability.id, nextCurves);
            ControlConfigurationStore.saveInlineConfigurations(capability.id, nextInline);
        } catch (error) { console.error('Could not restore profile configuration.', error); }
        setSelectedProfile(value); setProfileName(profile.name);
        setProfileNotice(`Loaded ${profile.name}. Save when leaving this editor to retain the loaded profile.`);
    };
    /** Save profile. */
    const saveProfile = () => {
        const invalidTrigger = Object.entries(inlineConfigs).find(([, config]) => !validateTriggerRangeConfiguration(config).valid);
        if (invalidTrigger) { setProfileNotice(validateTriggerRangeConfiguration(invalidTrigger[1]).message ?? 'Correct the trigger range before saving a profile.'); return; }
        const name = profileName.trim();
        if (!name) { setProfileNotice('Enter a name for the profile first.'); return; }
        const snapshot: ControlProfile = {
            profileId: `custom:${controlId}:${name}`, controlId, capabilityId: capability.id, name, source: 'custom',
            channels: capability.channels.map(channel => {
                const policy = policies[channelPolicyKey(capability.id, channel.id)] ?? 'unassigned';
                const configuration = policy === 'analog_curve'
                    ? { curve: curves.find(curve => curve.id === channel.id) ?? null }
                    : { ...(inlineConfigs[channel.id] ?? {}) };
                return { channelId: channel.id, policy, configuration };
            }),
        };
        const next = [...customProfiles.filter(profile => profile.name.toLowerCase() !== name.toLowerCase()), snapshot];
        try { ControlProfileStore.saveCustomProfiles(controlId, capability.id, next); setCustomProfiles(next); setSelectedProfile(snapshot.profileId); setProfileName(name); setProfileNotice(`Added profile “${name}” to the working configuration. Save when leaving this editor to persist it.`); }
        catch { setProfileNotice('Could not save the profile locally.'); }
    };
    /** Delete profile. */
    const deleteProfile = () => {
        const selected = customProfiles.find(profile => profile.profileId === selectedProfile);
        if (!selected) return;
        const next = customProfiles.filter(profile => profile.profileId !== selected.profileId);
        try { ControlProfileStore.saveCustomProfiles(controlId, capability.id, next); setCustomProfiles(next); setSelectedProfile(''); setProfileNotice(`Removed profile “${selected.name}” from the working configuration. Save when leaving this editor to persist the change.`); }
        catch { setProfileNotice('Could not delete the profile.'); }
    };
    /** Update active curve using changed. */
    const updateActiveCurve = (changed: CurveDefinition[]) => {
        if (!activeAnalogChannel) return;
        saveCurves(curves.map(c => c.id === activeAnalogChannel.id ? (changed.find(x => x.id === c.id) ?? c) : c));
        setSelectedProfile(''); setProfileName('');
    };
    /** Save color using channelId, color. */
    const saveColor = (channelId: string, color: string) => { const key = channelPolicyKey(capability.id, channelId); const next = { ...colors, [key]: color }; setColors(next); ControlConfigurationStore.setChannelColor(capability.id, channelId, color); setCurves(current => current.map(c => c.id === channelId ? { ...c, color } : c)); };
    /** Request back. */
    const requestBack = () => {
        /** Leave. */
        const leave = () => { editorActive.current = false; navigate(-1); };
        if (hasEditorChanges()) {
            setPendingLeave(() => leave);
            setLeaveAlertOpen(true);
            return;
        }
        leave();
    };
    /** Leave after save. */
    const leaveAfterSave = () => {
        try {
            const invalidTrigger = Object.entries(inlineConfigs).find(([, config]) => !validateTriggerRangeConfiguration(config).valid);
            if (invalidTrigger) {
                setLeaveError(validateTriggerRangeConfiguration(invalidTrigger[1]).message ?? 'Correct the trigger range before saving.');
                return false;
            }
            const thresholdError = validateThresholdConfigurations(ControlConfigurationStore.load(), thresholdSensors, (controller ? ResourceDraftStore.get(controller.deviceId) : null) ?? route?.resources ?? {});
            if (thresholdError) { setLeaveError(thresholdError); return false; }
            const commandError=validateResourceValuePolicies(ControlConfigurationStore.load(),(controller?ResourceDraftStore.get(controller.deviceId):null)??route?.resources??{},(controller?FunctionDraftStore.get(controller.deviceId):null)??route?.functions??{});
            if(commandError){setLeaveError(commandError);return false;}
            validateEventPolicies(events,ControlConfigurationStore.load());
            ControlConfigurationStore.save();
            editorBaseline.current = ControlConfigurationStore.getControlEditorSnapshot(capability.id);
            editorActive.current = false;
            if (route?.controller?.deviceId) markLocalConfigurationPending(route.controller.deviceId);
            setLeaveAlertOpen(false);
            const action = pendingLeave;
            setPendingLeave(null);
            action?.();
            return true;
        } catch (error) {
            setLeaveError(error instanceof Error ? error.message : 'Could not save configuration.');
            return false;
        }
    };
    /** Leave after discard. */
    const leaveAfterDiscard = () => {
        try {
            if (capability && editorBaseline.current) {
                ControlConfigurationStore.restoreControlEditorSnapshot(capability.id, editorBaseline.current);
            }
            editorActive.current = false;
            setLeaveAlertOpen(false);
            const action = pendingLeave;
            setPendingLeave(null);
            action?.();
            return true;
        } catch (error) {
            setLeaveError(error instanceof Error ? error.message : 'Could not discard changes.');
            return false;
        }
    };
    // Structural policy and transport selection now live exclusively in Controls.
    // This page retains the operational policy editors and profiles.
    return <IonPage className="settings-page control-policy-page"><IonHeader><IonToolbar><IonButtons slot="start"><IonButton fill="clear" onClick={requestBack} aria-label="Back to dashboard"><IonIcon slot="icon-only" icon={arrowBack} /></IonButton></IonButtons><IonTitle>{displayName}</IonTitle></IonToolbar></IonHeader><IonContent><main className="settings-shell">
            <SettingsHero controller={controller?.name ?? 'PRAKIVA'} title={displayName} description="Define how each channel responds to time, events and current readings." icon={optionsOutline}/>
            <SettingsSummary compact items={[{label:'Scope',value:channelId?'Selected channel':'All channels'},{label:'Channels',value:capability.channels.length},{label:'Configuration',value:'Save locally, then Apply'}]}/>
            <SettingsNotice>Policy commands are normalized to 0-1. Binary channels treat zero as OFF and positive values as ON. Destinations are configured in Controls.</SettingsNotice>
            <SettingsSection title="Profiles" description="Save and reuse this control configuration." icon={layersOutline} collapsible>
                <IonItem><IonLabel position="stacked">Profile</IonLabel>
                    <IonSelect interface="popover" value={selectedProfile} placeholder={customProfiles.length ? 'Select a profile' : 'No saved profiles'} onIonChange={e => loadProfile(String(e.detail.value ?? ''))}>
                        {customProfiles.map(p => <IonSelectOption key={p.profileId} value={p.profileId}>{p.name}</IonSelectOption>)}
                    </IonSelect>
                </IonItem>
                <IonItem><IonLabel position="stacked">Save as custom profile</IonLabel><IonInput value={profileName} onIonInput={e => setProfileName(e.detail.value ?? '')} placeholder="e.g. My preferred settings" /></IonItem>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                    <IonButton onClick={saveProfile}>Save Profile</IonButton>
                    <IonButton color="danger" fill="outline" disabled={!customProfiles.some(profile => profile.profileId === selectedProfile)} onClick={deleteProfile}>Delete Selected Profile</IonButton>
                </div>
                <IonNote>{profileNotice}</IonNote>
            </SettingsSection>
        {analogChannels.length > 0 && <>
            {analogGroups.map((group, index) => <IonCard className="control-policy-card" key={`${group[0].unit ?? ''}-${group[0].min}-${group[0].max}`}><IonCardContent>
                <h2>{analogGroups.length > 1 ? `${group[0].unit || 'Analogue'} channel group ${index + 1}` : `${displayName} · channel overview`}</h2>
                <p>Read-only overview of all analogue channels, including fixed-value channels.</p>
                <CurveEditor xAxis={X_AXIS} yAxis={axisFor(group)} mode="analog" curves={curves.filter(c => group.some(a => a.id === c.id))} onChange={() => undefined} readOnly selectedCurveId={selectedAnalogChannel} currentTime={aquariumTime} />
                <div className="graph-color-list">{group.map((c,i)=><GraphColorPicker key={c.id} label={c.label} value={colors[channelPolicyKey(capability.id,c.id)]??curves.find(curve=>curve.id===c.id)?.color??palette[i%palette.length]} onChange={color=>saveColor(c.id,color)}/>)}</div>
            </IonCardContent></IonCard>)}
            <IonCard className="control-policy-card curve-individual-card"><IonCardContent>
                <div className="curve-individual-header"><h2>{analogChannels.length > 1 ? 'Individual channel editor' : analogChannels[0].label}</h2>
                <div className={`curve-editor-controls${analogChannels.length > 1 ? '' : ' curve-editor-controls-single'}`}>
                    {analogChannels.length > 1 && <IonItem className="curve-channel-field" lines="none"><IonSelect aria-label="Channel" interface="popover" value={activeAnalogChannel?.id ?? ''} onIonChange={e => setSelectedAnalogChannel(String(e.detail.value))}>{analogChannels.map(c => <IonSelectOption key={c.id} value={c.id}>{c.label}</IonSelectOption>)}</IonSelect></IonItem>}
                    {activeAnalogChannel && <CurvePresentationSwitch knob={!!fixedModes[activeAnalogChannel.id]} onChange={knob => setFixedMode(activeAnalogChannel.id, knob)}/>}
                </div>
                </div>
                <div className={`curve-individual-workspace ${activeAnalogChannel && fixedModes[activeAnalogChannel.id] ? 'is-knob' : 'is-graph'}`}>
                {activeAnalogCurve && activeAnalogChannel && !fixedModes[activeAnalogChannel.id] && <CurveEditor xAxis={X_AXIS} yAxis={axisFor([activeAnalogChannel])} mode="analog" curves={[activeAnalogCurve]} onChange={updateActiveCurve} currentTime={aquariumTime} />}
                {activeAnalogChannel && fixedModes[activeAnalogChannel.id] && <div className="prakiva-fixed-knob-panel">
                    <FixedValueKnob label={activeAnalogChannel.label} min={activeAnalogChannel.min ?? 0} max={activeAnalogChannel.max ?? 100}
                        value={activeAnalogCurve?.points[0]?.y ?? (activeAnalogChannel.min ?? 0)}
                        onChange={value => updateFixedValue(activeAnalogChannel.id, value)} />
                </div>}
                </div>
            </IonCardContent></IonCard>
        </>}
        {binaryCurveChannels.length > 0 && <>
            {binaryCurveChannels.length > 1 && <IonCard className="control-policy-card"><IonCardContent>
                <h2>{displayName} · binary channel overview</h2>
                <p>Read-only overview of all binary schedules in this capability.</p>
                <CurveEditor xAxis={X_AXIS} yAxis={BINARY_AXIS} mode="binary" curves={binaryCurves} onChange={() => undefined} readOnly selectedCurveId={activeBinaryChannel?.id} currentTime={aquariumTime} />
                <div className="graph-color-list">{binaryCurves.map(curve=><GraphColorPicker key={curve.id} label={curve.label} value={curve.color} onChange={color=>{
                    saveColor(curve.id,color);setInlineConfigs(current=>{const next={...current,[curve.id]:{...(current[curve.id]??{}),curve:{...curve,color}}};ControlConfigurationStore.saveInlineConfigurations(capability.id,next);return next;});
                }}/>)}</div>
            </IonCardContent></IonCard>}
            <IonCard className="control-policy-card"><IonCardContent>
                <h2>{binaryCurveChannels.length > 1 ? 'Individual binary channel editor' : binaryCurveChannels[0].label}</h2>
                {binaryCurveChannels.length > 1 && <IonItem><IonLabel position="stacked">Channel</IonLabel>
                    <IonSelect interface="popover" value={activeBinaryChannel?.id ?? ''} onIonChange={e => setSelectedBinaryChannel(String(e.detail.value))}>
                        {binaryCurveChannels.map(channel => <IonSelectOption key={channel.id} value={channel.id}>{channel.label}</IonSelectOption>)}
                    </IonSelect>
                </IonItem>}
                {activeBinaryCurve && <CurveEditor xAxis={X_AXIS} yAxis={BINARY_AXIS} mode="binary" curves={[activeBinaryCurve]} onChange={updateBinaryCurve} title={`Edit ${activeBinaryChannel.label}`} currentTime={aquariumTime} />}
            </IonCardContent></IonCard>
        </>}
        {inlinePolicyChannels.map(c => {
            const key = channelPolicyKey(capability.id, c.id);
            const policy = policies[key];
            return <IonCard className="control-policy-card" key={c.id}><IonCardContent>
                <h2>{c.label}</h2>
                <IonNote>{policy ? POLICY_LABELS[policy] : 'No control surface assigned in Control Settings'}</IonNote>
                {policy && policy !== 'periodic_pulse' && <InlineChannelEditor active={isActiveEditorRoute} events={events} functions={functionInputs} resources={resourceInputs} capabilities={policy === 'threshold_rules' ? thresholdSensors : availableCapabilities} currentTime={aquariumTime} capabilityId={capability.id} channelId={c.id} channelLabel={c.label} policy={policy} unit={c.unit} min={c.min} max={c.max} value={inlineConfigs[c.id]} onChange={value => setInlineConfigs(current => { const next = { ...current, [c.id]: value }; ControlConfigurationStore.saveInlineConfigurations(capability.id, next); return next; })} />}
            </IonCardContent></IonCard>;
        })}
        {triggerChannels.map(c => <IonCard className="control-policy-card" key={c.id}><IonCardContent>
            <h2>{c.label}</h2>
            <IonNote>{POLICY_LABELS.trigger}</IonNote>
            <InlineChannelEditor active={isActiveEditorRoute} events={events} functions={functionInputs} resources={resourceInputs} capabilities={availableCapabilities} currentTime={aquariumTime} capabilityId={capability.id} channelId={c.id} channelLabel={c.label} policy="trigger" onInvoke={controller ? () => invokeManualOperation(capability.id, c.id) : undefined} onReadExecutionState={controller ? () => readExecutionState(capability.id, c.id) : undefined} value={inlineConfigs[c.id]} onChange={value => setInlineConfigs(current => { const next = { ...current, [c.id]: value }; ControlConfigurationStore.saveInlineConfigurations(capability.id, next); return next; })} />
        </IonCardContent></IonCard>)}
    </main></IonContent>
        <IonAlert isOpen={leaveAlertOpen} header="Unsaved changes" message={leaveError || "You have changes that have not been saved. What would you like to do?"} onDidDismiss={() => { setLeaveAlertOpen(false); setLeaveError(''); setPendingLeave(null); }} buttons={[
            { text: 'Save and leave', handler: leaveAfterSave },
            { text: 'Discard and leave', role: 'destructive', handler: leaveAfterDiscard },
            { text: 'Stay', role: 'cancel' },
        ]} />
    </IonPage>;
};
export default ControlEditorPage;
