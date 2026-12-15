import { summarizeDiagnosticsReport } from './report-diagnostics-summary';
import type { SavedController } from '../models/saved-controller';
import { ControllerSessionStore } from './controller-session-store';
import { controllerRequest, ControllerApiError, getControllerCapabilities, getControllerConfiguration } from './controller-api';
import { getControllerSystemDiagnostics } from './controller-system-diagnostics';
import { getControllerBootLog } from './controller-boot-log';
import { readAlertArchive, type AlertRecord } from './controller-alert-archive';
import { buildDiagnosticsReport } from './report-diagnostics';
import { buildDefinitionReport } from './report-definition';
import { diagnosticRows, record, type ControllerReport, type ReportKind, type ReportSection } from './report-model';

const pick = (value: unknown, keys: string[]) => Object.fromEntries(keys.filter(key=>Object.hasOwn(record(value),key)).map(key=>[key,record(value)[key]]));
/** Free-form logs can contain developer messages; redact recognizable credential assignments. */
export function redactReportText(value: string): string {
    return value.replace(/\b(https?:\/\/[^\s<>"']+)/gi,match=>{
        try {const url=new URL(match);return `${url.protocol}//${url.host}${url.pathname}${url.search?' [query omitted]':''}`;}catch{return '[address omitted]';}
    }).replace(/\b(Bearer|Basic)\s+[A-Za-z0-9+/_=.-]+/gi,'$1 [redacted]')
        .replace(/((?:password|passphrase|secret[_ -]?key|session[_ -]?token|access[_ -]?token|authorization|x-endpoint-key)\s*["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,'$1[redacted]');
}
export function sanitizeReport(report: ControllerReport): ControllerReport {
    const scrub = (value: unknown): unknown => typeof value==='string'?redactReportText(value):Array.isArray(value)?value.map(scrub):value!==null&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([key,item])=>[key,scrub(item)])):value;
    return scrub({...report,generatedTimeZone:report.generatedTimeZone??Intl.DateTimeFormat().resolvedOptions().timeZone??'UTC'}) as ControllerReport;
}
export async function collectControllerReport(controller: SavedController, kind: ReportKind, progress: (message: string)=>void, format:'summary'|'detailed'='detailed'): Promise<ControllerReport> {
    const captureStartedAt=new Date().toISOString();
    const session=await ControllerSessionStore.load(controller.deviceId);
    if(!session?.sessionToken)throw new Error('Sign in before generating a report.');
    const token=session.sessionToken;
    progress('Verifying controller identity…');
    const discovery=await getControllerCapabilities(controller.address,controller.httpPort,token);
    if(discovery.device_id!==controller.deviceId)throw new Error('Controller identity changed. Reconnect before generating a report.');
    if(kind==='definition'){
        progress('Reading the controller-saved definition…');
        const configuration=await getControllerConfiguration(controller.address,controller.httpPort,token);
        return sanitizeReport(buildDefinitionReport(controller,discovery,configuration,new Date().toISOString(),captureStartedAt));
    }
    progress('Collecting system measurements…');
    const diagnostics=await getControllerSystemDiagnostics(controller.address,controller.httpPort,token), coverage:string[]=[], extras:ReportSection[]=[];
    extras.push({title:'Product & firmware',rows:diagnosticRows(pick(discovery.controller,['product','firmware_version','product_version','firmware_build','hardware_family','flash_mb','psram_mb']))});
    const optional=async <T,>(label: string, work:()=>Promise<T>):Promise<T|undefined>=>{
        progress(`Reading ${label.toLowerCase()}…`);
        try{return await work();}catch(error){if(error instanceof ControllerApiError&&error.code==='UNAUTHENTICATED')throw error;coverage.push(`${label}: unavailable during this collection. No values were assumed.`);}
    };
    const boot=await optional('Boot log',()=>getControllerBootLog(controller.address,controller.httpPort,token));
    let alerts:AlertRecord[]=[];
    try{alerts=readAlertArchive(controller.deviceId);}catch{coverage.push('The phone alert archive could not be read.');}
    const received=await optional('Pending alerts',async()=>{
        const {data}=await controllerRequest(controller.address,controller.httpPort,'get_alerts',{session_token:token});
        if(!Array.isArray(data.alerts)||!data.alerts.every(value=>Number.isSafeInteger(record(value).id)&&typeof record(value).timestamp==='number'&&['source','code','message'].every(key=>typeof record(value)[key]==='string')))throw new Error('Invalid alerts.');
        return data.alerts as AlertRecord[];
    });
    const merged=new Map(alerts.map(alert=>[alert.id,alert]));for(const alert of received??[])merged.set(alert.id,alert);
    const requests:[string,string,string[]][]=[
        ['Wi-Fi status','get_wifi_status',['wifi_type','wifi_status','ip_address','ap_ip','sta_ip','ssid','rssi','gateway','subnet','hostname']],
        ['Controller clock','get_time_status',['clock_valid','unix_time','rtc_available','sync_source','last_sync_unix','schedule_offset_minutes','schedule_unix_time','wifi_sta_connected']],
        ['System timing','get_system_timing',['controller_cycle_seconds','sensor_poll_interval_seconds','out_endpoint_flood_control_seconds','in_endpoint_flood_control_seconds','actuator_dispatch_spacing_ms','minimum_seconds','maximum_seconds','endpoint_interval_minimum_seconds','endpoint_interval_maximum_seconds']],
        ['Network monitor','get_network_monitor',['enabled','target_mode','monitor_address','interval_cycles','interval_seconds','controller_cycle_seconds','failure_threshold','consecutive_failures','alert_active','effective_target','monitoring_active']],
        ['OTA & firmware health','get_ota_status',['firmware_version','product_version','firmware_build','hardware_family','product_id','hardware_revision','upgrade_enabled','signed_manifest_required','health_state','transfer_state','activation_pending','activation_pending_reboot','trial_watchdog_armed','trial_watchdog_timeout_ms','release_sequence','received_bytes','expected_bytes','last_error','ota_partition_available','rollback_config_enabled']],
    ];
    for(const [title,operation,keys]of requests){
        if(!discovery.operations[operation]){coverage.push(`${title}: not advertised by this firmware.`);continue;}
        const data=await optional(title,async()=>(await controllerRequest(controller.address,controller.httpPort,operation,{session_token:token})).data);
        if(data)extras.push({title,rows:diagnosticRows(pick(data,keys))});
    }
    const orderedAlerts=[...merged.values()].sort((a,b)=>b.timestamp-a.timestamp);
    const detailed=buildDiagnosticsReport(controller,new Date().toISOString(),captureStartedAt,diagnostics,boot??null,orderedAlerts,extras,coverage);
    return sanitizeReport(format==='summary'?summarizeDiagnosticsReport(detailed,diagnostics,boot??null,orderedAlerts):detailed);
}
