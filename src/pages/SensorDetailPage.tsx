/**
 * PRAKIVA — SensorDetailPage
 * Page-level presentation and interaction for sensor detail page.
 */
import { useEffect, useMemo, useState } from 'react';
import { IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonPage, IonText, IonTitle, IonToolbar } from '@ionic/react';
import { arrowBack, settingsOutline, pulseOutline, informationCircleOutline } from 'ionicons/icons';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import type { SavedController } from '../models/saved-controller';
import type { ControllerCapability, CapabilityChannel, SensorWidgetType } from '../config/controller-capabilities';
import { ControlConfigurationStore } from '../services/control-configuration-store';
import '../theme/styles/pages/SensorDetailPage.css';
import { ControllerSessionStore } from '../services/controller-session-store';
import { controllerRequest } from '../services/controller-api';
import { observeSensorSample, sensorSampleStale, type SensorFreshness } from '../services/sensor-freshness';
import { getCapability, getSensorHistory, type CapabilityReadResult, type SensorHistoryPoint } from '../services/capability-operations';
import SensorWidgetRenderer from '../components/sensor-widgets/SensorWidgetRenderer';
import SensorHistoryChart from '../components/sensor-widgets/SensorHistoryChart';
import SensorCalibrationEditor from '../components/SensorCalibrationEditor';
import { getSensorCalibration } from '../services/sensor-calibration';
import { SettingsHero, SettingsSection, SettingsRows, SettingsNotice, SettingsSummary } from '../components/settings/SettingsLayout';

/** Data contract for sensor route state. */
interface SensorRouteState {
    controller?: SavedController;
    capability?: ControllerCapability;
    channel?: CapabilityChannel;
    capabilities?: ControllerCapability[];
}

/** Data contract for sensor reading state. */
interface SensorReadingState {
    result?: CapabilityReadResult;
    receivedAt?: number;
    error?: string;
}

const POLL_INTERVAL_MS = 2000;
const HISTORY_REFRESH_INTERVAL_MS = 30000;
const HISTORY_POINT_LIMIT = 288;
const INITIAL_HISTORY_DELAY_MS = 250;

