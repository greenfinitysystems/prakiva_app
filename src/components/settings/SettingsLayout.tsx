import type { ReactNode } from 'react';
import { IonIcon, IonSpinner } from '@ionic/react';
import { alertCircleOutline, checkmarkCircleOutline, chevronDownOutline, informationCircleOutline, warningOutline } from 'ionicons/icons';
import '../../theme/skins/default/styles/pages/ControllerSettings.css';

export function SettingsHero({ controller, title, description, icon }: { controller: string; title: string; description: string; icon: string }) {
    return <header className="settings-hero"><div><p className="settings-eyebrow">{controller}</p><h1>{title}</h1><p className="settings-description">{description}</p></div><span className="settings-hero-icon"><IonIcon icon={icon} aria-hidden="true"/></span></header>;
}
interface SectionProps { title: string; description?: string; icon: string; children: ReactNode; collapsible?: boolean; initialOpen?: boolean; meta?: ReactNode; danger?: boolean }
export function SettingsSection({ title, description, icon, children, collapsible = false, initialOpen = false, meta, danger = false }: SectionProps) {
    const heading = <><span className="settings-section-icon"><IonIcon icon={icon} aria-hidden="true"/></span><span className="settings-section-heading"><span className="settings-section-title">{title}</span>{description && <span className="settings-section-description">{description}</span>}</span>{meta && <span className="settings-pill">{meta}</span>}{collapsible && <IonIcon className="settings-chevron" icon={chevronDownOutline} aria-hidden="true"/>}</>;
    return collapsible ? <details className={`settings-section${danger ? ' settings-section-danger' : ''}`} open={initialOpen}><summary>{heading}</summary><div className="settings-section-body">{children}</div></details>
        : <section className={`settings-section${danger ? ' settings-section-danger' : ''}`} aria-label={title}><header className="settings-section-header">{heading}</header><div className="settings-section-body">{children}</div></section>;
}
export function SettingsNotice({ children, tone = 'info', loading = false }: { children: ReactNode; tone?: 'info' | 'success' | 'warning' | 'error'; loading?: boolean }) {
    const icon = tone === 'error' ? alertCircleOutline : tone === 'success' ? checkmarkCircleOutline : tone === 'warning' ? warningOutline : informationCircleOutline;
    return <div className={`settings-notice settings-notice-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>{loading ? <IonSpinner name="crescent"/> : <IonIcon icon={icon} aria-hidden="true"/>}<span>{children}</span></div>;
}
export function SettingsSummary({ items, compact = false }: { items: { label: string; value: ReactNode; icon?: string }[]; compact?: boolean }) {
    return <dl className={`settings-summary${compact ? ' settings-summary-compact' : ''}`}>{items.map(item => <div key={item.label}>{item.icon && <IonIcon icon={item.icon} aria-hidden="true"/>}<dt>{item.label}</dt><dd>{item.value}</dd></div>)}</dl>;
}
export function SettingsRows({ rows }: { rows: readonly (readonly [string, ReactNode])[] }) {
    return <dl className="settings-data">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}
