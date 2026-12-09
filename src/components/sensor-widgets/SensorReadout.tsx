import { IonCard, IonCardContent } from '@ionic/react';
import { useId, type CSSProperties } from 'react';
import type { SensorDisplayProps } from './SensorDisplayProps';
import { sensorReadout } from './sensor-readout';
import { PanelFasteners } from './PanelFasteners';
import '../../theme/styles/components/sensor-widgets/sensor-readout.css';

// Disjoint 45-degree joints leave a consistent gap, including when all seven
// segments are lit. Verticals mirror about x=20; upper/lower halves about y=40.
const segments=['4,4 8,0 32,0 36,4 32,8 8,8','36,6 40,10 40,34 36,38 32,34 32,10','36,42 40,46 40,70 36,74 32,70 32,46','4,76 8,72 32,72 36,76 32,80 8,80','4,42 8,46 8,70 4,74 0,70 0,46','4,6 8,10 8,34 4,38 0,34 0,10','4,40 8,36 32,36 36,40 32,44 8,44'];
const lit:Record<string,string>={'0':'abcdef','1':'bc','2':'abdeg','3':'abcdg','4':'bcfg','5':'acdfg','6':'acdefg','7':'abc','8':'abcdefg','9':'abcdfg','-':'g'};
function SevenSegments({text}:{text:string}) {
    const glowId=`led-${useId().replace(/:/g,'')}`;
    if(text==='—'||/[e+]/i.test(text))return <div className="sensor-lcd-fallback" aria-hidden="true">{text}</div>;
    const glyphs=(active:boolean)=>{let width=0;return [...text].map((character,index)=>{
        const x=width;width+=character==='.'?12:48;
        return <g key={index} transform={`translate(${x+4} 4)`}>{character==='.'?(active?<circle cx="0" cy="76" r="3.5"/>:null):segments.map((points,i)=>Boolean(lit[character]?.includes('abcdefg'[i]))===active?<polygon key={i} points={points} className={active?'segment-on':'segment-off'}/>:null)}</g>;
    });};
    const width=[...text].reduce((total,character)=>total+(character==='.'?12:48),0);
    return <svg viewBox={`0 0 ${width+8} 88`} className="sensor-lcd-digits" style={{'--led-bloom':`url(#${glowId})`} as CSSProperties} aria-hidden="true">
        <defs><filter id={glowId} filterUnits="userSpaceOnUse" x="-24" y="-24" width={width+56} height="136" colorInterpolationFilters="sRGB">
            <feFlood floodColor="#ff321c" result="red"/><feComposite in="red" in2="SourceAlpha" operator="in" result="emission"/>
            <feGaussianBlur in="emission" stdDeviation="4.5" result="spread"/><feComponentTransfer in="spread" result="bloom"><feFuncA type="linear" slope=".65"/></feComponentTransfer>
            <feGaussianBlur in="emission" stdDeviation="1.1" result="edge"/><feComponentTransfer in="edge" result="near"><feFuncA type="linear" slope=".95"/></feComponentTransfer>
            <feMerge><feMergeNode in="bloom"/><feMergeNode in="near"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter></defs>
        <g className="sensor-unlit-segments">{glyphs(false)}</g>
        <g className="sensor-lit-segments">{glyphs(true)}</g>
    </svg>;
}

function DisplayValue({text,percentage=false}:{text:string;percentage?:boolean}) {
    return <div className="sensor-display-value" aria-hidden="true">
        <div className="sensor-segment-value"><SevenSegments text={text}/></div>
        <span className="sensor-oled-value">{text}</span>
        {percentage&&<span className="sensor-display-percent">%</span>}
    </div>;
}

export default function SensorReadout(props:SensorDisplayProps&{percentage?:boolean}) {
    const {title,unit='',status,statusText,percentage=false}=props;
    const reading=sensorReadout(props);
    const rangeError=percentage&&!reading.rangeValid;
    const effectiveStatus=rangeError||(!reading.readable&&(status==='valid'||status==='stale'))?'unavailable':status;
    const label=rangeError?'Range unavailable':effectiveStatus==='stale'?'Stale · last received value':statusText??({valid:'Current reading',invalid:'Invalid reading',unavailable:'Unavailable',error:'Connection error',loading:'Waiting for reading'}[effectiveStatus]);
    const display=percentage?(reading.percent===undefined?'—':`${Math.round(reading.percent)}%`):reading.text;
    return <IonCard className={`sensor-widget-card sensor-readout-card sensor-fastened-panel ${percentage?'sensor-percent-card':'sensor-numeric-card'}`}>
        <PanelFasteners/>
        <IonCardContent>
            <div className="sensor-lcd-screen" role="img" aria-label={`${title}: ${display}${percentage?'':` ${unit}`} · ${label}`}>
                <DisplayValue text={percentage?(reading.percent===undefined?'—':String(Math.round(reading.percent))):reading.text} percentage={percentage}/>
                {percentage&&<><div className="sensor-led-bar" aria-hidden="true">{Array.from({length:25},(_,i)=><span key={i} className={reading.percent!==undefined&&reading.percent>i*4?'led-on':''}/>)}</div><div className="sensor-percent-scale" aria-hidden="true"><span>0%</span><span>50%</span><span>100%</span></div></>}
                <div className="sensor-display-footer" aria-hidden="true"><span className="sensor-display-brand">PRAKIVA</span>{!percentage&&<span className="sensor-display-unit">{unit}</span>}</div>
            </div>
            <div className="sensor-readout-status"><span className={`sensor-readout-led status-${effectiveStatus}`} aria-hidden="true"/>{label}</div>
        </IonCardContent>
    </IonCard>;
}
