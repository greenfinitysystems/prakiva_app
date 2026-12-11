/** Printable, credential-free content shared by the on-screen preview and PDF writer. */
export type ReportKind = 'diagnostics' | 'definition';
export interface ReportMetric { label: string; value: string; detail?: string }
export interface ReportChart { title: string; points: { x: number; y: number }[]; min: number; max: number; color: string; unit: string; binary?: boolean }
export interface ReportTopology { nodes: { id: string; label: string; kind: string }[]; edges: { source: string; target: string; label: string }[] }
export interface ReportSection {
    title: string;
    description?: string;
    columns?: string[];
    rows?: string[][];
    notes?: string[];
    chart?: ReportChart;
    topology?: ReportTopology;
    meter?: { label: string; used: number; total: number };
    bars?: { label: string; value: number; unit: string }[];
    headline?: ReportMetric;
}
export interface ReportSummaryGroup { title: string; description: string; rows: ReportSection[][] }
export interface ControllerReport {
    kind: ReportKind;
    title: string;
    subtitle: string;
    controllerName: string;
    deviceId: string;
    generatedAt: string;
    generatedTimeZone?: string;
    captureStartedAt: string;
    scope: string;
    metrics: ReportMetric[];
    sections: ReportSection[];
    coverage: string[];
    format?: 'summary';
    summaryGroups?: ReportSummaryGroup[];
}
export const reportFilename = (report: ControllerReport) => `PRAKIVA-${report.kind}${report.format==='summary'?'-summary':''}-${report.deviceId.slice(0,8)}-${report.generatedAt.replace(/[:.]/g,'-')}.pdf`;
export const record = (value: unknown): Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string,unknown> : {};
export const text = (value: unknown): string => value === null || value === undefined ? 'Not available' : typeof value === 'boolean' ? value ? 'Yes' : 'No' : String(value);
export const human = (name: string) => name.replace(/_/g,' ').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^./,letter=>letter.toUpperCase());
export const bytes = (value: number) => value >= 1048576 ? `${(value/1048576).toFixed(2)} MiB` : `${(value/1024).toFixed(1)} KiB`;
export const reportBarValue = (bar: {value:number;unit:string}) => `${bar.value.toFixed(bar.unit==='objects'?0:3)} ${bar.unit}`;
export const dateTime = (seconds: unknown) => typeof seconds === 'number' && seconds>0 ? new Date(seconds*1000).toISOString() : 'Time unavailable';

/** Format the captured instant, never the time at which preview/export is reopened. */
export function reportTimestamp(iso: string, timeZone = 'UTC'): string {
    const date=new Date(iso);
    if(!Number.isFinite(date.getTime()))return 'Time unavailable';
    let formatter:Intl.DateTimeFormat;
    try{formatter=new Intl.DateTimeFormat('en-GB',{timeZone,day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZoneName:'longOffset'});}
    catch{return reportTimestamp(iso,'UTC');}
    const parts=formatter.formatToParts(date),part=(type:string)=>parts.find(value=>value.type===type)?.value??'';
    return `${part('day')} ${part('month')} ${part('year')}, ${part('hour')}:${part('minute')}:${part('second')} ${part('timeZoneName').replace('GMT','UTC')}`;
}

/** Only use with typed diagnostics or explicitly selected settings, never configuration envelopes. */
export function diagnosticRows(value: unknown, prefix = ''): string[][] {
    return Object.entries(record(value)).flatMap(([key,item])=>{
        const label = `${prefix}${human(key)}`;
        if (item!==null&&typeof item==='object') return Array.isArray(item)
            ? item.flatMap((entry,index)=>diagnosticRows(entry,`${label} ${index+1} / `))
            : diagnosticRows(item,`${label} / `);
        const formatted = typeof item==='number' ? key.endsWith('_bytes') ? `${bytes(item)} (${item.toLocaleString('en-US')} bytes)` : key.endsWith('_us') ? `${(item/1000).toFixed(3)} ms` : key.endsWith('_ms') ? `${item.toLocaleString('en-US')} ms` : item.toLocaleString('en-US') : text(item);
        return [[label,formatted]];
    });
}
