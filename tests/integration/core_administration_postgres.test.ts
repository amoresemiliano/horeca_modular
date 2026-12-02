import { beforeAll, beforeEach, afterAll, afterEach, describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { Capability } from '../../src/domain/tenancy/authorization/capabilities';
import { DEFAULT_ROLE_CAPABILITIES, RoleTemplate } from '../../src/domain/tenancy/authorization/roles';
import { ACCESS_PRESETS } from '../../src/application/tenancy/accessNavigation';

const org='10000000-0000-4000-8000-000000000001', foreign='10000000-0000-4000-8000-000000000002';
const owner='20000000-0000-4000-8000-000000000001', user='20000000-0000-4000-8000-000000000002', platform='20000000-0000-4000-8000-000000000003';
const ownerMember='40000000-0000-4000-8000-000000000001', userMember='40000000-0000-4000-8000-000000000002';
describe('WP-CORE-003 complete migration chain: embedded PostgreSQL, real roles/RLS',()=>{
 let db:PGlite;
 beforeAll(async()=>{
  db=new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
   CREATE SCHEMA auth; CREATE SCHEMA test_auth; CREATE TABLE test_auth.identities(id uuid PRIMARY KEY); CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);
   CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
   GRANT USAGE ON SCHEMA auth TO authenticated,anon;
   CREATE TABLE public.empleados(id integer PRIMARY KEY,name text); INSERT INTO public.empleados VALUES(1,'Preserved legacy row'); GRANT ALL ON public.empleados TO authenticated;`);
  for(const file of readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort()) await db.exec(readFileSync('supabase/migrations/'+file,'utf8').replace('REFERENCES auth.users(id)','REFERENCES test_auth.identities(id)'));
 },60000);
 afterAll(async()=>{await db?.close()});
 beforeEach(async()=>{
  await db.exec('BEGIN');
  for(const id of [owner,user,platform]){
   await db.query('INSERT INTO test_auth.identities VALUES($1)',[id]);
   await db.query("INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,now())",[id,`${id}@example.invalid`]);
   await db.query('INSERT INTO public.eco_user_profiles(id,auth_user_id,display_name) VALUES($1,$1,$2)',[id,'Synthetic']);
  }
  await db.query("INSERT INTO public.eco_organizations(id,code,name) VALUES($1,'A','A'),($2,'B','B')",[org,foreign]);
  await db.query("INSERT INTO public.eco_organization_module_entitlements(organization_id,module_key,is_enabled) VALUES($1,'bancos',true),($2,'bancos',true)",[org,foreign]);
  await db.query("INSERT INTO public.eco_organization_members(id,organization_id,user_id,role_template_id,role,is_organization_wide) SELECT $1,$2,$3,id,'OWNER',true FROM public.eco_role_templates WHERE code='OWNER'",[ownerMember,org,owner]);
  await db.query("INSERT INTO public.eco_organization_members(id,organization_id,user_id,role_template_id,role,is_organization_wide) SELECT $1,$2,$3,id,'CONSULTANT',true FROM public.eco_role_templates WHERE code='CONSULTANT'",[userMember,org,user]);
  await db.query("INSERT INTO public.eco_user_platform_role(user_profile_id,role_template_id) SELECT $1,id FROM public.eco_role_templates WHERE code='VEGEN_PLATFORM_ADMIN'",[platform]);
 });
 afterEach(async()=>{await db.exec('ROLLBACK')});
 async function call(actor:string,sql:string,args:unknown[]=[],role='authenticated'){
  await db.exec('SAVEPOINT request');
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[actor]);
  await db.exec('SET LOCAL ROLE '+role);
  try{const r=await db.query<Record<string,unknown>>(sql,args);await db.exec('RESET ROLE; RELEASE SAVEPOINT request');return r.rows}
  catch(e){await db.exec('ROLLBACK TO SAVEPOINT request; RELEASE SAVEPOINT request');throw e}
 }
 const mutate=(actor:string,action:string,payload:object,organization=org)=>call(actor,'SELECT public.core_admin_mutate($1,$2,$3::jsonb) result',[action,organization,JSON.stringify(payload)]);
 const allowed=async(actor:string,code:string,organization=org)=>(await call(actor,'SELECT public.can_execute_capability_for_org($1,$2) allowed',[organization,code]))[0].allowed;
 const preset=(key:string)=>mutate(owner,'member.preset',{membership_id:userMember,preset:key});
 it('grants platform tenant authority only after active tenant, capability, module and unit checks',async()=>{
  const unit='50000000-0000-4000-8000-000000000001', otherUnit='50000000-0000-4000-8000-000000000002';
  await db.query("INSERT INTO public.eco_operational_units(id,organization_id,code,name,unit_type) VALUES($1,$2,'U','Unit','LOCAL'),($3,$4,'V','Foreign','LOCAL')",[unit,org,otherUnit,foreign]);
  await db.exec("INSERT INTO public.eco_capabilities(code,scope,description,required_module_key) VALUES('test.platform.org','ORGANIZATION','test','bancos'),('test.platform.unit','OPERATIONAL_UNIT','test','bancos')");
  const check=async(actor:string,organization:string,cap:string,target:string|null=null)=>(await call(actor,'SELECT public.can_execute_capability_for_org($1,$2,$3) allowed',[organization,cap,target]))[0].allowed;
  expect(await check(platform,org,'test.platform.org')).toBe(true);
  expect(await check(platform,org,'test.platform.unit',unit)).toBe(true);
  expect(await check(platform,org,'test.platform.unit',otherUnit)).toBe(false);
  expect(await check(platform,org,'test.platform.unit',null)).toBe(false);
  expect(await check(platform,org,'test.platform.org',unit)).toBe(false);
  await db.query('UPDATE public.eco_operational_units SET is_active=false WHERE id=$1',[unit]);
  expect(await check(platform,org,'test.platform.unit',unit)).toBe(false);
  await db.query('UPDATE public.eco_operational_units SET is_active=true WHERE id=$1',[unit]);
  await db.exec("UPDATE public.eco_capabilities SET is_active=false WHERE code='test.platform.org'");
  expect(await check(platform,org,'test.platform.org')).toBe(false);
  await db.exec("UPDATE public.eco_capabilities SET is_active=true WHERE code='test.platform.org'");
  expect(await check(owner,org,'test.platform.org')).toBe(false);
  expect(await check(user,org,'test.platform.org')).toBe(false);
  await db.query("INSERT INTO public.eco_member_capability_overrides(membership_id,organization_id,capability_id,effect) SELECT $1,$2,id,'GRANT' FROM public.eco_capabilities WHERE code='test.platform.org'",[userMember,org]);
  expect(await check(user,org,'test.platform.org')).toBe(true);
  await db.query("UPDATE public.eco_member_capability_overrides SET effect='REVOKE' WHERE membership_id=$1",[userMember]);
  expect(await check(user,org,'test.platform.org')).toBe(false);
  await db.query("INSERT INTO public.eco_organization_members(organization_id,user_id,role_template_id,role,is_organization_wide) SELECT $1,$2,id,'CONSULTANT',true FROM public.eco_role_templates WHERE code='CONSULTANT'",[org,platform]);
  await db.query("INSERT INTO public.eco_member_capability_overrides(membership_id,organization_id,capability_id,effect) SELECT m.id,$1,c.id,'REVOKE' FROM public.eco_organization_members m CROSS JOIN public.eco_capabilities c WHERE m.organization_id=$1 AND m.user_id=$2 AND c.code='test.platform.org'",[org,platform]);
  expect(await check(platform,org,'test.platform.org')).toBe(true);
  expect((await call(platform,'SELECT public.core_can_read_unit($1,$2) allowed',[org,unit]))[0].allowed).toBe(true);
  expect((await call(platform,'SELECT public.core_can_read_unit($1,$2) allowed',[org,otherUnit]))[0].allowed).toBe(false);
  await db.query("UPDATE public.eco_organization_module_entitlements SET is_enabled=false WHERE organization_id=$1 AND module_key='bancos'",[org]);
  expect(await check(platform,org,'test.platform.org')).toBe(false);
  await db.query("UPDATE public.eco_organization_module_entitlements SET is_enabled=true WHERE organization_id=$1 AND module_key='bancos'",[org]);
  await db.query('UPDATE public.eco_organizations SET is_active=false WHERE id=$1',[org]);
  expect(await check(platform,org,'test.platform.org')).toBe(false);
  expect((await call(platform,'SELECT public.core_can_read_unit($1,$2) allowed',[org,unit]))[0].allowed).toBe(false);
 });
 it('supports Argentine tenants and authorizes unit management without cross-tenant writes',async()=>{
  const created=(await mutate(platform,'tenant.create',{name:'Synthetic Argentina',code:'AR-TEST',country_code:'AR',currency:'ARS',timezone:'America/Argentina/Cordoba',tax_id_type:'CUIT'},org))[0].result as {organization_id:string};
  const ar=created.organization_id;
  const payload={name:'Synthetic unit',code:'UNIT',timezone:'America/Argentina/Cordoba',is_active:true};
  const unitCall=(actor:string,organization:string,id:string|null,body:object)=>call(actor,'SELECT public.core_manage_operational_unit($1,$2,$3::jsonb) result',[organization,id,JSON.stringify(body)]);
  await expect(unitCall(user,ar,null,payload)).rejects.toThrow(/denied/);
  await expect(unitCall(owner,ar,null,payload)).rejects.toThrow(/denied/);
  const result=(await unitCall(platform,ar,null,payload))[0].result as {id:string};
  await expect(unitCall(platform,org,result.id,payload)).rejects.toThrow(/unavailable/);
  await expect(unitCall(platform,ar,result.id,{...payload,timezone:'Invalid/Zone'})).rejects.toThrow(/timezone/);
  await unitCall(platform,ar,result.id,{...payload,name:'Edited',is_active:false});
  const stored=await db.query<{name:string,is_active:boolean}>('SELECT name,is_active FROM public.eco_operational_units WHERE id=$1',[result.id]);
  expect(stored.rows[0]).toEqual({name:'Edited',is_active:false});
  await unitCall(owner,org,null,payload);
 });
 it('governs custom tenant roles atomically and preserves reserved roles and assignment invariants',async()=>{
  const command=async(actor:string,action:string,id:string|null,payload:object)=>(await call(actor,'SELECT public.core_role_admin_command($1,$2,$3::jsonb) result',[action,id,JSON.stringify(payload)]))[0].result as {id:string};
  const payload={code:'TEST_GOVERNED',name:'Synthetic role',description:'Test',capabilities:['org.users.view','personnel.schedules.view']};
  await expect(command(owner,'create',null,payload)).rejects.toThrow(/denied/);
  for(const cap of ['platform.tenants.provision','unknown.capability','data.records.purge_hard']) await expect(command(platform,'create',null,{...payload,capabilities:[cap]})).rejects.toThrow(/capability/);
  await db.exec("UPDATE public.eco_capabilities SET is_active=false WHERE code='org.users.view'");
  await expect(command(platform,'create',null,payload)).rejects.toThrow(/capability/);
  await db.exec("UPDATE public.eco_capabilities SET is_active=true WHERE code='org.users.view'");
  const ownerId=(await db.query<{id:string}>("SELECT id FROM public.eco_role_templates WHERE code='OWNER'")).rows[0].id;
  await expect(command(platform,'deactivate',ownerId,{})).rejects.toThrow(/Reserved/);
  const created=await command(platform,'create',null,payload);
  await command(platform,'update',created.id,{name:'Edited',description:'Updated',capabilities:['org.roles.view']});
  const clone=await command(platform,'clone',created.id,{code:'TEST_CLONED',name:'Clone'});
  await mutate(owner,'member.role',{membership_id:userMember,role:'TEST_GOVERNED'});
  await mutate(owner,'member.override',{membership_id:userMember,capability:'membership.roles.assign',effect:'GRANT'});
  await expect(mutate(user,'member.role',{membership_id:ownerMember,role:'TEST_GOVERNED'})).rejects.toThrow(/OWNER/);
  await mutate(owner,'member.role',{membership_id:userMember,role:'TEST_CLONED'});
  await expect(command(platform,'deactivate',clone.id,{expected_users:0,confirm_assigned:true})).rejects.toThrow(/count changed/);
  await expect(command(platform,'deactivate',clone.id,{expected_users:1})).rejects.toThrow(/confirmation/);
  await command(platform,'deactivate',clone.id,{expected_users:1,confirm_assigned:true});
  expect((await db.query<{role_template_id:string}>('SELECT role_template_id FROM public.eco_organization_members WHERE id=$1',[userMember])).rows[0].role_template_id).toBe(clone.id);
  expect(await allowed(user,'org.roles.view')).toBe(false);
  await expect(mutate(owner,'member.role',{membership_id:userMember,role:'TEST_CLONED'})).rejects.toThrow(/Tenant role/);
  await expect(mutate(owner,'member.role',{membership_id:userMember,role:'VEGEN_PLATFORM_ADMIN'})).rejects.toThrow(/Tenant role/);
  await expect(mutate(owner,'member.role',{membership_id:ownerMember,role:'TEST_GOVERNED'})).rejects.toThrow(/own access/);
  await expect(mutate(owner,'member.role',{membership_id:userMember,role:'TEST_GOVERNED'},foreign)).rejects.toThrow(/denied/);
  const actions=(await db.query<{action:string}>('SELECT action FROM public.eco_access_audit')).rows.map(x=>x.action);
  for(const action of ['role.created','role.updated','role.capabilities.updated','role.cloned','role.deactivated','member.role.changed']) expect(actions).toContain(action);
 });
 it('Gerente has explicit read and schedule grants without administrative or finance writes',async()=>{
  await mutate(owner,'member.role',{membership_id:userMember,role:'MANAGER_READ_OPERATIONAL'});
  for(const section of ['users','roles','audit']) expect((await call(user,'SELECT public.core_admin_read_snapshot($1,$2) result',[org,section]))[0].result).toBeInstanceOf(Array);
  const roles=(await call(user,"SELECT public.core_admin_read_snapshot($1,'roles') result",[org]))[0].result as {code:string;capabilities:{code:string}[]}[];
  expect(roles.find(r=>r.code==='MANAGER_READ_OPERATIONAL')?.capabilities.map(x=>x.code)).toContain('personnel.schedules.manage');
  for(const code of ['org.config.read','org.users.view','org.roles.view','org.audit.view','banks.consolidated.view','banks.summary.view','banks.metrics.view','sensitivedata.banking.read']) expect(await allowed(user,code),code).toBe(true);
  for(const code of ['membership.users.invite','membership.roles.assign','membership.users.remove','org.config.write','statements.import.upload','STATEMENTS_IMPORT_CONFIRM','financial.allocation.edit','banks.accounts.manage','personnel.employees.manage','personnel.fichajes.audit']) expect(await allowed(user,code),code).toBe(false);
  for(const sql of ["SELECT public.core_banks_view($1,'consolidated')","SELECT public.core_banks_view($1,'summary')","SELECT public.core_banks_view($1,'metrics')"]) expect((await call(user,sql,[org]))[0]).toBeTruthy();
  await expect(mutate(user,'member.role',{membership_id:ownerMember,role:'CONSULTANT'})).rejects.toThrow(/denied/);
  await expect(call(user,'SELECT public.core_prepare_invitation($1,$2,$3)',[org,'synthetic@example.invalid','CONSULTANT'])).rejects.toThrow(/denied/);
  await expect(mutate(user,'tenant.update',{name:'Denied'})).rejects.toThrow(/denied/);
  await expect(mutate(user,'entitlement.set',{module:'bancos',enabled:false})).rejects.toThrow(/denied/);
  await expect(call(user,'SELECT public.rpc_apply_finance_rules($1)',[org])).rejects.toThrow(/denied/);
  await expect(call(user,"SELECT public.core_role_admin_command('create',NULL,'{}'::jsonb)")).rejects.toThrow(/denied/);
  await expect(call(user,'SELECT public.core_admin_read_snapshot($1,$2)',[foreign,'users'])).rejects.toThrow(/denied/);
  const unit=(await db.query<{id:string}>("INSERT INTO public.eco_operational_units(organization_id,code,name,unit_type) VALUES($1,'U','Synthetic unit','OTHER') RETURNING id",[org])).rows[0].id;
  await db.query("INSERT INTO public.eco_organization_module_entitlements(organization_id,module_key,is_enabled) VALUES($1,'personal',true)",[org]);
  const personnel=async(actor:string,action:string,payload:object)=>(await call(actor,'SELECT public.personnel_admin_command($1,$2,$3,$4::jsonb) result',[org,unit,action,JSON.stringify(payload)]))[0].result as Record<string,unknown>;
  const employee=await personnel(owner,'employee.save',{firstName:'Synthetic',lastName:'Employee',position:'Sala',startDate:'2026-01-01',unitIds:[unit]});
  const shift={employeeId:employee.id,date:'2040-01-02',start:'09:00',end:'17:00'};
  const created=await personnel(user,'schedule.save',shift); await personnel(user,'schedule.save',{...shift,id:created.id,revision:1,end:'18:00'}); await personnel(user,'schedule.cancel',{employeeId:employee.id,id:created.id,revision:2});
  for(const action of ['employee.save','pin.reset','device.activate','attendance.correct']) await expect(personnel(user,action,{})).rejects.toThrow(/ACCESS_DENIED/);
  await db.query("INSERT INTO public.eco_member_capability_overrides(membership_id,organization_id,capability_id,effect,operational_unit_id) SELECT $1,$2,id,'REVOKE',$3 FROM public.eco_capabilities WHERE code='personnel.schedules.manage'",[userMember,org,unit]);
  await expect(personnel(user,'schedule.save',shift)).rejects.toThrow(/ACCESS_DENIED/);
  await db.query("UPDATE public.eco_organization_module_entitlements SET is_enabled=false WHERE organization_id=$1 AND module_key='bancos'",[org]); expect(await allowed(user,'banks.consolidated.view')).toBe(false);
 });
 it('limits read-only administration to the requested section and tenant, without write authority',async()=>{
  await db.exec("INSERT INTO public.eco_role_templates(code,name,tier) VALUES('TEST_READ_MANAGER','Synthetic manager','ORGANIZATION')");
  await db.exec("INSERT INTO public.eco_role_template_capabilities SELECT r.id,c.id FROM public.eco_role_templates r CROSS JOIN public.eco_capabilities c WHERE r.code='TEST_READ_MANAGER' AND c.code IN ('org.users.view','org.roles.view','org.audit.view')");
  await db.query("UPDATE public.eco_organization_members SET role_template_id=(SELECT id FROM public.eco_role_templates WHERE code='TEST_READ_MANAGER') WHERE id=$1",[userMember]);
  await db.query("INSERT INTO public.eco_access_audit(actor,action,organization_id,change) VALUES($1,'tenant.update',$2,'{\"secret\":\"not returned\"}'),($1,'foreign.event',$3,'{}')",[owner,org,foreign]);
  const read=async(actor:string,section:string,organization=org)=>(await call(actor,'SELECT public.core_admin_read_snapshot($1,$2) result',[organization,section]))[0].result as Record<string,unknown>[];
  for(const section of ['users','roles','audit']) { expect(await read(owner,section)).toBeInstanceOf(Array); expect(await read(user,section)).toBeInstanceOf(Array); expect(await read(platform,section)).toBeInstanceOf(Array); await expect(read(user,section,foreign)).rejects.toThrow(/denied/); }
  const users=await read(user,'users'); expect(users).toHaveLength(2); expect(users[0]).not.toHaveProperty('auth_user_id');
  const roles=await read(user,'roles'); expect(roles.some(r=>r.code==='VEGEN_PLATFORM_ADMIN')).toBe(false);
  expect(JSON.stringify(roles)).not.toContain('platform.tenants.provision');
  const audit=await read(user,'audit'); expect(audit).toHaveLength(1); expect(audit[0]).not.toHaveProperty('change');
  await expect(read(user,'invalid')).rejects.toThrow(/denied/);
  await expect(call(user,'SELECT public.core_admin_snapshot($1,false)',[org])).rejects.toThrow(/denied/);
  await expect(call(user,'SELECT public.core_prepare_invitation($1,$2,$3)',[org,'test@example.invalid','CONSULTANT'])).rejects.toThrow(/denied/);
  for(const [action,payload] of [['member.role',{membership_id:ownerMember,role:'CONSULTANT'}],['tenant.update',{name:'Denied'}],['entitlement.set',{module:'bancos',enabled:false}],['member.scope',{membership_id:ownerMember,organization_wide:false,units:[]}],['member.override',{membership_id:ownerMember,capability:'org.users.view',effect:'GRANT'}]] as const) await expect(mutate(user,action,payload)).rejects.toThrow(/denied/);
  await db.query("INSERT INTO public.eco_member_capability_overrides(membership_id,organization_id,capability_id,effect) SELECT $1,$2,id,'REVOKE' FROM public.eco_capabilities WHERE code='org.users.view'",[userMember,org]);
  await expect(read(user,'users')).rejects.toThrow(/denied/); expect(await read(user,'roles')).toBeInstanceOf(Array);
  await db.query('UPDATE public.eco_organization_members SET is_organization_wide=false WHERE id=$1',[userMember]); await expect(read(user,'roles')).rejects.toThrow(/denied/);
  await db.query('UPDATE public.eco_organization_members SET is_organization_wide=true,is_active=false WHERE id=$1',[userMember]); await expect(read(user,'roles')).rejects.toThrow(/denied/);
  await db.query('UPDATE public.eco_organization_members SET is_active=true WHERE id=$1',[userMember]);
  await db.query('UPDATE public.eco_organizations SET is_active=false WHERE id=$1',[org]); await expect(read(user,'roles')).rejects.toThrow(/denied/);
  await db.query('UPDATE public.eco_organizations SET is_active=true WHERE id=$1',[org]);
  await db.query('UPDATE public.eco_user_profiles SET is_active=false WHERE id=$1',[user]); await expect(read(user,'roles')).rejects.toThrow(/denied/);
 });
 it('platform creates full tenant metadata; tenant owner edits only its own organization with audit',async()=>{
  const fields={code:'C',name:'Synthetic C',trade_name:'Synthetic trade',legal_name:'Synthetic legal',tax_id:'TEST-ONLY',tax_id_type:'OTHER',business_address:'Synthetic address',country_code:'ES',currency:'EUR',timezone:'Europe/Madrid',contact_email:'test@example.com',contact_phone:'000'};
  const created=(await mutate(platform,'tenant.create',fields))[0].result as {organization_id:string,result:Record<string,unknown>};
  expect(created.result).toMatchObject(fields);
  await mutate(owner,'tenant.update',{contact_email:'owner@example.com',business_address:'Synthetic owner address'});
  const snapshot=(await call(owner,'SELECT public.core_admin_snapshot($1,false) result',[org]))[0].result as {organizations:Record<string,unknown>[],audit:Record<string,unknown>[]};
  expect(snapshot.organizations[0]).toMatchObject({id:org,code:'A',contact_email:'owner@example.com',legal_name:null,tax_id:null});
  expect(snapshot.audit.some(a=>a.action==='tenant.update'&&a.actor_name==='Synthetic')).toBe(true);
  await expect(mutate(owner,'tenant.update',{name:'DENIED'},foreign)).rejects.toThrow(/denied/);
  await expect(mutate(user,'tenant.update',{name:'DENIED'})).rejects.toThrow(/denied/);
  await mutate(platform,'tenant.update',{name:'Platform metadata edit'},created.organization_id);
  expect(await call(platform,'SELECT * FROM public.eco_financial_movements')).toHaveLength(0);
 });
 it('metadata input cannot mutate lifecycle, identity or ownership and rejects invalid values',async()=>{
  for(const payload of [{is_active:false},{id:foreign},{name:null},{code:' '},{currency:'usd'},{country_code:'Spain'},{timezone:'Invented/Zone'},{contact_email:'invalid'},{tax_id_type:'invented'},{legal_name:{value:'invalid'}}])await expect(mutate(platform,'tenant.update',payload)).rejects.toThrow();
  await expect(mutate(platform,'tenant.create',{name:'Duplicate',code:'A'})).rejects.toThrow(/unique/);
  await expect(call(owner,'SELECT public.core_write_tenant_metadata($1,$2,$3)', ['tenant.update',org,'{"name":"Bypass"}'])).rejects.toThrow(/permission denied/);
  expect((await db.query<{name:string}>('SELECT name FROM public.eco_organizations WHERE id=$1',[org])).rows[0].name).toBe('A');
 });
 it('matches all 13 canonical templates and the current capability registry without broadening MANAGER',async()=>{
  expect((await db.query<{code:string}>('SELECT code FROM public.eco_capabilities')).rows.map(r=>r.code).sort()).toEqual(Object.values(Capability).sort());
  expect((await db.query<{code:string}>('SELECT code FROM public.eco_role_templates')).rows.map(r=>r.code).sort()).toEqual([...Object.values(RoleTemplate),'MANAGER_READ_OPERATIONAL'].sort());
  for(const role of Object.values(RoleTemplate)) expect((await db.query<{code:string}>('SELECT c.code FROM public.eco_role_template_capabilities rc JOIN public.eco_capabilities c ON c.id=rc.capability_id JOIN public.eco_role_templates r ON r.id=rc.role_template_id WHERE r.code=$1',[role])).rows.map(r=>r.code).sort()).toEqual([...DEFAULT_ROLE_CAPABILITIES[role]].sort());
 });
 it('platform-only identity gains enabled tenant authority without membership',async()=>{
  expect((await call(platform,"SELECT public.core_platform_can('platform.tenants.provision') allowed"))[0].allowed).toBe(true);
  const snap=(await call(platform,'SELECT public.core_admin_snapshot(NULL,true) result'))[0].result as {organizations:unknown[]};expect(snap.organizations).toHaveLength(2);
  expect(await allowed(platform,'banks.consolidated.view')).toBe(true);
  expect(await call(platform,'SELECT * FROM public.eco_financial_movements')).toHaveLength(0);
  expect(await call(platform,'SELECT public.rpc_detect_finance_transfers($1)',[org])).toHaveLength(1);
  expect(await call(platform,'SELECT public.core_admin_snapshot($1,false)',[org])).toHaveLength(1);
  await mutate(platform,'tenant.create',{code:'C',name:'Canonical C'});
  await mutate(platform,'entitlement.set',{module:'bancos',enabled:false});
  expect(await allowed(owner,'banks.consolidated.view')).toBe(false);
 });
 it('tenant owner cannot gain platform authority or assign platform roles/capabilities',async()=>{
  await expect(mutate(owner,'tenant.create',{code:'X',name:'X'})).rejects.toThrow(/denied/);
  await expect(mutate(owner,'member.role',{membership_id:userMember,role:'VEGEN_PLATFORM_ADMIN'})).rejects.toThrow(/Tenant role/);
  await expect(mutate(owner,'member.override',{membership_id:userMember,capability:'platform.tenants.provision',effect:'GRANT'})).rejects.toThrow(/Tenant capability/);
  await expect(mutate(owner,'member.role',{membership_id:ownerMember,role:'CONSULTANT'})).rejects.toThrow(/own access/);
 });
 it.each(Object.keys(ACCESS_PRESETS))('applies %s atomically and exactly, denying unrelated capabilities',async key=>{
  await preset(key);
  const expected=ACCESS_PRESETS[key as keyof typeof ACCESS_PRESETS].grants;
  for(const c of Object.values(Capability)) expect(await allowed(user,c),c).toBe(expected.includes(c));
  expect(await allowed(user,'banks.consolidated.view',foreign)).toBe(false);
  const audit=await db.query<{n:number}>('SELECT count(*)::int n FROM public.eco_access_audit');expect(audit.rows[0].n).toBe(1);
 });
 it('import profile can confirm banking facts but cannot mutate catalogs, classify, split, rules or transfers',async()=>{
  await preset('BANKS_IMPORT');
  const account=(await db.query<{id:string}>("INSERT INTO public.eco_financial_accounts(organization_id,code,name,institution,product_type,masked_identifier) VALUES($1,'A','A','BBVA','BANK_ACCOUNT','0000') RETURNING id",[org])).rows[0].id;
  const row={bookingDate:'2026-01-01',valueDate:null,description:'Synthetic',amount:'-10.00',currency:'EUR',direction:'DEBIT',runningBalance:null,sourceRowNumber:1,bankNativeId:null,externalReference:null};
  await call(user,'SELECT public.rpc_confirm_bank_statement_import($1,$2,$3,$4,$5::jsonb)',[org,account,'a'.repeat(64),'BBVA_ACCOUNT',JSON.stringify([row])]);
  expect(await call(user,'SELECT * FROM public.eco_financial_movements')).toHaveLength(1);
  await expect(call(user,"SELECT public.core_banks_view($1,'summary')",[org])).rejects.toThrow(/denied/);
  await expect(call(user,"SELECT public.core_banks_view($1,'metrics')",[org])).rejects.toThrow(/denied/);
  expect((await call(user,"SELECT public.core_banks_view($1,'consolidated') allowed",[org]))[0].allowed).toBe(true);
  for(const sql of ['SELECT public.rpc_detect_finance_transfers($1)','SELECT public.rpc_apply_finance_rules($1)',"SELECT public.rpc_update_bank_allocation($1,gen_random_uuid(),'{}')","SELECT public.rpc_split_bank_movement($1,gen_random_uuid(),'[]')","SELECT public.rpc_review_finance_transfer($1,gen_random_uuid(),'CONFIRMED')","SELECT public.rpc_update_finance_account($1,gen_random_uuid(),'{}')","SELECT public.rpc_finance_reconcile($1,gen_random_uuid(),gen_random_uuid(),'INTERNAL_TRANSFER')"])
   await expect(call(user,sql,[org])).rejects.toThrow(/denied/);
  await expect(call(user,"INSERT INTO public.eco_tax_categories(organization_id,name,type) VALUES($1,'Denied','GASTO')",[org])).rejects.toThrow(/policy/);
  await expect(call(user,"INSERT INTO public.eco_financial_accounts(organization_id,code,name,institution,product_type,masked_identifier) VALUES($1,'NO','NO','BBVA','BANK_ACCOUNT','0000')",[org])).rejects.toThrow(/policy/);
 });
 it('denies foreign admin reads/mutations and direct browser privileged writes',async()=>{
  await expect(call(owner,'SELECT public.core_admin_snapshot($1,false)',[foreign])).rejects.toThrow(/denied/);
  await expect(mutate(owner,'member.active',{membership_id:userMember,active:false},foreign)).rejects.toThrow(/denied/);
  expect(await call(user,'SELECT * FROM public.eco_organization_members WHERE organization_id=$1',[foreign])).toHaveLength(0);
  for(const sql of ["UPDATE public.eco_organization_members SET role='OWNER'",'DELETE FROM public.eco_access_audit','INSERT INTO public.eco_user_platform_role(user_profile_id,role_template_id) SELECT id,gen_random_uuid() FROM public.eco_user_profiles']) await expect(call(user,sql)).rejects.toThrow(/permission denied/);
  for(const actor of [user,platform,owner]) await expect(call(actor,'SELECT * FROM public.empleados')).rejects.toThrow(/permission denied/);
  expect((await db.query('SELECT * FROM public.empleados')).rows).toEqual([{id:1,name:'Preserved legacy row'}]);
 });
 it('validates scope, enforces REVOKE precedence, and audits role/scope/override/activity changes',async()=>{
  await preset('BANKS_FULL');
  await mutate(owner,'member.override',{membership_id:userMember,capability:'banks.metrics.view',effect:'REVOKE'});
  expect(await allowed(user,'banks.metrics.view')).toBe(false);
  await mutate(owner,'member.scope',{membership_id:userMember,organization_wide:false,units:[]});
  expect(await allowed(user,'banks.consolidated.view')).toBe(false);
  await expect(mutate(owner,'member.scope',{membership_id:userMember,organization_wide:false,units:[foreign]})).rejects.toThrow(/Foreign/);
  await mutate(owner,'member.active',{membership_id:userMember,active:false});
  await mutate(owner,'member.role',{membership_id:userMember,role:'ADMINISTRATIVE'});
  expect((await db.query('SELECT * FROM public.eco_access_audit')).rows).toHaveLength(6);
 });
 it('invitation completion is service-only, cannot bind self, and rechecks revoked authority',async()=>{
  const ticket=(await call(owner,'SELECT public.core_prepare_invitation($1,$2,$3) id',[org,'new@example.com','CONSULTANT']))[0].id;
  await expect(call(owner,'SELECT public.core_complete_invitation($1,$2,$3)',[ticket,platform,'new@example.com'])).rejects.toThrow(/permission denied/);
  await expect(call(platform,'SELECT public.core_complete_invitation($1,$2,$3)',[ticket,owner,'new@example.com'],'service_role')).rejects.toThrow(/Identity mismatch/);
  await db.query('UPDATE public.eco_organization_members SET is_active=false WHERE id=$1',[ownerMember]);
  await expect(call(platform,'SELECT public.core_complete_invitation($1,$2,$3)',[ticket,platform,'new@example.com'],'service_role')).rejects.toThrow(/revoked/);
 });
 it('returns member emails only through authorized snapshots and blocks duplicate tickets',async()=>{
  const snapshot=(await call(owner,'SELECT public.core_admin_snapshot($1,false) result',[org]))[0].result as {members:Record<string,unknown>[]};
  expect(snapshot.members.find(m=>m.id===userMember)?.email).toBe(`${user}@example.invalid`);
  expect(JSON.stringify(snapshot.members)).not.toMatch(/encrypted_password|raw_user_meta_data|token/);
  const users=(await call(owner,"SELECT public.core_admin_read_snapshot($1,'users') result",[org]))[0].result as Record<string,unknown>[];
  expect(users.find(m=>m.id===userMember)?.email).toBe(`${user}@example.invalid`);
  await expect(call(user,"SELECT public.core_admin_read_snapshot($1,'users')",[org])).rejects.toThrow(/denied/);
  await expect(call(user,'SELECT * FROM public.core_auth_identity_by_email($1)',[`${user}@example.invalid`])).rejects.toThrow(/permission denied/);
  await expect(call(user,'SELECT * FROM public.core_auth_identity_by_email($1)',[`${user}@example.invalid`],'anon')).rejects.toThrow(/permission denied/);
  const lookup=await call(platform,'SELECT * FROM public.core_auth_identity_by_email($1)',[` ${user.toUpperCase()}@EXAMPLE.INVALID `],'service_role');
  expect(lookup[0]).toMatchObject({auth_user_id:user,email:`${user}@example.invalid`,email_confirmed:true});
  const before=Number((await db.query<{n:number}>('SELECT count(*)::int n FROM public.eco_tenant_invitations')).rows[0].n);
  await db.query("SELECT set_config('request.jwt.claims',$1,true)",[JSON.stringify({email:`${owner}@example.invalid`})]);
  await expect(call(owner,'SELECT public.core_prepare_invitation($1,$2,$3)',[org,`${owner}@example.invalid`,'CONSULTANT'])).rejects.toThrow(/Self provisioning denied/);
  await db.query("SELECT set_config('request.jwt.claims','{}',true)");
  await expect(call(owner,'SELECT public.core_prepare_invitation($1,$2,$3)',[org,`${user}@example.invalid`,'CONSULTANT'])).rejects.toThrow(/EXISTING_MEMBER/);
  await db.query('UPDATE public.eco_organization_members SET is_active=false WHERE id=$1',[userMember]);
  await expect(call(owner,'SELECT public.core_prepare_invitation($1,$2,$3)',[org,`${user}@example.invalid`,'CONSULTANT'])).rejects.toThrow(/EXISTING_MEMBER/);
  expect(Number((await db.query<{n:number}>('SELECT count(*)::int n FROM public.eco_tenant_invitations')).rows[0].n)).toBe(before);
  const ticket=(await call(platform,'SELECT public.core_prepare_invitation($1,$2,$3) id',[foreign,`${user}@example.invalid`,'CONSULTANT']))[0].id;
  expect(ticket).toBeTruthy();
  const authCount=(await db.query('SELECT id FROM auth.users')).rows.length;
  const first=(await call(platform,'SELECT public.core_complete_invitation($1,$2,$3) id',[ticket,user,`${user}@example.invalid`],'service_role'))[0].id;
  const second=(await call(platform,'SELECT public.core_complete_invitation($1,$2,$3) id',[ticket,user,`${user}@example.invalid`],'service_role'))[0].id;
  expect(second).toBe(first);
  expect((await db.query('SELECT id FROM auth.users')).rows).toHaveLength(authCount);
  expect((await db.query('SELECT id FROM public.eco_organization_members WHERE organization_id=$1 AND user_id=$2',[foreign,user])).rows).toHaveLength(1);
 });
 it('trusted invitation completion creates a distinct tenant membership and auditable profile without platform access',async()=>{
  const ticket=(await call(owner,'SELECT public.core_prepare_invitation($1,$2,$3) id',[org,'platform-fixture@example.com','CONSULTANT']))[0].id;
  const rows=await call(platform,'SELECT public.core_complete_invitation($1,$2,$3) id',[ticket,platform,'platform-fixture@example.com'],'service_role');
  expect(rows[0].id).toBeTruthy();
  expect((await db.query('SELECT * FROM public.eco_access_audit')).rows).toHaveLength(2);
  expect(await allowed(platform,'banks.consolidated.view')).toBe(true);
 });
 it('server permission inspection matches canonical decisions and blocks foreign targets',async()=>{
  await preset('BANKS_IMPORT');
  const result=(await call(owner,'SELECT public.core_inspect_permissions($1,$2,NULL) result',[org,userMember]))[0].result as {code:string;allowed:boolean}[];
  for(const item of result) expect(item.allowed,item.code).toBe(await allowed(user,item.code));
  await expect(call(owner,'SELECT public.core_inspect_permissions($1,$2,NULL)',[foreign,userMember])).rejects.toThrow(/denied/);
 });
 it('business capabilities require their module even for an OWNER',async()=>{
  for(const code of ['sales.view','suppliers.manage','recipes.view','personnel.employees.manage','reporting.pnl.view']) expect(await allowed(owner,code),code).toBe(false);
  await db.query("INSERT INTO public.eco_organization_module_entitlements(organization_id,module_key,is_enabled) VALUES($1,'ventas',true)",[org]);
  expect(await allowed(owner,'sales.view')).toBe(true);
 });
 it('scope and entitlement are independent requirements for operational-unit capabilities',async()=>{
  const u=(await db.query<{id:string}>("INSERT INTO public.eco_operational_units(organization_id,code,name,unit_type) VALUES($1,'U','Synthetic','OTHER') RETURNING id",[org])).rows[0].id;
  const decision=async()=> (await call(owner,"SELECT public.can_execute_capability_for_org($1,'production.batch.log',$2) allowed",[org,u]))[0].allowed;
  expect(await decision()).toBe(false);
  await db.query("INSERT INTO public.eco_organization_module_entitlements(organization_id,module_key,is_enabled) VALUES($1,'produccion',true)",[org]);
  expect(await decision()).toBe(true);
  await db.query('UPDATE public.eco_operational_units SET is_active=false WHERE id=$1',[u]);
  expect(await decision()).toBe(false);
 });
});
