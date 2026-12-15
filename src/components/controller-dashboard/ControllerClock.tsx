import { startPolling } from '../../services/polling';
/**
 * PRAKIVA — ControllerClock
 * Reusable UI or supporting logic for controller clock.
 */
import { useEffect, useState } from 'react';
import { getTimeStatus, type TimeStatus } from '../../services/controller-api';

/** Data contract for props. */
interface Props {
    address: string;
    httpPort: number;
    sessionToken: string;
    active?: boolean;
}

/** Controller schedule time, not the handset's local timezone or clock. */
const ControllerClock: React.FC<Props> = ({ address, httpPort, sessionToken, active: visible = true }) => {
    const [sample, setSample] = useState<{ status: TimeStatus; receivedAt: number } | null>(null);
    const [now, setNow] = useState(() => performance.now());
    const [stale, setStale] = useState(false);

    useEffect(() => {
        setSample(null);
        setStale(false);
        if (!sessionToken || !visible) return;
        let active = true;
        /** Refresh. */
        const refresh = async () => {
            try {
                const status = await getTimeStatus(address, httpPort, sessionToken);
                if (active) {
                    setSample({ status, receivedAt: performance.now() });
                    setStale(false);
                }
            } catch {
                if (active) setStale(true);
            }
        };
        const stopSync = startPolling(refresh, 60_000);
        const stopTicks = startPolling(() => setNow(performance.now()), 1000);
        return () => {
            active = false;
            stopSync();
            stopTicks();
        };
    }, [address, httpPort, sessionToken, visible]);

    const valid = sample?.status.clock_valid && Number.isFinite(sample.status.schedule_unix_time)
        && sample.status.schedule_unix_time > 0;
    const scheduleMs = valid && sample
        ? sample.status.schedule_unix_time * 1000 + Math.max(0, now - sample.receivedAt)
        : null;
    const display = scheduleMs === null ? '--:--:--' : new Date(scheduleMs).toLocaleTimeString('en-GB', {
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: 'UTC',
    });
    return <div role="status" aria-label="Controller time" style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem',
        margin: '0 auto 0.8rem', color: 'var(--ion-text-color)', opacity: stale ? 0.65 : 1,
        fontVariantNumeric: 'tabular-nums',
    }}>
        <strong style={{ fontSize: '1.25rem', letterSpacing: '0.07em' }}>{display}</strong>
        {(!sessionToken || !valid || stale) && <span style={{ position: 'fixed', bottom: 'calc(10px + env(safe-area-inset-bottom, 0px))', left: '50%', transform: 'translateX(-50%)', zIndex: 10, pointerEvents: 'none', fontSize: '0.72rem', opacity: 0.75, whiteSpace: 'nowrap', padding: '3px 9px', borderRadius: '8px', background: 'var(--ion-background-color)' }}>
            {!sessionToken ? 'Connecting' : !sample ? (stale ? 'Unavailable' : 'Syncing')
                : !valid ? 'Clock not set' : 'Last known time'}
        </span>}
    </div>;
};

export default ControllerClock;
