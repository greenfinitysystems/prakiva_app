import { bytes, dateTime, text, type ControllerReport, type ReportSection, type ReportSummaryGroup } from './report-model';
import type { MemoryDiagnostics, SystemDiagnostics } from './controller-system-diagnostics';
import type { BootLog } from './controller-boot-log';
import type { AlertRecord } from './controller-alert-archive';

const ms=(value:number)=>`${(value/1000).toFixed(3)} ms`;
const uptime=(milliseconds:number)=>{const seconds=Math.floor(milliseconds/1000);return `${Math.floor(seconds/86400)}d ${String(Math.floor(seconds/3600)%24).padStart(2,'0')}:${String(Math.floor(seconds/60)%60).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;};
const short=(value:string,max=180)=>value.length>max?`${value.slice(0,max-1)}…`:value;

/** Select facts from the same read-only capture used by the detailed report. */
export function summarizeDiagnosticsReport(detailed:ControllerReport,d:SystemDiagnostics,boot:BootLog|null,alerts:AlertRecord[]):ControllerReport {
    const observation=(section:string,label:string)=>detailed.sections.find(value=>value.title===section)?.rows?.find(row=>row[0]===label)?.[1]??'Not available';
    const memory=(title:string,m:MemoryDiagnostics):ReportSection=>({title,headline:{value:bytes(m.free_bytes),label:`Free of ${bytes(m.total_bytes)}`},meter:{label:'Allocated',used:m.allocated_bytes,total:m.total_bytes},rows:[['Lowest free',bytes(m.minimum_free_bytes)],['Largest block',bytes(m.largest_free_block_bytes)]]});
    const fs=d.storage?.filesystem,nvs=d.storage?.nvs;
    const storage:ReportSection=fs?.available?{title:'File storage / LittleFS',headline:{value:fs.free_bytes===null?'Not available':bytes(fs.free_bytes),label:`Free of ${fs.total_bytes===null?'unknown capacity':bytes(fs.total_bytes)}`},...(fs.used_bytes!==null&&fs.total_bytes!==null?{meter:{label:'Used',used:fs.used_bytes,total:fs.total_bytes}}:{}),rows:[['Used',fs.used_bytes===null?'Not available':bytes(fs.used_bytes)],['Capacity',bytes(fs.partition_bytes)]]}:{title:'File storage / LittleFS',description:'Storage measurements are not available in this capture.'};
    const settings:ReportSection=nvs?.available?{title:'Persistent settings / NVS',headline:{value:text(nvs.available_entries),label:'Entries available'},rows:[['Used entries',text(nvs.used_entries)],['Free incl. reserve',text(nvs.free_entries)],['Total entries',text(nvs.total_entries)]],notes:['Entries are not a free-byte measurement.']}:{title:'Persistent settings / NVS',description:'Entry measurements are not available in this capture.'};
    const workers=d.resources.filter(worker=>worker.sample_available);
    const auth=d.authentication_worker;
    const peak=d.main_loop.max_iteration;
    const recent=alerts.slice(0,3);
    const groups:ReportSummaryGroup[]=[
        {title:'Resources at a glance',description:'A compact record of controller identity, uptime, memory and storage.',rows:[
            [{title:'Controller snapshot',rows:[['Uptime / reset',`${uptime(d.uptime_ms)} / ${d.reset_reason}`],['Product version',observation('Product & firmware','Product version')],['Firmware / hardware',`${observation('Product & firmware','Firmware version')} / ${observation('Product & firmware','Hardware family')}`]]}],
            [memory('Internal RAM',d.internal_heap),memory('External PSRAM',d.psram)],
            [storage,settings],
            [{title:'Capture & coverage',description:`Collected ${detailed.captureStartedAt} to ${detailed.generatedAt} (UTC). `+detailed.coverage.filter(note=>!note.startsWith('The latest 500')).join(' ')}],
        ]},
        {title:'Performance & connectivity',description:'Elapsed timing includes waits and task yields; these figures are not CPU utilization.',rows:[
            [{title:'Processing & timing',bars:[['Control / last',d.control_processing.last_us],['Control / average',d.control_processing.average_us],['Control / maximum',d.control_processing.max_us],['Main loop / last',d.main_loop.last_us],['Main loop / average',d.main_loop.average_us],['Main loop / maximum',d.main_loop.max_us]].map(([label,value])=>({label:String(label),value:Number(value)/1000,unit:'ms'})),notes:[peak?`Slowest loop: ${ms(peak.duration_us)}; dominant stage: ${peak.slowest_stage.replace(/_/g,' ')}${peak.network?.operation&&peak.network.operation!=='none'?`; API: ${peak.network.operation}`:''}.`:'A retained slow-loop breakdown is not available.']}],
            [{title:'Resource workers',headline:{value:String(workers.length),label:`Workers with samples / ${d.resources.length} published`},rows:[['Attempts',String(workers.reduce((sum,w)=>sum+w.attempts,0))],['Failures / timeouts',`${workers.reduce((sum,w)=>sum+w.failures,0)} / ${workers.reduce((sum,w)=>sum+w.timeouts,0)}`],['Peak request',workers.length?`${Math.max(...workers.map(w=>w.max_duration_ms))} ms`:'No samples']]},
             {title:'Authentication worker',description:auth?.sample_available?`State: ${auth.state}`:auth?.created?'No completed measurement available.':'Worker not created / no measurement.',rows:auth?.sample_available?[['Completed / failed',`${auth.completed} / ${auth.failed}`],['Latest derivation',ms(auth.last_duration_us)],['Maximum batch',ms(auth.max_batch_us)]]:undefined}],
            [{title:'Wi-Fi',rows:[['Mode',observation('Wi-Fi status','Wifi type')],['Connection',observation('Wi-Fi status','Wifi status')],['Network',observation('Wi-Fi status','Ssid')],['Monitor active',observation('Network monitor','Monitoring active')],['Monitor alert',observation('Network monitor','Alert active')]]},
             {title:'Controller clock',rows:[['Valid',observation('Controller clock','Clock valid')],['Source',observation('Controller clock','Sync source')],['RTC available',observation('Controller clock','Rtc available')],['Controller cycle',observation('System timing','Controller cycle seconds')+' seconds']]}],
        ]},
        {title:'Startup & retained records',description:'Recorded outcomes and historical alerts are observations, not an automatic health verdict.',rows:[
            [{title:'Last startup',headline:{value:boot?boot.outcome.replace(/_/g,' '):'Not available',label:'Recorded outcome'},rows:boot?[['Duration',boot.elapsed_ms===undefined?'Not available':`${(boot.elapsed_ms/1000).toFixed(3)} s`],['Completed',text(boot.completed)],['Log entries',String(boot.entries.length)]]:undefined,notes:boot?.truncated?['The controller marked this boot log as truncated.']:undefined},
             {title:'Firmware & OTA',rows:[['Build',observation('OTA & firmware health','Firmware build')],['Health state',observation('OTA & firmware health','Health state')],['Signed manifest',observation('OTA & firmware health','Signed manifest required')],...(d.storage?.firmware_slots??[]).map(slot=>[`Slot ${slot.label}`,`${slot.running?'Running / ':''}${slot.next_update?'OTA target / ':''}${bytes(slot.capacity_bytes)} capacity; image ${slot.image_bytes===null?'unavailable':bytes(slot.image_bytes)}`])]}],
            [{title:'Startup milestones',description:'Elapsed timestamps since boot, not individual stage durations.',bars:boot?.entries.slice(0,4).map(entry=>({label:entry.stage,value:entry.elapsed_ms/1000,unit:'s since boot'})),notes:[boot?`First ${Math.min(4,boot.entries.length)} of ${boot.entries.length} retained entries. The detailed report contains the full timeline.`:'No boot timeline was available.']}],
            [{title:'Recent stored alerts',headline:{value:String(alerts.length),label:'Available records (phone archive + pending controller alerts)'},rows:recent.map(alert=>[dateTime(alert.timestamp),`${alert.source} / ${alert.code}: ${short(alert.message)}`]),notes:[alerts.length?`Latest ${recent.length} records shown. Messages may be shortened; use the detailed report for full available records.`:'No alert records were available. This does not establish absence of faults.']}],
        ]},
    ];
    return {...detailed,title:'Diagnostics Summary',subtitle:'The important measurements, presented as a visual system brief.',format:'summary',summaryGroups:groups,sections:groups.flatMap(group=>group.rows.flat()),coverage:detailed.coverage};
}
