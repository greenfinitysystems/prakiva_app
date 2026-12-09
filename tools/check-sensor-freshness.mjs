// node tools/check-sensor-freshness.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/services/sensor-freshness.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
const module = { exports: {} };
new Function('module', 'exports', compiled.outputText)(module, module.exports);
const { observeSensorSample, sensorSampleStale, sensorFreshnessLimit } = module.exports;

// Epoch/clock offset never changes freshness, including controller clock corrections.
for (const epoch of [100, 1800000000, 4000000000]) {
    for (const cycle of [1, 5, 15, 60]) {
        let sample = null;
        for (let elapsed = 0; elapsed <= 180000; elapsed += 2000) {
            sample = observeSensorSample(sample, epoch + Math.floor(elapsed / (cycle * 1000)) * cycle, elapsed);
            assert(!sensorSampleStale(sample, elapsed, cycle), `Healthy ${cycle}s cycle must not become stale`);
        }
        const frozenAt = sample.progressedAt;
        const receivedAt = frozenAt + sensorFreshnessLimit(cycle) + 1;
        sample = observeSensorSample(sample, sample.timestamp, receivedAt);
        assert(sensorSampleStale(sample, receivedAt, cycle), 'Successful polls must not hide a frozen sample');
        sample = observeSensorSample(sample, sample.timestamp - 50, receivedAt + 1);
        assert(!sensorSampleStale(sample, receivedAt + 1, cycle), 'Backward clock correction is sample progress');
    }
}
let sample = observeSensorSample(null, 1800000000, 0);
assert(sensorSampleStale(sample, 15001, 5), 'A stopped connection becomes stale without another response');
sample = observeSensorSample(sample, 1800000001, 16000);
assert(!sensorSampleStale(sample, 16000, 5), 'A new sample recovers immediately');
assert(!sensorSampleStale(null, 100000, 5));
sample = observeSensorSample(null, 0, 0);
sample = observeSensorSample(sample, 0, 20000);
assert(!sensorSampleStale(sample, 20000, 5), 'Without controller timestamps, successful receipt is the available freshness evidence');
assert(sensorSampleStale(sample, 35001, 5));
assert.equal(sensorFreshnessLimit(15), 34000);
assert.equal(sensorFreshnessLimit(NaN), 124000);
// New firmware supplies monotonic sample age, independent of UTC and value changes.
sample = observeSensorSample(null, 0, 1000, {ageMilliseconds:20000,freshnessLimitMilliseconds:34000});
assert(!sensorSampleStale(sample,1000,15));
sample = observeSensorSample(sample, 0, 17000, {ageMilliseconds:36000,freshnessLimitMilliseconds:34000});
assert(sensorSampleStale(sample,17000,15));
sample = observeSensorSample(sample, 0, 18000, {ageMilliseconds:0,freshnessLimitMilliseconds:34000});
assert(!sensorSampleStale(sample,18000,15));
sample = observeSensorSample(sample,100,19000,{ageMilliseconds:200000,freshnessLimitMilliseconds:0});
assert(!sensorSampleStale(sample,19000,1),'An endpoint configured not to expire remains usable despite its sample age');
assert(sensorSampleStale(sample,35001,1),'Transport silence still expires the display for an unlimited-life endpoint');
sample=observeSensorSample(null,0,0,{ageMilliseconds:0,freshnessLimitMilliseconds:124000});
assert(sensorSampleStale(sample,15001,60),'A long control cycle does not hide transport silence on new firmware');
console.log('Sensor freshness passed: clock offsets, 1/5/15/60-second cycles, frozen samples, disconnected polling, backward clock corrections, recovery and missing timestamps.');
