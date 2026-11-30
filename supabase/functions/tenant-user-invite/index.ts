import { createClient } from 'npm:@supabase/supabase-js@2.100.0';
import { invitationOrigin } from './origins.ts';
import { handleInvitation } from './handler.js';

Deno.serve((request: Request) => handleInvitation(request, {
  invitationOrigin,
  createCaller: (authorization: string) => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } }),
  createAdmin: () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } }),
}));
