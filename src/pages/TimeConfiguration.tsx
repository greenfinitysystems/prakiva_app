/**
 * PRAKIVA — TimeConfiguration
 * Page-level presentation and interaction for time configuration.
 */
import { useCallback, useEffect, useState } from 'react';
import { IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonInput, IonItem, IonLabel, IonPage, IonSpinner, IonText, IonTitle, IonToolbar } from '@ionic/react';
import { refreshOutline, timeOutline, syncOutline, calendarOutline, informationCircleOutline } from 'ionicons/icons';
import { SettingsHero, SettingsSection, SettingsNotice, SettingsSummary, SettingsRows } from '../components/settings/SettingsLayout';
import { useLocation, useNavigate } from 'react-router-dom';
import type { SavedController } from '../models/saved-controller';
import {
    getTimeStatus, setScheduleOffset,
    syncTimeFromNtp, syncTimeFromPhone, validateOwnerSession,
    type TimeStatus,
} from '../services/controller-api';
import { ControllerSessionStore } from '../services/controller-session-store';


/** Data contract for page state. */
interface PageState { controller?: SavedController }

/** Format date using unixSeconds. */
function formatDate(unixSeconds: number): string {
    if (!unixSeconds || !Number.isFinite(unixSeconds)) return 'Not available';
    return new Date(unixSeconds * 1000).toLocaleString();
}

/** Source label using source. */
function sourceLabel(source: string): string {
    if (source === 'phone') return 'Phone';
    if (source === 'ntp') return 'Internet time';
    return 'Not synchronized';
}

