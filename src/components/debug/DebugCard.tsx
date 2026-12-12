import type { ReactNode } from 'react';

interface Props {
    id: string;
    title: string;
    description?: string;
    number?: number;
    badge?: string;
    warning?: boolean;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    children: ReactNode;
}

export default function DebugCard({ id, title, description, number, badge, warning, open, onOpenChange, children }: Props) {
    return <details id={id} className={`debug-card${number ? ' debug-stage-card' : ''}${warning ? ' is-warning' : ''}`} open={open}
        onToggle={event => { if (event.target === event.currentTarget) onOpenChange(event.currentTarget.open); }}>
        <summary>
            {number && <span className="debug-card-number" aria-hidden="true">{number}</span>}
            <span className="debug-card-heading"><strong>{title}</strong>{description && <small>{description}</small>}</span>
            {badge && <span className="debug-card-badge">{badge}</span>}
            <span className="debug-card-chevron" aria-hidden="true" />
        </summary>
        <div className="debug-card-body">{children}</div>
    </details>;
}
