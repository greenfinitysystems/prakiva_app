import type { CSSProperties } from 'react';
import { useRef } from 'react';
export const GRAPH_COLORS = [
    ['#d1d5db','Silver'], ['#ef4444','Red'], ['#22c55e','Green'], ['#3b82f6','Blue'],
    ['#eab308','Gold'], ['#a855f7','Purple'], ['#06b6d4','Cyan'], ['#f97316','Orange'],
] as const;

/** Compact disclosure; selection preserves the stored hex value and closes the palette. */
export default function GraphColorPicker({ label, value, onChange }: { label: string; value: string; onChange: (color: string) => void }) {
    const panel = useRef<HTMLDetailsElement>(null);
    const name = GRAPH_COLORS.find(([color])=>color===value.toLowerCase())?.[1] ?? (value.startsWith('var(')?'Theme default':'Custom');
    return <details className="graph-color-picker" ref={panel}>
        <summary><span className="graph-color-current" style={{'--swatch-color':value} as CSSProperties} aria-hidden="true"/><span>{label}</span><span className="graph-color-name">{name}</span><span className="graph-color-chevron" aria-hidden="true">⌄</span></summary>
        <div role="group" aria-label={`${label} colour`}>
        {GRAPH_COLORS.map(([color,name])=><button key={color} type="button" aria-label={name} aria-pressed={value.toLowerCase()===color} title={name}
            style={{'--swatch-color':color} as CSSProperties} onClick={()=>{onChange(color);if(panel.current){panel.current.open=false;panel.current.querySelector('summary')?.focus();}}}><span aria-hidden="true">{value.toLowerCase()===color?'✓':''}</span></button>)}
    </div></details>;
}
