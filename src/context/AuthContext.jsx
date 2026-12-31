import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { supabase } from '../lib/supabase.js';
import { moduleEnabled, resolveAuthorizedCapabilities, selectOrganization } from './tenantContext.js';

const AuthContext = createContext({
  user: null,
  profile: null,
  membership: null,
  role: null,
  organizationId: null,
  availableOrganizations: [],
  activeOrganization: null,
  activeOperationalUnit: null,
  effectiveCapabilities: [],
  platformCan: () => false,
  refreshAccess: async () => {},
  loading: true,
  isPasswordRecovery: false,
  switchOrganization: async (_orgId) => {},
  switchOperationalUnit: async (_unitId) => {},
  can: (_capabilityCode, _unitId) => false,
  isModuleEnabled: (_moduleKey) => false,
  loginWithProvider: async (_provider) => {},
  loginWithGoogle: async () => {},
  loginWithGithub: async () => {},
  loginWithPassword: async (_email, _password) => {},
  requestPasswordReset: async (_email) => {},
  updatePassword: async (_newPassword) => {},
  logout: async () => {},
});

const CONTEXT_KEY = 'horeca.selectedContext';
function readStoredContext(userId) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(CONTEXT_KEY));
    return saved?.userId === userId ? saved : {};
  } catch { return {}; }
}
function storeContext(context) {
  try { if (context) sessionStorage.setItem(CONTEXT_KEY, JSON.stringify(context)); else sessionStorage.removeItem(CONTEXT_KEY); } catch { /* storage is optional */ }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [membership, setMembership] = useState(null);
  const [role, setRole] = useState(null);
  const [organizationId, setOrganizationId] = useState(null);
  const [availableOrganizations, setAvailableOrganizations] = useState([]);
  const [activeOrganization, setActiveOrganization] = useState(null);
  const [activeOperationalUnit, setActiveOperationalUnit] = useState(null);
  const [effectiveCapabilities, setEffectiveCapabilities] = useState([]);
  const [entitlements, setEntitlements] = useState([]);
  const [availableOperationalUnits,setAvailableOperationalUnits] = useState([]);
  const [platformCapabilities, setPlatformCapabilities] = useState([]);
  const [navigationScope, setNavigationScope] = useState('organization');
  const [loading, setLoading] = useState(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const selectedContext = useRef({ userId: null, organizationId: null, unitId: null });
  const pendingSelection = useRef(null);
  const contextRequest = useRef(0);
  const validatedSession = useRef(null);

  function cleanUrlAuthParams() {
    if (typeof window === 'undefined') return;
    const hasHashTokens = window.location.hash && (window.location.hash.includes('access_token=') || window.location.hash.includes('refresh_token='));
    const hasQueryCode = window.location.search && (window.location.search.includes('code=') || window.location.search.includes('error='));

    if (hasHashTokens || hasQueryCode) {
      const cleanUrl = new URL(window.location.href);
      for (const key of ['code', 'error', 'error_code', 'error_description']) cleanUrl.searchParams.delete(key);
      if (hasHashTokens) cleanUrl.hash = '';
      window.history.replaceState(null, document.title, cleanUrl);
    }
  }

  const resolveFullContext = useCallback(async (authUser, targetOrgId = null, targetUnitId = null) => {
    const request = ++contextRequest.current;
    // A same-user refresh keeps the last verified authority until a complete
    // replacement is ready. Identity changes must never inherit that authority.
    const sameIdentity = !!authUser && selectedContext.current.userId === authUser.id;
    if (!sameIdentity) {
      setProfile(null);
      setAvailableOrganizations([]);
      setMembership(null);
      setRole(null);
      setOrganizationId(null);
      setActiveOrganization(null);
      setActiveOperationalUnit(null);
      setEffectiveCapabilities([]);
      setEntitlements([]);
      setPlatformCapabilities([]);
      setAvailableOperationalUnits([]);
    }
    if (!authUser) {
      setProfile(null);
      setMembership(null);
      setRole(null);
      setOrganizationId(null);
      setAvailableOrganizations([]);
      setActiveOrganization(null);
      setActiveOperationalUnit(null);
      setEffectiveCapabilities([]);
      setEntitlements([]);
      return;
    }

    try {
      // 1. Fetch user profile
      const { data: profData, error: profErr } = await supabase
        .from('eco_user_profiles')
        .select('*')
        .eq('auth_user_id', authUser.id)
        .eq('is_active', true)
        .maybeSingle();
      if (request !== contextRequest.current) return;

      if (profErr || !profData) {
        console.warn('FAIL-CLOSED: No active user profile found for auth_user_id:', authUser.id);
        throw profErr || new Error('No active profile');
      }

      const { data: platformAllowed, error: platformError } = await supabase.rpc('core_platform_can', { capability: 'platform.tenants.provision' });
      if (platformError) throw platformError;
      if (request !== contextRequest.current) return;

      // 2. Fetch memberships
      let query = supabase
        .from('eco_organization_members')
        .select(`
          id,
          organization_id,
          user_id,
          role,
          role_template_id,
          operational_unit_id,
          is_active,
          created_at,
          eco_organizations (
            id,
            code,
            name,
            legal_name,
            tax_id,
            tax_id_type,
            trade_name,
            is_active
          )
        `)
        .eq('is_active', true);

      // Support both user_id and user_profile_id columns
      query = query.or(`user_id.eq.${profData.id},user_profile_id.eq.${profData.id}`);

      const { data: memList, error: memErr } = await query;
      if (request !== contextRequest.current) return;

      if (memErr) throw memErr;
      if ((!memList || memList.length === 0) && platformAllowed !== true) {
        console.warn('FAIL-CLOSED: No active organization membership found for profile:', profData.id);
        throw new Error('No active membership');
      }

      // Build available organizations
      const orgs = [];
      for (const m of memList || []) {
        const o = m.eco_organizations;
        if (o && o.is_active === true) {
          if (!orgs.some((existing) => existing.id === o.id)) {
            orgs.push({
              id: o.id,
              code: o.code,
              name: o.name || o.legal_name || 'Organization',
              legalName: o.legal_name,
              taxId: o.tax_id,
              tradeName: o.trade_name,
              membershipId: m.id,
              role: m.role,
              roleTemplateId: m.role_template_id,
            });
          }
        }
      }
      // Platform metadata discovery does not confer tenant membership or access.
      if (platformAllowed === true) {
        const { data: catalog, error: catalogError } = await supabase.rpc('core_admin_snapshot', {
          requested_organization_id: null, platform: true,
        });
        if (catalogError) throw catalogError;
        if (request !== contextRequest.current) return;
        for (const tenant of catalog.organizations || []) {
          if (tenant.is_active && !orgs.some(org => org.id === tenant.id)) {
            orgs.push({ id: tenant.id, code: tenant.code, name: tenant.name, role: null });
          }
        }
      }
      // Select active organization
      const previous = sameIdentity ? selectedContext.current : readStoredContext(authUser.id);
      const selectedOrg = selectOrganization(orgs, targetOrgId, previous.organizationId, platformAllowed === true);
      const activeMem = selectedOrg ? memList?.find((m) => m.organization_id === selectedOrg.id) : null;
      let unitId = targetOrgId ? targetUnitId : previous.unitId || null;
      let resolvedUnits = [], resolvedCaps = [], resolvedEntitlements = [];

      if (selectedOrg && platformAllowed === true) {
        // Discover tenant data and capability candidates; Core remains the authority.
        const { data: tenantSnapshot, error: tenantError } = await supabase.rpc('core_admin_snapshot', { requested_organization_id: selectedOrg.id, platform: true });
        if (tenantError) throw tenantError;
        resolvedUnits = (tenantSnapshot.units || []).filter(unit => unit.is_active).map(({id,name}) => ({id,name}));
        if (unitId && !resolvedUnits.some(unit => unit.id === unitId)) unitId = null;
        resolvedEntitlements = tenantSnapshot.entitlements || [];
        const candidates = (tenantSnapshot.capabilities || []).filter(c => c.is_active && ['ORGANIZATION','OPERATIONAL_UNIT'].includes(c.scope)).map(c => c.code);
        resolvedCaps = await resolveAuthorizedCapabilities(supabase, selectedOrg.id, candidates, unitId);
      } else if (activeMem) {
        // Fetch capabilities for active membership
        let caps = [];
        if (activeMem.role_template_id) {
          const { data: capData, error: capError } = await supabase
            .from('eco_role_template_capabilities')
            .select('eco_capabilities(code)')
            .eq('role_template_id', activeMem.role_template_id);
          if (capError) throw capError;
          if (capData) {
            caps = capData.map((c) => c.eco_capabilities?.code).filter(Boolean);
          }
        }

        // Fetch overrides
        const { data: overrides, error: overrideError } = await supabase
          .from('eco_member_capability_overrides')
          .select('capability_id, effect, operational_unit_id, eco_capabilities(code)')
          .eq('membership_id', activeMem.id);
        if (overrideError) throw overrideError;

        if (overrides && overrides.length > 0) {
          const capSet = new Set(caps);
          for (const ov of overrides) {
            const code = ov.eco_capabilities?.code;
            if (code) {
              if (ov.effect === 'GRANT') capSet.add(code);
            }
          }
          caps = Array.from(capSet);
        }

        // Fetch entitlements
        const { data: entData, error: entitlementError } = await supabase
          .from('eco_organization_module_entitlements')
          .select('*')
          .eq('organization_id', activeMem.organization_id);
        if (entitlementError) throw entitlementError;

        const { data: units, error: unitsError } = await supabase.from('eco_operational_units').select('id,name').eq('organization_id',activeMem.organization_id).eq('is_active',true);
        if (unitsError) throw unitsError;
        if (unitId && !units.some(u=>u.id===unitId)) unitId = null;

        // The canonical gate resolves role activity, scope, revoke precedence and
        // required entitlements. Candidate codes alone never confer authority.
        const decisions = await resolveAuthorizedCapabilities(supabase, activeMem.organization_id, caps, unitId);
        if (request !== contextRequest.current) return;
        resolvedUnits = units;
        resolvedCaps = decisions;
        resolvedEntitlements = entData || [];
      }
      if (request !== contextRequest.current) return;
      const scope = selectedOrg ? 'organization' : platformAllowed === true ? 'platform' : 'organization';
      const resolved = { userId: authUser.id, organizationId: selectedOrg?.id || null, unitId: unitId || null, navigationScope: scope };
      selectedContext.current = resolved;
      storeContext(resolved);
      setProfile(profData);
      setAvailableOrganizations(orgs);
      setPlatformCapabilities(platformAllowed === true ? ['platform.tenants.provision'] : []);
      setNavigationScope(scope);
      setMembership(activeMem || null);
      setRole(activeMem?.role || null);
      setOrganizationId(selectedOrg?.id || null);
      setActiveOrganization(selectedOrg);
      setActiveOperationalUnit(resolvedUnits.find(u => u.id === unitId) || null);
      setAvailableOperationalUnits(resolvedUnits);
      setEffectiveCapabilities(resolvedCaps);
      setEntitlements(resolvedEntitlements);
    } catch (err) {
      if (request !== contextRequest.current) return;
      console.error('FAIL-CLOSED: Exception resolving user context:', err);
      setProfile(null);
      setMembership(null);
      setRole(null);
      setOrganizationId(null);
      setAvailableOrganizations([]);
      setActiveOrganization(null);
      setEffectiveCapabilities([]);
      setEntitlements([]);
      setPlatformCapabilities([]);
      setActiveOperationalUnit(null);
      setAvailableOperationalUnits([]);
      selectedContext.current = { userId: null, organizationId: null, unitId: null };
      // Selection is a navigation hint, not authority. Keep it for a retry by
      // the same identity, but continue to clear all actual access on failure.
      if (!sameIdentity && !readStoredContext(authUser.id).userId) storeContext(null);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    const requestCounter = contextRequest;
    async function initAuth() {
      let ownRequest = contextRequest.current;
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (ownRequest !== contextRequest.current) return;
        if (session?.user && mounted) {
          if (window.location.pathname === '/reset-password') setIsPasswordRecovery(true);
          setUser(session.user);
          ownRequest = contextRequest.current + 1;
          await resolveFullContext(session.user);
          if (mounted && ownRequest === contextRequest.current && selectedContext.current.userId === session.user.id) {
            validatedSession.current = { userId: session.user.id, accessToken: session.access_token };
          }
        }
      } catch (err) {
        console.error('Auth initialization error:', err);
      } finally {
        if (mounted && ownRequest === contextRequest.current) {
          setLoading(false);
        }
      }
    }

    initAuth();

    // Resolve outside the Auth callback: network requests need the session lock
    // released by Supabase before they can obtain their access token.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY' || (session?.user && window.location.pathname === '/reset-password')) {
        setIsPasswordRecovery(true);
      }
      setTimeout(async () => {
      if (!mounted) return;
      if (session?.user) {
        setUser(session.user);
        // Supabase can repeat SIGNED_IN when the same session regains focus.
        // Do not restart authorization or interrupt a tenant/unit selection.
        if (['SIGNED_IN', 'TOKEN_REFRESHED', 'INITIAL_SESSION'].includes(event) && pendingSelection.current?.userId === session.user.id) return;
        if (pendingSelection.current?.userId !== session.user.id) pendingSelection.current = null;
        if (['SIGNED_IN', 'INITIAL_SESSION'].includes(event)
          && selectedContext.current.userId === session.user.id
          && validatedSession.current?.userId === session.user.id
          && validatedSession.current.accessToken === session.access_token) {
          cleanUrlAuthParams();
          return;
        }
        const ownRequest = contextRequest.current + 1;
        await resolveFullContext(session.user);
        if (!mounted || ownRequest !== contextRequest.current) return;
        validatedSession.current = selectedContext.current.userId === session.user.id
          ? { userId: session.user.id, accessToken: session.access_token } : null;
        cleanUrlAuthParams();
      } else {
        pendingSelection.current = null;
        ++contextRequest.current;
        selectedContext.current = { userId: null, organizationId: null, unitId: null };
        validatedSession.current = null;
        storeContext(null);
        setUser(null);
        setProfile(null);
        setMembership(null);
        setRole(null);
        setOrganizationId(null);
        setAvailableOrganizations([]);
        setActiveOrganization(null);
        setActiveOperationalUnit(null);
        setEffectiveCapabilities([]);
        setEntitlements([]);
        setPlatformCapabilities([]);
        setAvailableOperationalUnits([]);
      }
      setLoading(false);
      }, 0);
    });

    return () => {
      mounted = false;
      ++requestCounter.current;
      subscription?.unsubscribe();
    };
  }, [resolveFullContext]);

  const switchOrganization = async (targetOrgId) => {
    if (!user) return;
    const selection = { userId: user.id };
    pendingSelection.current = selection;
    setLoading(true);
    try {
      await resolveFullContext(user, targetOrgId);
    } finally {
      if (pendingSelection.current === selection) { pendingSelection.current = null; setLoading(false); }
    }
  };

  const switchOperationalUnit = async (targetUnitId) => {
    if (!user || !organizationId) return;
    const selection = { userId: user.id };
    pendingSelection.current = selection;
    setLoading(true);
    try {
      await resolveFullContext(user, organizationId, targetUnitId);
    } finally {
      if (pendingSelection.current === selection) { pendingSelection.current = null; setLoading(false); }
    }
  };

  const can = (capabilityCode, unitId = activeOperationalUnit?.id || null) => {
    if (!organizationId || unitId !== (activeOperationalUnit?.id || null)) return false;
    if (!effectiveCapabilities || effectiveCapabilities.length === 0) return false;
    return effectiveCapabilities.includes(capabilityCode);
  };

  const isModuleEnabled = (moduleKey) => {
    return moduleEnabled(organizationId, entitlements, moduleKey);
  };

  const loginWithPassword = async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  };

  const loginWithGoogle = async () => {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) throw error;
    return data;
  };

  const loginWithGithub = async () => {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'github',
      options: { redirectTo: window.location.origin },
    });
    if (error) throw error;
    return data;
  };

  const loginWithProvider = async (provider) => {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: window.location.origin },
    });
    if (error) throw error;
    return data;
  };

  const requestPasswordReset = async (email) => {
    const { data, error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) throw error;
    return data;
  };

  const updatePassword = async (newPassword) => {
    const { data, error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
    window.history.replaceState(null, '', '/');
    setIsPasswordRecovery(false);
    return data;
  };

  const updateDisplayName = async (name) => {
    const displayName = name.trim();
    if (!displayName || displayName.length > 120) throw new Error('Indica un nombre de hasta 120 caracteres.');
    const { data, error } = await supabase.auth.updateUser({ data: { display_name: displayName } });
    if (error) throw new Error('No se pudo actualizar el nombre visible.');
    if (data.user) setUser(data.user);
  };

  const logout = async () => {
    pendingSelection.current = null;
    ++contextRequest.current;
    setLoading(true);
    try {
      await supabase.auth.signOut();
    } finally {
      ++contextRequest.current;
      selectedContext.current = { userId: null, organizationId: null, unitId: null };
      validatedSession.current = null;
      storeContext(null);
      setUser(null);
      setProfile(null);
      setMembership(null);
      setRole(null);
      setOrganizationId(null);
      setAvailableOrganizations([]);
      setActiveOrganization(null);
      setActiveOperationalUnit(null);
      setEffectiveCapabilities([]);
      setEntitlements([]);
      setPlatformCapabilities([]);
      setAvailableOperationalUnits([]);
      setLoading(false);
    }
  };

  const value = {
    user,
    profile,
    membership,
    role,
    organizationId,
    availableOrganizations,
    activeOrganization,
    activeOperationalUnit,
    availableOperationalUnits,
    effectiveCapabilities,
    loading,
    isPasswordRecovery,
    switchOrganization,
    switchOperationalUnit,
    can,
    isModuleEnabled,
    platformCan: code => platformCapabilities.includes(code),
    navigationScope,
    setNavigationScope,
    refreshAccess: () => resolveFullContext(user, organizationId, activeOperationalUnit?.id || null),
    loginWithProvider,
    loginWithGoogle,
    loginWithGithub,
    loginWithPassword,
    requestPasswordReset,
    updatePassword,
    updateDisplayName,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
