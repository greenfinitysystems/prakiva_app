/**
 * PRAKIVA — SensorLinearGauge
 * Reusable UI or supporting logic for sensor linear gauge.
 */
import React from 'react';
import { IonCard, IonCardContent } from '@ionic/react';
import type { SensorDisplayProps } from './SensorDisplayProps';
import { useDampedPointer } from './useDampedPointer';
import { PanelFasteners } from './PanelFasteners';
import '../../theme/styles/components/sensor-widgets/sensor-widgets.css';
import '../../theme/styles/components/sensor-widgets/edgewise-meter.css';

/** Edgewise meter: a translating blade emerges from a recessed guide slit. */
export const SensorLinearGauge: React.FC<SensorDisplayProps> = ({
    title, value, rawValue, unit = '', min, max, precision = 1, status,
}) => {
    const drawingId = `edgewise-${React.useId().replace(/:/g, '')}`;
    const validValue = typeof value === 'number' && Number.isFinite(value);
    const declaredRange = typeof min === 'number' && typeof max === 'number' &&
        Number.isFinite(min) && Number.isFinite(max) && max > min;
    const center = validValue ? value : 0;
    const halfSpan = Math.max(Math.abs(center) * 0.2, 2);
    const lower = declaredRange ? min : center - halfSpan;
    const upper = declaredRange ? max : center + halfSpan;
    const span = upper - lower;
    /** Position using reading. */
    const position = (reading: number) => 38 + Math.max(0, Math.min(1, (reading - lower) / span)) * 284;
    /** Tick value using i. */
    const tickValue = (i: number) => lower + (i / 10) * span;
    /** Fmt using n. */
    const fmt = (n: number) => Number(n.toFixed(Math.max(0, Math.min(2, precision)))).toString();
    const displayReading = status === 'valid' || status === 'stale';
    const reading = validValue && displayReading ? value : undefined;
    const rawReading = typeof rawValue === 'number' && Number.isFinite(rawValue) && displayReading
        ? rawValue : undefined;
    const normalized = reading === undefined ? 0 : Math.max(0, Math.min(1, (reading - lower) / span));
    const animatedPosition = useDampedPointer(normalized, reading !== undefined);
    return <IonCard className="sensor-widget-card sensor-linear-card sensor-fastened-panel">
        <PanelFasteners />
        <IonCardContent>
            <svg viewBox="0 0 360 158" className="sensor-linear-svg" role="img"
                aria-label={`${title}: ${reading === undefined ? 'unavailable' : fmt(reading)} ${unit}${status === 'stale' ? ' (stale reading)' : ''}`}>
                <defs>
                    <linearGradient id={`${drawingId}-body`} x2="0" y2="1"><stop stopColor="var(--edgewise-body-top)"/><stop offset="1" stopColor="var(--edgewise-body-bottom)"/></linearGradient>
                    <linearGradient id={`${drawingId}-scale`} x2="0" y2="1"><stop stopColor="var(--edgewise-scale-top)"/><stop offset="1" stopColor="var(--edgewise-scale-bottom)"/></linearGradient>
                    <linearGradient id={`${drawingId}-guide`} x2="0" y2="1"><stop stopColor="var(--edgewise-guide-light)"/><stop offset=".42" stopColor="var(--edgewise-guide-dark)"/><stop offset="1" stopColor="var(--edgewise-guide-light)"/></linearGradient>
                    <linearGradient id={`${drawingId}-glass`} x2=".2" y2="1"><stop stopColor="#fff" stopOpacity=".24"/><stop offset=".44" stopColor="#fff" stopOpacity="0"/><stop offset="1" stopColor="#fff" stopOpacity=".035"/></linearGradient>
                    <clipPath id={`${drawingId}-window`}><rect x="28" y="43" width="304" height="69" rx="3"/></clipPath>
                </defs>
                <rect x="18" y="17" width="324" height="124" rx="8" className="sensor-linear-face"
                    style={{fill:`url(#${drawingId}-body)`,stroke:'var(--edgewise-frame)'}}/>
                <rect x="20" y="19" width="320" height="120" rx="6" className="edgewise-case-highlight"/>
                <text x="180" y="34" textAnchor="middle" className="edgewise-brand">PRAKIVA</text>
                <rect x="26" y="41" width="308" height="73" rx="4" className="edgewise-window-border"/>
                <g clipPath={`url(#${drawingId}-window)`}>
                <rect x="28" y="43" width="304" height="69" fill={`url(#${drawingId}-scale)`}/>
                <path d="M28 44H332M29 44V111" className="edgewise-recess-shadow"/>
                {Array.from({length: 51}, (_,i) => {
                    const x=38+i*284/50;
                    const major=i%5===0;
                    return <line key={i} x1={x} x2={x} y1="62" y2={major?85:74}
                        className={major?'sensor-linear-tick-major':'sensor-linear-tick'}/>;
                })}
                {Array.from({length: 11},(_,i) => <text key={i} x={38+i*284/10} y="56"
                    textAnchor="middle" className="sensor-linear-label">{fmt(tickValue(i))}</text>)}
                {rawReading !== undefined && <line x1={position(rawReading)} x2={position(rawReading)}
                    y1="63" y2="96" className="sensor-linear-raw"/>}
                <rect x="30" y="98" width="300" height="14" rx="2" fill={`url(#${drawingId}-guide)`}/>
                <rect x="34" y="100" width="292" height="5" rx="1.5" className="edgewise-guide-slit"/>
                {reading !== undefined && <g transform={`translate(${38 + animatedPosition * 284} 0)`} className="edgewise-needle" data-position={normalized}>
                    <path d="M1.8 62L3.6 105H.4Z" className="edgewise-needle-shadow"/>
                    <path d="M0 60L1 66L1.7 107H-1.7L-1 66Z" className="edgewise-needle-blade"/>
                    <path d="M0 65L-.6 103" className="edgewise-needle-highlight"/>
                </g>}
                <rect x="31" y="105" width="298" height="7" className="edgewise-guide-lip"/>
                <path d="M32 105H328" className="edgewise-guide-edge"/>
                <rect x="28" y="43" width="304" height="69" rx="3" fill={`url(#${drawingId}-glass)`} className="edgewise-glass"/>
                </g>
                <text x="180" y="130" textAnchor="middle" className="edgewise-reading">
                    {reading === undefined ? '—' : `${reading.toFixed(Math.max(0, Math.min(6, precision)))} ${unit}`}
                </text>
                <circle cx="323" cy="127" r="5" className="edgewise-status-socket"/>
                <circle cx="323" cy="127" r="3.3"
                    className={`sensor-linear-status-led sensor-linear-status-${status}`}/>
            </svg>
            {status === 'stale' && <p className="sensor-linear-stale-note">Stale reading · last received value</p>}
        </IonCardContent>
    </IonCard>;
};
