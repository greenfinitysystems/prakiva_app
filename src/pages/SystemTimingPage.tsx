import { usePageBack } from '../hooks/usePageBack';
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
    out_endpoint_flood_control_seconds?: number;
    in_endpoint_flood_control_seconds?: number;
    endpoint_interval_minimum_seconds?: number;
    endpoint_interval_maximum_seconds?: number;
};
/** Data contract for draft. */
type Draft = { cycle: number; outgoing: number; incoming: number };
/** From timing using t. */
const fromTiming = (t: Timing): Draft => ({ cycle: t.controller_cycle_seconds, outgoing: t.out_endpoint_flood_control_seconds ?? 5, incoming: t.in_endpoint_flood_control_seconds ?? 1 });

/** Render system timing page using the supplied properties and local state. */
const SystemTimingPage: React.FC = () => {
    const navigate = useNavigate();
    const controller = (useLocation().state as { controller?: SavedController } | null)?.controller;
    const [timing, setTiming] = useState<Timing | null>(null);
    const [draft, setDraft] = useState<Draft>({ cycle: 1, outgoing: 5, incoming: 1 });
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
        if (!t || !Number.isInteger(t.controller_cycle_seconds) || !Number.isInteger(t.minimum_seconds) || !Number.isInteger(t.maximum_seconds) || !Number.isInteger(t.out_endpoint_flood_control_seconds) || !Number.isInteger(t.in_endpoint_flood_control_seconds)) {
            throw new Error('Controller timing is unavailable or uses the older endpoint model. Update the firmware and reconnect.');
        }
        if (active.current) { const values = fromTiming(t); setTiming(t); setDraft(values); setBaseline(values); }
    }, [request]);
    useIonViewDidEnter(() => {
        active.current = true;
        setTiming(null); setBaseline(null); setError(''); setNotice('');
        void load().catch(e => { if (active.current) setError(e instanceof Error ? e.message : 'Could not read system timing.'); });
    }, [load]);
    useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
    const minHttp = timing?.endpoint_interval_minimum_seconds ?? 1;
    const maxHttp = timing?.endpoint_interval_maximum_seconds ?? 3600;
    const minCycle = Math.max(1, timing?.minimum_seconds ?? 1);
    const maxCycle = Math.min(60, timing?.maximum_seconds ?? 60);
    const validCycle = Number.isInteger(draft.cycle) && draft.cycle >= minCycle && draft.cycle <= maxCycle;
    const valid = timing !== null && validCycle &&
        Number.isInteger(draft.outgoing) && draft.outgoing >= minHttp && draft.outgoing <= maxHttp &&
        Number.isInteger(draft.incoming) && draft.incoming >= minHttp && draft.incoming <= maxHttp;
    /** Leave. */
    const leave = () => { setLeaveOpen(false); navigate('/controller-dashboard', { state: { controller } }); };
    usePageBack('/system-timing', () => { if (!busy) { if (dirty) setLeaveOpen(true); else leave(); } }, dirty);
    /** Apply using leaveAfter. */
    const apply = async (leaveAfter: boolean) => {
        if (!valid || busy) return;
        setBusy(true); setError(''); setNotice('');
        try {
            await request('set_system_timing', {
                controller_cycle_seconds: draft.cycle,
                out_endpoint_flood_control_seconds: draft.outgoing,
                in_endpoint_flood_control_seconds: draft.incoming,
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
                    { label: 'OUT flood control', value: `${baseline?.outgoing ?? 5} s`, icon: gitNetworkOutline },
                    { label: 'IN flood control', value: `${baseline?.incoming ?? 1} s`, icon: timerOutline },
                ]}/>
                <div className="settings-stack">
                    <SettingsSection title="Automation cycle" description="How often controller policies are evaluated" icon={pulseOutline}>
                        <div className="settings-form"><div className="settings-field"><IonItem lines="none"><IonLabel position="stacked">Controller cycle (seconds)</IonLabel><IonInput disabled={busy} type="number" min={String(minCycle)} max={String(maxCycle)} step="1" value={Number.isFinite(draft.cycle)?draft.cycle:''} onIonInput={e => setDraft(p => ({ ...p, cycle: e.detail.value?.trim()?Number(e.detail.value):NaN }))}/></IonItem><p className="settings-help">Choose a whole number from {minCycle} to {maxCycle} seconds.</p></div></div>
                    </SettingsSection>
                    <SettingsSection title="Endpoint flood control" description="Protect external services and this controller from request bursts" icon={gitNetworkOutline} collapsible initialOpen>
                        <div className="settings-form">
                            <div className="settings-field"><IonItem lines="none"><IonLabel position="stacked">OUT endpoint flood control (seconds)</IonLabel><IonInput disabled={busy} type="number" min={String(minHttp)} max={String(maxHttp)} step="1" value={Number.isFinite(draft.outgoing)?draft.outgoing:''} onIonInput={e => setDraft(p => ({ ...p, outgoing: e.detail.value?.trim()?Number(e.detail.value):NaN }))}/></IonItem><p className="settings-help">Minimum spacing between all outgoing exchanges, also the per-endpoint cooldown floor. Cache reads never initiate requests. Range: {minHttp}–{maxHttp} seconds.</p></div>
                            <div className="settings-field"><IonItem lines="none"><IonLabel position="stacked">IN endpoint flood control (seconds)</IonLabel><IonInput disabled={busy} type="number" min={String(minHttp)} max={String(maxHttp)} step="1" value={Number.isFinite(draft.incoming)?draft.incoming:''} onIonInput={e => setDraft(p => ({ ...p, incoming: e.detail.value?.trim()?Number(e.detail.value):NaN }))}/></IonItem><p className="settings-help">Minimum spacing between incoming endpoint attempts. Excess requests receive HTTP 429 with Retry-After. Range: {minHttp}–{maxHttp} seconds.</p></div>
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
