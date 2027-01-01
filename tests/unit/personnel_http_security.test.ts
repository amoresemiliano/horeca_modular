import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashPin, pinLookup, verifyPin } from '../../server/personnel/security';
import punchHandler from '../../api/personnel-punch';
import adminHandler from '../../api/personnel';
import { cookieHeader, secureRequest, type Request, type Response } from '../../server/personnel/runtime';

const mocks=vi.hoisted(()=>({rpc:vi.fn(),getUser:vi.fn(),clients:vi.fn()}));
vi.mock('@supabase/supabase-js',()=>({createClient:(...args:unknown[])=>{mocks.clients(...args);return {rpc:mocks.rpc,auth:{getUser:mocks.getUser}};}}));
const pepper='synthetic-test-pepper-at-least-thirty-two-bytes',org='10000000-0000-4000-8000-000000000001',unit='20000000-0000-4000-8000-000000000001';
let stored='';
beforeAll(async()=>{stored=await hashPin('1842',pepper)});
function response(){const result={code:0,body:null as unknown,headers:{} as Record<string,string>,status(code:number){this.code=code;return this;},json(body:unknown){this.body=body;},setHeader(key:string,value:string){this.headers[key]=value;}};return result;}
function request(body:Record<string,unknown>,admin=false):Request{return {method:'POST',headers:{origin:'https://personnel.example.invalid',cookie:'__Host-personnel-device='+ 'A'.repeat(43),...(admin?{authorization:'Bearer synthetic-session'}:{})},body};}
beforeEach(()=>{
 vi.stubEnv('PERSONNEL_BACKEND_ENABLED','true');vi.stubEnv('SUPABASE_URL','https://vmxjqwlfwnphorthhcwu.supabase.co');vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','synthetic-service-test-only');vi.stubEnv('SUPABASE_ANON_KEY','synthetic-anon-test-only');vi.stubEnv('PERSONNEL_ORIGIN','https://personnel.example.invalid');vi.stubEnv('PERSONNEL_PIN_PEPPER',pepper);
 mocks.rpc.mockReset();mocks.getUser.mockReset();mocks.clients.mockClear();mocks.getUser.mockResolvedValue({data:{user:{id:'synthetic-admin'}},error:null});
 mocks.rpc.mockImplementation(async(_name:string,params:Record<string,unknown>)=>{
  const action=params.p_action;
  if(action==='org')return {data:{org},error:null};
  if(action==='prepare')return {data:{attemptId:'attempt',hash:stored},error:null};
  if(action==='execute')return {data:(params.p_body as {verified:boolean}).verified?{id:'punch',kind:'IN',occurredAt:'2026-11-10T09:00Z',firstName:'Synthetic'}:{error:'PIN_REJECTED'},error:null};
  return {data:{ok:true},error:null};
 });
});
describe('Personnel backend HTTP boundary and scrypt credentials',()=>{
 it('uses salted scrypt, tenant-bound keyed lookup and rejects wrong PIN/pepper',async()=>{
  expect(stored).toMatch(/^scrypt:32768:8:1:/);expect(await verifyPin('1842',stored,pepper)).toBe(true);expect(await verifyPin('9999',stored,pepper)).toBe(false);expect(await verifyPin('1842',stored,pepper+'wrong')).toBe(false);
  expect(await hashPin('1842',pepper)).not.toBe(stored);expect(pinLookup(org,'1842',pepper)).not.toBe(pinLookup(unit,'1842',pepper));
 });
 it('does not require or create an application user for punching and returns no private credential',async()=>{
  const res=response();await punchHandler(request({action:'punch',pin:'1842',requestId:org}),res);
  expect(res.code).toBe(200);expect(res.body).toEqual({id:'punch',kind:'IN',occurredAt:'2026-11-10T09:00Z',firstName:'Synthetic'});
  expect(mocks.getUser).not.toHaveBeenCalled();expect(JSON.stringify(res.body)).not.toContain('scrypt');expect(res.headers['Cache-Control']).toBe('no-store');
 });
 it.each(['employeeId','organizationId','unitId','occurredAt','verified'])('rejects client spoofing of %s before database access',async(key)=>{
  const res=response();await punchHandler(request({action:'punch',pin:'1842',requestId:org,[key]:'spoof'}),res);expect(res.code).toBe(400);expect(mocks.rpc).not.toHaveBeenCalled();
 });
 it('returns generic PIN failure for unsuccessful verification',async()=>{const res=response();await punchHandler(request({action:'punch',pin:'9999',requestId:org}),res);expect(res.body).toEqual({error:'PIN_REJECTED'});});
 it('sets only a secure HttpOnly device cookie after activation',async()=>{
  const res=response();await punchHandler(request({action:'activate',token:'A'.repeat(43)}),res);expect(res.code).toBe(200);expect(res.body).toEqual({ok:true});expect(res.headers['Set-Cookie']).toMatch(/HttpOnly; Secure; SameSite=Strict/);expect(res.headers['Set-Cookie']).toContain('Path=/;');
 });
 it('prevents device credentials from authorizing the admin API',async()=>{const res=response();await adminHandler(request({action:'snapshot',organizationId:org,unitId:unit}),res);expect(res.code).toBe(403);expect(mocks.rpc).not.toHaveBeenCalled();});
 it('propagates the action-specific database authorization denial',async()=>{
  mocks.rpc.mockResolvedValue({data:null,error:{message:'ACCESS_DENIED'}});const res=response();await adminHandler(request({action:'snapshot',organizationId:org,unitId:unit},true),res);expect(res.code).toBe(403);expect(mocks.rpc).toHaveBeenCalledWith('personnel_admin_command',{p_org:org,p_unit:unit,p_action:'snapshot',p_body:{}});
 });

 it('identifies an employee without an implicit punch and gives a separate secure cookie',async()=>{
  mocks.rpc.mockImplementation(async(_name,params)=>{
   if(params.p_action==='context')return {data:{org},error:null};
   if(params.p_action==='login.prepare')return {data:{attemptId:'attempt',hash:stored},error:null};
   if(params.p_action==='login.finish')return {data:{firstName:'Synthetic',timeZone:'Europe/Madrid',modules:['compras'],newDevice:true},error:null};
   throw new Error('Unexpected RPC');
  });
  const res=response();await punchHandler(request({action:'identify',pin:'1842'}),res);
  expect(res.code).toBe(200);expect(res.body).toEqual({firstName:'Synthetic',timeZone:'Europe/Madrid',modules:['compras']});
  expect(res.headers['Set-Cookie']).toMatch(/^__Host-personnel-pwa=.*HttpOnly; Secure; SameSite=Strict/);
  expect(mocks.rpc.mock.calls.map(call=>call[1].p_action)).toEqual(['context','login.prepare','login.finish']);
 });
 it('rejects a PWA punch without its separate cookie and cannot enroll as part of a punch',async()=>{
  mocks.rpc.mockResolvedValue({data:{org},error:null});
  const res=response();await punchHandler(request({action:'pwaPunch',pin:'1842',requestId:org}),res);
  expect(res.code).toBe(400);expect(res.body).toEqual({error:'PIN_REJECTED'});
  expect(mocks.rpc.mock.calls.map(call=>call[1].p_action)).toEqual(['context']);
 });
 it('rate-limits PWA punches through the existing PIN gate before executing',async()=>{
  mocks.rpc.mockImplementation(async(_name,params)=>{
   const action=params.p_action;
   if(action==='context')return {data:{org},error:null};
   if(action==='login.prepare')return {data:{error:'PIN_REJECTED'},error:null};
   throw new Error('Must not reach punch');
  });
  const req=request({action:'pwaPunch',pin:'1842',requestId:org});
  req.headers.cookie='__Host-personnel-pwa='+ 'B'.repeat(43);
  const res=response();await punchHandler(req,res);
  expect(res.code).toBe(400);expect(res.body).toEqual({error:'PIN_REJECTED'});
  expect(mocks.rpc.mock.calls.map(call=>call[1].p_action)).toEqual(['context','login.prepare']);
 });
 it('PWA punch uses verified bound PIN and reports committed schedule variance',async()=>{
  mocks.rpc.mockImplementation(async(_name,params)=>{
   const action=params.p_action;
   if(action==='context')return {data:{org},error:null};
   if(action==='login.prepare'||action==='punch.prepare')return {data:{attemptId:'attempt',hash:stored},error:null};
   if(action==='login.finish')return {data:{firstName:'Synthetic',timeZone:'Europe/Madrid',modules:[],newDevice:false},error:null};
   if(action==='punch.execute')return {data:{id:'punch',kind:'OUT',occurredAt:'2026-11-10T16:53Z',firstName:'Synthetic',timeZone:'Europe/Madrid',expectedAt:'2026-11-10T17:00Z',varianceMinutes:-7},error:null};
   throw new Error('Unexpected RPC');
  });
  const req=request({action:'pwaPunch',pin:'1842',requestId:org});
  req.headers.cookie='__Host-personnel-pwa='+ 'B'.repeat(43);
  const res=response();await punchHandler(req,res);
  expect(res.code).toBe(200);expect(res.body).toMatchObject({kind:'OUT',varianceMinutes:-7});
  expect(mocks.rpc.mock.calls.map(call=>call[1].p_action)).toEqual(['context','login.prepare','login.finish','punch.prepare','punch.execute']);
  expect(res.headers['Set-Cookie']).toBeUndefined();
 });
 it('fails closed when disabled or cross-origin; cookie cannot become permanent URL state',()=>{
  expect(cookieHeader('secret')).not.toContain('http');expect(()=>secureRequest({...request({}),headers:{origin:'https://foreign.invalid'}},response() as Response)).toThrow('DENIED');
  vi.stubEnv('PERSONNEL_BACKEND_ENABLED','false');expect(()=>secureRequest(request({}),response())).toThrow('SERVER_NOT_CONFIGURED');
 });
});
