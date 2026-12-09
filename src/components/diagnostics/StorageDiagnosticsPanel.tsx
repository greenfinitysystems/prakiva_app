import { archiveOutline } from 'ionicons/icons';
import type { StorageDiagnostics } from '../../services/controller-system-diagnostics';
import DiagnosticsSection, { DiagnosticRows } from './DiagnosticsSection';
interface Props {storage?:StorageDiagnostics;bytes:(value:number|null)=>string}
export default function StorageDiagnosticsPanel({storage,bytes}:Props) {
    const fs=storage?.filesystem,nvs=storage?.nvs;
    return <DiagnosticsSection title="Flash & storage" description="Files, firmware slots and persistent settings" icon={archiveOutline} meta={fs?.available?`${bytes(fs.free_bytes)} files free`:undefined}>
        {!storage?<p className="diagnostics-muted">Storage diagnostics are not available from this firmware.</p>:<>
            <DiagnosticRows rows={[["Physical flash",bytes(storage.flash_bytes)]]}/>
            <div className="diagnostics-panel-grid">
                <section className="diagnostics-subpanel" aria-label="File storage"><h3>File storage · {fs!.format}</h3>
                    <div className="diagnostics-memory-reading"><strong>{fs!.available?bytes(fs!.free_bytes):'Unavailable'}</strong><span>{fs!.available?`free of ${bytes(fs!.total_bytes)}`:'Filesystem is not mounted or statistics are unavailable'}</span></div>
                    {fs!.available&&fs!.total_bytes!==null&&fs!.used_bytes!==null&&<div className="diagnostics-meter" role="meter" aria-label="File storage used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(100*fs!.used_bytes/fs!.total_bytes)}><span style={{width:`${100*fs!.used_bytes/fs!.total_bytes}%`}}/></div>}
                    <DiagnosticRows rows={[["Used",bytes(fs!.used_bytes)],["Partition capacity",bytes(fs!.partition_bytes)],["Partition",fs!.label]]}/>
                    <p className="diagnostics-muted">Configuration, history and stored logs share this filesystem. Filesystem and partition capacities can differ because of overhead.</p>
                </section>
                <section className="diagnostics-subpanel" aria-label="NVS settings"><h3>Persistent settings · NVS</h3>
                    <div className="diagnostics-memory-reading"><strong>{nvs!.available?nvs!.available_entries!.toLocaleString():'Unavailable'}</strong><span>{nvs!.available?`entries available of ${nvs!.total_entries!.toLocaleString()} total`:'NVS statistics are unavailable'}</span></div>
                    <DiagnosticRows rows={[["Partition capacity",bytes(nvs!.partition_bytes)],["Used entries",nvs!.used_entries?.toLocaleString()??'Not available'],["Free entries (including reserve)",nvs!.free_entries?.toLocaleString()??'Not available'],["Namespaces",nvs!.namespace_count?.toLocaleString()??'Not available']]}/>
                    <p className="diagnostics-muted">Wi-Fi and controller settings use entries with variable overhead. Available entries exclude reserved capacity; they are not a free-byte measurement.</p>
                </section>
                {storage.firmware_slots.map(slot=><section key={`${slot.label}:${slot.address}`} className="diagnostics-subpanel" aria-label={`Firmware slot ${slot.label}`}><h3>Firmware slot · {slot.label}</h3>
                    <p className="diagnostics-muted">{[slot.running?'Running':null,slot.boot?'Boot selected':null,slot.next_update?'Next OTA target':null].filter(Boolean).join(' · ')||'Inactive'}</p>
                    <div className="diagnostics-memory-reading"><strong>{bytes(slot.capacity_bytes)}</strong><span>slot capacity</span></div>
                    <DiagnosticRows rows={[["Image length",bytes(slot.image_bytes)],["Capacity minus image length",bytes(slot.remaining_bytes)],["Address",`0x${slot.address.toString(16).toUpperCase()}`]]}/>
                    <p className="diagnostics-muted">{slot.image_state==='ota_busy'?'Image inspection is deferred while OTA is active.':slot.image_state==='no_image_header'?'No firmware header detected.':slot.image_state==='unavailable'?'Image metadata could not be read.':'Image length comes from metadata; this is not a firmware integrity check.'}</p>
                </section>)}
            </div>
            <p className="diagnostics-muted">Firmware slots are reserved for the running image and upgrades. Their unused capacity cannot store files, and an OTA update replaces an image in its target slot.</p>
        </>}
    </DiagnosticsSection>;
}
