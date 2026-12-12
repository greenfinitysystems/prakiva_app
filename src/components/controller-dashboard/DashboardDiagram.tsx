import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { IonIcon } from '@ionic/react';
import { addOutline, removeOutline, scanOutline, gitNetworkOutline } from 'ionicons/icons';
import { ComponentIcon } from './ComponentIcon';
import { NODE_HEIGHT, NODE_WIDTH, type DashboardDiagram as Diagram, type DiagramNode, type DiagramPositions, type DiagramPoint } from '../../services/dashboard-diagram';
import '../../theme/styles/pages/DashboardViews.css';

interface Props {
    diagram: Diagram; positions: DiagramPositions; onPositionsChange: (positions: DiagramPositions) => void;
    onOpen: (node: DiagramNode) => void; disabled: boolean;
}
const iconKind = (node: DiagramNode) => node.kind === 'endpoint' ? node.direction === 'out' ? 'resource-out' : 'resource-in' : node.kind;
const kindLabel = (node: DiagramNode) => node.kind === 'endpoint' ? 'Endpoint' : node.kind[0].toUpperCase() + node.kind.slice(1);
const NodeIdentity = ({ node }: { node: DiagramNode }) => <>
    <ComponentIcon kind={iconKind(node)}/><span className="dashboard-node-identity"><span className="dashboard-node-kind">{kindLabel(node)}</span><strong>{node.label.toUpperCase()}</strong><span className="dashboard-node-description">{node.debugState&&<span className={`debug-node-led debug-node-${node.debugState}`} title={node.debugState} aria-label={node.debugState}/>} {node.description}</span></span>
</>;

export function DashboardList({ diagram, onOpen, disabled }: Pick<Props, 'diagram' | 'onOpen' | 'disabled'>) {
    return <div className="dashboard-list">{(['actuator', 'sensor', 'endpoint', 'function', 'procedure', 'event'] as const).map(kind => {
        const nodes = diagram.nodes.filter(node => node.kind === kind);
        return nodes.length > 0 && <section key={kind} aria-label={`${kind}s`}><h2>{kind === 'endpoint' ? 'Endpoints' : `${kind[0].toUpperCase()}${kind.slice(1)}s`} <span>{nodes.length}</span></h2>
            {nodes.map(node => <button className="dashboard-list-row" key={node.id} disabled={disabled} onClick={() => onOpen(node)}><NodeIdentity node={node}/><span className="dashboard-list-links">{diagram.edges.filter(edge => edge.source === node.id || edge.target === node.id).length} links</span><span aria-hidden="true">›</span></button>)}
        </section>;
    })}{!diagram.nodes.length && <p>No objects are declared yet.</p>}</div>;
}

