BEGIN;
CREATE OR REPLACE FUNCTION public.core_admin_snapshot(requested_organization_id uuid DEFAULT NULL, platform boolean DEFAULT false)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 IF platform THEN
  IF NOT public.core_platform_can('platform.tenants.provision') THEN RAISE EXCEPTION 'Platform denied' USING ERRCODE='42501'; END IF;
 ELSE
  IF requested_organization_id IS NULL OR NOT (
   public.can_execute_capability_for_org(requested_organization_id,'membership.roles.assign') OR
   public.can_execute_capability_for_org(requested_organization_id,'membership.users.invite') OR
   public.can_execute_capability_for_org(requested_organization_id,'membership.users.remove') OR
   public.can_execute_capability_for_org(requested_organization_id,'org.config.write')) THEN
   RAISE EXCEPTION 'Tenant administration denied' USING ERRCODE='42501'; END IF;
 END IF;
 SELECT jsonb_build_object(
  'organizations',coalesce((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.name) FROM public.eco_organizations o WHERE platform OR o.id=requested_organization_id),'[]'),
  'members',coalesce((SELECT jsonb_agg(to_jsonb(m)||jsonb_build_object('display_name',p.display_name,'role_code',r.code,'email',CASE WHEN platform OR public.can_execute_capability_for_org(requested_organization_id,'membership.roles.assign') OR public.can_execute_capability_for_org(requested_organization_id,'membership.users.invite') OR public.can_execute_capability_for_org(requested_organization_id,'membership.users.remove') THEN (SELECT u.email FROM auth.users u WHERE u.id=p.auth_user_id) ELSE NULL END)) FROM public.eco_organization_members m JOIN public.eco_user_profiles p ON p.id=m.user_id LEFT JOIN public.eco_role_templates r ON r.id=m.role_template_id WHERE m.organization_id=requested_organization_id),'[]'),
  'roles',coalesce((SELECT jsonb_agg(to_jsonb(r)) FROM public.eco_role_templates r WHERE r.tier='ORGANIZATION' AND r.is_active),'[]'),
  'capabilities',coalesce((SELECT jsonb_agg(to_jsonb(c)) FROM public.eco_capabilities c WHERE c.scope IN('ORGANIZATION','OPERATIONAL_UNIT') AND c.is_active),'[]'),
  'role_grants',coalesce((SELECT jsonb_agg(to_jsonb(rc)) FROM public.eco_role_template_capabilities rc JOIN public.eco_role_templates r ON r.id=rc.role_template_id WHERE r.tier='ORGANIZATION'),'[]'),
  'overrides',coalesce((SELECT jsonb_agg(to_jsonb(v)) FROM public.eco_member_capability_overrides v WHERE v.organization_id=requested_organization_id),'[]'),
  'scopes',coalesce((SELECT jsonb_agg(to_jsonb(s)) FROM public.eco_membership_operational_unit_scopes s WHERE s.organization_id=requested_organization_id),'[]'),
  'units',coalesce((SELECT jsonb_agg(to_jsonb(u)) FROM public.eco_operational_units u WHERE u.organization_id=requested_organization_id),'[]'),
  'entitlements',coalesce((SELECT jsonb_agg(to_jsonb(e)) FROM public.eco_organization_module_entitlements e WHERE e.organization_id=requested_organization_id),'[]'),
  'audit',coalesce((SELECT jsonb_agg(to_jsonb(a)||jsonb_build_object('actor_name',(SELECT p.display_name FROM public.eco_user_profiles p WHERE p.auth_user_id=a.actor),'target_name',(SELECT p.display_name FROM public.eco_organization_members m JOIN public.eco_user_profiles p ON p.id=m.user_id WHERE m.id=a.target_membership_id AND m.organization_id=requested_organization_id))) FROM (SELECT * FROM public.eco_access_audit WHERE organization_id=requested_organization_id ORDER BY created_at DESC LIMIT 100) a),'[]')
 ) INTO result;
 RETURN result;
END; $$;