/** Render time configuration using the supplied properties and local state. */
const TimeConfiguration: React.FC = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const controller = (location.state as PageState | null)?.controller;
    const [status, setStatus] = useState<TimeStatus | null>(null);
    const [offsetInput, setOffsetInput] = useState('0');
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');

    const loadStatus = useCallback(async (showSpinner = true) => {
        if (!controller) { navigate('/home', { replace: true }); return; }
        if (showSpinner) setLoading(true);
        setError('');
        try {
            const session = await ControllerSessionStore.load(controller.deviceId);
            if (!session) {
                navigate('/controller-login', { replace: true, state: { controller, returnTo: '/time-configuration' } });
                return;
            }
            const valid = await validateOwnerSession(controller.address, controller.httpPort, session.sessionToken);
            if (!valid) {
                await ControllerSessionStore.clear(controller.deviceId);
                navigate('/controller-login', { replace: true, state: { controller, returnTo: '/time-configuration' } });
                return;
            }
            const result = await getTimeStatus(controller.address, controller.httpPort, session.sessionToken);
            setStatus(result);
            setOffsetInput(String(result.schedule_offset_minutes));
        } catch (e) {
            console.error('[Prakiva] Could not load controller time settings:', e);
            setError('We couldn’t load the time settings. Check the controller connection and try again.');
        } finally {
            if (showSpinner) setLoading(false);
        }
    }, [controller, navigate]);

    useEffect(() => { void loadStatus(); }, [loadStatus]);

    /** Perform using action. */
    const perform = async (action: 'phone' | 'ntp' | 'offset') => {
        if (!controller) return;
        const offset = Number(offsetInput);
        if (action === 'offset' && (!Number.isInteger(offset) || offset < -720 || offset > 720)) {
            setError('Enter a whole number from -720 to +720 minutes.');
            return;
        }
        setBusy(true); setError(''); setNotice('');
        try {
            const session = await ControllerSessionStore.load(controller.deviceId);
            if (!session) {
                navigate('/controller-login', { replace: true, state: { controller, returnTo: '/time-configuration' } });
                return;
            }
            let result: TimeStatus;
            if (action === 'phone') {
                result = await syncTimeFromPhone(controller.address, controller.httpPort, session.sessionToken);
            } else if (action === 'ntp') {
                result = await syncTimeFromNtp(controller.address, controller.httpPort, session.sessionToken);
            } else {
                result = await setScheduleOffset(controller.address, controller.httpPort, session.sessionToken, offset);
            }
            setStatus(result);
            setOffsetInput(String(result.schedule_offset_minutes));
            setNotice(action === 'phone' ? 'Controller clock synchronized from this phone.'
                : action === 'ntp' ? 'Controller clock synchronized using internet time.'
                : 'Aquarium schedule offset saved.');
        } catch (e) {
            console.error('[Prakiva] Could not update controller time:', e);
            setError('We couldn’t update the controller time. Check the connection and try again.');
        } finally {
            setBusy(false);
        }
    };

    if (!controller) return <IonPage><IonContent className="ion-padding">
        <IonText color="danger">Controller context is missing.</IonText>
        <IonButton onClick={() => navigate('/home', { replace: true })}>Go to Home</IonButton>
    </IonContent></IonPage>;

    return <IonPage className="settings-page">
        <IonHeader><IonToolbar><IonButtons slot="start"><IonBackButton defaultHref="/controller-dashboard"/></IonButtons><IonTitle>Time Configuration</IonTitle><IonButtons slot="end"><IonButton fill="clear" aria-label="Refresh time status" onClick={() => void loadStatus()} disabled={loading || busy}><IonIcon icon={refreshOutline}/></IonButton></IonButtons></IonToolbar></IonHeader>
        <IonContent className="settings-content"><div className="settings-shell">
            <SettingsHero controller={controller.name} title="Time & schedules" description="Keep the controller clock accurate and set your schedule offset." icon={timeOutline}/>
            {notice && <SettingsNotice tone="success">{notice}</SettingsNotice>}
            {error && <SettingsNotice tone="error">{error}</SettingsNotice>}
            {loading ? <SettingsNotice loading>Reading controller time…</SettingsNotice> : <>
                <SettingsSummary items={[
                    { label: 'Controller time', value: status?.clock_valid ? formatDate(status.unix_time) : 'Not synchronized', icon: timeOutline },
                    { label: 'Last sync source', value: sourceLabel(status?.sync_source ?? 'none'), icon: syncOutline },
                ]}/>
                {!status?.clock_valid && <SettingsNotice tone="warning">Synchronize the controller clock before relying on time-based schedules.</SettingsNotice>}
                <div className="settings-stack">
                    <SettingsSection title="Synchronize clock" description="Update the controller’s main clock" icon={syncOutline}>
                        <p className="settings-copy">Use your phone’s current time, or synchronize over the internet when the controller is connected to your home Wi-Fi.</p>
                        <div className="settings-actions"><IonButton onClick={() => void perform('phone')} disabled={busy}>{busy ? <IonSpinner name="crescent"/> : <IonIcon slot="start" icon={timeOutline}/>}Sync from phone</IonButton><IonButton fill="outline" onClick={() => void perform('ntp')} disabled={busy || !status?.wifi_sta_connected}>Sync from internet</IonButton></div>
                        {!status?.wifi_sta_connected && <p className="settings-help">Internet time requires an active home Wi-Fi connection.</p>}
                    </SettingsSection>
                    <SettingsSection title="Schedule offset" description="Adjust schedule time without changing the main clock" icon={calendarOutline} collapsible initialOpen>
                        <div className="settings-form"><div className="settings-field"><IonItem lines="none"><IonLabel position="stacked">Time adjustment (minutes)</IonLabel><IonInput disabled={busy} type="number" inputMode="numeric" min="-720" max="720" step="1" value={offsetInput} onIonInput={e => setOffsetInput(e.detail.value ?? '')}/></IonItem><p className="settings-help">Whole numbers from −720 to +720. Examples: 330 = UTC+05:30; −300 = UTC−05:00.</p></div></div>
                        <div className="settings-actions"><IonButton onClick={() => void perform('offset')} disabled={busy}>Save schedule offset</IonButton></div>
                    </SettingsSection>
                    <SettingsSection title="Clock details" description="Synchronization history and backup clock" icon={informationCircleOutline} collapsible>
                        <SettingsRows rows={[
                            ['Last successful synchronization', formatDate(status?.last_sync_unix ?? 0)], ['Backup clock', status?.rtc_available ? 'Detected' : 'Not detected'],
                            ['Wi-Fi station connection', status?.wifi_sta_connected ? 'Connected' : 'Not connected'],
                        ]}/>
                        {!status?.rtc_available && <p className="settings-help">The backup clock is unavailable. Time may need to be set again after a power interruption.</p>}
                    </SettingsSection>
                </div>
                <p className="settings-footnote"><IonIcon icon={informationCircleOutline} aria-hidden="true"/>Clock synchronization and schedule offset changes are saved directly to this controller.</p>
            </>}
        </div></IonContent>
    </IonPage>;
};
export default TimeConfiguration;