export default function DashboardDiagram({ diagram, positions, onPositionsChange, onOpen, disabled }: Props) {
    const viewport = useRef<HTMLDivElement>(null);
    const [size, setSize] = useState({ width: 800, height: 500 });
    const [camera, setCamera] = useState({ x: 0, y: 0, zoom: 1 });
    const [selected, setSelected] = useState<string | null>(null);
    const [moving, setMoving] = useState(false);
    const cameraRef = useRef(camera); cameraRef.current = camera;
    const positionsRef = useRef(positions); positionsRef.current = positions;
    const pointers = useRef(new Map<number, DiagramPoint>());
    const gesture = useRef<{ start: DiagramPoint; camera: typeof camera; node?: string; position?: DiagramPoint; distance?: number; midpoint?: DiagramPoint } | null>(null);
    const dragged = useRef(false);
    const markerId = useId().replace(/:/g, '');
    const points = diagram.nodes.map(node => positions[node.id]).filter((point): point is DiagramPoint => !!point);
    const bounds = {
        x: points.length ? Math.min(...points.map(point => point.x)) - 36 : 0,
        y: points.length ? Math.min(...points.map(point => point.y)) - 36 : 0,
        width: points.length ? Math.max(...points.map(point => point.x)) - Math.min(...points.map(point => point.x)) + NODE_WIDTH + 72 : 800,
        height: points.length ? Math.max(...points.map(point => point.y)) - Math.min(...points.map(point => point.y)) + NODE_HEIGHT + 72 : 500,
    };
    const fit = () => {
        const zoom = Math.max(.12, Math.min(1, size.width / bounds.width, size.height / bounds.height));
        setCamera({ zoom, x: (size.width - bounds.width * zoom) / 2 - bounds.x * zoom, y: (size.height - bounds.height * zoom) / 2 - bounds.y * zoom });
    };
    const fitRef = useRef(fit); fitRef.current = fit;
    const signature = diagram.nodes.map(node => node.id).join('|');
    useLayoutEffect(() => {
        const element = viewport.current;
        if (!element) return;
        const observer = new ResizeObserver(entries => {
            const { width, height } = entries[0].contentRect;
            if (width > 0 && height > 0) setSize({ width, height });
        });
        observer.observe(element);
        return () => observer.disconnect();
    }, []);
    useEffect(() => { fitRef.current(); setSelected(null); }, [signature, size.width, size.height]);
    const zoomAt = (factor: number, point = { x: size.width / 2, y: size.height / 2 }) => {
        const current = cameraRef.current;
        const zoom = Math.max(.12, Math.min(2.5, current.zoom * factor));
        setCamera({ zoom, x: point.x - (point.x - current.x) * zoom / current.zoom, y: point.y - (point.y - current.y) * zoom / current.zoom });
    };
    const zoomRef = useRef(zoomAt); zoomRef.current = zoomAt;
    useEffect(() => {
        const element = viewport.current;
        if (!element) return;
        const wheel = (event: WheelEvent) => {
            event.preventDefault();
            const rect = element.getBoundingClientRect();
            zoomRef.current(Math.exp(-event.deltaY * .002), { x: event.clientX - rect.left, y: event.clientY - rect.top });
        };
        element.addEventListener('wheel', wheel, { passive: false });
        return () => element.removeEventListener('wheel', wheel);
    }, []);
    const pointFor = (event: ReactPointerEvent): DiagramPoint => {
        const rect = viewport.current!.getBoundingClientRect();
        return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    const startGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
        if (event.button !== 0 || disabled || pointers.current.size >= 2) return;
        const point = pointFor(event);
        pointers.current.set(event.pointerId, point);
        const node = (event.target as HTMLElement).closest<HTMLElement>('[data-node-id]')?.dataset.nodeId;
        dragged.current = false;
        if (pointers.current.size === 2) {
            const [a, b] = [...pointers.current.values()];
            gesture.current = { start: point, camera: cameraRef.current, distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), midpoint: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
            dragged.current = true;
        } else gesture.current = { start: point, camera: cameraRef.current, node, position: node ? positionsRef.current[node] : undefined };
        if (node) setSelected(node);
        event.currentTarget.setPointerCapture(event.pointerId);
    };
    const moveGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
        if (!pointers.current.has(event.pointerId) || !gesture.current) return;
        const point = pointFor(event), current = gesture.current;
        pointers.current.set(event.pointerId, point);
        if (pointers.current.size === 2 && current.distance && current.midpoint) {
            const [a, b] = [...pointers.current.values()];
            const zoom = Math.max(.12, Math.min(2.5, current.camera.zoom * Math.hypot(a.x - b.x, a.y - b.y) / current.distance));
            setCamera({ zoom, x: (a.x + b.x) / 2 - (current.midpoint.x - current.camera.x) * zoom / current.camera.zoom, y: (a.y + b.y) / 2 - (current.midpoint.y - current.camera.y) * zoom / current.camera.zoom });
            return;
        }
        const dx = point.x - current.start.x, dy = point.y - current.start.y;
        if (!dragged.current && Math.hypot(dx, dy) < 6) return;
        dragged.current = true; setMoving(true);
        if (current.node && current.position) onPositionsChange({ ...positionsRef.current, [current.node]: { x: current.position.x + dx / current.camera.zoom, y: current.position.y + dy / current.camera.zoom } });
        else setCamera({ ...current.camera, x: current.camera.x + dx, y: current.camera.y + dy });
    };
    const endGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
        if (!pointers.current.has(event.pointerId)) return;
        const current = gesture.current;
        pointers.current.delete(event.pointerId);
        if (event.type === 'pointerup' && !dragged.current && current?.node) {
            const node = diagram.nodes.find(item => item.id === current.node);
            if (node) onOpen(node);
        } else if (!dragged.current && !current?.node) setSelected(null);
        gesture.current = null;
        setMoving(false);
        // A remaining finger after a pinch may pan, but must never open a node.
        if (pointers.current.size === 1) gesture.current = { start: [...pointers.current.values()][0], camera: cameraRef.current };
    };
    const related = new Set(selected ? [selected] : []);
    if (selected) {
        for (const direction of ['source', 'target'] as const) {
            const pending = [selected], visited = new Set(pending);
            while (pending.length) {
                const id = pending.pop()!;
                for (const edge of diagram.edges) if (edge[direction] === id) {
                    const next = edge[direction === 'source' ? 'target' : 'source'];
                    related.add(next);
                    if (!visited.has(next)) { visited.add(next); pending.push(next); }
                }
            }
        }
    }
    return <section className="dashboard-diagram" aria-label="Declared dependency graph">
        <div className="dashboard-graph-toolbar"><span><IonIcon icon={gitNetworkOutline}/> {diagram.nodes.length} nodes · {diagram.edges.length} links</span><div>
            <button onClick={() => { onPositionsChange({}); window.requestAnimationFrame(() => fitRef.current()); }} disabled={disabled || !diagram.nodes.length}>Arrange</button>
            <button onClick={fit} aria-label="Fit graph" title="Fit graph"><IonIcon icon={scanOutline}/></button>
            <button onClick={() => zoomAt(.8)} aria-label="Zoom out"><IonIcon icon={removeOutline}/></button>
            <span className="dashboard-zoom-level">{Math.round(camera.zoom * 100)}%</span>
            <button onClick={() => zoomAt(1.25)} aria-label="Zoom in"><IonIcon icon={addOutline}/></button>
        </div></div>
        <div className={`dashboard-graph-viewport${moving ? ' is-moving' : ''}`} ref={viewport} onPointerDown={startGesture} onPointerMove={moveGesture} onPointerUp={endGesture} onPointerCancel={endGesture} onLostPointerCapture={endGesture}>
            <div className="dashboard-graph-world" style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})` }}>
                <svg className="dashboard-graph-edges" aria-hidden="true"><defs><marker id={markerId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z"/></marker></defs>
                    {diagram.edges.map(edge => {
                        const from = positions[edge.source], to = positions[edge.target];
                        if (!from || !to) return null;
                        const forward = to.x > from.x;
                        const x1 = from.x + NODE_WIDTH, y1 = from.y + NODE_HEIGHT / 2, x2 = to.x, y2 = to.y + NODE_HEIGHT / 2;
                        const bend = Math.max(48, Math.abs(x2 - x1) / 2);
                        const curve = forward ? `M${x1},${y1} C${x1 + bend},${y1} ${x2 - bend},${y2} ${x2},${y2}` : `M${x1},${y1} C${x1 + 64},${y1 - 90} ${x2 - 64},${y2 - 90} ${x2},${y2}`;
                        const active = !selected || (related.has(edge.source) && related.has(edge.target));
                        return <g key={edge.id} className={`dashboard-graph-edge${active ? ' is-related' : ' is-muted'}`}><title>{edge.label}</title><path d={curve} markerEnd={`url(#${markerId})`}/>{camera.zoom >= .65 && <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - (forward ? 9 : 68)} textAnchor="middle">{edge.label}</text>}</g>;
                    })}
                </svg>
                {diagram.nodes.map(node => {
                    const point = positions[node.id];
                    return point && <div role="button" tabIndex={disabled ? -1 : 0} aria-disabled={disabled} key={node.id} data-node-id={node.id} title={`${node.reference} — ${node.description}. Enter opens details; arrow keys move the node.`}
                        className={`dashboard-graph-node node-${node.kind}${node.unresolved ? ' is-unresolved' : ''}${selected === node.id ? ' is-selected' : ''}${selected && !related.has(node.id) ? ' is-muted' : ''}`}
                        style={{ left: point.x, top: point.y }} onFocus={() => setSelected(node.id)} onKeyDown={event => {
                            if (disabled) return;
                            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onOpen(node); }
                            if (event.key.startsWith('Arrow')) {
                                event.preventDefault();
                                const step = event.shiftKey ? 40 : 10;
                                onPositionsChange({ ...positions, [node.id]: { x: point.x + (event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0), y: point.y + (event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0) } });
                            }
                            if (event.key === 'Escape') setSelected(null);
                        }}><NodeIdentity node={node}/></div>;
                })}
            </div>
            {!diagram.nodes.length && <p className="dashboard-graph-empty">No objects are declared yet.</p>}
            {diagram.nodes.length > 0 && <svg className="dashboard-graph-minimap" viewBox={`${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`} aria-label="Graph overview" role="img">
                {diagram.nodes.map(node => { const point = positions[node.id]; return point && <rect key={node.id} x={point.x} y={point.y} width={NODE_WIDTH} height={NODE_HEIGHT} className={selected === node.id ? 'is-selected' : ''}/>; })}
                <rect x={-camera.x / camera.zoom} y={-camera.y / camera.zoom} width={size.width / camera.zoom} height={size.height / camera.zoom} className="minimap-window"/>
            </svg>}
        </div>
        <p className="dashboard-graph-help">Arrows show declared data and command flow. Drag nodes to arrange; drag the canvas to pan. Pinch or use + / − to zoom. Tap a node for details. Positions stay on this device.</p>
    </section>;
}
