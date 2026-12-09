import { timerOutline } from 'ionicons/icons';
import type { LoopIteration, TimingDiagnostics } from '../../services/controller-system-diagnostics';
import DiagnosticsSection, { DiagnosticRows } from './DiagnosticsSection';
import NetworkTimingPanel from './NetworkTimingPanel';
const labels:Record<string,string>={actuators:'Actuator servicing',procedures:'Procedure servicing',acquisition:'Acquisition & snapshot',history_record:'History recording',history_flush:'History file writes',scheduler:'Scheduler',wifi_api:'Wi-Fi, HTTP/API & discovery',network_monitor:'Network monitor',reboot:'Pending reboot',indicator:'Status indicator',ota_health:'OTA health',yield:'Loop yield / task scheduling',diagnostics:'Diagnostic logging',unknown:'Not attributed'};
const ms=(us:number)=>`${(us/1000).toFixed(3)} ms`;
function Iteration({title,record}:{title:string;record:LoopIteration}) {
    return <DiagnosticsSection title={title} description={`Iteration ${record.sample.toLocaleString()} · ${ms(record.duration_us)}`} icon={timerOutline}>
        <DiagnosticRows rows={[["Iteration since boot",record.sample.toLocaleString()],["Started at uptime",`${(record.start_uptime_ms/1000).toFixed(3)} s`],["Elapsed duration",ms(record.duration_us)],["Slowest stage",labels[record.slowest_stage]??record.slowest_stage],["Time in that stage",ms(record.slowest_stage_us)]]}/>
        {record.sample===1&&<p className="diagnostics-muted">This was the first main-loop iteration. Initialization in setup() is outside this measurement.</p>}
        <DiagnosticRows rows={Object.entries(record.stages_us).map(([stage,us])=>[labels[stage]??stage,ms(us)] as const)}/>
        {record.network&&<NetworkTimingPanel timing={record.network}/>}
    </DiagnosticsSection>;
}
export default function LoopDiagnosticsPanel({timing}:{timing:TimingDiagnostics}) {
    return <>
        <p className="diagnostics-muted">Last is the latest completed iteration; average and maximum cover all iterations since boot. Elapsed time includes waits, API handling and time spent yielding to other tasks.</p>
        {timing.slow_threshold_us!==undefined&&<DiagnosticRows rows={[["Slow-loop threshold",ms(timing.slow_threshold_us)],["Slow iterations since boot",timing.slow_samples?.toLocaleString()??'Not available']]}/>}
        {timing.max_iteration&&<Iteration title="Slowest recorded loop" record={timing.max_iteration}/>}
        {timing.last_slow_iteration&&timing.last_slow_iteration.sample!==timing.max_iteration?.sample&&<Iteration title="Most recent slow loop" record={timing.last_slow_iteration}/>}
        {timing.last_slow_iteration&&timing.last_slow_iteration.sample===timing.max_iteration?.sample&&<p className="diagnostics-muted">The slowest recorded loop is also the most recent slow loop.</p>}
        <p className="diagnostics-muted">The threshold is diagnostic, not a controller-cycle or watchdog limit. The stage breakdown locates elapsed time; it does not prove continuous CPU use. Timing shown during an API request describes completed loops; refresh again to include that request.</p>
    </>;
}
