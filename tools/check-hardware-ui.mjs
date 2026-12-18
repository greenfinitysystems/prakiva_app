import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), { chromium } = require(process.env.PRAKIVA_PLAYWRIGHT_MODULE || 'playwright');
const fixture = JSON.parse(readFileSync('node_modules/.cache/reports-fixture.json', 'utf8'));
fixture.discovery.operations.get_resources = true;
fixture.configuration.reboot_required = true;
fixture.configuration.configuration.app_configuration ??= {};
fixture.configuration.configuration.app_configuration.presentation ??= {};
fixture.configuration.configuration.app_configuration.presentation.capabilityLabels = { lighting: 'My lighting' };
const entries = [
    { id: 'remote_temperature', origin: 'user', registered: true, persisted: true, runtime: null, active_declaration: { direction: 'in', protocol: 'ble-json', secret_key: 'hidden-key' }, persisted_declaration: null },
    { id: 'weather_service', origin: 'user', registered: true, persisted: true, runtime: null, active_declaration: { direction: 'out', protocol: 'http-get' }, persisted_declaration: null },
    { id: 'pending_endpoint', origin: 'user', registered: false, persisted: true, runtime: null, active_declaration: null, persisted_declaration: { direction: 'in', protocol: 'http-get' } },
];
const browser = await chromium.launch({ headless: true, ...(process.env.PRAKIVA_BROWSER ? { executablePath: process.env.PRAKIVA_BROWSER } : {}) });
let cases = 0;
try {
    for (const skin of ['default', 'instrument', 'digital', 'aurora']) for (const colorScheme of ['light', 'dark']) for (const width of [390, 1100]) {
        const page = await browser.newPage({ viewport: { width, height: 1100 }, colorScheme, reducedMotion: 'reduce' }), errors = [], operations = [];
        let wrongIdentity = false;
        page.on('pageerror', error => errors.push(error.message));
        await page.route('**/api/v1', async route => {
            if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } });
            const packet = JSON.parse(route.request().postData()); operations.push(packet.operation);
            const data = packet.operation === 'get_capabilities' ? (wrongIdentity ? { ...fixture.discovery, device_id: 'wrong-controller' } : fixture.discovery) : packet.operation === 'get_configuration' ? fixture.configuration : packet.operation === 'get_resources' ? { resources: entries } : packet.operation === 'get_alerts' ? { alerts: [] } : packet.operation === 'validate_session' ? { session_valid: true } : { clock_valid: true, unix_time: 1800000000, rtc_available: true, sync_source: 'rtc', last_sync_unix: 1800000000, schedule_offset_minutes: 0, schedule_unix_time: 1800000000, wifi_sta_connected: true };
            return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ request_id: packet.request_id, protocol_version: '0.1', status: 'ok', data }) });
        });
        await page.addInitScript(({ fixture, skin }) => {
            localStorage.setItem('CapacitorStorage.prakiva.skin.v1', skin);
            localStorage.setItem(`CapacitorStorage.prakiva.controller-sync.v1.${fixture.controller.deviceId}`, JSON.stringify({ deviceId: fixture.controller.deviceId, capabilities: fixture.discovery, configuration: fixture.configuration }));
            localStorage.setItem(`CapacitorStorage.prakiva.session.v1.${fixture.controller.deviceId}`, JSON.stringify({ deviceId: fixture.controller.deviceId, sessionToken: 'b'.repeat(64), ownerUserId: 'owner' }));
            history.replaceState({ usr: { controller: fixture.controller }, key: 'dashboard', idx: 0 }, '', '/controller-dashboard');
        }, { fixture, skin });
        await page.goto((process.env.PRAKIVA_UI_URL || 'http://127.0.0.1:5204') + '/controller-dashboard');
        await page.getByRole('button', { name: 'Hardware', exact: true }).click();
        const hardware = page.getByRole('region', { name: 'Hardware overview', exact: true });
        await hardware.locator('.hardware-sheet').waitFor();
        const text = await hardware.innerText();
        assert(text.includes('GPIO') || text.includes('PWM'));
        assert(text.includes('RTC')); assert(text.includes('SDA')); assert(text.includes('SCL'));
        assert(text.includes('remote temperature')); assert(text.includes('weather service'));
        assert(!text.includes('pending endpoint')); assert(!text.includes('hidden-key'));
        assert(text.includes('waiting for reboot'));
        assert.equal(await hardware.evaluate(element => element.scrollWidth > element.clientWidth + 2), false);
        const style = await hardware.locator('.hardware-capsule').first().evaluate(element => ({ foreground: getComputedStyle(element).color, background: getComputedStyle(element).backgroundColor }));
        assert.notEqual(style.foreground, style.background);
        await hardware.locator('.hardware-node .hardware-capsule').first().click();
        await hardware.getByRole('region', { name: 'Connection details' }).waitFor();
        await hardware.getByRole('button', { name: 'Close connection details' }).click();
        await hardware.getByRole('button', { name: 'Readable size', exact: true }).click();
        await hardware.getByRole('button', { name: 'Fit overview', exact: true }).click();
        assert(await hardware.locator('.hardware-fit').count());
        mkdirSync('node_modules/.cache/hardware-ui', { recursive: true });
        await page.screenshot({ path: `node_modules/.cache/hardware-ui/${skin}-${colorScheme}-${width}.png`, fullPage: true });
        const reads = () => operations.filter(operation => ['get_capabilities', 'get_configuration', 'get_resources'].includes(operation)).length;
        const cachedReads = reads();
        for (const view of ['Tiles', 'List', 'Graph']) {
            await page.getByRole('button', { name: view, exact: true }).click();
            await page.getByRole('button', { name: 'Hardware', exact: true }).click();
            await hardware.locator('.hardware-sheet').waitFor();
            assert.equal(reads(), cachedReads, 'View switching must reuse the schematic without controller definition requests');
        }
        const before = operations.filter(operation => operation === 'get_resources').length;
        const refreshed = page.waitForResponse(response => response.url().includes('/api/v1') && response.request().postData()?.includes('get_resources'));
        await hardware.getByRole('button', { name: 'Refresh', exact: true }).click();
        await refreshed;
        await page.waitForFunction(() => !!document.querySelector('.hardware-sheet'));
        assert.equal(operations.filter(operation => operation === 'get_resources').length, before + 1);
        assert((await hardware.innerText()).includes('My lighting'));
        if (cases === 0) {
            await page.waitForTimeout(350);
            await page.locator('#controller-menu-trigger').click();
            await page.locator('ion-popover').getByText('Reports', { exact: true }).click();
            await page.waitForURL('**/controller-reports');
            const reconnected = page.waitForResponse(response => response.url().includes('/api/v1') && response.request().postData()?.includes('get_resources'));
            await page.goBack();
            await reconnected;
            await hardware.locator('.hardware-sheet').waitFor();
            assert.equal(operations.filter(operation => operation === 'get_resources').length, before + 2, 'Dashboard re-entry must reload the active definition');
            wrongIdentity = true;
            await hardware.getByRole('button', { name: 'Refresh', exact: true }).click();
            await hardware.getByRole('alert').filter({ hasText: 'Controller identity changed' }).waitFor();
            assert.equal(await hardware.locator('.hardware-sheet').count(), 0);
            assert.equal(operations.filter(operation => operation === 'get_resources').length, before + 2, 'Identity mismatch must stop further catalogue reads');
        }
        await page.getByRole('button', { name: 'Tiles', exact: true }).click();
        assert.equal(await page.locator('.hardware-view').count(), 0);
        assert.deepEqual(errors, []);
        assert(!operations.some(operation => /^(set_|invoke_|start_|reboot)/.test(operation)));
        await page.close(); cases++;
    }
    console.log(`${cases} hardware browser cases passed: active definitions and pins, RTC, detached registered endpoints, cached view switches without definition requests, explicit refresh/details, identity rejection, no page overflow, four themes and phone/tablet layouts in light/dark.`);
} finally { await browser.close(); }
