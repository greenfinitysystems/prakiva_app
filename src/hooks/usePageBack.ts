import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

/** Use the page's existing leave flow; Ionic overlays keep their higher priority. */
export function usePageBack(path: string, onBack: () => void, dirty = false) {
    const { pathname } = useLocation();
    const latest = useRef(onBack);
    latest.current = onBack;
    useEffect(() => {
        if (pathname !== path) return;
        const hardwareBack = (event: Event) => {
            const back = event as CustomEvent<{ register: (priority: number, handler: () => void) => void }>;
            back.detail?.register(10, () => latest.current());
        };
        const unload = (event: BeforeUnloadEvent) => {
            if (dirty) { event.preventDefault(); event.returnValue = ''; }
        };
        document.addEventListener('ionBackButton', hardwareBack);
        window.addEventListener('beforeunload', unload);
        return () => {
            document.removeEventListener('ionBackButton', hardwareBack);
            window.removeEventListener('beforeunload', unload);
        };
    }, [pathname, path, dirty]);
}
