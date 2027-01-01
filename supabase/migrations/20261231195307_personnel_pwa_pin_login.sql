-- PIN-only personal PWA. No public table grants; no change to existing punch/HR RPCs.
-- Scope is deliberately empty until an administrator explicitly configures one tenant/unit.
CREATE TABLE personnel_private.pwa_scope (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 organization_id uuid NOT NULL,
 operational_unit_id uuid NOT NULL,
 FOREIGN KEY (operational_unit_id,organization_id) REFERENCES public.eco_operational_units(id,organization_id)
);
CREATE TABLE personnel_private.pwa_bindings (
 device_id uuid PRIMARY KEY REFERENCES public.personnel_punch_devices(id),
 employee_id uuid NOT NULL REFERENCES public.personnel_employees(id),
 credential_revision uuid NOT NULL,
 UNIQUE(employee_id,credential_revision)
);
CREATE TABLE personnel_private.pwa_login_attempts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 employee_id uuid REFERENCES public.personnel_employees(id),
 credential_revision uuid,
 prior_device_id uuid REFERENCES public.personnel_punch_devices(id),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '30 seconds'
);
CREATE INDEX pwa_login_attempts_expires ON personnel_private.pwa_login_attempts(expires_at);
CREATE TABLE personnel_private.pwa_access (
 employee_id uuid PRIMARY KEY REFERENCES public.personnel_employees(id),
 modules text[] NOT NULL DEFAULT '{}' CHECK(modules <@ ARRAY['compras','finanzas','personal']::text[]),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE personnel_private.pwa_scope ENABLE ROW LEVEL SECURITY;
ALTER TABLE personnel_private.pwa_bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE personnel_private.pwa_login_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE personnel_private.pwa_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON personnel_private.pwa_scope,personnel_private.pwa_bindings,personnel_private.pwa_login_attempts,personnel_private.pwa_access FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.personnel_pwa_admin(p_org uuid,p_unit uuid,p_action text,p_body jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $$
DECLARE eid uuid; grants text[];
BEGIN
 IF auth.uid() IS NULL OR public.core_can_read_unit(p_org,p_unit) IS NOT TRUE
  OR public.can_execute_capability_for_org(p_org,'personnel.employees.manage') IS NOT TRUE
  OR NOT EXISTS(SELECT 1 FROM personnel_private.pwa_scope WHERE organization_id=p_org AND operational_unit_id=p_unit)
  OR NOT EXISTS(SELECT 1 FROM public.eco_organization_module_entitlements WHERE organization_id=p_org AND module_key='personal' AND is_enabled)
 THEN RAISE EXCEPTION 'ACCESS_DENIED' USING ERRCODE='42501'; END IF;
 eid:=(p_body->>'employeeId')::uuid;
 IF NOT EXISTS(SELECT 1 FROM public.personnel_employees e JOIN public.personnel_unit_assignments a ON a.employee_id=e.id AND a.organization_id=e.organization_id WHERE e.id=eid AND e.organization_id=p_org AND a.operational_unit_id=p_unit)
 THEN RAISE EXCEPTION 'ACCESS_DENIED' USING ERRCODE='42501'; END IF;
 IF p_action='access.get' THEN
  SELECT modules INTO grants FROM personnel_private.pwa_access WHERE employee_id=eid;
  RETURN jsonb_build_object('modules',coalesce(grants,'{}'));
 ELSIF p_action='access.save' THEN
  IF jsonb_typeof(p_body->'modules') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'INVALID_INPUT'; END IF;
  SELECT coalesce(array_agg(DISTINCT value ORDER BY value),'{}') INTO grants FROM jsonb_array_elements_text(p_body->'modules');
  IF NOT (grants <@ ARRAY['compras','finanzas','personal']::text[]) THEN RAISE EXCEPTION 'INVALID_INPUT'; END IF;
  INSERT INTO personnel_private.pwa_access(employee_id,modules) VALUES(eid,grants)
  ON CONFLICT(employee_id) DO UPDATE SET modules=excluded.modules,updated_at=now();
  INSERT INTO personnel_private.audit(organization_id,event,actor) VALUES(p_org,'PWA_ACCESS_SAVED',auth.uid());
  RETURN jsonb_build_object('modules',grants);
 END IF;
 RAISE EXCEPTION 'INVALID_INPUT';
END $$;
REVOKE ALL ON FUNCTION public.personnel_pwa_admin(uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.personnel_pwa_admin(uuid,uuid,text,jsonb) TO authenticated;

CREATE FUNCTION public.personnel_pwa_command(p_action text,p_token_hash text,p_ip_key text,p_body jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $$
DECLARE
 scope personnel_private.pwa_scope; d public.personnel_punch_devices; b personnel_private.pwa_bindings;
 c personnel_private.pin_credentials; emp public.personnel_employees; a personnel_private.pwa_login_attempts;
 z text; day date; result jsonb; n integer; ok boolean; event public.personnel_attendance_punches; expected timestamptz;
BEGIN
 SELECT * INTO scope FROM personnel_private.pwa_scope WHERE singleton;
 z:=personnel_private.unit_zone(scope.organization_id,scope.operational_unit_id);
 IF scope.organization_id IS NULL OR z IS NULL OR NOT EXISTS(SELECT 1 FROM public.eco_organization_module_entitlements WHERE organization_id=scope.organization_id AND module_key='personal' AND is_enabled)
 THEN RETURN jsonb_build_object('error','PWA_NOT_CONFIGURED'); END IF;
 day:=(now() AT TIME ZONE z)::date;
 IF p_action='context' THEN RETURN jsonb_build_object('org',scope.organization_id); END IF;
 d:=personnel_private.device(p_token_hash);
 IF d.organization_id=scope.organization_id AND d.operational_unit_id=scope.operational_unit_id THEN
  SELECT x.* INTO b FROM personnel_private.pwa_bindings x JOIN personnel_private.pin_credentials pc ON pc.employee_id=x.employee_id AND pc.revision=x.credential_revision WHERE x.device_id=d.id;
 END IF;
 IF p_action='login.prepare' THEN
  ok:=personnel_private.budget('pwa:login:ip:'||p_ip_key,5);
  IF b.device_id IS NOT NULL THEN
   ok:=personnel_private.budget('pwa:login:device:'||b.device_id,5) AND ok;
  ELSE
   -- A newly issued PIN can enroll precisely one mobile within 24 hours.
   -- Global enrollment budget prevents distributed guessing of 4-digit PINs.
   ok:=personnel_private.budget('pwa:enroll:minute:'||scope.organization_id,10) AND ok;
   IF ok THEN
    INSERT INTO personnel_private.rate_windows(key,started_at,count) VALUES('pwa:enroll:day:'||scope.organization_id,now(),1)
    ON CONFLICT(key) DO UPDATE SET started_at=CASE WHEN rate_windows.started_at<now()-interval '24 hours' THEN now() ELSE rate_windows.started_at END,
      count=CASE WHEN rate_windows.started_at<now()-interval '24 hours' THEN 1 ELSE rate_windows.count+1 END RETURNING count INTO n;
    ok:=n<=40;
   END IF;
  END IF;
  IF NOT ok THEN RETURN jsonb_build_object('error','PIN_REJECTED'); END IF;
  DELETE FROM personnel_private.pwa_login_attempts WHERE expires_at<now()-interval '5 minutes';
  SELECT pc.* INTO c FROM personnel_private.pin_credentials pc JOIN public.personnel_employees e ON e.id=pc.employee_id AND e.organization_id=pc.organization_id
   WHERE pc.organization_id=scope.organization_id AND pc.lookup_hash=p_body->>'lookup' AND e.employment_status='ACTIVE'
   AND EXISTS(SELECT 1 FROM public.personnel_unit_assignments ua WHERE ua.employee_id=e.id AND ua.organization_id=e.organization_id AND ua.operational_unit_id=scope.operational_unit_id AND ua.valid_from<=day AND (ua.valid_to IS NULL OR ua.valid_to>day))
   AND ((b.device_id IS NOT NULL AND b.employee_id=pc.employee_id AND b.credential_revision=pc.revision)
    OR (b.device_id IS NULL AND pc.updated_at>now()-interval '24 hours' AND NOT EXISTS(SELECT 1 FROM personnel_private.pwa_bindings x WHERE x.employee_id=pc.employee_id AND x.credential_revision=pc.revision)));
  INSERT INTO personnel_private.pwa_login_attempts(employee_id,credential_revision,prior_device_id) VALUES(c.employee_id,c.revision,b.device_id) RETURNING * INTO a;
  INSERT INTO personnel_private.audit(organization_id,device_id,event) VALUES(scope.organization_id,b.device_id,'PWA_PIN_ATTEMPT');
  RETURN jsonb_build_object('attemptId',a.id,'hash',c.password_hash);
 ELSIF p_action='login.finish' THEN
  DELETE FROM personnel_private.pwa_login_attempts WHERE id=(p_body->>'attemptId')::uuid RETURNING * INTO a;
  IF a.id IS NULL OR a.expires_at<=now() OR coalesce((p_body->>'verified')::boolean,false) IS NOT TRUE OR a.employee_id IS NULL
    OR a.prior_device_id IS DISTINCT FROM b.device_id THEN RETURN jsonb_build_object('error','PIN_REJECTED'); END IF;
  -- PIN reset and enroll serialize on the employee row.
  SELECT * INTO emp FROM public.personnel_employees WHERE id=a.employee_id AND organization_id=scope.organization_id AND employment_status='ACTIVE' FOR UPDATE;
  SELECT * INTO c FROM personnel_private.pin_credentials WHERE employee_id=a.employee_id AND organization_id=scope.organization_id AND revision=a.credential_revision;
  IF emp.id IS NULL OR c.employee_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.personnel_unit_assignments ua WHERE ua.employee_id=emp.id AND ua.organization_id=scope.organization_id AND ua.operational_unit_id=scope.operational_unit_id AND ua.valid_from<=day AND (ua.valid_to IS NULL OR ua.valid_to>day))
   THEN RETURN jsonb_build_object('error','PIN_REJECTED'); END IF;
  IF b.device_id IS NOT NULL THEN
   IF b.employee_id<>emp.id OR b.credential_revision<>c.revision OR personnel_private.device(p_token_hash) IS NULL THEN RETURN jsonb_build_object('error','PIN_REJECTED'); END IF;
  ELSE
   IF c.updated_at<=now()-interval '24 hours' OR EXISTS(SELECT 1 FROM personnel_private.pwa_bindings WHERE employee_id=emp.id AND credential_revision=c.revision) OR coalesce(p_body->>'newDeviceHash','') !~ '^[a-f0-9]{64}$'
   THEN RETURN jsonb_build_object('error','PIN_REJECTED'); END IF;
   INSERT INTO public.personnel_punch_devices(organization_id,operational_unit_id,label) VALUES(scope.organization_id,scope.operational_unit_id,'PWA personal · '||left(emp.first_name,60)) RETURNING * INTO d;
   INSERT INTO personnel_private.device_credentials(device_id,token_hash) VALUES(d.id,p_body->>'newDeviceHash');
   INSERT INTO personnel_private.pwa_bindings(device_id,employee_id,credential_revision) VALUES(d.id,emp.id,c.revision);
   INSERT INTO personnel_private.audit(organization_id,device_id,event) VALUES(scope.organization_id,d.id,'PWA_ENROLLED');
  END IF;
  RETURN jsonb_build_object('firstName',coalesce(nullif(emp.preferred_name,''),emp.first_name),'timeZone',z,'modules',coalesce((SELECT modules FROM personnel_private.pwa_access WHERE employee_id=emp.id),'{}'::text[]),'newDevice',b.device_id IS NULL);
 END IF;
 IF b.device_id IS NULL THEN RETURN jsonb_build_object('error','PIN_REJECTED'); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.personnel_employees e JOIN public.personnel_unit_assignments ua ON ua.employee_id=e.id AND ua.organization_id=e.organization_id WHERE e.id=b.employee_id AND e.organization_id=scope.organization_id AND e.employment_status='ACTIVE' AND ua.operational_unit_id=scope.operational_unit_id AND ua.valid_from<=day AND (ua.valid_to IS NULL OR ua.valid_to>day))
 THEN RETURN jsonb_build_object('error','PIN_REJECTED'); END IF;
 IF p_action='punch.prepare' THEN
  IF NOT EXISTS(SELECT 1 FROM personnel_private.pin_credentials WHERE employee_id=b.employee_id AND revision=b.credential_revision AND lookup_hash=p_body->>'lookup') THEN
   PERFORM personnel_private.budget('pwa:punch:invalid:'||b.device_id,5);
   RETURN jsonb_build_object('error','PIN_REJECTED');
  END IF;
  RETURN public.personnel_device_command('prepare',p_token_hash,p_ip_key,p_body);
 ELSIF p_action='punch.execute' THEN
  IF NOT EXISTS(SELECT 1 FROM personnel_private.attempts WHERE id=(p_body->>'attemptId')::uuid AND device_id=b.device_id AND employee_id=b.employee_id AND credential_revision=b.credential_revision)
  THEN RETURN jsonb_build_object('error','PIN_REJECTED'); END IF;
  result:=public.personnel_device_command('execute',p_token_hash,p_ip_key,p_body);
  IF result ? 'error' THEN RETURN result; END IF;
  SELECT * INTO event FROM public.personnel_attendance_punches WHERE id=(result->>'id')::uuid AND employee_id=b.employee_id AND device_id=b.device_id;
  SELECT CASE WHEN event.kind='IN' THEN expected_start_at ELSE expected_end_at END INTO expected FROM public.personnel_schedules WHERE id=event.schedule_id;
  RETURN result||jsonb_build_object('timeZone',event.timezone,'expectedAt',expected,'varianceMinutes',CASE WHEN expected IS NOT NULL THEN round(extract(epoch FROM event.occurred_at-expected)/60)::integer ELSE NULL END);
 END IF;
 RETURN jsonb_build_object('error','INVALID_INPUT');
END $$;
REVOKE ALL ON FUNCTION public.personnel_pwa_command(text,text,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.personnel_pwa_command(text,text,text,jsonb) TO service_role;
