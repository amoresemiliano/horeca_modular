import { describe, expect, it, vi } from 'vitest';
import { handleInvitation } from '../../supabase/functions/tenant-user-invite/handler';

function setup({ prepareError, match = null, completionError = null, deliveryError = null } = {}) {
  const caller = { auth:{getUser:vi.fn(async()=>({data:{user:{id:'actor',email:'actor@example.test'}}}))}, rpc:vi.fn(async()=>({data:'ticket',error:prepareError})) };
  const invite = vi.fn(async email=>({data:{user:{id:'new-id',email}},error:deliveryError}));
  const admin = { auth:{admin:{inviteUserByEmail:invite}}, rpc:vi.fn(async name=> name==='core_auth_identity_by_email' ? {data:match ? [match] : []} : {data:'membership',error:completionError}) };
  const dependencies = {invitationOrigin:o=>o==='https://dev.example.test'?o:null,createCaller:()=>caller,createAdmin:()=>admin};
  const request = email=>new Request('https://edge.example.test',{method:'POST',headers:{Origin:'https://dev.example.test',Authorization:'Bearer token','Content-Type':'application/json'},body:JSON.stringify({organization_id:'tenant',email,role:'CONSULTANT'})});
  return {caller,admin,invite,request,dependencies};
}
describe('trusted invitation handler',()=>{
  it('stops before lookup and invitation for existing membership',async()=>{
    const f=setup({prepareError:{message:'EXISTING_MEMBER'}}), r=await handleInvitation(f.request('member@example.test'),f.dependencies);
    expect((await r.json()).error).toBe('EXISTING_MEMBER');expect(f.invite).not.toHaveBeenCalled();expect(f.admin.rpc).not.toHaveBeenCalled();
  });
  it('attaches a verified existing identity without inviting',async()=>{
    const f=setup({match:{auth_user_id:'existing-id',email:'user@example.test',email_confirmed:true}}),r=await handleInvitation(f.request(' User@Example.Test '),f.dependencies);
    expect(await r.json()).toEqual({membership_id:'membership',status:'existing_user_attached'});expect(f.invite).not.toHaveBeenCalled();
    expect(f.admin.rpc).toHaveBeenCalledWith('core_complete_invitation',{ticket_id:'ticket',verified_auth_user_id:'existing-id',verified_email:'user@example.test'});
  });
  it('invites a new identity then completes once',async()=>{
    const f=setup(),r=await handleInvitation(f.request('new@example.test'),f.dependencies);
    expect((await r.json()).status).toBe('invited');expect(f.invite).toHaveBeenCalledTimes(1);expect(f.admin.rpc.mock.calls.filter(([name])=>name==='core_complete_invitation')).toHaveLength(1);
  });
  it('rejects unconfirmed identities and self without sending an invitation',async()=>{
    const f=setup({match:{auth_user_id:'unconfirmed',email:'user@example.test',email_confirmed:false}});
    expect((await (await handleInvitation(f.request('user@example.test'),f.dependencies)).json()).error).toBe('UNCONFIRMED_ACCOUNT');expect(f.invite).not.toHaveBeenCalled();
    const own=setup();expect((await (await handleInvitation(own.request('actor@example.test'),own.dependencies)).json()).error).toBe('SELF_PROVISIONING');expect(own.caller.rpc).not.toHaveBeenCalled();
  });
  it('returns safe errors for denied authority and incomplete delivery',async()=>{
    const denied=setup({prepareError:{message:'Provisioning denied'}});expect((await (await handleInvitation(denied.request('x@example.test'),denied.dependencies)).json()).error).toBe('UNAUTHORIZED');expect(denied.invite).not.toHaveBeenCalled();
    const failed=setup({completionError:{message:'private'}});expect((await (await handleInvitation(failed.request('x@example.test'),failed.dependencies)).json()).error).toBe('PENDING_COMPLETION');
  });
});
