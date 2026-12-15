import type { KeyboardEvent } from 'react';

/** A two-position selector with radio semantics and keyboard navigation. */
export default function CurvePresentationSwitch({ knob, onChange }: { knob: boolean; onChange: (knob: boolean) => void }) {
    const select = (event: KeyboardEvent<HTMLDivElement>) => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === 'Home' ? true : event.key === 'End' ? false : !knob;
        onChange(next);
        event.currentTarget.querySelector<HTMLButtonElement>(`[data-mode="${next ? 'knob' : 'graph'}"]`)?.focus();
    };
    return <div className="curve-presentation-field">
        <div className="curve-presentation-switch" role="radiogroup" aria-label="Presentation" data-position={knob ? 'knob' : 'graph'} onKeyDown={select}>
            <span className="curve-switch-housing" aria-hidden="true"><span className="curve-switch-track">
                <svg className="curve-switch-mark curve-switch-mark-knob" viewBox="0 0 20 20"><circle cx="10" cy="10" r="6.5"/><path d="M10 4v5"/></svg>
                <svg className="curve-switch-mark curve-switch-mark-graph" viewBox="0 0 20 20"><path d="M3 3v14h14M5 13l4-5 4 3 4-7"/></svg>
                <span className="curve-switch-thumb"/>
            </span></span>
            <button type="button" role="radio" aria-checked={knob} tabIndex={knob ? 0 : -1} data-mode="knob" aria-label="Knob" title="Knob" onClick={() => onChange(true)}/>
            <button type="button" role="radio" aria-checked={!knob} tabIndex={knob ? -1 : 0} data-mode="graph" aria-label="Graph" title="Graph" onClick={() => onChange(false)}/>
        </div>
    </div>;
}
