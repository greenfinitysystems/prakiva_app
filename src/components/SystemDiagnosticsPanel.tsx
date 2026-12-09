import { useEffect, useState } from 'react';
import { IonButton, IonIcon, IonSpinner } from '@ionic/react';
import { refreshOutline, hardwareChipOutline, layersOutline, timerOutline, gitNetworkOutline, serverOutline, timeOutline } from 'ionicons/icons';
import type { SavedController } from '../models/saved-controller';
import { ControllerSessionStore } from '../services/controller-session-store';
import { getControllerSystemDiagnostics, type MemoryDiagnostics, type SystemDiagnostics, type TimingDiagnostics } from '../services/controller-system-diagnostics';
import DiagnosticsSection, { DiagnosticRows } from './diagnostics/DiagnosticsSection';
import StorageDiagnosticsPanel from './diagnostics/StorageDiagnosticsPanel';
import LoopDiagnosticsPanel from './diagnostics/LoopDiagnosticsPanel';
import AuthenticationDiagnosticsPanel from './diagnostics/AuthenticationDiagnosticsPanel';

function bytes(value: number | null): string {
    if (value === null) return 'Not available';
    if (value < 1024) return `${value.toLocaleString()} B`;
    return value >= 1024 * 1024 ? `${(value / (1024 * 1024)).toFixed(2)} MiB` : `${(value / 1024).toFixed(1)} KiB`;
}
function uptime(milliseconds: number): string {
    const seconds = Math.floor(milliseconds / 1000);
    const days = Math.floor(seconds / 86400);
    const time = [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60].map(value => String(value).padStart(2, '0')).join(':');
    return `${days ? `${days}d ` : ''}${time}`;
}
const duration = (value: number, samples: number) => samples ? `${(value / 1000).toFixed(3)} ms` : 'Not sampled';
function MemoryPanel({ title, memory }: { title: string; memory: MemoryDiagnostics }) {
    const usage = memory.total_bytes > 0 ? Math.max(0, Math.min(100, 100 * memory.allocated_bytes / memory.total_bytes)) : null;
    return <section className="diagnostics-subpanel" aria-label={title}>
        <h3>{title}</h3>
        <div className="diagnostics-memory-reading"><strong title={`${memory.free_bytes.toLocaleString()} bytes`}>{bytes(memory.free_bytes)}</strong><span>free of {bytes(memory.total_bytes)}</span></div>
        {usage !== null && <>
            <div className="diagnostics-meter" role="meter" aria-label={`${title} allocated`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Number(usage.toFixed(1))} aria-valuetext={`${usage.toFixed(1)} percent allocated`}><span style={{ width: `${usage}%` }}/></div>
            <p className="diagnostics-meter-caption">{usage.toFixed(1)}% allocated</p>
        </>}
        <DiagnosticRows rows={[
            ['Allocated', bytes(memory.allocated_bytes)], ['Lowest free since boot', bytes(memory.minimum_free_bytes)], ['Largest free block', bytes(memory.largest_free_block_bytes)],
        ]}/>
    </section>;
}
function TimingPanel({ title, timing }: { title: string; timing: TimingDiagnostics }) {
    return <section className="diagnostics-subpanel" aria-label={title}><h3>{title}</h3><DiagnosticRows rows={[
        ['Samples since boot', timing.samples.toLocaleString()], ['Last', duration(timing.last_us, timing.samples)],
        ['Average', duration(timing.average_us, timing.samples)], ['Maximum', duration(timing.max_us, timing.samples)],
    ]}/></section>;
}