CREATE OR REPLACE FUNCTION public.core_admin_read_snapshot(requested_organization_id uuid, section text)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE needed text; result jsonb;
BEGIN
 needed:=CASE section WHEN 'users' THEN 'org.users.view' WHEN 'roles' THEN 'org.roles.view' WHEN 'audit' THEN 'org.audit.view' ELSE NULL END;
 IF auth.uid() IS NULL OR needed IS NULL OR requested_organization_id IS NULL
    OR NOT public.can_execute_capability_for_org(requested_organization_id,needed) THEN
  RAISE EXCEPTION 'Tenant read denied' USING ERRCODE='42501';
 END IF;
 IF section='users' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',m.id,'display_name',p.display_name,'email',(SELECT u.email FROM auth.users u WHERE u.id=p.auth_user_id),
   'role_code',r.code,'role_name',r.name,'is_active',m.is_active,'is_organization_wide',m.is_organization_wide,
   'units',coalesce((SELECT jsonb_agg(u.name ORDER BY u.name) FROM public.eco_membership_operational_unit_scopes s
     JOIN public.eco_operational_units u ON u.id=s.operational_unit_id AND u.organization_id=m.organization_id
     WHERE s.membership_id=m.id),'[]'::jsonb)) ORDER BY p.display_name NULLS LAST),'[]'::jsonb)
  INTO result FROM public.eco_organization_members m JOIN public.eco_user_profiles p ON p.id=m.user_id
   LEFT JOIN public.eco_role_templates r ON r.id=m.role_template_id AND r.tier='ORGANIZATION'
   WHERE m.organization_id=requested_organization_id;
 ELSIF section='roles' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_object('code',r.code,'name',r.name,'description',r.description,
   'capabilities',coalesce((SELECT jsonb_agg(jsonb_build_object('code',c.code,'description',c.description) ORDER BY c.code)
    FROM public.eco_role_template_capabilities rc JOIN public.eco_capabilities c ON c.id=rc.capability_id
    WHERE rc.role_template_id=r.id AND c.scope IN ('ORGANIZATION','OPERATIONAL_UNIT') AND c.is_active),'[]'::jsonb)) ORDER BY r.name),'[]'::jsonb)
  INTO result FROM public.eco_role_templates r WHERE r.tier='ORGANIZATION' AND r.is_active;
 ELSE
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'action',a.action,'created_at',a.created_at,
   'actor_name',(SELECT p.display_name FROM public.eco_user_profiles p WHERE p.auth_user_id=a.actor),
   'target_name',(SELECT p.display_name FROM public.eco_organization_members m JOIN public.eco_user_profiles p ON p.id=m.user_id
     WHERE m.id=a.target_membership_id AND m.organization_id=requested_organization_id)) ORDER BY a.created_at DESC),'[]'::jsonb)
  INTO result FROM (SELECT id,action,created_at,actor,target_membership_id FROM public.eco_access_audit
   WHERE organization_id=requested_organization_id ORDER BY created_at DESC LIMIT 100) a;
 END IF;
 RETURN result;
END; $$;

CREATE OR REPLACE FUNCTION public.core_prepare_invitation(requested_organization_id uuid, email text, role_code text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE ticket uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT (public.core_platform_can('platform.tenants.provision') OR
 (public.can_execute_capability_for_org(requested_organization_id,'membership.users.invite') AND public.can_execute_capability_for_org(requested_organization_id,'membership.roles.assign')))
 THEN RAISE EXCEPTION 'Provisioning denied' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.eco_organizations WHERE id=requested_organization_id AND is_active)
 OR NOT EXISTS(SELECT 1 FROM public.eco_role_templates r WHERE r.code=role_code AND r.tier='ORGANIZATION' AND r.is_active)
 OR email IS NULL OR length(email)>254 OR email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN RAISE EXCEPTION 'Invalid invitation'; END IF;
 -- Do not let platform administration create its own tenant data authority.
 IF lower(email)=lower(coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'email','')) THEN RAISE EXCEPTION 'Self provisioning denied' USING ERRCODE='42501'; END IF;
 IF EXISTS (SELECT 1 FROM public.eco_organization_members m JOIN public.eco_user_profiles p ON p.id=m.user_id JOIN auth.users u ON u.id=p.auth_user_id WHERE m.organization_id=requested_organization_id AND lower(btrim(u.email))=lower(btrim($2))) THEN
  RAISE EXCEPTION 'EXISTING_MEMBER' USING ERRCODE='P0001'; END IF;
 IF (SELECT count(*) FROM public.eco_tenant_invitations WHERE actor=auth.uid() AND created_at>now()-interval '1 hour')>=20 THEN RAISE EXCEPTION 'Invitation rate limit'; END IF;
 INSERT INTO public.eco_tenant_invitations(organization_id,actor,email,role_code) VALUES(requested_organization_id,auth.uid(),lower(btrim(email)),role_code) RETURNING id INTO ticket;
 INSERT INTO public.eco_access_audit(actor,action,organization_id,change) VALUES(auth.uid(),'user.invitation.requested',requested_organization_id,jsonb_build_object('invitation_id',ticket,'role',role_code));
 RETURN ticket;
END; $$;

CREATE OR REPLACE FUNCTION public.core_auth_identity_by_email(lookup_email text)
 RETURNS TABLE(auth_user_id uuid, email text, email_confirmed boolean)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 RETURN QUERY SELECT u.id,u.email::text,(u.email_confirmed_at IS NOT NULL)
 FROM auth.users u WHERE lower(btrim(u.email))=lower(btrim(lookup_email)) LIMIT 2;
END; $$;
REVOKE ALL ON FUNCTION public.core_auth_identity_by_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.core_auth_identity_by_email(text) TO service_role;
COMMIT;
