import type { ControllerCapabilitiesDocument } from './controller-api';
import { isRecord } from './resource-bindings';
export interface HardwareSetting {type:'bool'|'number'|'string';default:boolean|number|string;min?:number;max?:number;options?:string[]}
export interface HardwareDriver {id:string;label:string;kind:'sensor'|'actuator';value_type?:'analog'|'binary';resources:Record<string,string>;settings:Record<string,HardwareSetting>}
export interface HardwareResource {id:string;gpio:number;capabilities:string[];allow_multiple_writers?:boolean}
export interface HardwareBinding {driver:string;resources:Record<string,string>;settings:Record<string,boolean|number|string>}
export function hardwareCatalogue(document:ControllerCapabilitiesDocument|undefined|null):{drivers:HardwareDriver[];resources:HardwareResource[];maxPwm:number}{
    const hardware=document?.hardware_capabilities;
    const drivers=isRecord(hardware)&&Array.isArray(hardware.drivers)?hardware.drivers:[];
    if(!drivers.every(d=>isRecord(d)&&typeof d.id==='string'&&typeof d.label==='string'&&['sensor','actuator'].includes(String(d.kind))&&isRecord(d.resources)&&Object.values(d.resources).every(v=>typeof v==='string')&&isRecord(d.settings)))throw new Error('Invalid controller driver catalogue.');
    const resources=Array.isArray(document?.resources)?document.resources.filter(r=>isRecord(r)&&r.type==='gpio'&&r.user_assignable===true):[];
    if(!resources.every(r=>isRecord(r)&&typeof r.id==='string'&&Number.isInteger(r.gpio)&&Array.isArray(r.capabilities)&&r.capabilities.every((c:unknown)=>typeof c==='string')))throw new Error('Invalid controller hardware catalogue.');
    return {drivers:drivers as unknown as HardwareDriver[],resources:resources as unknown as HardwareResource[],maxPwm:isRecord(hardware)&&typeof hardware.max_pwm_outputs==='number'?hardware.max_pwm_outputs:8};
}
export function parseHardwareBinding(value:unknown):HardwareBinding{
    if(!isRecord(value)||Object.keys(value).some(k=>!['driver','resources','settings'].includes(k))||typeof value.driver!=='string'||!isRecord(value.resources)||!Object.values(value.resources).every(v=>typeof v==='string')||(value.settings!==undefined&&!isRecord(value.settings)))throw new Error('Invalid hardware assignment.');
    return {driver:value.driver,resources:value.resources as Record<string,string>,settings:(value.settings??{}) as HardwareBinding['settings']};
}
export function validateHardwareBinding(document:ControllerCapabilitiesDocument,binding:HardwareBinding,sensor:boolean,valueType:string|undefined){
    const catalogue=hardwareCatalogue(document),driver=catalogue.drivers.find(d=>d.id===binding.driver);
    if(!driver||driver.kind!==(sensor?'sensor':'actuator')||(!sensor&&driver.value_type!==valueType))throw new Error('Select a permitted driver matching this component type.');
    if(Object.keys(binding.resources).length!==Object.keys(driver.resources).length)throw new Error('Assign all required hardware ports.');
    for(const [port,role]of Object.entries(driver.resources)){
        const resource=catalogue.resources.find(r=>r.id===binding.resources[port]);
        if(!resource?.capabilities.includes(role))throw new Error(`Select a permitted ${role.replaceAll('_',' ')} resource for ${port}.`);
    }
    if(Object.keys(binding.settings).some(key=>!Object.hasOwn(driver.settings,key)))throw new Error('Unknown driver setting.');
    for(const [key,schema]of Object.entries(driver.settings)){
        const value=binding.settings[key]??schema.default;
        if(schema.type==='bool'?typeof value!=='boolean':schema.type==='number'?typeof value!=='number'||!Number.isFinite(value)||value<(schema.min??-1e12)||value>(schema.max??1e12):typeof value!=='string'||(schema.options&&!schema.options.includes(value)))throw new Error(`Invalid driver setting: ${key}.`);
    }
    return driver;
}
