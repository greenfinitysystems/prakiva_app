import type { SensorDisplayProps } from './SensorDisplayProps';

export function sensorReadout({value,status,precision=1,min,max}:SensorDisplayProps) {
    const readable=(status==='valid'||status==='stale')&&typeof value==='number'&&Number.isFinite(value);
    const digits=Number.isFinite(precision)?Math.max(0,Math.min(6,Math.round(precision))):1;
    const text=readable?value.toFixed(digits):'—';
    const rangeValid=typeof min==='number'&&typeof max==='number'&&Number.isFinite(min)&&Number.isFinite(max)&&max>min;
    // Halving before subtraction also handles finite ranges whose full span overflows.
    const fraction=readable&&rangeValid?(Number.isFinite(max-min)?(value-min)/(max-min):(value/2-min/2)/(max/2-min/2)):undefined;
    const percent=fraction===undefined||Number.isNaN(fraction)?undefined:Math.max(0,Math.min(100,fraction*100));
    return {text,digits,percent,rangeValid,readable};
}
