import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||pathToFileURL(resolve('../el_criollo_modular/.local-data/tooling/node_modules/playwright/index.mjs')).href);
const root=resolve('tests/browser/wpux002');
const server=await createServer({configFile:false,root,envDir:false,plugins:[{name:'fixtures',enforce:'pre',resolveId(source){if(source.endsWith('/context/AuthContext'))return resolve(root,'auth.jsx');if(source.endsWith('/lib/extractosService'))return resolve('tests/browser/financeService.js');if(source.endsWith('/lib/tenantAdminService'))return resolve('tests/browser/role_governance/service.js');if(/\/lib\/supabase(\.js)?$/.test(source))return resolve('tests/browser/financeSupabase.js');}},react()],server:{host:'127.0.0.1',port:5199,strictPort:true,fs:{allow:[resolve('.')]}},define:{'import.meta.env.VITE_SUPABASE_URL':JSON.stringify('https://example.invalid'),'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':JSON.stringify('synthetic-key-only')}});
let browser;
try {
  await server.listen();browser=await chromium.launch({channel:'chrome',headless:true});
  for(const [width,height] of [[1440,900],[1280,800],[390,844]]) {
    const page=await browser.newPage({viewport:{width,height}});
    await page.route('**/api/personnel',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({units:[],employees:[],employment:[],assignments:[],schedules:[],punches:[],corrections:[],observations:[],devices:[]})}));
    await page.goto('http://127.0.0.1:5199/?module=Bancos&section=Consolidado');await page.getByRole('heading',{name:'Movimientos bancarios'}).waitFor();
    assert.equal(await page.locator('.shell-launcher').count(),0);assert.equal(await page.locator('header select').count(),0);
    assert.equal(await page.locator('aside').getByLabel('Tenant activo').inputValue(),'synthetic-org');assert.equal(await page.locator('aside').getByLabel('Unidad operativa activa').inputValue(),'unit');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    const navigation=page.getByRole('navigation',{name:'Módulos operativos'});assert(await navigation.getByRole('button',{name:'Bancos'}).isVisible());
    if(width>=1280){const box=await page.locator('.shell-header').evaluate(e=>{const [a,b]=Array.from(e.children).map(n=>n.getBoundingClientRect());const nav=e.querySelector('.shell-module-navigation');return {sameRow:Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top),height:e.getBoundingClientRect().height,navFits:nav.scrollWidth<=nav.clientWidth+1}});assert(box.sameRow&&box.height<90&&box.navFits,'Desktop header wraps or clips modules');}
    await page.getByPlaceholder('Descripción').fill('proveedor');
    await navigation.getByRole('button',{name:'Personal'}).click();for(const name of ['Hoy','Asistencia','Horarios','Empleados','Fichaje'])assert.equal(await page.locator('.shell-section-navigation').getByRole('button',{name,exact:true}).count(),1);
    await navigation.getByRole('button',{name:'Bancos'}).click();assert.equal(await page.getByPlaceholder('Descripción').inputValue(),'proveedor');assert.equal(await page.getByLabel('Tenant activo').inputValue(),'synthetic-org');assert.equal(await page.getByLabel('Unidad operativa activa').inputValue(),'unit');
    console.log('PASS shell',width);await page.close();
  }
}finally{await browser?.close();await server.close();}
