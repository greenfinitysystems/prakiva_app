import { gitNetworkOutline } from 'ionicons/icons';
import type { NetworkDiagnostics } from '../../services/controller-system-diagnostics';
import DiagnosticsSection, { DiagnosticRows } from './DiagnosticsSection';
const ms=(us:number)=>`${(us/1000).toFixed(3)} ms`;
const handlers:Record<string,string>={none:'No final handler entered',protocol:'Controller JSON API',incoming_endpoint:'IN endpoint',health:'Health check',ota_upload:'OTA chunk upload',not_found:'Unknown HTTP route'};
export default function NetworkTimingPanel({timing}:{timing:NetworkDiagnostics}) {
    if(!timing.http_server_us&&!timing.maintenance_us&&!timing.discovery_us&&!timing.password_hash_calls)return null;
    return <DiagnosticsSection title="Advanced network timing" description={timing.operation!=='none'?`API operation: ${timing.operation}`:handlers[timing.handler]??timing.handler} icon={gitNetworkOutline}>
        <DiagnosticRows rows={[
            ['HTTP route type',handlers[timing.handler]??timing.handler],['Final handler entered',timing.handler_entered?'Yes':'No'],['API operation',timing.operation==='none'?'None':timing.operation],
            ['Wi-Fi maintenance & OTA polling',ms(timing.maintenance_us)],['HTTP server total',ms(timing.http_server_us)],
            ['Before handler: request read / dispatch',ms(timing.before_handler_us)],['Handler total',ms(timing.handler_us)],
            ['API processing within handler',ms(timing.api_processing_us)],['Password/PIN hashing within API',ms(timing.password_hash_us)],
            ['Password/PIN hash calls',timing.password_hash_calls.toLocaleString()],['Response sending',ms(timing.response_send_us)],
            ['After handler: framework cleanup',ms(timing.after_handler_us)],['UDP discovery',ms(timing.discovery_us)],
        ]}/>
        <p className="diagnostics-muted">These timings describe the same recorded iteration. API processing includes password hashing; handler and HTTP totals include their nested work. Do not add all rows together. Request reading, response sending and cleanup can include network waits.</p>
        {!timing.handler_entered&&<p className="diagnostics-muted">No final request handler ran. The HTTP total is time inside the server framework, which may include an idle yield, an incomplete request or parsing failure.</p>}
        <p className="diagnostics-muted">Operation labels come from a fixed list. Request bodies, credentials, session tokens and endpoint keys are never retained in this trace.</p>
    </DiagnosticsSection>;
}
