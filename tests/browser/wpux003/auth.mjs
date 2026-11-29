import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || pathToFileURL(resolve('../el_criollo_modular/.local-data/tooling/node_modules/playwright/index.mjs')).href);
const root = resolve('tests/browser/wpux003');
const server = await createServer({ configFile:false, root, plugins:[{name:'fake-supabase',enforce:'pre',resolveId(source){if (/\/lib\/supabase(\.js)?$/.test(source)) return resolve(root,'supabase.js');}},react()],server:{host:'127.0.0.1',port:5199,strictPort:true,fs:{allow:[resolve('.')]} } });
let browser;
try {
  await server.listen(); browser = await chromium.launch({ channel:'chrome', headless:true });
  const page = await browser.newPage(); await page.goto('http://127.0.0.1:5199/');
  await page.getByText('user-a').waitFor(); await page.getByRole('button',{name:'Org'}).click(); await page.getByText('org',{exact:true}).waitFor(); await page.getByRole('button',{name:'Unit'}).click(); await page.getByText('unit',{exact:true}).waitFor();
  await page.evaluate(() => { window.slowAuth = true; window.emitAuth('TOKEN_REFRESHED'); });
  await page.waitForTimeout(40); assert.equal(await page.getByTestId('org').textContent(),'org'); assert.equal(await page.getByTestId('unit').textContent(),'unit');
  await page.waitForTimeout(700); await page.reload(); await page.getByText('unit',{exact:true}).waitFor(); assert.equal(await page.getByTestId('org').textContent(),'org');
  await page.getByRole('button',{name:'Platform'}).click(); await page.waitForFunction(() => window.authProbe.navigationScope === 'platform' && !window.authProbe.organizationId); assert.equal(await page.getByTestId('unit').textContent(),'-');
  await page.evaluate(() => { sessionStorage.setItem('horeca.selectedContext', JSON.stringify({userId:'user-a',organizationId:'invalid',unitId:'unit'})); }); await page.reload(); await page.waitForFunction(() => !window.authProbe.loading); assert.equal(await page.getByTestId('org').textContent(),'-');
  await page.evaluate(() => { sessionStorage.setItem('horeca.selectedContext', JSON.stringify({userId:'user-a',organizationId:'org',unitId:'invalid'})); }); await page.reload(); await page.getByText('org',{exact:true}).waitFor(); assert.equal(await page.getByTestId('unit').textContent(),'-');
  await page.evaluate(() => window.emitAuth('SIGNED_IN','user-b')); await page.getByText('user-b').waitFor(); await page.waitForFunction(() => !window.authProbe.organizationId); assert.equal(await page.getByTestId('unit').textContent(),'-');
  await page.getByRole('button',{name:'Logout'}).click(); await page.waitForFunction(() => !window.authProbe.user); assert.equal(await page.getByTestId('org').textContent(),'-');
  console.log('PASS auth refresh, reload, invalid stored context, identity change and logout');
} finally { await browser?.close(); await server.close(); }
