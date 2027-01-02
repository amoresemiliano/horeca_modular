-- PIN-authenticated module sessions; plaintext secrets are never stored.
CREATE TABLE personnel_private.pwa_module_sessions (
 token_hash text PRIMARY KEY CHECK(token_hash ~ '^[a-f0-9]{64}$'),
 parent_hash text REFERENCES personnel_private.pwa_module_sessions(token_hash) ON DELETE CASCADE,
 module_key text CHECK(module_key IN ('compras','finanzas','personal')),
 device_id uuid NOT NULL REFERENCES public.personnel_punch_devices(id) ON DELETE CASCADE,
 employee_id uuid NOT NULL REFERENCES public.personnel_employees(id) ON DELETE CASCADE,
 credential_revision uuid NOT NULL,
 organization_id uuid NOT NULL,
 operational_unit_id uuid NOT NULL,
 expires_at timestamptz NOT NULL,
 CHECK((parent_hash IS NULL)=(module_key IS NULL)),
 CHECK(parent_hash IS DISTINCT FROM token_hash)
);
CREATE UNIQUE INDEX pwa_module_root_device ON personnel_private.pwa_module_sessions(device_id) WHERE parent_hash IS NULL;
CREATE UNIQUE INDEX pwa_module_child_audience ON personnel_private.pwa_module_sessions(parent_hash,module_key) WHERE parent_hash IS NOT NULL;
CREATE INDEX pwa_module_sessions_expiry ON personnel_private.pwa_module_sessions(expires_at);
ALTER TABLE personnel_private.pwa_module_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON personnel_private.pwa_module_sessions FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.personnel_module_session(p_action text,p_token_hash text,p_device_hash text,p_ip_key text,p_body jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $$
DECLARE
 scope personnel_private.pwa_scope; d public.personnel_punch_devices; b personnel_private.pwa_bindings;
 root personnel_private.pwa_module_sessions; child personnel_private.pwa_module_sessions;
 result jsonb; z text; day date; audience text:=p_body->>'module';
BEGIN
 IF coalesce(p_token_hash,'') !~ '^[a-f0-9]{64}$' THEN RETURN jsonb_build_object('error','DENIED'); END IF;
 IF p_action='login' THEN
  result:=public.personnel_pwa_command('login.finish',p_device_hash,p_ip_key,p_body);
  IF result ? 'error' THEN RETURN result; END IF;
  d:=personnel_private.device(CASE WHEN result->>'newDevice'='true' THEN p_body->>'newDeviceHash' ELSE p_device_hash END);
  SELECT * INTO b FROM personnel_private.pwa_bindings WHERE device_id=d.id;
  IF b.device_id IS NULL THEN RAISE EXCEPTION 'DENIED'; END IF;
  DELETE FROM personnel_private.pwa_module_sessions WHERE parent_hash IS NULL AND device_id=d.id;
  INSERT INTO personnel_private.pwa_module_sessions(token_hash,device_id,employee_id,credential_revision,organization_id,operational_unit_id,expires_at)
   VALUES(p_token_hash,d.id,b.employee_id,b.credential_revision,d.organization_id,d.operational_unit_id,now()+interval '15 minutes');
  RETURN result||jsonb_build_object('moduleSession',true);
 END IF;
 IF p_action IN ('open','logout') THEN
  d:=personnel_private.device(p_device_hash);
  SELECT * INTO root FROM personnel_private.pwa_module_sessions WHERE token_hash=p_token_hash AND parent_hash IS NULL AND device_id=d.id FOR UPDATE;
  IF root.token_hash IS NULL THEN RETURN jsonb_build_object('error','DENIED'); END IF;
  IF p_action='logout' THEN
   DELETE FROM personnel_private.pwa_module_sessions WHERE token_hash=root.token_hash;
   RETURN jsonb_build_object('ok',true);
  END IF;
 ELSIF p_action='verify' THEN
  SELECT * INTO child FROM personnel_private.pwa_module_sessions WHERE token_hash=p_token_hash AND module_key=audience AND parent_hash IS NOT NULL AND expires_at>now();
  IF child.token_hash IS NULL THEN RETURN jsonb_build_object('error','DENIED'); END IF;
  SELECT * INTO root FROM personnel_private.pwa_module_sessions WHERE token_hash=child.parent_hash AND parent_hash IS NULL FOR SHARE;
  IF root.token_hash IS NULL OR NOT EXISTS(SELECT 1 FROM personnel_private.pwa_module_sessions WHERE token_hash=p_token_hash AND parent_hash=root.token_hash AND module_key=audience AND expires_at>now())
   OR root.device_id<>child.device_id OR root.employee_id<>child.employee_id OR root.credential_revision<>child.credential_revision OR root.organization_id<>child.organization_id OR root.operational_unit_id<>child.operational_unit_id
  THEN RETURN jsonb_build_object('error','DENIED'); END IF;
 ELSE RETURN jsonb_build_object('error','DENIED'); END IF;
 IF root.expires_at<=now() THEN RETURN jsonb_build_object('error','DENIED'); END IF;
 SELECT * INTO scope FROM personnel_private.pwa_scope WHERE singleton;
 z:=personnel_private.unit_zone(scope.organization_id,scope.operational_unit_id);
 IF z IS NULL OR root.organization_id IS DISTINCT FROM scope.organization_id OR root.operational_unit_id IS DISTINCT FROM scope.operational_unit_id
 OR NOT EXISTS(SELECT 1 FROM public.eco_organization_module_entitlements WHERE organization_id=root.organization_id AND module_key='personal' AND is_enabled)
 THEN RETURN jsonb_build_object('error','DENIED'); END IF;
 day:=(now() AT TIME ZONE z)::date;
 IF audience IS NULL OR audience NOT IN ('compras','finanzas','personal')
 OR NOT EXISTS(SELECT 1 FROM personnel_private.pwa_bindings x JOIN personnel_private.pin_credentials pc ON pc.employee_id=x.employee_id AND pc.revision=x.credential_revision
 JOIN personnel_private.device_credentials dc ON dc.device_id=x.device_id
 JOIN public.personnel_employees e ON e.id=x.employee_id AND e.organization_id=pc.organization_id
 JOIN public.personnel_unit_assignments ua ON ua.employee_id=e.id AND ua.organization_id=e.organization_id
 JOIN personnel_private.pwa_access pa ON pa.employee_id=e.id
 WHERE x.device_id=root.device_id AND x.employee_id=root.employee_id AND x.credential_revision=root.credential_revision
 AND e.organization_id=root.organization_id AND e.employment_status='ACTIVE' AND ua.operational_unit_id=root.operational_unit_id
 AND ua.valid_from<=day AND (ua.valid_to IS NULL OR ua.valid_to>day) AND audience=ANY(pa.modules)
 AND (personnel_private.device(dc.token_hash)).id=root.device_id)
 THEN RETURN jsonb_build_object('error','DENIED'); END IF;
 IF p_action='open' THEN
  IF coalesce(p_body->>'grantHash','') !~ '^[a-f0-9]{64}$' THEN RETURN jsonb_build_object('error','DENIED'); END IF;
  DELETE FROM personnel_private.pwa_module_sessions WHERE parent_hash=root.token_hash AND module_key=audience;
  INSERT INTO personnel_private.pwa_module_sessions(token_hash,parent_hash,module_key,device_id,employee_id,credential_revision,organization_id,operational_unit_id,expires_at)
   VALUES(p_body->>'grantHash',root.token_hash,audience,root.device_id,root.employee_id,root.credential_revision,root.organization_id,root.operational_unit_id,root.expires_at);
  RETURN jsonb_build_object('ok',true,'expiresAt',root.expires_at);
 END IF;
 RETURN jsonb_build_object('ok',true,'employeeId',root.employee_id,'organizationId',root.organization_id,'unitId',root.operational_unit_id,'module',audience,'expiresAt',root.expires_at);
END $$;
REVOKE ALL ON FUNCTION public.personnel_module_session(text,text,text,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.personnel_module_session(text,text,text,text,jsonb) TO service_role;
