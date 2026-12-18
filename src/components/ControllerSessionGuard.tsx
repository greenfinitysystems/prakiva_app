/**
 * PRAKIVA — ControllerSessionGuard
 * Observe invalidation events for the selected controller and redirect through normal authentication.
 */
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { SavedController } from '../models/saved-controller';
import { ControllerSessionStore } from '../services/controller-session-store';
import { subscribeSessionInvalidation } from '../services/controller-session-events';

const protectedPaths = new Set([
    '/controller-change-password', '/controller-dashboard', '/controller-network-alerts',
    '/controller-recovery', '/quick-start', '/connectivity', '/controller-debug', '/controller-reports', '/controller-diagnostics', '/controller-maintenance', '/controller-firmware-update', '/wifi-configuration',
    '/time-configuration', '/system-timing', '/controls-configuration', '/resources', '/functions',
]);

/** Render controller session guard using the supplied properties and local state. */
export default function ControllerSessionGuard() {
    const location = useLocation();
    const navigate = useNavigate();
    const controller = (location.state as { controller?: SavedController } | null)?.controller;
    const protectedRoute = protectedPaths.has(location.pathname) ||
        location.pathname.startsWith('/control-editor/') || location.pathname.startsWith('/sensor-detail/');

    useEffect(()=>{
        if(!controller||location.pathname==='/controller-recovery')return;
        const listener=(event:Event)=>{const detail=(event as CustomEvent<{address:string;httpPort:number}>).detail;if(detail?.address===controller.address&&detail.httpPort===controller.httpPort)navigate('/controller-recovery',{replace:true,state:{controller}});};
        window.addEventListener('prakiva:recovery-required',listener);return()=>window.removeEventListener('prakiva:recovery-required',listener);
    },[controller,location.pathname,navigate]);
    useEffect(() => {
        if (!controller || !protectedRoute) return;
        let active = true;
        const unsubscribe = subscribeSessionInvalidation(event => {
            // Ignore invalidation notifications for other controller endpoints.
            if (event.address !== controller.address || event.httpPort !== controller.httpPort) return;
            // Clear only the matching session so a newer login is not discarded.
            void ControllerSessionStore.clearIfMatching(controller.deviceId, event.sessionToken).then(async cleared => {
                if (!cleared || !active) return;
                const current = await ControllerSessionStore.load(controller.deviceId);
                if (active && !current) navigate('/controller-login', { replace: true, state: { controller, ...(location.pathname === '/controller-firmware-update' ? { returnTo: location.pathname } : {}) } });
            }).catch(error => console.error('[Prakiva] Session invalidation failed:', error));
        });
        return () => { active = false; unsubscribe(); };
    }, [controller, protectedRoute, navigate, location.pathname]);
    return null;
}
