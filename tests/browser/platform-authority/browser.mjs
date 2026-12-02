import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||pathToFileURL(resolve('../el_criollo_modular/.local-data/tooling/node_modules/playwright/index.mjs')).href);
const root=resolve('tests/browser/platform-authority');
const server=await createServer({configFile:false,root,envDir:false,plugins:[{name:'fixtures',enforce:'pre',resolveId(source){if(source.endsWith('/context/AuthContext'))return resolve('tests/browser/wpux002/auth.jsx');if(source.endsWith('/lib/extractosService'))return resolve('tests/browser/financeService.js');if(source.endsWith('/lib/tenantAdminService'))return resolve('tests/browser/final-closure/service.js');if(/\/lib\/supabase(\.js)?$/.test(source))return resolve('tests/browser/financeSupabase.js');}},react()],server:{host:'127.0.0.1',port:5199,strictPort:true,fs:{allow:[resolve('.')]}},define:{'import.meta.env.VITE_SUPABASE_URL':JSON.stringify('https://example.invalid'),'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':JSON.stringify('synthetic')}});
let browser;
try{
 await server.listen();browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage({viewport:{width:1280,height:800}});
 await page.goto('http://127.0.0.1:5199/');
 assert.equal(await page.getByRole('navigation',{name:'Plataforma'}).count(),1);
 await page.getByLabel('Tenant activo').selectOption('synthetic-org');
 assert.equal(await page.getByRole('navigation',{name:'Plataforma'}).count(),0);
 assert.equal(await page.getByRole('navigation',{name:'Organización'}).count(),1);
 const nav=page.getByRole('navigation',{name:'Módulos operativos'});
 for(const name of ['Dashboard','Bancos','Personal']) assert.equal(await nav.getByRole('button',{name,exact:true}).count(),1);
 for(const name of ['Ventas','Compras','Escandallos']) assert.equal(await nav.getByRole('button',{name,exact:true}).count(),0);
 await nav.getByRole('button',{name:'Bancos',exact:true}).click();
 await page.getByRole('heading',{name:'Movimientos bancarios'}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Cargar extracto'}).count(),1);
 await nav.getByRole('button',{name:'Personal',exact:true}).click();
 assert.equal(await page.getByRole('button',{name:'Hoy',exact:true}).count(),1);
 await page.getByRole('button',{name:'Volver a Plataforma'}).click();
 assert.equal(await page.getByLabel('Tenant activo').inputValue(),'');
 assert.equal(await page.getByRole('navigation',{name:'Plataforma'}).count(),1);
 console.log('PASS platform and tenant navigation');
}finally{await browser?.close();await server.close();}
