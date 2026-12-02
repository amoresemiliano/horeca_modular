import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createServer} from 'vite';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||pathToFileURL(resolve('../el_criollo_modular/.local-data/tooling/node_modules/playwright/index.mjs')).href);
const server=await createServer({configFile:resolve('tests/browser/finance.vite.config.mjs')});
let browser;
try {
 await server.listen(); browser=await chromium.launch({channel:'chrome',headless:true});
 const page=await browser.newPage({viewport:{width:1280,height:800}});
 await page.goto('http://127.0.0.1:5187/?detail-fixture&large');
 await page.getByRole('heading',{name:'Movimientos bancarios'}).waitFor();
 const row=page.locator('tr.finance-movement-row').filter({hasText:'Concepto sintético'});
 // The synthetic long row may be on a later page; search server-side.
 const search=page.getByLabel(/buscar/i).first();
 if(await row.count()===0) await search.fill('Concepto sintético');
 await row.waitFor();
 const concept=row.locator('.finance-row-trigger'), detail=row.locator('.finance-cell-ellipsis').first();
 assert((await concept.getAttribute('title')).includes('Concepto sintético'));
 assert((await detail.getAttribute('title')).includes('Detalle sintético completo'));
 for(const cell of [concept,detail]) { const style=await cell.evaluate(e=>({whiteSpace:getComputedStyle(e).whiteSpace,overflow:getComputedStyle(e).overflow,textOverflow:getComputedStyle(e).textOverflow})); assert.deepEqual(style,{whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}); }
 await row.locator('td').first().click();
 const dialog=page.getByRole('dialog',{name:'Detalle del movimiento'}); await dialog.waitFor();
 for(const text of ['Descripción completa','Detalle sintético completo','Cuenta sintética A','BBVA','1234','REF-SINTETICA','Pendiente']) assert((await dialog.innerText()).includes(text));
 await dialog.getByRole('button',{name:'Cerrar'}).click();
 await concept.focus(); await page.keyboard.press('Enter'); await dialog.waitFor(); await dialog.getByRole('button',{name:'Cerrar'}).click();
 await row.getByRole('button',{name:'Editar clasificación'}).click();
 assert.equal(await dialog.count(),0);
 const calls=await page.evaluate(()=>window.financeCalls); assert(calls.some(c=>c[0]==='page'&&c[2]===25)); assert(!calls.some(c=>c[0]==='full-history'||c[0]==='transfer-candidates'||(c[0]==='page'&&c[2]===100)));
 console.log('PASS finance detail, keyboard, action isolation and pagination');
} finally {await browser?.close(); await server.close();}
