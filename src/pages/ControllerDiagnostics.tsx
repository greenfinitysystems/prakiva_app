import { useCallback, useEffect, useState } from 'react';
import { IonAlert, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonLabel, IonPage, IonSegment, IonSegmentButton, IonSpinner, IonTitle, IonToolbar } from '@ionic/react';
import { trashOutline, refreshOutline, arrowBack, informationCircleOutline, warningOutline, alertCircleOutline, notificationsOutline, pulseOutline, powerOutline, listOutline, checkmarkCircleOutline, timeOutline, chevronDownOutline } from 'ionicons/icons';
import { useLocation, useNavigate } from 'react-router-dom';
import type { SavedController } from '../models/saved-controller';
import { ControllerSessionStore } from '../services/controller-session-store';
import { controllerRequest } from '../services/controller-api';
import { collectControllerAlerts, readAlertArchive, writeAlertArchive, type AlertRecord } from '../services/controller-alert-archive';
import SystemDiagnosticsPanel from '../components/SystemDiagnosticsPanel';
import DiagnosticsSection, { DiagnosticRows } from '../components/diagnostics/DiagnosticsSection';
import '../theme/skins/default/styles/pages/ControllerDiagnostics.css';

type BootEntry = { elapsed_ms: number; level: string; stage: string; message: string };
type BootLog = { schema_version: number; start_ms: number; boot_timestamp?: number; reset_reason: string; reset_reason_code: number; outcome: string; completed: boolean; truncated: boolean; elapsed_ms?: number; entries: BootEntry[] };
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
function parseBootLog(value: unknown): BootLog {
    if (!isObject(value) || !Array.isArray(value.entries) || typeof value.reset_reason !== 'string' || typeof value.outcome !== 'string' || typeof value.completed !== 'boolean' || typeof value.truncated !== 'boolean') throw new Error('Controller returned an invalid boot log.');
    const entries: BootEntry[] = value.entries.map(entry => {
        if (!isObject(entry) || typeof entry.elapsed_ms !== 'number' || typeof entry.level !== 'string' || typeof entry.stage !== 'string' || typeof entry.message !== 'string') throw new Error('Controller returned an invalid boot log entry.');
        return { elapsed_ms: entry.elapsed_ms, level: entry.level, stage: entry.stage, message: entry.message };
    });
    return { schema_version: Number(value.schema_version ?? 1), start_ms: Number(value.start_ms ?? 0), boot_timestamp: typeof value.boot_timestamp === 'number' ? value.boot_timestamp : undefined, reset_reason: value.reset_reason, reset_reason_code: Number(value.reset_reason_code ?? 0), outcome: value.outcome, completed: value.completed, truncated: value.truncated, elapsed_ms: typeof value.elapsed_ms === 'number' ? value.elapsed_ms : undefined, entries };
}
const timestamp = (seconds?: number) => seconds && seconds > 0 ? new Date(seconds * 1000).toLocaleString() : 'Time unavailable';

