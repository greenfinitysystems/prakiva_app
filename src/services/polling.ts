/** Periodic best-effort work with one request at a time. Callers own result lifetime.
 * Hidden documents pause work; returning to the foreground requests a fresh sample.
 * Stopping prevents new work but does not pretend to cancel an admitted HTTP request.
 */
export function startPolling(task: () => unknown | Promise<unknown>, intervalMs: number, options: {
    immediate?: boolean;
    onError?: (error: unknown) => void;
} = {}): () => void {
    let stopped = false;
    let running = false;
    const run = async () => {
        if (stopped || running || document.visibilityState === 'hidden') return;
        running = true;
        try { await task(); }
        catch (error) { options.onError?.(error); }
        finally { running = false; }
    };
    const refresh = () => { void run(); };
    const timer = window.setInterval(refresh, intervalMs);
    document.addEventListener('visibilitychange', refresh);
    if (options.immediate !== false) refresh();
    return () => {
        stopped = true;
        window.clearInterval(timer);
        document.removeEventListener('visibilitychange', refresh);
    };
}
