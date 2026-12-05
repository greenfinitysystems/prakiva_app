/**
 * PRAKIVA — SystemTimingPage
 * Page-level presentation and interaction for system timing page.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { IonAlert, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonInput, IonItem, IonLabel, IonPage, IonTitle, IonToolbar, useIonViewDidEnter } from '@ionic/react';
import { arrowBack, timerOutline, pulseOutline, gitNetworkOutline, informationCircleOutline } from 'ionicons/icons';
import { SettingsHero, SettingsSection, SettingsNotice, SettingsSummary } from '../components/settings/SettingsLayout';
import { useLocation, useNavigate } from 'react-router-dom';
import type { SavedController } from '../models/saved-controller';
import { ControllerSessionStore } from '../services/controller-session-store';
import { controllerRequest } from '../services/controller-api';

/** Data contract for timing. */
type Timing = {
    controller_cycle_seconds: number;
    minimum_seconds: number;
    maximum_seconds: number;
    remote_sensor_interval_seconds?: number;
    remote_actuator_interval_seconds?: number;
    remote_interval_minimum_seconds?: number;
    remote_interval_maximum_seconds?: number;
};
/** Data contract for draft. */
type Draft = { cycle: number; sensor: number; actuator: number };
/** From timing using t. */
const fromTiming = (t: Timing): Draft => ({ cycle: t.controller_cycle_seconds, sensor: t.remote_sensor_interval_seconds ?? 5, actuator: t.remote_actuator_interval_seconds ?? 5 });

