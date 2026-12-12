// Run with node tools/check-endpoints.mjs. Uses the same fixtures as the production C++ tests.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cache = new Map();
function load(filename) {
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} }; cache.set(filename, module);
    const compiled = ts.transpileModule(readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
    const require = name => load(path.resolve(path.dirname(filename), `${name}.ts`));
    new Function('require', 'module', 'exports', compiled.outputText)(require, module, module.exports);
    return module.exports;
}
const contract = load(path.join(root, 'src/services/endpoint-contract.ts'));
const bindings = load(path.join(root, 'src/services/resource-bindings.ts'));
const references = load(path.join(root, 'src/services/configuration-references.ts'));
const { validateThresholdConfigurations } = load(path.join(root, 'src/config/threshold-validation.ts'));
const cases = JSON.parse(readFileSync(path.join(root, '../prakiva_firmware/tools/tests/endpoint-contract-cases.json'), 'utf8'));
for (const test of cases.migrations) {
    const original = structuredClone(test.input);
    const result = contract.migrateEndpointConfiguration(test.input);
    assert.deepEqual(result, test.expected, test.name);
    assert.deepEqual(contract.migrateEndpointConfiguration(result), result, `${test.name}: idempotence`);
    assert.deepEqual(test.input, original, 'Migration must not mutate the source document');
}
for (const test of cases.declarations) {
    if (test.valid) assert.doesNotThrow(() => contract.validateEndpoint(test.value), test.name);
    else assert.throws(() => contract.validateEndpoint(test.value), undefined, test.name);
}
const endpoints = {
    received: { contract_version: 2, direction: 'in', protocol: 'http-post', path: '/received', secret_key: 'key', returns: { value: 'float', flag: 'bool', label: 'string' } },
    fetched: { contract_version: 2, direction: 'out', protocol: 'http-get', endpoint_uri: 'http://fetch', returns: { value: 'float' } },
    action: { contract_version: 2, direction: 'out', protocol: 'http-post', endpoint_uri: 'http://action', arguments: { speed: 'int', mode: 'string' }, command_field: 'speed', request: { additional_json: { mode: 'auto' } } },
};
for (const id of ['received', 'fetched']) assert(bindings.sensorBindingValid({ resource_id: id, return_field: 'value' }, endpoints));
assert(bindings.sensorBindingValid({ resource_id: 'received', return_field: 'flag' }, endpoints));
assert(!bindings.sensorBindingValid({ resource_id: 'received', return_field: 'label' }, endpoints));
assert(!contract.endpointHasData(endpoints.action));
assert(contract.endpointAcceptsActuator(endpoints.action));
assert.deepEqual(contract.endpointRequiredArguments(endpoints.action), ['speed']);
assert.deepEqual(contract.endpointRequiredArguments(endpoints.action, { speed: 0 }), []);
assert.deepEqual(contract.endpointRequiredArguments(endpoints.action, { speed: 0, mode: 'manual' }), ['mode']);
assert.deepEqual(contract.endpointRequiredArguments(endpoints.action, { speed: '0' }), ['speed']);
assert(!contract.endpointAcceptsActuator({ ...endpoints.action, arguments: { ...endpoints.action.arguments, missing: 'bool' } }));
assert(!contract.endpointAcceptsActuator(endpoints.received));
const document = { controls: { fan: { channelPolicies: { output: 'threshold_rules' }, inlineConfigurations: { output: { resource_id: 'received', return_field: 'value', lowThreshold: 10, highThreshold: 20, lowAction: 'off', highAction: 'on' } } } } };
assert.equal(validateThresholdConfigurations(document, [], endpoints), null);
assert.match(validateThresholdConfigurations(document, [], {}), /endpoint/);
assert.deepEqual(references.resourceUsers('endpoint', 'received', {}, {}, {}, document), ['policy fan.output']);
const memory = new Map();
globalThis.localStorage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value), removeItem: key => memory.delete(key) };
const store = load(path.join(root, 'src/services/resource-draft-store.ts')).ResourceDraftStore;
store.set('controller-a', cases.migrations[0].input.user_resources);
assert.deepEqual(store.get('controller-a'), cases.migrations[0].expected.user_resources);
assert.equal(store.get('controller-b'), null);
memory.set('prakiva.resource-draft.v1.legacy-draft', JSON.stringify(cases.migrations[1].input.user_resources));
store.migrateLegacy('legacy-draft', { received: endpoints.received });
assert(store.get('legacy-draft').received, 'Pre-v2 drafts must preserve newly migrated incoming routes');
store.set('modern-draft', {});
store.migrateLegacy('modern-draft', { received: endpoints.received });
assert.deepEqual(store.get('modern-draft'), {}, 'A modern explicit deletion must remain a deletion');
console.log(`Endpoint app contracts passed: ${cases.migrations.length} shared migrations, ${cases.declarations.length} shared declaration cases, both-direction source selection, argument eligibility, endpoint threshold/deletion references and local draft migration.`);

// The same BLE declaration/connection fixtures run against C++ on the firmware side.
cache.set(path.join(root, 'src/services/controller-api.ts'), { exports: {} });
cache.set(path.join(root, 'src/services/controller-session-store.ts'), { exports: {} });
const ble = load(path.join(root, 'src/services/ble-connections.ts'));
for (const fixture of JSON.parse(readFileSync(path.join(root, '../prakiva_firmware/tools/tests/ble-contract-cases.json'), 'utf8'))) {
    if (fixture.valid) assert.doesNotThrow(() => ble.validateBleReferences(fixture.configuration), fixture.name);
    else assert.throws(() => ble.validateBleReferences(fixture.configuration), undefined, fixture.name);
}
const connection = { peer: { name: 'Companion', address: 'aa:bb:cc:dd:ee:ff', address_type: 0 } };
ble.BleConnectionDraftStore.set('one', connection);
assert.deepEqual(ble.BleConnectionDraftStore.get('one'), connection);
assert.equal(ble.BleConnectionDraftStore.get('two'), null);
ble.BleConnectionDraftStore.clear('one');assert.equal(ble.BleConnectionDraftStore.get('one'), null);
assert.throws(() => ble.parseBleStatus({}));
assert.throws(() => ble.parseBleStatus({contract_version:1,enabled:true,initialized:true,connections:{},job:{job_id:1,kind:'scan',done:true}}));
assert.equal(ble.parseBleStatus({contract_version:1,enabled:true,initialized:true,connections:{peer:{connected:false,state:'DISCONNECTED'}},job:{job_id:1,kind:'scan',done:true,success:true,devices:[]}}).job.success, true);
console.log('BLE app contracts passed: shared connection/reference validation, replacement identity, scoped drafts and strict async-job status.');
