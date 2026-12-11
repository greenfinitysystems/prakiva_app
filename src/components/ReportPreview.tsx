import type { ControllerReport, ReportChart, ReportSection, ReportTopology } from '../services/report-model';
import { reportBarValue, reportTimestamp } from '../services/report-model';
import { REPORT_KIND_COLORS, REPORT_PALETTE, REPORT_LOGO_URL, REPORT_MARK_PATHS, REPORT_MARK_BUBBLES } from '../services/report-brand';

function Curve({chart}:{chart:ReportChart}){
    const x=(value:number)=>40+Math.max(0,Math.min(24,value))/24*520,y=(value:number)=>170-(value-chart.min)/(chart.max-chart.min||1)*140;
    const points=[...chart.points].sort((a,b)=>a.x-b.x);
    const path=points.map((point,index)=>index===0?`M ${x(point.x)} ${y(point.y)}`:chart.binary?`H ${x(point.x)} V ${y(point.y)}`:`L ${x(point.x)} ${y(point.y)}`).join(' ');
    return <figure className="report-chart"><figcaption>{chart.title}</figcaption><svg viewBox="0 0 600 205" role="img" aria-label={`${chart.title}: declared control points over 24 hours`}>
        <rect x="40" y="30" width="520" height="140" fill={REPORT_PALETTE.soft}/>
        {[0,6,12,18,24].map(hour=><g key={hour}><path d={`M ${x(hour)} 30 V 170`} stroke={REPORT_PALETTE.line}/><text x={x(hour)} y="192" textAnchor="middle">{String(hour).padStart(2,'0')}:00</text></g>)}
        {[0,.5,1].map(ratio=><g key={ratio}><path d={`M 40 ${30+ratio*140} H 560`} stroke={REPORT_PALETTE.line}/><text x="32" y={34+ratio*140} textAnchor="end">{(chart.max-(chart.max-chart.min)*ratio).toFixed(1)}</text></g>)}
        <path d={path} fill="none" stroke={chart.color} strokeWidth="3"/>{points.map((point,index)=><circle key={index} cx={x(point.x)} cy={y(point.y)} r="4" fill={chart.color}/>)}
    </svg><p>Configured points in {chart.unit||'output units'}. Connecting lines illustrate declarations; runtime interpolation is performed by the controller.</p></figure>;
}
function Topology({graph}:{graph:ReportTopology}){
    const kinds=['endpoint','function','sensor','event','actuator','procedure'];
    const colors=REPORT_KIND_COLORS;
    const positions=new Map(graph.nodes.map(node=>[node.id,{x:kinds.indexOf(node.kind)*155+5,y:45+graph.nodes.filter(other=>other.kind===node.kind).indexOf(node)*58}]));
    const height=85+Math.max(1,...kinds.map(kind=>graph.nodes.filter(node=>node.kind===kind).length))*58;
    return <div className="report-topology"><svg viewBox={`0 0 940 ${height}`} role="img" aria-label="Declared data, event and command dependency diagram">
        {kinds.map((kind,index)=><text key={kind} x={index*155+10} y="22" fill={colors[index]}>{kind.toUpperCase()}</text>)}
        {graph.edges.map((edge,index)=>{const a=positions.get(edge.source),b=positions.get(edge.target);return a&&b?<path key={index} d={`M ${a.x+68} ${a.y+20} L ${b.x+68} ${b.y+20}`} stroke={REPORT_PALETTE.line} fill="none"/>:null;})}
        {graph.nodes.map(node=>{const pos=positions.get(node.id)!;return <g key={node.id}><rect x={pos.x} y={pos.y} width="139" height="40" fill={REPORT_PALETTE.soft} stroke={colors[kinds.indexOf(node.kind)]}/><text x={pos.x+7} y={pos.y+24}><title>{node.label}</title>{node.label.length>22?`${node.label.slice(0,20)}…`:node.label}</text></g>;})}
    </svg></div>;
}
function Section({section,compact=false}:{section:ReportSection;compact?:boolean}){
    const maximum=Math.max(...(section.bars??[]).map(bar=>bar.value),.001);
    const content=<>
        {section.headline&&<div className="report-summary-headline"><strong>{section.headline.value}</strong><span>{section.headline.label}</span></div>}
        {section.description&&<p>{section.description}</p>}
        {section.meter&&<div className="report-meter"><strong>{section.meter.label}</strong><span>{section.meter.total>0?(100*section.meter.used/section.meter.total).toFixed(1):'0'}% used</span><progress max={section.meter.total||1} value={section.meter.used}/></div>}
        {section.bars&&<div className="report-bars">{section.bars.map((bar,index)=><div key={index}><span>{bar.label}</span><progress value={bar.value} max={maximum}/><strong>{reportBarValue(bar)}</strong></div>)}</div>}
        {section.chart&&<Curve chart={section.chart}/>}
        {section.topology&&<Topology graph={section.topology}/>}
        {section.rows&&<div className="report-table-scroll"><table><thead><tr>{(section.columns??['Property','Definition / observation']).map((column,index)=><th key={index}>{column}</th>)}</tr></thead><tbody>{section.rows.length?section.rows.map((row,index)=><tr key={index}>{row.map((cell,i)=><td key={i}>{cell}</td>)}</tr>):<tr><td colSpan={section.columns?.length??2}>No records available.</td></tr>}</tbody></table></div>}
        {section.notes?.map((note,index)=><p key={index} className="report-preview-note">{note}</p>)}
    </>;
    return compact?<section className="report-summary-card"><h3>{section.title}</h3>{content}</section>:<details className="report-preview-section"><summary>{section.title}</summary><div>{content}</div></details>;
}
export default function ReportPreview({report}:{report:ControllerReport}){
    return <article className={`report-preview${report.format==='summary'?' report-summary-preview':''}`} aria-label="Report content preview">
        <header className="report-preview-cover"><div className="report-preview-brand"><div><p>P R A K I V A</p><small>CONTROLLER FIELD NOTES</small></div><img src={REPORT_LOGO_URL} width="150" height="100" alt="PRAKIVA leaf and water logo"/></div><h2>{report.title}</h2><p>{report.subtitle}</p><div className="report-generated"><span>GENERATED / PHONE CLOCK</span><b>{reportTimestamp(report.generatedAt,report.generatedTimeZone)}</b><small>Time zone: {report.generatedTimeZone??'UTC'}</small></div><strong>{report.controllerName}</strong><small>{report.scope}</small></header>
        {report.format!=='summary'&&<dl className="report-preview-metrics">{report.metrics.map(metric=><div key={metric.label}><dt>{metric.label}</dt><dd>{metric.value}</dd></div>)}</dl>}
        <div className="report-preview-body"><div className="report-preview-running-brand"><svg viewBox="0 0 1536 1024" aria-hidden="true">{REPORT_MARK_PATHS.map((path,index)=><path key={index} d={path} fill="currentColor" fillRule="evenodd"/>)}{REPORT_MARK_BUBBLES.map((bubble,index)=><circle key={index} cx={bubble.x} cy={bubble.y} r={bubble.r} fill="currentColor"/>)}</svg><span>PRAKIVA / {report.title}</span></div><p>Collected {report.captureStartedAt} to {report.generatedAt} (UTC).</p>{report.format==='summary'?report.summaryGroups?.map((group,index)=><section className="report-summary-group" key={index}><h2>{group.title}</h2><p>{group.description}</p>{group.rows.map((row,i)=><div className={`report-summary-row${row.length===2?' is-paired':''}`} key={i}>{row.map((card,j)=><Section key={j} section={card} compact/>)}</div>)}</section>):<><details className="report-preview-section"><summary>About this record</summary><div>{report.coverage.map((note,index)=><p key={index}>{note}</p>)}</div></details>{report.sections.map((section,index)=><Section key={index} section={section}/>)}</>}</div>
    </article>;
}