/** Render sensor detail page using the supplied properties and local state. */
const SensorDetailPage: React.FC = () => {
    const { capabilityId = '', channelId = '' } = useParams<{ capabilityId: string; channelId: string }>();
    const location = useLocation();
    const navigate = useNavigate();
    const route = location.state as SensorRouteState | null;
    const expectedPath = `/sensor-detail/${encodeURIComponent(capabilityId)}/${encodeURIComponent(channelId)}`;
    const isActiveSensorRoute = location.pathname === expectedPath;
    // Router state is stable during ordinary sensor updates; retain the
    // associated objects rather than recreating references on each render.
    const controller = useMemo(() => route?.controller, [route?.controller]);
    const capability = useMemo(
        () => route?.capability ?? route?.capabilities?.find(item => item.id === capabilityId),
        [route?.capability, route?.capabilities, capabilityId],
    );
    const channel = useMemo(
        () => route?.channel ?? capability?.channels.find(item => item.id === channelId),
        [route?.channel, capability, channelId],
    );
    const [sessionToken, setSessionToken] = useState('');
    const [reading, setReading] = useState<SensorReadingState | null>(null);
    const [freshness, setFreshness] = useState<SensorFreshness | null>(null);
    const [cycleSeconds, setCycleSeconds] = useState(60);
    const [elapsedNow, setElapsedNow] = useState(() => performance.now());
    const [historyPoints, setHistoryPoints] = useState<SensorHistoryPoint[]>([]);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [historyError, setHistoryError] = useState('');
    const [pageError, setPageError] = useState('');
    const [calibrationEditorOpen, setCalibrationEditorOpen] = useState(false);
    const [calibrationReadings, setCalibrationReadings] = useState<{ raw: number; corrected: number } | null>(null);

    const widget: SensorWidgetType = useMemo(() => {
        if (!capability || !channel) return 'none';
        return ControlConfigurationStore.getControl(capability.id).sensorWidgets?.[channel.id] ?? 'none';
    }, [capability, channel]);

    const displayName = useMemo(() => {
        if (!capability) return 'Sensor';
        const labels = ControlConfigurationStore.getCapabilityLabels();
        return labels[capability.id]?.trim() || capability.name;
    }, [capability]);

    useEffect(() => {
        if (!location.pathname.startsWith('/sensor-detail/')) return;
        let active = true;
        /** Load session. */
        const loadSession = async () => {
            if (!controller) {
                setPageError('Controller context is missing. Return to the dashboard and select the sensor again.');
                return;
            }
            try {
                const session = await ControllerSessionStore.load(controller.deviceId);
                if (!active) return;
                if (!session) {
                    setPageError('Your controller session has expired. Please sign in again.');
                    return;
                }
                setSessionToken(session.sessionToken);
            } catch (error) {
                if (active) setPageError(error instanceof Error ? error.message : 'Could not load the controller session.');
            }
        };
        void loadSession();
        return () => { active = false; };
    }, [location.pathname, controller]);

    useEffect(() => {
        if (!isActiveSensorRoute || !controller || !sessionToken) return;
        let active = true;
        setCycleSeconds(60);
        const loadTiming = async () => {
            try {
                const response = await controllerRequest(controller.address, controller.httpPort, 'get_system_timing', { session_token: sessionToken });
                const cycle = response.data.controller_cycle_seconds;
                if (active && typeof cycle === 'number' && Number.isInteger(cycle) && cycle >= 1 && cycle <= 60) setCycleSeconds(cycle);
            } catch { /* Use a conservative supported-cycle allowance when timing is unavailable. */ }
        };
        void loadTiming();
        const timingTimer = window.setInterval(() => { void loadTiming(); }, 60000);
        const ageTimer = window.setInterval(() => setElapsedNow(performance.now()), 1000);
        return () => { active = false; window.clearInterval(timingTimer); window.clearInterval(ageTimer); };
    }, [isActiveSensorRoute, controller, sessionToken]);

    useEffect(() => {
        if (location.pathname !== `/sensor-detail/${encodeURIComponent(capabilityId)}/${encodeURIComponent(channelId)}` ||
            !controller || !capability || !channel || !sessionToken || widget === 'none') return;

        let active = true;
        let inFlight = false;
        let historyInFlight = false;
        let historyStartTimer: number | undefined;
        let historyTimer: number | undefined;
        let historyScheduled = false;
        /** Poll. */
        const poll = async () => {
            if (!active || inFlight) return;
            inFlight = true;
            try {
                const result = await getCapability(
                    controller.address,
                    controller.httpPort,
                    sessionToken,
                    capability.id,
                    channel.id,
                );
                if (!active) return;
                // Publish the live reading before requesting optional calibration data.
                setCalibrationReadings(null);
                setReading({ result, receivedAt: Date.now() });
                const sampleNow = performance.now();
                if (result.available && result.measurementValid && result.value && Number.isFinite(Number(result.value.numericValue))) {
                    setFreshness(previous => observeSensorSample(previous, result.timestamp, sampleNow, result.sample));
                }
                setElapsedNow(sampleNow);
                setPageError('');
                // The calibration endpoint returns raw and corrected values from the
                // controller's acquisition snapshot. Do not infer raw from corrected.
                // On older firmware / unsupported sensors, retain the original gauge.
                let pair: { raw: number; corrected: number } | null = null;
                if (result.rawValue && result.value) {
                    const raw=Number(result.rawValue.numericValue),corrected=Number(result.value.numericValue);
                    if(Number.isFinite(raw)&&Number.isFinite(corrected))pair={raw,corrected};
                } else if (capability.kind === 'sensor' && result.sample === undefined) {
                    try {
                        const calibration = await getSensorCalibration(
                            controller.address, controller.httpPort, sessionToken,
                            capability.id, channel.id,
                        );
                        if (calibration.rawValue !== undefined && calibration.calibratedValue !== undefined) {
                            pair = { raw: calibration.rawValue, corrected: calibration.calibratedValue };
                        }
                    } catch {
                        // Calibration is optional; never break normal sensor polling.
                    }
                }
                if (active) {
                    setCalibrationReadings(pair);

                }
            } catch (error) {
                if (active) {
                    setReading(previous => previous?.result
                        ? { ...previous, error: error instanceof Error ? error.message : 'Sensor read failed.' }
                        : { error: error instanceof Error ? error.message : 'Sensor read failed.' });
                }
            } finally {
                inFlight = false;
                // History must not compete with the initial measurement request.
                // Start even after a failed read so history remains accessible.
                if (active && !historyScheduled) {
                    historyScheduled = true;
                    historyStartTimer = window.setTimeout(() => {
                        void loadHistory();
                        historyTimer = window.setInterval(() => { void loadHistory(); }, HISTORY_REFRESH_INTERVAL_MS);
                    }, INITIAL_HISTORY_DELAY_MS);
                }
            }
        };

        /** Load history. */
        const loadHistory = async () => {
            if (!active || historyInFlight) return;
            historyInFlight = true;
            setHistoryLoading(true);
            try {
                const result = await getSensorHistory(
                    controller.address,
                    controller.httpPort,
                    sessionToken,
                    capability.id,
                    channel.id,
                    HISTORY_POINT_LIMIT,
                );
                if (active) {
                    setHistoryPoints(result.points);
                    setHistoryError('');
                }
            } catch (error) {
                if (active) setHistoryError(error instanceof Error ? error.message : 'Could not load sensor history.');
            } finally {
                historyInFlight = false;
                if (active) setHistoryLoading(false);
            }
        };

        setReading(null);
        setFreshness(null);
        setCalibrationReadings(null);
        setHistoryPoints([]);
        setHistoryError('');
        setHistoryLoading(true);
        void poll();
        const timer = window.setInterval(() => { void poll(); }, POLL_INTERVAL_MS);
        return () => {
            active = false;
            window.clearInterval(timer);
            if (historyStartTimer !== undefined) window.clearTimeout(historyStartTimer);
            if (historyTimer !== undefined) window.clearInterval(historyTimer);
        };
    }, [location.pathname, capabilityId, channelId, controller, capability, channel, sessionToken, widget]);

    // IonRouterOutlet retains inactive pages during transitions. Do not render
    // a missing-context error when this page is no longer the active route.
    if (!isActiveSensorRoute) return <IonPage />;

    if (!controller || !capability || !channel) {
        return <IonPage>
            <IonHeader><IonToolbar>
                <IonButtons slot="start"><IonButton fill="clear" onClick={() => navigate('/controller-dashboard')} aria-label="Back to dashboard"><IonIcon slot="icon-only" icon={arrowBack} /></IonButton></IonButtons>
                <IonTitle>Sensor</IonTitle>
            </IonToolbar></IonHeader>
            <IonContent className="ion-padding"><IonText color="danger">Sensor context is unavailable. Return to the dashboard and select the sensor again.</IonText></IonContent>
        </IonPage>;
    }

    const capabilityValue = reading?.result?.value ? Number(reading.result.value.numericValue) : undefined;
    const numericValue = capabilityValue !== undefined && Number.isFinite(capabilityValue) ? capabilityValue : undefined;
    const available = reading?.result?.available === true;
    const measurementValid = reading?.result?.measurementValid === true && numericValue !== undefined;
    const timestamp = reading?.result?.timestamp && reading.result.timestamp > 0
        ? reading.result.timestamp * 1000
        : reading?.receivedAt;
    const stale = Boolean(reading?.error) || sensorSampleStale(freshness, elapsedNow, cycleSeconds);
    const status: SensorDisplayStatus = !reading
        ? 'loading'
        : reading.error && !reading.result
            ? 'error'
            : !available
                ? 'unavailable'
                : !measurementValid
                    ? 'invalid'
                    : stale ? 'stale' : 'valid';

    return <IonPage className="settings-page">
        <IonHeader><IonToolbar>
            <IonButtons slot="start"><IonButton fill="clear" onClick={() => navigate(-1)} aria-label="Back to dashboard"><IonIcon slot="icon-only" icon={arrowBack} /></IonButton></IonButtons>
            <IonTitle>{displayName}{capability.channels.length > 1 ? ` · ${channel.label}` : ''}</IonTitle>
            <IonButtons slot="end">
                {capability.kind === 'sensor' && <IonButton fill="clear" aria-label="Calibrate sensor" onClick={() => setCalibrationEditorOpen(true)} disabled={!sessionToken}>
                    <IonIcon icon={settingsOutline} />
                </IonButton>}
            </IonButtons>
        </IonToolbar></IonHeader>
        <IonContent className="settings-content sensor-detail-page"><div className="settings-shell">
            <SettingsHero controller={controller.name} title={displayName} description="Live measurements, recent history and sensor calibration." icon={pulseOutline}/>
            {pageError && <SettingsNotice tone="error">{pageError}</SettingsNotice>}
            <SettingsSummary compact items={[
                { label: 'Measurement', value: status.charAt(0).toUpperCase() + status.slice(1) },
                { label: 'Unit', value: channel.unit ?? reading?.result?.unit ?? 'Not specified' },
                { label: 'Updated', value: timestamp ? new Date(timestamp).toLocaleTimeString() : 'Waiting' },
            ]}/>
            <SettingsSection title="Measurement & history" description="Current reading and recorded trends." icon={pulseOutline}>
            <div className="sensor-instrument-enclosure">
                <SensorWidgetRenderer
                widget={widget}
                title={`${displayName}${capability.channels.length > 1 ? ` · ${channel.label}` : ''}`}
                value={measurementValid ? (calibrationReadings?.corrected ?? numericValue) : undefined}
                rawValue={measurementValid && calibrationReadings ? calibrationReadings.raw : undefined}
                unit={channel.unit ?? reading?.result?.unit ?? ''}
                min={channel.min}
                max={channel.max}
                precision={ControlConfigurationStore.getControl(capability.id).sensorPrecision?.[channel.id] ?? 1}
                status={status}
                statusText={reading?.error && reading.result ? 'Refresh failed' : undefined}
                updatedAt={timestamp}
            />
            {widget !== 'none' && <SensorHistoryChart
                title={displayName}
                unit={channel.unit ?? reading?.result?.unit ?? ''}
                points={historyPoints}
                loading={historyLoading}
                error={historyError}
                min={channel.min}
                max={channel.max}
                instrumentStatus={status}
                onCalibrate={capability.kind === 'sensor' && sessionToken ? () => setCalibrationEditorOpen(true) : undefined}
            />}
            </div>
            </SettingsSection>
            <SettingsSection title="Sensor information" description="Measurement range and channel details." icon={informationCircleOutline} collapsible>
                <SettingsRows rows={[
                    ['Channel', channel.label],
                    ['Range', channel.min !== undefined && channel.max !== undefined ? `${channel.min} to ${channel.max} ${channel.unit ?? ''}` : 'Defined by the controller'],
                    ['Measurement status', status],
                ]}/>
            </SettingsSection>
            <SettingsSection title="Calibration" description="Align this sensor with a known reference measurement." icon={settingsOutline} collapsible>
                <p>Capture reference points, inspect the correction and save calibration directly to the controller.</p>
                <IonButton disabled={!sessionToken} onClick={() => setCalibrationEditorOpen(true)}>Open calibration</IonButton>
            </SettingsSection>
            </div>
            <SensorCalibrationEditor
                isOpen={calibrationEditorOpen}
                onDismiss={() => setCalibrationEditorOpen(false)}
                address={controller.address}
                port={controller.httpPort}
                token={sessionToken}
                capabilityId={capability.id}
                channelId={channel.id}
                title={displayName}
                unit={channel.unit}
            />
        </IonContent>
    </IonPage>;
};

/** Data contract for sensor display status. */
type SensorDisplayStatus = 'loading' | 'valid' | 'invalid' | 'unavailable' | 'stale' | 'error';

export default SensorDetailPage;