/** Render system timing page using the supplied properties and local state. */
const SystemTimingPage: React.FC = () => {
    const navigate = useNavigate();
    const controller = (useLocation().state as { controller?: SavedController } | null)?.controller;
    const [timing, setTiming] = useState<Timing | null>(null);
    const [draft, setDraft] = useState<Draft>({ cycle: 1, sensor: 5, actuator: 5 });
    const [baseline, setBaseline] = useState<Draft | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [leaveOpen, setLeaveOpen] = useState(false);
    const active = useRef(true);
    const dirty = baseline !== null && JSON.stringify(draft) !== JSON.stringify(baseline);
    const request = useCallback(async (operation: string, fields: Record<string, unknown> = {}) => {
        if (!controller) throw new Error('Controller context is missing.');
        const session = await ControllerSessionStore.load(controller.deviceId);
        if (!session?.sessionToken) throw new Error('Sign in to configure system timing.');
        return controllerRequest(controller.address, controller.httpPort, operation, { session_token: session.sessionToken, ...fields });
    }, [controller]);
    const load = useCallback(async () => {
        const result = await request('get_system_timing');
        const t = result.data as unknown as Timing;
        if (!t || !Number.isInteger(t.controller_cycle_seconds) || !Number.isInteger(t.minimum_seconds) || !Number.isInteger(t.maximum_seconds)) {
            throw new Error('Controller returned invalid system timing settings.');
        }
        if (active.current) { const values = fromTiming(t); setTiming(t); setDraft(values); setBaseline(values); }
    }, [request]);
    useIonViewDidEnter(() => {
        active.current = true;
        setTiming(null); setBaseline(null); setError(''); setNotice('');
        void load().catch(e => { if (active.current) setError(e instanceof Error ? e.message : 'Could not read system timing.'); });
    });
    useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
    const minHttp = timing?.remote_interval_minimum_seconds ?? 1;
    const maxHttp = timing?.remote_interval_maximum_seconds ?? 3600;
    const minCycle = Math.max(1, timing?.minimum_seconds ?? 1);
    const maxCycle = Math.min(60, timing?.maximum_seconds ?? 60);
    const validCycle = Number.isInteger(draft.cycle) && draft.cycle >= minCycle && draft.cycle <= maxCycle;
    const valid = timing !== null && validCycle &&
        Number.isInteger(draft.sensor) && draft.sensor >= minHttp && draft.sensor <= maxHttp &&
        Number.isInteger(draft.actuator) && draft.actuator >= minHttp && draft.actuator <= maxHttp;
    /** Leave. */
    const leave = () => { setLeaveOpen(false); navigate('/controller-dashboard', { state: { controller } }); };
    /** Apply using leaveAfter. */
    const apply = async (leaveAfter: boolean) => {
        if (!valid || busy) return;
        setBusy(true); setError(''); setNotice('');
        try {
            await request('set_system_timing', {
                controller_cycle_seconds: draft.cycle,
                remote_sensor_interval_seconds: draft.sensor,
                remote_actuator_interval_seconds: draft.actuator,
            });
            const result = await request('get_system_timing');
            const verified = result.data as unknown as Timing;
            const values = fromTiming(verified);
            if (JSON.stringify(values) !== JSON.stringify(draft)) throw new Error('Controller timing read-back did not match the requested values.');
            setTiming(verified); setDraft(values); setBaseline(values);
            setNotice('System timing applied and verified.');
            if (leaveAfter) leave();
        } catch (e) { setLeaveOpen(false); setError(e instanceof Error ? e.message : 'Could not save system timing.'); }
        finally { setBusy(false); }
    };
    if (!controller) return <IonPage><IonContent className="ion-padding">Controller context missing. <IonButton onClick={() => navigate('/home')}>Home</IonButton></IonContent></IonPage>;
    return <IonPage className="settings-page">
        <IonHeader><IonToolbar>
            <IonButtons slot="start"><IonButton fill="clear" aria-label="Back to dashboard" onClick={() => { if (!busy) { if (dirty) setLeaveOpen(true); else leave(); } }}><IonIcon slot="icon-only" icon={arrowBack}/></IonButton></IonButtons>
            <IonTitle>System Timing</IonTitle>
        </IonToolbar></IonHeader>
        <IonContent className="settings-content"><div className="settings-shell">
            <SettingsHero controller={controller.name} title="System timing" description="Set the pace of controller automation and remote requests." icon={timerOutline}/>
            {!timing && !error && <SettingsNotice loading>Reading controller timing…</SettingsNotice>}
            {notice && <SettingsNotice tone="success">{notice}</SettingsNotice>}
            {error && <SettingsNotice tone="error">{error}</SettingsNotice>}
            {timing && <>
                <SettingsSummary compact items={[
                    { label: 'Controller cycle', value: `${baseline?.cycle ?? timing.controller_cycle_seconds} s`, icon: pulseOutline },
                    { label: 'Sensor polling', value: `${baseline?.sensor ?? 5} s`, icon: gitNetworkOutline },
                    { label: 'Actuator spacing', value: `${baseline?.actuator ?? 5} s`, icon: timerOutline },
                ]}/>
                <div className="settings-stack">
                    <SettingsSection title="Automation cycle" description="How often controller policies are evaluated" icon={pulseOutline}>
                        <div className="settings-form"><div className="settings-field"><IonItem lines="none"><IonLabel position="stacked">Controller cycle (seconds)</IonLabel><IonInput disabled={busy} type="number" min={String(minCycle)} max={String(maxCycle)} step="1" value={draft.cycle} onIonInput={e => setDraft(p => ({ ...p, cycle: Number(e.detail.value) }))}/></IonItem><p className="settings-help">Choose a whole number from {minCycle} to {maxCycle} seconds.</p></div></div>
                    </SettingsSection>
                    <SettingsSection title="Remote communication" description="Polling frequency and command pacing" icon={gitNetworkOutline} collapsible initialOpen>
                        <div className="settings-form">
                            <div className="settings-field"><IonItem lines="none"><IonLabel position="stacked">Sensor polling interval (seconds)</IonLabel><IonInput disabled={busy} type="number" min={String(minHttp)} max={String(maxHttp)} step="1" value={draft.sensor} onIonInput={e => setDraft(p => ({ ...p, sensor: Number(e.detail.value) }))}/></IonItem><p className="settings-help">Time between remote sensor requests. Range: {minHttp}–{maxHttp} seconds.</p></div>
                            <div className="settings-field"><IonItem lines="none"><IonLabel position="stacked">Actuator dispatch spacing (seconds)</IonLabel><IonInput disabled={busy} type="number" min={String(minHttp)} max={String(maxHttp)} step="1" value={draft.actuator} onIonInput={e => setDraft(p => ({ ...p, actuator: Number(e.detail.value) }))}/></IonItem><p className="settings-help">Minimum spacing between remote commands. Range: {minHttp}–{maxHttp} seconds.</p></div>
                        </div>
                    </SettingsSection>
                </div>
                <div className="settings-actions"><IonButton disabled={!dirty || !valid || busy} onClick={() => void apply(false)}>{busy ? 'Applying…' : 'Apply timing'}</IonButton></div>
                <p className="settings-footnote"><IonIcon icon={informationCircleOutline} aria-hidden="true"/>Timing changes apply directly to the controller and are verified by read-back. They are separate from Controls Configuration.</p>
            </>}
        </div></IonContent>
        <IonAlert isOpen={leaveOpen} onDidDismiss={() => setLeaveOpen(false)} header="Unsaved system timing" message="Apply the changes before leaving?" buttons={[
            { text: 'Continue Editing', role: 'cancel' },
            { text: 'Discard & Leave', role: 'destructive', handler: leave },
            ...(valid ? [{ text: 'Apply & Leave', handler: () => { void apply(true); } }] : []),
        ]}/>
    </IonPage>;
};
export default SystemTimingPage;
