// Run real editor logic with retained page instances and shared navigation events.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const snapshots = new Map(), listeners = new Map(), navigation = [];
const clone = value => structuredClone(value);
const empty = () => ({ control: { inlineConfigurations: {}, curves: [], workspace: {} }, channelColors: {} });
let pathname = '/control-editor/heater', saved = 0;
const store = {
    getControlEditorSnapshot: id => clone(snapshots.get(id) ?? empty()),
    getControl: id => store.getControlEditorSnapshot(id).control,
    getChannelPolicies: () => ({ 'heater:output': 'manual_binary', 'chiller:output': 'manual_binary' }),
    getChannelColors: () => ({}), getCapabilityLabels: () => ({}), load: () => ({}),
    save: () => { ++saved; },
    restoreControlEditorSnapshot: (id, snapshot) => snapshots.set(id, clone(snapshot)),
};
const events = {
    addEventListener(type, callback) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(callback); },
    removeEventListener: (type, callback) => listeners.get(type)?.delete(callback),
    setInterval: () => 0, clearInterval: () => {}, history: { pushState() {}, state: {} },
};
const source = readFileSync(new URL('../src/pages/ControlEditorPage.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } });
const same = (a, b) => a && b && a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
function editor(id) {
    const slots = []; let cursor = 0, enter, leave;
    const memo = (factory, deps) => { const index = cursor++; if (!same(slots[index]?.deps, deps)) slots[index] = { deps, value: factory() }; return slots[index].value; };
    const react = {
        useState(initial) { const index = cursor++; if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial; return [slots[index], value => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }]; },
        useRef: value => memo(() => ({ current: value }), []), useMemo: memo,
        useCallback: (callback, deps) => memo(() => callback, deps),
        useEffect(callback, deps) { const index = cursor++; if (!same(slots[index]?.deps, deps)) { slots[index]?.cleanup?.(); slots[index] = { deps, cleanup: callback() }; } },
    };
    const capability = { id, name: id, kind: 'actuator', channels: [{ id: 'output', label: 'Output', valueType: 'binary' }] };
    const route = { controller: { deviceId: 'test-controller' }, capability, capabilities: [capability] };
    const require = name => {
        if (name.endsWith('CurvePresentationSwitch')) return { default: 'CurvePresentationSwitch' };
        if (name === 'react') return react;
        if (name === 'react/jsx-runtime') return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
        if (name === '@ionic/react') return new Proxy({
            useIonViewWillEnter(callback, deps = []) { enter = react.useCallback(callback, deps); },
            useIonViewWillLeave(callback, deps = []) { leave = react.useCallback(callback, deps); },
        }, { get: (target, key) => target[key] ?? key });
        if (name === 'react-router-dom') return { useLocation: () => ({ pathname, state: route, search: '', hash: '' }), useNavigate: () => amount => navigation.push(amount), useParams: () => ({ capabilityId: id }), useSearchParams: () => [new URLSearchParams()] };
        if (name.endsWith('control-configuration-store')) return { ControlConfigurationStore: store };
        if (name.endsWith('control-profile-store')) return { ControlProfileStore: { getCustomProfiles: () => [] } };
        if (name.endsWith('controller-capabilities')) return { channelPolicyKey: (cap, channel) => `${cap}:${channel}` };
        if (name.endsWith('trigger-validation')) return { validateTriggerRangeConfiguration: () => ({ valid: true }) };
        if (name.endsWith('threshold-validation')) return { configuredThresholdSensors: () => [], validateThresholdConfigurations: () => null };
        if (name.endsWith('channel-contract')) return { validateResourceValuePolicies: () => null };
        if (name.endsWith('sensor-source-configuration-store')) return { SensorSourceConfigurationStore: { getAll: () => ({}) } };
        if (name.endsWith('resource-draft-store')) return { ResourceDraftStore: { get: () => null } };
        if (name.endsWith('function-configuration')) return { FunctionDraftStore: { get: () => null } };
        if (name.endsWith('controller-session-store')) return { ControllerSessionStore: { load: async () => null } };
        if (name.endsWith('configuration-apply')) return { markLocalConfigurationPending() {} };
        if (name.endsWith('controller-api')) return {};
        if (name.endsWith('controller-synchronization-store')) return { ControllerSynchronizationStore: { load: async () => null } };
        if (name.endsWith('event-configuration')) return { EventDraftStore: { get: () => null }, parseEvents: () => ({}), validateEventPolicies() {} };
        if (name.endsWith('/GraphColorPicker')) return { default: 'GraphColorPicker', GRAPH_COLORS: [['#d1d5db','Silver'],['#3b82f6','Blue']] };
        if (name.endsWith('.css')) return {};
        return new Proxy({ default: name, POLICY_LABELS: {} }, { get: (target, key) => target[key] ?? key });
    };
    const module = { exports: {} };
    new Function('require', 'module', 'exports', 'window', 'document', compiled.outputText)(require, module, module.exports, events, events);
    return {
        render() { cursor = 0; return module.exports.default(); },
        enter() { enter(); }, leave() { leave(); },
    };
}
function alert(tree) {
    if (!tree || typeof tree !== 'object') return null;
    if (tree.type === 'IonAlert') return tree;
    for (const child of [tree.props?.children].flat(Infinity)) { const result = alert(child); if (result) return result; }
    return null;
}
function back() {
    const registrations = [];
    for (const handler of listeners.get('ionBackButton') ?? []) handler({ detail: { register: (_, callback) => registrations.push(callback) } });
    assert.equal(registrations.length, 1, 'Only the visible editor handles hardware Back');
    registrations[0]();
}
const heater = editor('heater'), chiller = editor('chiller');
heater.render(); heater.enter(); heater.render();
snapshots.set('heater', { ...empty(), control: { ...empty().control, inlineConfigurations: { output: { value: 1 } } } });
back();assert(alert(heater.render()).props.isOpen);
assert.equal(alert(heater.render()).props.buttons.find(button => button.text === 'Save and leave').handler(), true);
assert.equal(saved, 1);assert.deepEqual(navigation, [-1]);
// No second prompt in the transition before Ionic sends willLeave.
const prevented = { count: 0, preventDefault() { ++this.count; } };
for (const handler of listeners.get('beforeunload') ?? []) handler(prevented);
assert.equal(prevented.count, 0);
heater.leave();pathname = '/control-editor/chiller';heater.render();chiller.render();chiller.enter();chiller.render();
snapshots.set('chiller', { ...empty(), control: { ...empty().control, inlineConfigurations: { output: { value: 1 } } } });
back();assert(alert(chiller.render()).props.isOpen);assert(!alert(heater.render()).props.isOpen);
assert.equal(alert(chiller.render()).props.buttons.find(button => button.text === 'Discard and leave').handler(), true);
assert.deepEqual(store.getControlEditorSnapshot('chiller'), empty());
assert.equal(store.getControlEditorSnapshot('heater').control.inlineConfigurations.output.value, 1, 'Discard preserves the other actuator');
chiller.leave();pathname = '/control-editor/heater';chiller.render();heater.render();heater.enter();heater.render();
const before = navigation.length;back();assert.equal(navigation.length, before + 1);assert(!alert(heater.render()).props.isOpen, 'Saved editor reopens cleanly');
console.log('Actuator editor navigation passed: retained editors, Save/Discard, scoped restoration, transition guards and clean re-entry.');