const ControllerDiagnostics: React.FC = () => {
    const navigate = useNavigate();
    const controller = (useLocation().state as { controller?: SavedController } | null)?.controller;
    const [activeTab, setActiveTab] = useState<'alerts' | 'boot' | 'system'>('alerts');
    const [alerts, setAlerts] = useState<AlertRecord[]>([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [deleteId, setDeleteId] = useState<number | null>(null);
    const [clearConfirm, setClearConfirm] = useState(false);
    const [bootLog, setBootLog] = useState<BootLog | null>(null);
    const [bootBusy, setBootBusy] = useState(false);
    const [bootError, setBootError] = useState('');
    const [bootLoaded, setBootLoaded] = useState(false);
    const refreshBoot = useCallback(async () => {
        if (!controller) return;
        setBootBusy(true); setBootError('');
        try {
            const session = await ControllerSessionStore.load(controller.deviceId);
            if (!session?.sessionToken) throw new Error('Sign in before reading the boot log.');
            const response = await controllerRequest(controller.address, controller.httpPort, 'get_last_boot_log', { session_token: session.sessionToken });
            setBootLog(response.data.available === false ? null : parseBootLog(response.data.boot_log));
            setBootLoaded(true);
        } catch (failure) { setBootError(failure instanceof Error ? failure.message : 'Boot log retrieval failed.'); }
        finally { setBootBusy(false); }
    }, [controller]);
    const reload = useCallback(() => {
        if (!controller) return;
        try { setAlerts(readAlertArchive(controller.deviceId)); }
        catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to read local alerts.'); }
    }, [controller]);
    const refresh = useCallback(async () => {
        if (!controller) return;
        setBusy(true); setError('');
        try { const count = await collectControllerAlerts(controller); reload(); setNotice(count ? `${count} new alert${count === 1 ? '' : 's'} retrieved.` : 'Up to date. No new alerts.'); }
        catch (failure) { setError(failure instanceof Error ? failure.message : 'Alert retrieval failed.'); reload(); }
        finally { setBusy(false); }
    }, [controller, reload]);
    useEffect(() => { reload(); void refresh(); void refreshBoot(); }, [reload, refresh, refreshBoot]);
    const remove = (id: number | null) => {
        if (!controller) return;
        try {
            const current = readAlertArchive(controller.deviceId);
            const next = id === null ? [] : current.filter(alert => alert.id !== id);
            writeAlertArchive(controller.deviceId, next); setAlerts(next); setError('');
        } catch (failure) { setError(failure instanceof Error ? failure.message : 'Delete failed.'); }
        setDeleteId(null); setClearConfirm(false);
    };
    if (!controller) return <IonPage><IonContent className="ion-padding">Controller context missing. <IonButton onClick={() => navigate('/home')}>Home</IonButton></IonContent></IonPage>;
    const recentAlerts = [...alerts].reverse();
    const bootTone = bootLog?.outcome === 'failed' ? 'error' : bootLog?.outcome === 'warning' ? 'warning' : bootLog?.completed ? 'success' : 'neutral';
    return <IonPage className="diagnostics-page">
        <IonHeader><IonToolbar><IonButtons slot="start"><IonButton fill="clear" aria-label="Back to dashboard" onClick={() => navigate('/controller-dashboard', { state: { controller } })}><IonIcon slot="icon-only" icon={arrowBack}/></IonButton></IonButtons><IonTitle>Diagnostics &amp; Alerts</IonTitle></IonToolbar></IonHeader>
        <IonContent className="diagnostics-content"><div className="diagnostics-shell">
            <header className="diagnostics-hero">
                <div><p className="diagnostics-eyebrow">{controller.name || 'Controller'}</p><h1>Diagnostics</h1><p className="diagnostics-hero-description">Controller activity and system insights.</p></div>
                <span className="diagnostics-hero-icon"><IonIcon icon={pulseOutline} aria-hidden="true"/></span>
            </header>
            <IonSegment className="diagnostics-tabs" value={activeTab} onIonChange={event => setActiveTab(event.detail.value === 'system' ? 'system' : event.detail.value === 'boot' ? 'boot' : 'alerts')} aria-label="Diagnostics sections">
                <IonSegmentButton value="alerts"><IonLabel><IonIcon icon={notificationsOutline} aria-hidden="true"/>Alerts{alerts.length > 0 && <span className="diagnostics-tab-count">{alerts.length}</span>}</IonLabel></IonSegmentButton>
                <IonSegmentButton value="boot"><IonLabel><IonIcon icon={powerOutline} aria-hidden="true"/>Boot log</IonLabel></IonSegmentButton>
                <IonSegmentButton value="system"><IonLabel><IonIcon icon={pulseOutline} aria-hidden="true"/>System</IonLabel></IonSegmentButton>
            </IonSegment>
            {activeTab === 'system' && <SystemDiagnosticsPanel key={controller.deviceId} controller={controller}/>}
            {activeTab === 'boot' && <section className="diagnostics-tab-panel" aria-label="Boot log" aria-busy={bootBusy}>
                <div className="diagnostics-panel-toolbar"><div><h2>Last startup</h2><p>The controller’s most recent boot record</p></div><IonButton className="diagnostics-refresh" fill="outline" size="small" disabled={bootBusy} onClick={() => void refreshBoot()}><IonIcon slot="start" icon={refreshOutline}/>Refresh</IonButton></div>
                {bootBusy && <div className="diagnostics-notice" role="status"><IonSpinner name="crescent"/><span>Reading boot log…</span></div>}
                {bootError && <div className="diagnostics-notice diagnostics-notice-error" role="alert"><IonIcon icon={alertCircleOutline}/><span>{bootError}</span></div>}
                {bootLog ? <>
                    <div className="diagnostics-overview" aria-label="Boot summary">
                        <div><IonIcon icon={powerOutline} aria-hidden="true"/><span>Outcome</span><strong className={`diagnostics-tone-${bootTone}`}>{bootLog.outcome.replace(/_/g, ' ')}</strong></div>
                        <div><IonIcon icon={timeOutline} aria-hidden="true"/><span>Boot duration</span><strong>{bootLog.elapsed_ms === undefined ? 'Not available' : `${(bootLog.elapsed_ms / 1000).toFixed(3)} s`}</strong></div>
                        <div><IonIcon icon={listOutline} aria-hidden="true"/><span>Log entries</span><strong>{bootLog.entries.length}</strong></div>
                    </div>
                    {bootLog.truncated && <div className="diagnostics-notice diagnostics-notice-warning"><IonIcon icon={warningOutline}/><span>The boot log was truncated. Some entries may be missing.</span></div>}
                    <div className="diagnostics-sections">
                        <DiagnosticsSection title="Boot information" icon={informationCircleOutline} description="Reset reason and startup record" initialOpen>
                            <DiagnosticRows rows={[
                                ['Last boot', bootLog.boot_timestamp && bootLog.boot_timestamp >= 1704067200 ? timestamp(bootLog.boot_timestamp) : 'Time unavailable · clock not synchronized'],
                                ['Reset reason', bootLog.reset_reason.replace(/_/g, ' ')], ['Reset reason code', bootLog.reset_reason_code], ['Startup', bootLog.completed ? 'Completed' : 'Incomplete'],
                            ]}/>
                        </DiagnosticsSection>
                        <DiagnosticsSection title="Startup timeline" icon={listOutline} description="Expand to inspect each initialization stage" meta={String(bootLog.entries.length)}>
                            {bootLog.entries.length ? <ol className="diagnostics-timeline">{bootLog.entries.map((entry, index) => {
                                const tone = entry.level === 'error' ? 'error' : entry.level === 'warning' ? 'warning' : 'info';
                                return <li key={`${index}-${entry.elapsed_ms}`} className={`diagnostics-timeline-entry is-${tone}`}>
                                    <span className="diagnostics-timeline-marker"><IonIcon icon={tone === 'error' ? alertCircleOutline : tone === 'warning' ? warningOutline : checkmarkCircleOutline} aria-label={entry.level}/></span>
                                    <div><div className="diagnostics-timeline-heading"><h3>{entry.stage.replace(/_/g, ' ')}</h3><span>+{(entry.elapsed_ms / 1000).toFixed(3)} s</span></div><p>{entry.message}</p></div>
                                </li>;
                            })}</ol> : <p className="diagnostics-muted">No startup entries were recorded.</p>}
                        </DiagnosticsSection>
                    </div>
                    <p className="diagnostics-footnote"><IonIcon icon={informationCircleOutline} aria-hidden="true"/>This read-only record is replaced on the next boot.</p>
                </> : bootLoaded && !bootError && !bootBusy ? <div className="diagnostics-empty"><IonIcon icon={powerOutline} aria-hidden="true"/><h3>No boot log available</h3><p>A startup record will appear here when the controller has one.</p></div> : null}
            </section>}
            {activeTab === 'alerts' && <section className="diagnostics-tab-panel" aria-label="Operational alerts" aria-busy={busy}>
                <div className="diagnostics-panel-toolbar"><div><h2>Alert history</h2><p>{alerts.length ? `${alerts.length} stored record${alerts.length === 1 ? '' : 's'} · newest first` : 'Operational events from this controller'}</p></div><IonButton className="diagnostics-refresh" fill="outline" size="small" disabled={busy} onClick={() => void refresh()}><IonIcon slot="start" icon={refreshOutline}/>Refresh</IonButton></div>
                {busy && <div className="diagnostics-notice" role="status"><IonSpinner name="crescent"/><span>Checking controller alerts…</span></div>}
                {error && <div className="diagnostics-notice diagnostics-notice-error" role="alert"><IonIcon icon={alertCircleOutline}/><span>{error}</span></div>}
                {notice && !busy && !error && <p className="diagnostics-sync-note" role="status"><IonIcon icon={checkmarkCircleOutline} aria-hidden="true"/>{notice}</p>}
                {alerts.length ? <>
                    <div className="diagnostics-history-toolbar"><span>Tap an event to view details</span><IonButton fill="clear" color="danger" size="small" onClick={() => setClearConfirm(true)}><IonIcon slot="start" icon={trashOutline}/>Clear history</IonButton></div>
                    <div className="diagnostics-event-list">{recentAlerts.map(alert => <details key={alert.id} className="diagnostics-event">
                        <summary><span className="diagnostics-event-icon"><IonIcon icon={notificationsOutline} aria-hidden="true"/></span><span className="diagnostics-event-heading"><span className="diagnostics-event-title">{alert.code.replace(/_/g, ' ')}</span><span className="diagnostics-event-time">{timestamp(alert.timestamp)}</span></span><IonIcon className="diagnostics-chevron" icon={chevronDownOutline} aria-hidden="true"/></summary>
                        <div className="diagnostics-event-body"><p className="diagnostics-event-message">{alert.message}</p><DiagnosticRows rows={[
                            ['Source', alert.source], ['Recorded', timestamp(alert.timestamp)], ['Event code', <code>{alert.code.split('_').map((part, index, parts) => <span key={index}>{part}{index < parts.length - 1 && <>_<wbr/></>}</span>)}</code>],
                        ]}/><div className="diagnostics-event-actions"><IonButton fill="clear" color="danger" size="small" aria-label={`Delete ${alert.code}`} onClick={() => setDeleteId(alert.id)}><IonIcon slot="start" icon={trashOutline}/>Delete record</IonButton></div></div>
                    </details>)}</div>
                </> : !busy && !error ? <div className="diagnostics-empty"><IonIcon icon={notificationsOutline} aria-hidden="true"/><h3>No stored alerts</h3><p>New controller events will appear here. Refresh to check for updates.</p></div> : null}
                <p className="diagnostics-footnote"><IonIcon icon={informationCircleOutline} aria-hidden="true"/>History is stored on this device. Deleting a record does not resolve an active fault.</p>
            </section>}
        </div>
        <IonAlert isOpen={deleteId !== null} onDidDismiss={() => setDeleteId(null)} header="Delete alert?" message="Delete this locally stored record?" buttons={[{ text: 'Cancel', role: 'cancel' }, { text: 'Delete', role: 'destructive', handler: () => remove(deleteId) }]}/>
        <IonAlert isOpen={clearConfirm} onDidDismiss={() => setClearConfirm(false)} header="Clear alert history?" message="Delete all locally stored alerts for this controller?" buttons={[{ text: 'Cancel', role: 'cancel' }, { text: 'Clear', role: 'destructive', handler: () => remove(null) }]}/>
        </IonContent>
    </IonPage>;
};
export default ControllerDiagnostics;
