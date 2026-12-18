import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { IonIcon, IonSpinner } from '@ionic/react';
import { hardwareChipOutline, gitNetworkOutline, pulseOutline, refreshOutline, settingsOutline } from 'ionicons/icons';
import type { SavedController } from '../../models/saved-controller';
import { getControllerCapabilities, getControllerConfiguration } from '../../services/controller-api';
import { ControllerSessionStore } from '../../services/controller-session-store';
import { getControllerResources } from '../../services/controller-resource-api';
import { buildHardwareSchematic, layoutHardwareSchematic, type HardwareSchematic, type SchematicItem } from '../../services/hardware-schematic';
import '../../theme/styles/pages/HardwareView.css';

const icon = (kind: SchematicItem['kind']) => kind === 'sensor' ? pulseOutline : kind === 'actuator' ? settingsOutline : kind === 'endpoint' ? gitNetworkOutline : hardwareChipOutline;
/** Dashboard-owned and memory-only: survives view changes, not reconnection. */
export interface HardwareViewCache { snapshot: { model: HardwareSchematic; notice: string } | null }
function Capsule({ item, onSelect, selected }: { item: SchematicItem; onSelect: (item: SchematicItem) => void; selected: boolean }) {
    return <button type="button" className={`hardware-capsule hardware-${item.kind}`} aria-pressed={selected} onClick={() => onSelect(item)} title={item.name}>
        <IonIcon icon={icon(item.kind)} aria-hidden="true"/><span>{item.name}</span>
        {item.direction && <small>{item.detail}</small>}
    </button>;
}
/** All reads are on entry/Refresh, never sensor acquisition or endpoint invocation. */
export default function HardwareView({ controller, token, cache }: { controller: SavedController; token: string; cache: HardwareViewCache }) {
    const location = useLocation();
    const details = useRef<HTMLElement | null>(null);
    const [model, setModel] = useState<HardwareSchematic | null>(() => cache.snapshot?.model ?? null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
    const [revision, setRevision] = useState(0), [notice, setNotice] = useState(() => cache.snapshot?.notice ?? ''), [selected, setSelected] = useState<SchematicItem | null>(null), [fit, setFit] = useState(true);
    useEffect(() => {
        if (location.pathname !== '/controller-dashboard') return;
        if (cache.snapshot) {
            setModel(cache.snapshot.model); setNotice(cache.snapshot.notice); setError(''); setBusy(false); setSelected(null);
            return;
        }
        let active = true;
        setBusy(true); setError(''); setModel(null); setSelected(null);
        void (async () => {
            try {
                const session = await ControllerSessionStore.load(controller.deviceId);
                if (!active) return;
                if (!session) throw new Error('Sign in before viewing hardware.');
                const sessionToken = session.sessionToken;
                const discovery = await getControllerCapabilities(controller.address, controller.httpPort, sessionToken);
                if (!active) return;
                if (discovery.device_id !== controller.deviceId) throw new Error('Controller identity changed. Reconnect before viewing hardware.');
                const [configuration, entries] = await Promise.all([
                    getControllerConfiguration(controller.address, controller.httpPort, sessionToken),
                    discovery.operations.get_resources ? getControllerResources(controller.address, controller.httpPort, sessionToken) : Promise.resolve([]),
                ]);
                if (!active) return;
                const model = buildHardwareSchematic(discovery, configuration.configuration ?? {}, entries);
                const notice = configuration.reboot_required ? 'Saved topology changes are waiting for reboot. This schematic uses active hardware and registered endpoints.' : 'Active hardware and registered endpoints. Display names use controller-saved presentation settings.';
                cache.snapshot = { model, notice };
                setModel(model); setNotice(notice);
            } catch (failure) { if (active) setError(failure instanceof Error ? failure.message : 'Unable to read hardware definition.'); }
            finally { if (active) setBusy(false); }
        })();
        return () => { active = false; };
    }, [controller.deviceId, controller.address, controller.httpPort, token, cache, revision, location.pathname]);
    useEffect(() => {
        if (selected) details.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, [selected]);
    const layout = useMemo(() => layoutHardwareSchematic(model?.physical ?? []), [model]);
    const capsule = (item: SchematicItem) => <Capsule key={item.id} item={item} onSelect={setSelected} selected={selected?.id === item.id}/>;
    return <section className="hardware-view" aria-label="Hardware overview">
        <div className="dashboard-view-heading"><div><h2>Hardware overview</h2><p>Physical connections and network endpoints</p></div><button type="button" className="hardware-refresh" disabled={busy} onClick={() => { cache.snapshot = null; setRevision(value => value + 1); }}><IonIcon icon={refreshOutline}/> Refresh</button></div>
        {busy && <p role="status"><IonSpinner name="crescent"/> Reading controller definition...</p>}
        {error && <p className="hardware-error" role="alert">{error}</p>}
        {model && <>
            <p className="dashboard-view-notice">{notice}</p>
            <div className="hardware-sheet">
                <div className="hardware-endpoints"><h3>IN endpoints</h3><div>{model.endpoints.filter(item => item.direction === 'in').map(capsule)}</div>{!model.endpoints.some(item => item.direction === 'in') && <p>No registered IN endpoints.</p>}</div>
                <div className="hardware-map-tools"><span>Schematic / pin positions are illustrative</span><button type="button" aria-pressed={fit} onClick={() => setFit(value => !value)}>{fit ? 'Readable size' : 'Fit overview'}</button></div>
                <div className="hardware-scroll" tabIndex={0} aria-label="Physical schematic; scroll horizontally to inspect connections">
                    <div className={`hardware-canvas${fit ? ' hardware-fit' : ''}`} style={{ aspectRatio: `900 / ${layout.height}` }}>
                        <svg viewBox={`0 0 900 ${layout.height}`} role="img" aria-label={`${model.board} schematic with ${model.physical.length} physical components`}>
                            <rect x="366" y="20" width="168" height={layout.height - 40} rx="18" className="hardware-pcb"/>
                            <rect x="396" y="72" width="108" height="136" rx="8" className="hardware-module"/>
                            <path d="M397 58V37h16v20h18V37h18v20h18V37h18v20h18" className="hardware-antenna"/>
                            <text x="450" y="130" textAnchor="middle" className="hardware-board-name">{model.board}</text>
                            <text x="450" y="153" textAnchor="middle" className="hardware-board-subtitle">{model.flashMb === null ? 'FLASH UNKNOWN' : `${model.flashMb} MB FLASH`}</text>
                            <text x="450" y="173" textAnchor="middle" className="hardware-board-subtitle">{model.psramMb === null ? 'PSRAM UNKNOWN' : `${model.psramMb} MB PSRAM`}</text>
                            <rect x="421" y={layout.height - 60} width="58" height="33" rx="7" className="hardware-module"/>
                            <rect x="433" y={layout.height - 45} width="34" height="6" rx="3" fill="#233b33"/>
                            {Array.from({ length: Math.max(5, Math.floor((layout.height - 100) / 25)) }, (_, index) => <g key={index}><circle cx="380" cy={65 + index * 25} r="4" className="hardware-unused-pin"/><circle cx="520" cy={65 + index * 25} r="4" className="hardware-unused-pin"/></g>)}
                            {layout.nodes.map(({ item, side, y }) => <g key={item.id} className={`hardware-wire hardware-${item.kind}`}>
                                {item.ports.map((port, index) => {
                                    const lineY = y + 48 + index * 26, left = side === 'left', pinX = left ? 380 : 520;
                                    return <g key={`${port.role}:${port.resource}`}><path d={`M${left ? 275 : 625} ${y + 22} H${left ? 292 + index * 3 : 608 - index * 3} V${lineY} H${pinX}`} fill="none" strokeWidth="2"/>
                                        <circle cx={pinX} cy={lineY} r="5"/>
                                        <text x={left ? 300 : 600} y={lineY - 6} textAnchor={left ? 'start' : 'end'}>{port.label}</text>
                                    </g>;
                                })}
                            </g>)}
                        </svg>
                        {layout.nodes.map(({ item, side, y, height }) => <div key={item.id} className={`hardware-node hardware-node-${side}`} style={{ top: `${y / layout.height * 100}%`, height: `${height / layout.height * 100}%` }}>{capsule(item)}<small>{item.ports.map(port => `${port.role}: ${port.resource}`).join(' / ')}</small></div>)}
                    </div>
                </div>
                {!model.physical.length && <p className="hardware-empty">No physical bindings are published by this controller.</p>}
                <p className="hardware-scroll-hint">On a small screen, swipe sideways for readable labels or choose Fit overview. Select a capsule for full binding details.</p>
                <div className="hardware-endpoints"><h3>OUT endpoints</h3><div>{model.endpoints.filter(item => item.direction === 'out').map(capsule)}</div>{!model.endpoints.some(item => item.direction === 'out') && <p>No registered OUT endpoints.</p>}</div>
            </div>
            {!!model.logical.length && <details className="hardware-logical"><summary>Components without physical pins ({model.logical.length})</summary><p>Function, endpoint and other logical bindings have no GPIO connection.</p><div>{model.logical.map(capsule)}</div></details>}
            {selected && <section ref={details} className="hardware-details" aria-label="Connection details"><div><h3>{selected.name}</h3><button type="button" onClick={() => setSelected(null)} aria-label="Close connection details">Close</button></div><p>{selected.detail}</p>{selected.ports.length ? <dl>{selected.ports.map(port => <div key={`${port.role}:${port.resource}`}><dt>{port.channel ? `${port.channel} / ${port.role}` : port.role}</dt><dd>{port.gpio === null ? 'Pin not published' : `GPIO ${port.gpio}`}<br/><span>{port.resource}</span></dd></div>)}</dl> : <p>No physical GPIO binding.</p>}</section>}
        </>}
    </section>;
}
