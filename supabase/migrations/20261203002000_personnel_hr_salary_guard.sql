-- Forward-only adaptation of the existing DEV HR contract. Fail closed if its
-- reviewed production-derived definition does not match the expected anchors.
BEGIN;
DO $migration$
DECLARE definition text;
 auth_anchor text := $a$ IF p_unit IS NULL OR NOT public.personnel_admin_allowed(p_org,p_unit) THEN RAISE EXCEPTION 'ACCESS_DENIED'; END IF;$a$;
 payroll_anchor text := $a$'payroll',(SELECT coalesce(jsonb_agg(to_jsonb(x)-'storage_path' ORDER BY period DESC),'[]') FROM personnel_private.hr_payroll x WHERE organization_id=p_org AND operational_unit_id=p_unit),$a$;
 history_anchor text := $a$'history',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY created_at),'[]') FROM personnel_private.hr_history x WHERE organization_id=p_org AND operational_unit_id=p_unit));$a$;
BEGIN
 SELECT pg_get_functiondef('public.personnel_hr_admin(uuid,uuid,text,jsonb)'::regprocedure) INTO definition;
 IF position(auth_anchor IN definition)=0 OR position(payroll_anchor IN definition)=0 OR position(history_anchor IN definition)=0 OR position('sensitivedata.salaries.read' IN definition)>0 THEN
  RAISE EXCEPTION 'PERSONNEL_HR_CONTRACT_MISMATCH';
 END IF;
 definition:=replace(definition,auth_anchor,auth_anchor || $a$
 IF p_action LIKE 'payroll.%' AND NOT public.can_execute_capability_for_org(p_org,'sensitivedata.salaries.read') THEN RAISE EXCEPTION 'ACCESS_DENIED' USING ERRCODE='42501'; END IF;$a$);
 definition:=replace(definition,payroll_anchor,$a$'payroll',CASE WHEN public.can_execute_capability_for_org(p_org,'sensitivedata.salaries.read') THEN (SELECT coalesce(jsonb_agg(to_jsonb(x)-'storage_path' ORDER BY period DESC),'[]') FROM personnel_private.hr_payroll x WHERE organization_id=p_org AND operational_unit_id=p_unit) ELSE '[]'::jsonb END,$a$);
 definition:=replace(definition,history_anchor,$a$'history',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY created_at),'[]') FROM personnel_private.hr_history x WHERE organization_id=p_org AND operational_unit_id=p_unit AND (x.event NOT LIKE 'payroll.%' OR public.can_execute_capability_for_org(p_org,'sensitivedata.salaries.read'))));$a$);
 EXECUTE definition;
END $migration$;
CREATE FUNCTION public.personnel_hr_available() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
REVOKE ALL ON FUNCTION public.personnel_hr_available() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.personnel_hr_available() TO authenticated,service_role;
COMMIT;
