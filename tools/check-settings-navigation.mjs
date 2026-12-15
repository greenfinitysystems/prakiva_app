// Exercise cached settings pages across rediscovery without unmounting them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const same = (a, b) => a && b && a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
const settle = () => new Promise(resolve => setImmediate(resolve));

function harness(page) {
    const slots = [], requests = [];
    let cursor = 0, entry, controller;
    const memo = (create, deps) => {
        const index = cursor++;
        if (!same(slots[index]?.deps, deps)) slots[index] = { deps, value: create() };
        return slots[index].value;
    };
    const react = {
        useState(initial) {
            const index = cursor++;
            if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
            return [slots[index], value => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
        },
        useRef: initial => memo(() => ({ current: initial }), []),
        useCallback: (callback, deps) => memo(() => callback, deps),
        useEffect: (callback, deps) => { memo(() => { callback(); return true; }, deps); },
    };
    const lifecycle = (callback, deps = []) => memo(() => { entry = callback; return true; }, deps);
    const timing = { controller_cycle_seconds: 1, minimum_seconds: 1, maximum_seconds: 60,
        out_endpoint_flood_control_seconds: 5, in_endpoint_flood_control_seconds: 1 };
    const api = {
        async controllerRequest(address, port, operation, fields) {
            requests.push({ address, port, operation, fields });
            if (operation === 'set_system_timing') Object.assign(timing, fields);
            return { status: 'ok', data: { ...timing } };
        },
        async getWifiStatus(address, port) { requests.push({ address, port }); return { wifi_type: 'STA', wifi_status: 'connected' }; },
    };
    const module = { exports: {} };
    const require = name => {
        if(name.endsWith('usePageBack'))return{usePageBack:()=>{}};
        if(name.endsWith('settings/SecretInput'))return{default:'SecretInput'};
        if (name === 'react') return react;
        if (name === 'react/jsx-runtime') return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
        if (name === '@ionic/react') return new Proxy({ useIonViewDidEnter: lifecycle, useIonViewWillEnter: lifecycle }, { get: (target, key) => target[key] ?? key });
        if (name === 'react-router-dom') return { useLocation: () => ({ state: { controller } }), useNavigate: () => () => {} };
        if (name.endsWith('controller-api')) return api;
        if (name.endsWith('controller-session-store')) return { ControllerSessionStore: { load: async id => ({ sessionToken: `session-${id}` }) } };
        if (name.includes('SettingsLayout') || name === 'ionicons/icons') return new Proxy({}, { get: (_, key) => key });
        if (name.endsWith('.css')) return {};
        throw new Error(`Unexpected import: ${name}`);
    };
    const compiled = ts.transpileModule(readFileSync(new URL(`../src/pages/${page}.tsx`, import.meta.url), 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    });
    new Function('require', 'module', 'exports', compiled.outputText)(require, module, module.exports);
    return {
        requests,
        render(target) { controller = target; cursor = 0; return module.exports.default(); },
        async enter() { entry(); await settle(); },
    };
}

const original = { deviceId: 'controller-one', name: 'Aquarium', address: '192.168.10.1', httpPort: 8080 };
for (const page of ['SystemTimingPage', 'WifiConfiguration']) {
    const view = harness(page);
    for (const target of [original, { ...original, address: '192.168.29.13' }, { ...original, address: '192.168.29.13', httpPort: 8081 },
        { ...original, deviceId: 'controller-two', address: '192.168.29.14' }]) {
        view.requests.length = 0;
        view.render(target);
        await view.enter();
        assert(view.requests.length > 0, `${page} refreshes on entry`);
        assert(view.requests.every(request => request.address === target.address && request.port === target.httpPort), `${page} uses the current endpoint on a cached page`);
        if (page === 'SystemTimingPage') assert(view.requests.every(request => request.fields.session_token === `session-${target.deviceId}`));
    }
}
console.log('Cached settings navigation passed: AP to home Wi-Fi, changed port and different controller use the current endpoint/session.');
