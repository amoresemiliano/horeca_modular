let callback;
let user = { id: 'user-a', email: 'admin@example.invalid' };
const rows = {
  eco_user_profiles: { id: 'profile', display_name: 'Admin' },
  eco_organization_members: [{ id: 'member', organization_id: 'org', role: 'OWNER', role_template_id: 'role', eco_organizations: { id: 'org', name: 'El Criollo', is_active: true } }],
  eco_role_template_capabilities: ['banks.consolidated.view', 'sensitivedata.banking.read'].map(code => ({ eco_capabilities: { code } })),
  eco_member_capability_overrides: [],
  eco_organization_module_entitlements: [{ module_key: 'bancos', is_enabled: true }],
  eco_operational_units: [{ id: 'unit', name: 'Palencia 06' }],
};
window.emitAuth = (event, id = 'user-a') => { user = id ? { id, email: `${id}@example.invalid` } : null; callback(event, user ? { user } : null); };
export const supabase = {
  auth: { getSession: async () => ({ data: { session: { user } } }), onAuthStateChange: fn => { callback = fn; return { data: { subscription: { unsubscribe() {} } } }; }, signOut: async () => { window.emitAuth('SIGNED_OUT', null); } },
  rpc: async name => ({ data: name === 'core_admin_snapshot' ? { organizations: [] } : true, error: null }),
  from(name) {
    const query = { select: () => query, eq: () => query, or: () => query,
      maybeSingle: async () => ({ data: rows[name], error: null }),
      then: (resolve) => setTimeout(() => resolve({ data: rows[name] || [], error: null }), window.slowAuth ? 100 : 0),
    };
    return query;
  },
};
