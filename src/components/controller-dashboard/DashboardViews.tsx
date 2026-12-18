import HardwareView, { type HardwareViewCache } from './HardwareView';
import type { SavedController } from '../../models/saved-controller';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { IonIcon } from '@ionic/react';
import { gridOutline, listOutline, gitNetworkOutline, hardwareChipOutline } from 'ionicons/icons';
import DashboardDiagram, { DashboardList } from './DashboardDiagram';
import { arrangeDiagram, mergeDiagramPositions, readDashboardPreferences, saveDashboardPreferences, type DashboardDiagram as Diagram, type DiagramNode } from '../../services/dashboard-diagram';

export type DiagramSource = 'phone' | 'controller';
interface Props {
    controller: SavedController; token: string; revisionKey: number; deviceId: string; phoneDiagram: Diagram; savedDiagram: Diagram; rebootRequired: boolean;
    disabled: boolean; onOpen: (node: DiagramNode, source: DiagramSource) => void; children: ReactNode;
}
export default function DashboardViews({ controller, token, revisionKey, deviceId, phoneDiagram, savedDiagram, rebootRequired, disabled, onOpen, children }: Props) {
    const [preferences, setPreferences] = useState(() => readDashboardPreferences(deviceId));
    const [storageFailed, setStorageFailed] = useState(false);
    const [source, setSource] = useState<DiagramSource>('phone');
    // The dashboard owns the cache so switching views does not read the controller.
    // Re-entry/reconnect remounts this dashboard after session validation; Apply and
    // endpoint/token changes replace the cache immediately, including while hidden.
    const hardwareCache = useMemo<HardwareViewCache>(() => ({ snapshot: null }), [deviceId, controller.address, controller.httpPort, token, revisionKey]);
    const diagram = source === 'phone' ? phoneDiagram : savedDiagram;
    const arranged = useMemo(() => preferences.view === 'graph' ? arrangeDiagram(diagram) : {}, [diagram, preferences.view]);
    const positions = useMemo(() => preferences.view === 'graph' ? mergeDiagramPositions(diagram, arranged, preferences.positions) : {}, [diagram, arranged, preferences.positions, preferences.view]);
    const latestPreferences = useRef(preferences); latestPreferences.current = preferences;
    useEffect(() => () => { saveDashboardPreferences(deviceId, latestPreferences.current); }, [deviceId]);
    useEffect(() => {
        const timeout = window.setTimeout(() => setStorageFailed(!saveDashboardPreferences(deviceId, preferences)), 300);
        return () => window.clearTimeout(timeout);
    }, [deviceId, preferences]);
    const open = (node: DiagramNode) => onOpen(node, source);
    return <div className="dashboard-views">
        <div className="dashboard-view-switch" role="group" aria-label="Dashboard view">
            {([['tiles', 'Tiles', gridOutline], ['list', 'List', listOutline], ['graph', 'Graph', gitNetworkOutline], ['hardware', 'Hardware', hardwareChipOutline]] as const).map(([view, label, icon]) => <button key={view} type="button" aria-pressed={preferences.view === view} onClick={() => setPreferences(current => ({ ...current, view }))}><IonIcon icon={icon}/><span>{label}</span></button>)}
        </div>
        {storageFailed && <p className="dashboard-view-notice" role="status">This device could not save your view preferences. You can still use all views.</p>}
        {preferences.view === 'tiles' ? children : preferences.view === 'hardware' ? <HardwareView key={JSON.stringify([controller.deviceId,controller.address,controller.httpPort])} controller={controller} token={token} cache={hardwareCache}/> : <>
            <div className="dashboard-view-heading"><div><h2>{preferences.view === 'graph' ? 'System connections' : 'System objects'}</h2><p>All declared objects · open an object for its latest status.</p></div>
                <label>Configuration<select aria-label="Diagram configuration" value={source} onChange={event => setSource(event.target.value as DiagramSource)}><option value="phone">Local</option><option value="controller">Controller</option></select></label>
            </div>
            <p className="dashboard-view-notice">{source === 'phone' ? 'Includes local settings and drafts; these may not be applied to the controller.' : 'Last synchronized saved declarations; these may differ from the running configuration.'}{rebootRequired ? ' Topology changes are waiting for a separate reboot.' : ''}</p>
            {diagram.nodes.some(node => node.unresolved) && <p className="dashboard-view-notice">Dashed nodes are unresolved references or actuator state IDs whose capability mapping is not published. No connection is guessed.</p>}
            {preferences.view === 'list' ? <DashboardList diagram={diagram} onOpen={open} disabled={disabled}/> : <DashboardDiagram diagram={diagram} positions={positions} disabled={disabled} onOpen={open} onPositionsChange={next => {
                setPreferences(current => ({ ...current, positions: { ...current.positions, ...(Object.keys(next).length ? next : arranged) } }));
            }}/>}</>}
    </div>;
}
