/**
 * PRAKIVA — ControllerNetworkAlerts
 * Page-level presentation and interaction for controller network alerts.
 */
import { arrowBack, gitNetworkOutline, locateOutline, timeOutline, informationCircleOutline } from 'ionicons/icons';
import { SettingsHero, SettingsSection, SettingsNotice, SettingsSummary, SettingsRows } from '../components/settings/SettingsLayout';
import { useCallback, useEffect, useState } from 'react';
import { IonButton, IonButtons, IonContent, IonHeader, IonInput, IonItem, IonLabel, IonPage, IonSelect, IonSelectOption, IonTitle, IonToggle, IonToolbar, IonIcon } from '@ionic/react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { SavedController } from '../models/saved-controller';
import { ControllerSessionStore } from '../services/controller-session-store';
import { controllerRequest } from '../services/controller-api';

/** Data contract for monitor status. */
type MonitorStatus = { enabled: boolean; target_mode: 'gateway' | 'custom'; monitor_address: string; interval_cycles: number; interval_seconds: number; controller_cycle_seconds: number; failure_threshold: number; consecutive_failures: number; alert_active: boolean; effective_target: string; monitoring_active: boolean };
/** Render controller network alerts using the supplied properties and local state. */
const ControllerNetworkAlerts: React.FC = () => {
    const navigate = useNavigate();
    const controller = (useLocation().state as { controller?: SavedController } | null)?.controller;
    const [monitor, setMonitor] = useState<MonitorStatus | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const request = useCallback(async (operation: string, fields: Record<string, unknown> = {}) => {
        if (!controller) throw new Error('Controller is unavailable.');
        const session = await ControllerSessionStore.load(controller.deviceId);
        if (!session?.sessionToken) throw new Error('Sign in before accessing controller settings.');
        return controllerRequest(controller.address, controller.httpPort, operation, { session_token: session.sessionToken, ...fields });
    }, [controller]);
    const loadMonitor = useCallback(async () => {
        const result = await request('get_network_monitor');
        setMonitor(result.data as unknown as MonitorStatus);
    }, [request]);
    useEffect(() => { if (!controller) return; void loadMonitor().catch(e => setError(e instanceof Error ? e.message : 'Monitor read failed.')); }, [controller, loadMonitor]);
    /** Save monitor. */
    const saveMonitor = async () => {
        if (!monitor || busy) return;
        if (monitor.target_mode === 'custom' && !/^((25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(25[0-5]|2[0-4]\d|1?\d?\d)$/.test(monitor.monitor_address)) { setError('Enter a valid IPv4 monitor address.'); return; }
        setBusy(true); setError(''); setNotice('');
        try { await request('set_network_monitor', { enabled: monitor.enabled, target_mode: monitor.target_mode, monitor_address: monitor.target_mode === 'custom' ? monitor.monitor_address : '', interval_cycles: monitor.interval_cycles }); await loadMonitor(); setNotice('Monitor settings saved to controller.'); }
        catch (e) { setError(e instanceof Error ? e.message : 'Monitor save failed.'); } finally { setBusy(false); }
    };
    if (!controller) return <IonPage><IonContent className="ion-padding">Controller context missing. <IonButton onClick={() => navigate('/home')}>Home</IonButton></IonContent></IonPage>;
    return <IonPage className="settings-page">
        <IonHeader><IonToolbar><IonButtons slot="start"><IonButton fill="clear" aria-label="Back to dashboard" onClick={() => navigate('/controller-dashboard', { state: { controller } })}><IonIcon slot="icon-only" icon={arrowBack}/></IonButton></IonButtons><IonTitle>Network Monitor</IonTitle></IonToolbar></IonHeader>
        <IonContent className="settings-content"><div className="settings-shell">
            <SettingsHero controller={controller.name} title="Network monitor" description="Monitor connectivity and detect repeated network failures." icon={gitNetworkOutline}/>
            {error && <SettingsNotice tone="error">{error}</SettingsNotice>}
            {notice && <SettingsNotice tone="success">{notice}</SettingsNotice>}
            {!monitor && !error && <SettingsNotice loading>Reading network monitor settings…</SettingsNotice>}
            {monitor && <>
                <SettingsSummary items={[
                    { label: 'Monitor status', value: monitor.alert_active ? 'Failure detected' : monitor.monitoring_active ? 'Monitoring' : 'Inactive', icon: gitNetworkOutline },
                    { label: 'Current target', value: monitor.effective_target || 'Not available', icon: locateOutline },
                ]}/>
                <div className="settings-stack">
                    <SettingsSection title="Monitoring settings" description="Network checks run while connected in station mode" icon={gitNetworkOutline}>
                        <div className="settings-toggle-row"><div><strong>Enable monitoring</strong><p>Check the selected target when the controller is connected to your router.</p></div><IonToggle aria-label="Enable in STA mode" disabled={busy} checked={monitor.enabled} onIonChange={e => setMonitor({ ...monitor, enabled: e.detail.checked })}/></div>
                        <div className="settings-form">
                            <IonItem lines="none"><IonLabel position="stacked">Monitor target</IonLabel><IonSelect disabled={busy} value={monitor.target_mode} onIonChange={e => setMonitor({ ...monitor, target_mode: e.detail.value })}><IonSelectOption value="gateway">DHCP gateway</IonSelectOption><IonSelectOption value="custom">Custom IPv4 address</IonSelectOption></IonSelect></IonItem>
                            {monitor.target_mode === 'custom' && <IonItem lines="none"><IonLabel position="stacked">Monitor IPv4 address</IonLabel><IonInput disabled={busy} inputMode="decimal" placeholder="192.168.1.1" value={monitor.monitor_address} onIonInput={e => setMonitor({ ...monitor, monitor_address: String(e.detail.value ?? '') })}/></IonItem>}
                            <div className="settings-field"><IonItem lines="none"><IonLabel position="stacked">Check interval (controller cycles)</IonLabel><IonInput disabled={busy} type="number" min="1" max="3600" step="1" value={monitor.interval_cycles} onIonInput={e => setMonitor({ ...monitor, interval_cycles: Number(e.detail.value) })}/></IonItem><p className="settings-help">{monitor.interval_cycles * monitor.controller_cycle_seconds} seconds at the current controller cycle. Choose 1–3600 cycles.</p></div>
                        </div>
                        <div className="settings-actions"><IonButton disabled={busy || !Number.isInteger(monitor.interval_cycles) || monitor.interval_cycles < 1 || monitor.interval_cycles > 3600} onClick={() => void saveMonitor()}>{busy ? 'Saving…' : 'Save monitor settings'}</IonButton></div>
                    </SettingsSection>
                    <SettingsSection title="Monitoring details" description="Failure counters and controller timing" icon={timeOutline} collapsible>
                        <SettingsRows rows={[
                            ['Controller cycle', `${monitor.controller_cycle_seconds} s`], ['Effective interval', `${monitor.interval_cycles * monitor.controller_cycle_seconds} s`],
                            ['Failure threshold', monitor.failure_threshold], ['Consecutive failures', monitor.consecutive_failures],
                        ]}/>
                    </SettingsSection>
                </div>
                <p className="settings-footnote"><IonIcon icon={informationCircleOutline} aria-hidden="true"/>These settings are saved directly to the controller. Monitoring is inactive while the controller is in access-point mode.</p>
            </>}
        </div></IonContent>
    </IonPage>;
};
export default ControllerNetworkAlerts;
