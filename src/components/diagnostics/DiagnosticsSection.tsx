import type { ReactNode } from 'react';
import { IonIcon } from '@ionic/react';
import { chevronDownOutline } from 'ionicons/icons';

interface Props {
    title: string;
    description?: string;
    icon: string;
    meta?: ReactNode;
    initialOpen?: boolean;
    children: ReactNode;
    className?: string;
}
/** Native disclosure keeps sections keyboard accessible and independent of data fetching. */
export default function DiagnosticsSection({ title, description, icon, meta, initialOpen = false, children, className = '' }: Props) {
    return <details className={`diagnostics-section ${className}`} open={initialOpen}>
        <summary>
            <span className="diagnostics-section-icon"><IonIcon icon={icon} aria-hidden="true"/></span>
            <span className="diagnostics-section-heading"><span className="diagnostics-section-title">{title}</span>{description && <span className="diagnostics-section-description">{description}</span>}</span>
            {meta && <span className="diagnostics-section-meta">{meta}</span>}
            <IonIcon className="diagnostics-chevron" icon={chevronDownOutline} aria-hidden="true"/>
        </summary>
        <div className="diagnostics-section-body">{children}</div>
    </details>;
}

export function DiagnosticRows({ rows }: { rows: readonly (readonly [string, ReactNode])[] }) {
    return <dl className="diagnostics-data">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}