/** Mounted only for the System tab; opening disclosures never makes another request. */
const SystemDiagnosticsPanel: React.FC<{ controller: SavedController }> = ({ controller }) => {
    const [snapshot, setSnapshot] = useState<SystemDiagnostics | null>(null);
    const [sampledAt, setSampledAt] = useState('');
    const [revision, setRevision] = useState(0);
    const [busy, setBusy] = useState(true);
    const [error, setError] = useState('');
    const { deviceId, address, httpPort } = controller;
    useEffect(() => {
        let active = true;
        setBusy(true); setError('');
        void (async () => {
            const session = await ControllerSessionStore.load(deviceId);
            if (!active) return;
            if (!session?.sessionToken) throw new Error('Sign in before reading system diagnostics.');
            const data = await getControllerSystemDiagnostics(address, httpPort, session.sessionToken);
            if (active) { setSnapshot(data); setSampledAt(new Date().toLocaleTimeString()); }
        })().catch((failure: unknown) => {
            if (active) setError(failure instanceof Error ? failure.message : 'System diagnostics retrieval failed.');
        }).finally(() => { if (active) setBusy(false); });
        return () => { active = false; };
    }, [deviceId, address, httpPort, revision]);
    const refresh = () => { setBusy(true); setRevision(value => value + 1); };
    return <section className="diagnostics-tab-panel" aria-label="System diagnostics" aria-busy={busy}>
        <div className="diagnostics-panel-toolbar">
            <div><h2>System overview</h2><p>{sampledAt ? `Snapshot at ${sampledAt}${busy || error ? ' · previous snapshot' : ''}` : 'Memory, performance and controller resources'}</p></div>
            <IonButton className="diagnostics-refresh" fill="outline" size="small" disabled={busy} onClick={refresh}><IonIcon slot="start" icon={refreshOutline}/>Refresh</IonButton>
        </div>
        {busy && <div className="diagnostics-notice" role="status"><IonSpinner name="crescent"/><span>Reading system diagnostics…</span></div>}
        {error && <div className="diagnostics-notice diagnostics-notice-error" role="alert">{error}</div>}
        {snapshot && <>
            <div className="diagnostics-overview" aria-label="System summary">
                <div><IonIcon icon={timeOutline} aria-hidden="true"/><span>Uptime</span><strong>{uptime(snapshot.uptime_ms)}</strong></div>
                <div><IonIcon icon={hardwareChipOutline} aria-hidden="true"/><span>Free internal RAM</span><strong>{bytes(snapshot.internal_heap.free_bytes)}</strong></div>
                <div><IonIcon icon={layersOutline} aria-hidden="true"/><span>Free PSRAM</span><strong>{bytes(snapshot.psram.free_bytes)}</strong></div>
            </div>
            <div className="diagnostics-sections">
                <DiagnosticsSection title="Memory" description="Internal RAM and external PSRAM" icon={hardwareChipOutline} initialOpen>
                    <div className="diagnostics-panel-grid"><MemoryPanel title="Internal RAM heap" memory={snapshot.internal_heap}/><MemoryPanel title="PSRAM" memory={snapshot.psram}/></div>
                </DiagnosticsSection>
                <StorageDiagnosticsPanel storage={snapshot.storage} bytes={bytes}/>
                <DiagnosticsSection title="Controller" description="Uptime, reset and stack reserve" icon={serverOutline} meta={snapshot.reset_reason.replace(/_/g, ' ')}>
                    <DiagnosticRows rows={[
                        ['Uptime', uptime(snapshot.uptime_ms)], ['Last reset reason', snapshot.reset_reason.replace(/_/g, ' ')],
                        ['Reset reason code', snapshot.reset_reason_code], ['Loop stack: lowest free', bytes(snapshot.loop_stack_min_free_bytes)],
                    ]}/>
                </DiagnosticsSection>
                <DiagnosticsSection title="Processing & timing" description="Control evaluation and main loop" icon={timerOutline} meta={duration(snapshot.main_loop.max_us, snapshot.main_loop.samples)}>
                    <div className="diagnostics-panel-grid"><TimingPanel title="Control processing" timing={snapshot.control_processing}/><TimingPanel title="Main loop" timing={snapshot.main_loop}/></div>
                    <LoopDiagnosticsPanel timing={snapshot.main_loop}/>
                </DiagnosticsSection>
                <AuthenticationDiagnosticsPanel worker={snapshot.authentication_worker}/>
                <DiagnosticsSection title="Resource workers" description="Request counters and execution timing" icon={gitNetworkOutline} meta={String(snapshot.resources.length)}>
                    {!snapshot.resources.length ? <p className="diagnostics-muted">No active resource workers.</p> : <div className="diagnostics-worker-list">{snapshot.resources.map(resource => <DiagnosticsSection key={resource.id} className="diagnostics-worker" title={resource.id} icon={gitNetworkOutline}
                        description={resource.sample_available ? `${resource.attempts.toLocaleString()} attempts · ${resource.failures.toLocaleString()} failures since boot` : 'Snapshot unavailable'}>
                        {resource.sample_available ? <DiagnosticRows rows={[
                            ['Attempts', resource.attempts.toLocaleString()], ['Successes', resource.successes.toLocaleString()],
                            ['Failures', resource.failures.toLocaleString()], ['Timeouts', resource.timeouts.toLocaleString()],
                            ['Last duration', resource.attempts ? `${resource.last_duration_ms.toLocaleString()} ms` : 'Not sampled'],
                            ['Maximum duration', resource.attempts ? `${resource.max_duration_ms.toLocaleString()} ms` : 'Not sampled'],
                            ['Worker stack: lowest free', bytes(resource.stack_min_free_bytes)],
                        ]}/> : <p className="diagnostics-muted">Worker snapshot unavailable. Refresh to try again.</p>}
                    </DiagnosticsSection>)}</div>}
                </DiagnosticsSection>
            </div>
            <p className="diagnostics-footnote"><IonIcon icon={refreshOutline} aria-hidden="true"/>A point-in-time snapshot. Refresh to update the readings.</p>
        </>}
    </section>;
};
export default SystemDiagnosticsPanel;
