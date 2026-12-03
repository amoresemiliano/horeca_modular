import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import config from './live.vite.config.mjs';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || pathToFileURL(resolve('../el_criollo_modular/.local-data/tooling/node_modules/playwright/index.mjs')).href);
const server = await createServer({ ...config, configFile: false });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  for (const readonly of [false, true]) {
    const page = await browser.newPage(), errors = [], actions = [];
    page.on('pageerror', e => errors.push(e.message));
    const unit = '20000000-0000-4000-8000-000000000001', employee = '30000000-0000-4000-8000-000000000001';
    const raw = { units: [{ id: unit, name: 'Unidad sintética', timeZone: 'Europe/Madrid' }], employees: [{ id: employee, first_name: 'Empleado', last_name: 'Sintético', employment_status: 'ACTIVE' }], employment: [], assignments: [{ employee_id: employee, operational_unit_id: unit }], schedules: [], scheduleRules: [], scheduleExceptions: [], punches: [], corrections: [], observations: [], devices: [] };
    await page.route('**/api/personnel', async route => {
      const body = route.request().postDataJSON(), p = body.payload;
      actions.push(body.action);
      if (body.action === 'schedule.rule.save') raw.scheduleRules = [{ id: 'rule', employee_id: employee, weekdays: p.weekdays, start_time: p.start, end_time: p.end, valid_from: p.validFrom, valid_until: p.validUntil, revision: 1 }];
      if (body.action === 'schedule.exception.save') raw.scheduleExceptions = [{ id: 'exception', employee_id: employee, local_date: p.date, start_time: p.start, end_time: p.end, cancelled: p.cancelled, revision: 1 }];
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body.action === 'snapshot' ? raw : {}) });
    });
    await page.goto('http://127.0.0.1:5196/granular.html' + (readonly ? '?readonly' : ''));
    await page.getByRole('heading', { name: 'Horarios previstos' }).waitFor();
    if (readonly) {
      assert.equal(await page.getByRole('button', { name: /Horario habitual|Cambiar un día|Programar turno/ }).count(), 0);
    } else {
      await page.getByRole('button', { name: '+ Horario habitual' }).click();
      let dialog = page.getByRole('dialog');
      await dialog.getByLabel('Empleado', { exact: true }).selectOption(employee);
      await dialog.getByLabel('Desde', { exact: true }).fill('2040-01-02');
      await dialog.getByRole('button', { name: 'Guardar horario habitual' }).click();
      await dialog.waitFor({ state: 'hidden' });
      await page.getByText('Sin fecha de fin', { exact: false }).waitFor();
      await page.getByRole('button', { name: 'Cambiar un día' }).click();
      dialog = page.getByRole('dialog');
      await dialog.getByLabel('Empleado', { exact: true }).selectOption(employee);
      await dialog.getByLabel('Fecha', { exact: true }).fill('2040-01-04');
      await dialog.getByLabel('Día sin trabajo').check();
      await dialog.getByRole('button', { name: 'Guardar cambio del día' }).click();
      await dialog.waitFor({ state: 'hidden' });
      assert(actions.includes('schedule.rule.save'));
      assert(actions.includes('schedule.exception.save'));
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log('PASS: recurring schedule and exception forms; read-only controls hidden');
} finally {
  await browser?.close();
  await server.close();
}
