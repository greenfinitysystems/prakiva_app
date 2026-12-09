import { lockClosedOutline } from 'ionicons/icons';
import type { AuthenticationDiagnostics } from '../../services/controller-system-diagnostics';
import DiagnosticsSection, { DiagnosticRows } from './DiagnosticsSection';

export default function AuthenticationDiagnosticsPanel({worker}:{worker?:AuthenticationDiagnostics}) {
    if(!worker)return null;
    const ms=(value:number)=>`${(value/1000).toFixed(3)} ms`;
    return <DiagnosticsSection title="Authentication worker" description="Password verification outside the control loop" icon={lockClosedOutline}
        meta={!worker.created?'Not started':worker.sample_available?worker.state.replace(/_/g,' '):'Snapshot unavailable'}>
        <p className="diagnostics-muted">The worker starts on first sign-in. Its elapsed time includes scheduled yields and is separate from main-loop timing.</p>
        {!worker.sample_available?<p className="diagnostics-muted">Snapshot unavailable. Refresh to try again.</p>:<DiagnosticRows rows={[
            ['Started',worker.started],['Completed',worker.completed],['Failed',worker.failed],['Cancelled',worker.cancelled],
            ['Last elapsed time',worker.started?ms(worker.last_duration_us):'Not sampled'],
            ['Maximum elapsed time',worker.started?ms(worker.max_duration_us):'Not sampled'],
            ['Maximum crypto batch',worker.started?ms(worker.max_batch_us):'Not sampled'],
            ['PBKDF2 iterations',worker.iterations.toLocaleString()],['Rounds per batch',worker.batch_rounds],
            ['CPU core',worker.core],['Worker stack',`${worker.stack_bytes.toLocaleString()} B`],
            ['Worker stack: lowest free',worker.stack_min_free_bytes===null?'Not available':`${worker.stack_min_free_bytes.toLocaleString()} B`],
        ]}/>}
    </DiagnosticsSection>;
}
