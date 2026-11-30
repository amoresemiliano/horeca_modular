// The caller is bearer-scoped; only the service client may look up Auth identities.
export async function handleInvitation(request, { invitationOrigin, createCaller, createAdmin }) {
  const origin = invitationOrigin(request.headers.get('Origin'));
  const headers = { 'Access-Control-Allow-Origin': origin || '', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Vary': 'Origin' };
  const response = (body, status = 200) => Response.json(body, { status, headers });
  if (!origin) return response({ error: 'ORIGIN_DENIED' }, 403);
  if (request.method === 'OPTIONS') return new Response('ok', { headers });
  if (request.method !== 'POST') return response({ error: 'INVALID_RECIPIENT' }, 405);
  try {
    const authorization = request.headers.get('Authorization') || '';
    if (!authorization.startsWith('Bearer ')) return response({ error: 'UNAUTHORIZED' }, 401);
    const caller = createCaller(authorization);
    const { data: identity, error: authError } = await caller.auth.getUser(authorization.slice(7));
    if (authError || !identity.user) return response({ error: 'UNAUTHORIZED' }, 401);
    const input = await request.json();
    if (typeof input.email !== 'string' || input.email.trim().length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) return response({ error: 'INVALID_RECIPIENT' }, 400);
    const email = input.email.trim().toLowerCase();
    if (email === identity.user.email?.trim().toLowerCase()) return response({ error: 'SELF_PROVISIONING' }, 400);
    const { data: ticket, error: denied } = await caller.rpc('core_prepare_invitation', { requested_organization_id: input.organization_id, email, role_code: input.role });
    if (denied) return response({ error: String(denied.message || '').includes('EXISTING_MEMBER') ? 'EXISTING_MEMBER' : 'UNAUTHORIZED' }, 403);
    const admin = createAdmin();
    const { data: matches, error: lookupError } = await admin.rpc('core_auth_identity_by_email', { lookup_email: email });
    if (lookupError || !Array.isArray(matches) || matches.length > 1) return response({ error: 'UNEXPECTED_FAILURE' }, 500);
    let verified = matches[0], status = 'existing_user_attached';
    if (verified && !verified.email_confirmed) return response({ error: 'UNCONFIRMED_ACCOUNT' }, 409);
    if (!verified) {
      const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: origin + '/reset-password' });
      if (error || !data.user?.email) return response({ error: 'DELIVERY_FAILED' }, 409);
      verified = { auth_user_id: data.user.id, email: data.user.email };
      status = 'invited';
    }
    const { data: membership, error: completionError } = await admin.rpc('core_complete_invitation', { ticket_id: ticket, verified_auth_user_id: verified.auth_user_id, verified_email: verified.email });
    if (completionError) return response({ error: 'PENDING_COMPLETION' }, 409);
    return response({ membership_id: membership, status });
  } catch { return response({ error: 'UNEXPECTED_FAILURE' }, 400); }
}
