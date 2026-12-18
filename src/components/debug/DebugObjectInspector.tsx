import { IonButton, IonIcon } from '@ionic/react';
import { arrowBack } from 'ionicons/icons';
import type { DiagramNode } from '../../services/dashboard-diagram';
import { debugRecord, debugValue } from '../../services/controller-debug';
import type { ObjectInspection } from '../../services/debug-inspection';

function Values({values}:{values:Record<string,unknown>}) {
    if(!Object.keys(values).length)return <p className="debug-note">None</p>;
    return <dl className="debug-assist-values">{Object.entries(values).map(([key,value])=><div key={key}><dt>{key.replaceAll('_',' ').replaceAll('.',' / ')}</dt><dd>{value!==null&&typeof value==='object'?<Values values={Array.isArray(value)?Object.fromEntries(value.map((item,index)=>[String(index+1),item])):value as Record<string,unknown>}/>:value===''?'""':debugValue(value)}</dd></div>)}</dl>;
}
interface Props {model:ObjectInspection;node:DiagramNode;onNavigate:(node:DiagramNode)=>void;onBack?:()=>void;backLabel?:string;onEvaluate?:()=>void;disabled:boolean}
export default function DebugObjectInspector({model,node,onNavigate,onBack,backLabel,onEvaluate,disabled}:Props) {
    return <section className="debug-assistance" aria-label="Guided object inspection">
        {onBack&&<button className="debug-inspect-back" onClick={onBack}><IonIcon icon={arrowBack} aria-hidden="true"/> Back to {backLabel}</button>}
        <div className={`debug-decision ${model.failed?'has-error':''}`}><small>{model.outdated?'Previous evaluation / outdated':node.kind==='actuator'?'Preview only':'Object inspection'}</small><h3>{model.title}</h3><p>{model.explanation}</p></div>
        {model.outdated&&<p className="debug-assist-warning">These results belong to an earlier input preparation. Prepare inputs and evaluate policies again to use current values.</p>}
        {model.upstream&&<div className="debug-upstream-check"><strong>Upstream value to check</strong><p>{model.upstream.path.join(' \u2192 ')}</p><small>Unavailable on a declared path. This does not prove the script read it.</small><button onClick={()=>onNavigate(model.upstream!.node)}>Inspect source: {model.upstream.node.label}</button></div>}
        <details className="debug-inspect-inputs" open><summary>Inputs & connections ({model.inputs.length})</summary>
            {model.inputs.map((input,index)=><article key={`${input.node.id}:${index}`} className="debug-input-card"><header><strong>{input.node.label}</strong><span>{input.recorded?(model.outdated?'Previously recorded':'Recorded read'):'Declared connection'}</span></header>
                <p>{input.relationship}{input.pinned?' / Overridden':''}{input.invalid?' / Source unavailable':''}</p><small>{input.note}</small>
                <details><summary>{input.recorded?'Recorded values':'Available snapshot values'}</summary><Values values={input.values}/></details>
                <button onClick={()=>onNavigate(input.node)}>Inspect source: {input.node.label}</button></article>)}
            {Object.keys(model.contextInputs).length>0&&<details className="debug-context-inputs"><summary>Other recorded inputs / time & settings</summary><Values values={model.contextInputs}/></details>}
            {!model.inputs.length&&<p className="debug-note">No upstream object connection for this selection. Settings, time or constants can still determine its result.</p>}
        </details>
        {Object.keys(model.decision).length>0&&<details className="debug-inspect-decision"><summary>Decision settings / return contract</summary><Values values={model.decision}/></details>}
        <details className="debug-inspect-output" open><summary>{node.kind==='actuator'?'Proposed outputs / not sent':node.kind==='procedure'?'Procedure boundary':'Outputs'}</summary>
            {Object.keys(model.outputs).length?<Values values={model.outputs}/>:<p className="debug-note">No output recorded.</p>}
            {Object.keys(model.facts).length>0&&<Values values={model.facts}/>}
            {Object.keys(model.destination).length>0&&<details><summary>Destination / preview only</summary><Values values={model.destination}/></details>}
        </details>
        {model.comparisons.length>0&&<details className="debug-inspect-comparison"><summary>Compare values ({model.comparisons.filter(row=>row.changed).length} changed)</summary><p>{model.comparisonLabel}</p>
            <div className="debug-change-table"><table><thead><tr><th>Field</th><th>Before</th><th>After</th></tr></thead><tbody>{model.comparisons.map(row=><tr className={row.changed?'is-changed':''} key={row.field}><th>{row.field}</th><td>{debugValue(row.before)}</td><td>{debugValue(row.after)}</td></tr>)}</tbody></table></div>
        </details>}
        {node.kind==='function'&&onEvaluate&&<div className="debug-isolated-test"><p>Test this function and its declared function dependencies against the working image. Prepared inputs and policy results are retained.</p><IonButton disabled={disabled} onClick={onEvaluate}>Evaluate this object</IonButton>
            {model.isolated&&<details open><summary>Isolated test result / revision {String(model.isolated.revision)}{model.isolated.current?'':' / Outdated'}</summary><p>{debugRecord(model.isolated.trace).valid===false?String(debugRecord(model.isolated.trace).error??'Evaluation unavailable'):'This isolated result has not replaced the working image.'}</p><h4>Inputs read</h4><Values values={debugRecord(debugRecord(model.isolated.trace).inputs)}/><h4>Returned values</h4><Values values={debugRecord(debugRecord(model.isolated.trace).outputs)}/></details>}
        </div>}
    </section>;
}
