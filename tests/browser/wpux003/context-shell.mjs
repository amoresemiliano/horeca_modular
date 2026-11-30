import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||pathToFileURL(resolve('../el_criollo_modular/.local-data/tooling/node_modules/playwright/index.mjs')).href);
const root=resolve('tests/browser/wpux003');
const server=await createServer({configFile:false,root,plugins:[{name:'fixtures',enforce:'pre',resolveId(source){if(source.endsWith('/lib/extractosService'))return resolve('tests/browser/financeService.js');if(source.endsWith('/lib/tenantAdminService'))return resolve('tests/browser/role_governance/service.js');if(/\/lib\/supabase(\.js)?$/.test(source))return resolve(root,'supabase.js');}},react()],server:{host:'127.0.0.1',port:5199,strictPort:true,fs:{allow:[resolve('.')]}},define:{'import.meta.env.VITE_SUPABASE_URL':JSON.stringify('https://example.invalid'),'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':JSON.stringify('synthetic-key-only')}});
let browser;
try {
  await server.listen();browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage();
  await page.goto('http://127.0.0.1:5199/shell.html');await page.getByRole('heading',{name:'Tenants'}).waitFor();assert.equal(await page.getByRole('navigation',{name:'Plataforma'}).getByRole('button',{name:'Tenants',exact:true}).count(),1);
  await page.getByRole('navigation',{name:'Módulos operativos'}).getByRole('button',{name:'Bancos'}).click();await page.getByRole('heading',{name:'Selecciona una organización'}).waitFor();
  await page.getByLabel('Tenant activo').selectOption('org');
  await page.getByRole('navigation',{name:'Módulos operativos'}).getByRole('button',{name:'Bancos'}).click();await page.getByRole('heading',{name:'Movimientos bancarios'}).waitFor();await page.getByLabel('Unidad operativa activa').selectOption('unit');await page.getByRole('heading',{name:'Movimientos bancarios'}).waitFor();
  await page.evaluate(()=>{window.slowAuth=true;window.dispatchEvent(new Event('blur'));window.emitAuth('TOKEN_REFRESHED');window.dispatchEvent(new Event('focus'));});
  await page.waitForTimeout(40);assert.equal(await page.getByLabel('Tenant activo').inputValue(),'org');assert.equal(await page.getByLabel('Unidad operativa activa').inputValue(),'unit');assert.equal(new URL(page.url()).searchParams.get('module'),'Bancos');assert.equal(new URL(page.url()).searchParams.get('section'),'Consolidado');
  await page.waitForTimeout(700);await page.reload();await page.getByRole('heading',{name:'Movimientos bancarios'}).waitFor();assert.equal(await page.getByLabel('Tenant activo').inputValue(),'org');assert.equal(await page.getByLabel('Unidad operativa activa').inputValue(),'unit');
  await page.getByRole('navigation',{name:'Módulos operativos'}).getByRole('button',{name:'Dashboard'}).click();await page.goBack();await page.getByRole('heading',{name:'Movimientos bancarios'}).waitFor();assert.equal(await page.getByLabel('Tenant activo').inputValue(),'org');await page.goForward();await page.getByRole('heading',{name:'Inicio'}).waitFor();await page.goBack();await page.getByRole('heading',{name:'Movimientos bancarios'}).waitFor();assert.equal(await page.getByLabel('Unidad operativa activa').inputValue(),'unit');
  console.log('PASS real auth with shell refresh, focus, reload and history');
}finally{await browser?.close();await server.close();}
