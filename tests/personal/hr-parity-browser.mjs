import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import config from './live.vite.config.mjs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || pathToFileURL(resolve('../el_criollo_modular/.local-data/tooling/node_modules/playwright/index.mjs')).href);
const server = await createServer({ ...config, configFile: false });
let browser;
try {
 await server.listen(); browser = await chromium.launch({ channel: 'chrome', headless: true });
 for (const supported of [false, true]) {
 const page = await browser.newPage(), errors = [], responses = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', async r => { if (r.url().endsWith('/api/personnel-hr')) responses.push({ status: r.status(), body: await r.text() }); });
  const unit = '20000000-0000-4000-8000-000000000001', employee = '30000000-0000-4000-8000-000000000001';
  const raw = { units: [{ id: unit, name: 'Unidad sintética', timeZone: 'Europe/Madrid' }], employees: [{ id: employee, first_name: 'Empleado', last_name: 'Sintético', employment_status: 'ACTIVE' }], employment: [], assignments: [{ employee_id: employee, operational_unit_id: unit }], schedules: [], punches: [], corrections: [], observations: [], devices: [] };
  await page.route('**/api/personnel', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(raw) }));
  await page.route('**/api/personnel-hr', route => route.fulfill({ status: supported ? 200 : 503, contentType: 'application/json', body: JSON.stringify(supported ? (route.request().postDataJSON().action === 'leave.context' ? [] : { catalog: [], incidents: [], entries: [], deliveries: [], payroll: [], leave: [], history: [] }) : { error: 'OPERATION_UNAVAILABLE' }) }));
  await page.goto('http://127.0.0.1:5196/granular.html?manager');
  await page.getByRole('heading', { name: 'Horarios previstos' }).waitFor();
  if (supported) {
   await page.getByRole('navigation', { name: 'Personal HR' }).waitFor({ timeout: 5000 }).catch(async e => { console.log(JSON.stringify({ responses, errors, body: await page.locator('body').innerText() })); throw e; });
   for (const name of ['Incidencias', 'Nóminas', 'Permisos']) {
    await page.getByRole('navigation', { name: 'Personal HR' }).getByRole('button', { name }).click();
    await page.getByRole('heading', { name, exact: false }).first().waitFor();
   }
  } else assert.equal(await page.getByRole('navigation', { name: 'Personal HR' }).count(), 0);
  assert.deepEqual(errors, []); await page.close();
 }
 console.log('PASS: HR sections require a successful scoped backend probe');
} finally { await browser?.close(); await server.close(); }
