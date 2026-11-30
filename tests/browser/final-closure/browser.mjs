import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||pathToFileURL(resolve('../el_criollo_modular/.local-data/tooling/node_modules/playwright/index.mjs')).href);
const root=resolve('tests/browser/wpux002');
const server=await createServer({configFile:false,root,envDir:false,plugins:[{name:'fixtures',enforce:'pre',resolveId(source){if(source.endsWith('/context/AuthContext'))return resolve(root,'auth.jsx');if(source.endsWith('/lib/extractosService'))return resolve('tests/browser/financeService.js');if(source.endsWith('/lib/tenantAdminService'))return resolve('tests/browser/final-closure/service.js');if(/\/lib\/supabase(\.js)?$/.test(source))return resolve('tests/browser/financeSupabase.js');}},react()],server:{host:'127.0.0.1',port:5199,strictPort:true,fs:{allow:[resolve('.')]}},define:{'import.meta.env.VITE_SUPABASE_URL':JSON.stringify('https://example.invalid'),'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':JSON.stringify('synthetic-key-only')}});
let browser;
try {
 await server.listen();browser=await chromium.launch({channel:'chrome',headless:true});
 for(const [width,height] of [[1280,800],[1440,900]]) {
  const page=await browser.newPage({viewport:{width,height}}), errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:5199/?module=Bancos&section=Consolidado');await page.getByRole('heading',{name:'Movimientos bancarios'}).waitFor();
  assert.equal(await page.locator('header select').count(),0);assert.equal(await page.locator('.shell-launcher').count(),0);assert.equal(await page.locator('aside').getByLabel('Tenant activo').count(),1);assert.equal(await page.locator('aside').getByLabel('Unidad operativa activa').count(),0);
  const header=await page.locator('.shell-header').evaluate(e=>{const nav=e.querySelector('.shell-module-navigation');return {fits:nav.scrollWidth<=nav.clientWidth+1,height:e.getBoundingClientRect().height};});assert(header.fits&&header.height<90);
  const calls=await page.evaluate(()=>window.financeCalls);assert(calls.some(c=>c[0]==='page'&&c[2]===25));assert(!calls.some(c=>['full-history','transfer-candidates'].includes(c[0])||(c[0]==='page'&&c[2]===100)));
  const platform=page.getByRole('navigation',{name:'Plataforma'});for(const name of ['Tenants','Módulos','Roles y permisos','Usuarios','Auditoría'])assert.equal(await platform.getByRole('button',{name,exact:true}).count(),1);
  const org=page.getByRole('navigation',{name:'Organización'});for(const name of ['Información','Usuarios','Auditoría'])assert.equal(await org.getByRole('button',{name,exact:true}).count(),1);
  await platform.getByRole('button',{name:'Usuarios',exact:true}).click();await page.getByLabel('Tenant',{exact:true}).selectOption('synthetic-org');await page.getByText('Miembros existentes').waitFor();assert.equal(await page.getByRole('navigation',{name:'Secciones de administración'}).count(),0);
  await page.getByLabel('Correo electrónico').fill('member@example.invalid');await page.getByText('Este usuario ya pertenece a El Criollo.').waitFor();await page.getByRole('button',{name:'Enviar invitación segura'}).click();assert.equal(await page.evaluate(()=>window.inviteCalls||0),0);
  await page.getByRole('button',{name:'Administrar usuario'}).click();assert.equal(await page.getByLabel('Usuario a administrar').inputValue(),'known');
  await page.getByLabel('Correo electrónico').fill('synthetic@example.invalid');await page.getByRole('button',{name:'Enviar invitación segura'}).click();await page.getByText('Este es tu usuario actual. Adminístralo desde Usuarios.').waitFor();assert.equal(await page.evaluate(()=>window.inviteCalls||0),0);
  await page.evaluate(()=>{window.nextInviteStatus='existing_user_attached'});await page.getByLabel('Correo electrónico').fill('other@example.invalid');await page.getByRole('button',{name:'Enviar invitación segura'}).click();await page.getByText('Usuario existente incorporado a El Criollo.').waitFor();
  await page.evaluate(()=>{window.nextInviteStatus='invited'});await page.getByLabel('Correo electrónico').fill('new@example.invalid');await page.getByRole('button',{name:'Enviar invitación segura'}).click();await page.getByText('Invitación enviada correctamente.').waitFor();
  await platform.getByRole('button',{name:'Módulos',exact:true}).click();await page.getByLabel('Tenant',{exact:true}).selectOption('synthetic-org');await page.getByText('Módulos disponibles para la organización').waitFor();assert.equal(await page.getByRole('navigation',{name:'Secciones de administración'}).count(),0);
  await page.getByRole('navigation',{name:'Módulos operativos'}).getByRole('button',{name:'Bancos'}).click();await page.getByRole('heading',{name:'Movimientos bancarios'}).waitFor();assert.equal(await page.getByLabel('Tenant activo').inputValue(),'synthetic-org');assert.deepEqual(errors,[]);console.log('PASS closure desktop',width);await page.close();
 }
 const page=await browser.newPage();await page.addInitScript(()=>{window.fixtureMembers=[{id:'unknown',display_name:'Nombre visible',role_code:'OWNER',is_active:true}];});await page.goto('http://127.0.0.1:5199/?module=PlatformAdmin&section=Usuarios');await page.getByLabel('Tenant',{exact:true}).selectOption('synthetic-org');await page.getByLabel('Correo electrónico').fill('new@example.invalid');await page.getByRole('button',{name:'Enviar invitación segura'}).click();await page.getByText('No se puede comprobar si el correo ya pertenece a esta organización. Contacta con un administrador.').waitFor();assert.equal(await page.evaluate(()=>window.inviteCalls||0),0);await page.close();console.log('PASS unresolved member identity is blocked');
}finally{await browser?.close();await server.close();}
