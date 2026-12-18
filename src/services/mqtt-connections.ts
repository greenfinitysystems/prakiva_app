import { createDraftStore } from './draft-store';
import { isRecord } from './resource-bindings';
export interface MqttConnection { name:string; host:string; port:number; tls:boolean; username?:string; password?:string; ca_certificate?:string }
export type MqttConnections=Record<string,MqttConnection>;
export function parseMqttConnections(value:unknown):MqttConnections {
 if(value===undefined)return {};
 if(!isRecord(value)||Object.keys(value).length>2)throw new Error('At most two MQTT broker connections are supported.');
 const result:MqttConnections={};const bytes=(v:string)=>new TextEncoder().encode(v).length;
 for(const [id,v]of Object.entries(value)){
  if(!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(id)||!isRecord(v)||Object.keys(v).some(k=>!['name','host','port','tls','username','password','ca_certificate'].includes(k))||typeof v.name!=='string'||bytes(v.name)>64||typeof v.host!=='string'||!/[A-Za-z0-9]/.test(v.host)||!/^[A-Za-z0-9.-]{1,128}$/.test(v.host)||!Number.isInteger(v.port)||Number(v.port)<1||Number(v.port)>65535||typeof v.tls!=='boolean')throw new Error('Provide a broker name, DNS/IPv4 host, port (1-65535) and TLS setting.');
  for(const key of ['username','password','ca_certificate'])if(v[key]!==undefined&&(typeof v[key]!=='string'||bytes(v[key] as string)>(key==='ca_certificate'?4096:128)))throw new Error('MQTT credentials exceed their byte limits.');
  if(v.password&&!v.username)throw new Error('MQTT password requires a username.');
  if(v.tls&&(typeof v.ca_certificate!=='string'||!v.ca_certificate.includes('-----BEGIN CERTIFICATE-----')))throw new Error('TLS requires a trusted CA certificate in PEM format.');
  result[id]={...v} as unknown as MqttConnection;
 }
 return result;
}
export function validateMqttReferences(configuration:Record<string,unknown>):void{
 const connections=parseMqttConnections(configuration.mqtt_connections),topics=new Set<string>();
 if(!isRecord(configuration.user_resources))return;
 for(const [id,e]of Object.entries(configuration.user_resources))if(isRecord(e)&&e.protocol==='mqtt-json'){
  if(!isRecord(e.mqtt)||!Object.hasOwn(connections,String(e.mqtt.connection_id)))throw new Error(`Endpoint ${id} needs a saved MQTT broker connection.`);
  if(e.direction==='in'){const topic=JSON.stringify([e.mqtt.connection_id,e.mqtt.topic]);if(topics.has(topic))throw new Error('Use one IN endpoint per MQTT topic/connection and share its cache.');topics.add(topic);}
 }
}
export const MqttConnectionDraftStore=createDraftStore((id:string)=>`prakiva.mqtt-connections.v1.${id}`,parseMqttConnections);
