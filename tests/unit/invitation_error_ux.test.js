import { beforeEach, describe, expect, it, vi } from 'vitest';
const invoke = vi.hoisted(() => vi.fn());
vi.mock('../../src/lib/supabase.js', () => ({ supabase: { functions: { invoke } } }));
import { inviteTenantUser } from '../../src/lib/tenantAdminService';
describe('invitation error messages', () => {
  beforeEach(() => invoke.mockReset());
  it.each([
    ['Invalid invitation recipient','destinatario'],
    ['Invitation not authorized or invalid','autorización'],
    ['Secure invitation delivery failed. No membership was created.','entregar'],
    ['Invitation sent but membership was not activated. An administrator must review the pending request.','pendiente'],
    ['Origin denied','entorno autorizado'],
    ['EXISTING_MEMBER','ya pertenece'],
    ['SELF_PROVISIONING','usuario actual'],
    ['UNCONFIRMED_ACCOUNT','confirmado'],
    ['UNAUTHORIZED','autorización'],
    ['DELIVERY_FAILED','entregar'],
    ['PENDING_COMPLETION','pendiente'],
    ['ORIGIN_DENIED','entorno autorizado'],
  ])('maps %s', async (detail, expected) => {
    invoke.mockResolvedValue({data:null,error:{message:'Edge Function returned a non-2xx status code',context:{json:async()=>({error:detail})}}});
    await expect(inviteTenantUser('org','user@example.invalid','OWNER')).rejects.toThrow(expected);
  });
  it('does not expose transport implementation errors', async () => {
    invoke.mockResolvedValue({data:null,error:{message:'Edge Function returned a non-2xx status code'}});
    await expect(inviteTenantUser('org','user@example.invalid','OWNER')).rejects.toThrow('No se pudo completar la invitación');
  });
});
