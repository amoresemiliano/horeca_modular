BEGIN;
CREATE OR REPLACE FUNCTION public.core_write_tenant_metadata(action text, org uuid, payload jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE old_row public.eco_organizations%ROWTYPE; next_row public.eco_organizations%ROWTYPE;
 previous jsonb; result jsonb; key text; value jsonb;
BEGIN
 IF auth.uid() IS NULL OR action NOT IN('tenant.create','tenant.update') OR jsonb_typeof(payload) IS DISTINCT FROM 'object'
 OR NOT (public.core_platform_can('platform.tenants.provision') OR (action='tenant.update' AND public.can_execute_capability_for_org(org,'org.config.write'))) THEN
  RAISE EXCEPTION 'Tenant metadata denied' USING ERRCODE='42501'; END IF;
 FOR key,value IN SELECT * FROM jsonb_each(payload) LOOP
  IF key NOT IN('code','name','trade_name','legal_name','tax_id','tax_id_type','business_address','country_code','currency','timezone','contact_email','contact_phone')
   OR jsonb_typeof(value) NOT IN('string','null') THEN RAISE EXCEPTION 'Unknown or invalid tenant field: %',key; END IF;
  IF length(value#>>'{}')>(CASE WHEN key='business_address' THEN 1000 ELSE 200 END) THEN RAISE EXCEPTION 'Tenant field too long: %',key; END IF;
 END LOOP;
 IF action='tenant.update' THEN
  SELECT * INTO old_row FROM public.eco_organizations WHERE id=org FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Organization unavailable'; END IF;
  previous:=to_jsonb(old_row);
 ELSE
  old_row.country_code:='ES'; old_row.currency:='EUR'; old_row.timezone:='Europe/Madrid'; old_row.tax_id_type:='CIF';
 END IF;
 SELECT * INTO next_row FROM jsonb_populate_record(old_row,payload);
 next_row.code:=btrim(next_row.code);next_row.name:=btrim(next_row.name);
 IF coalesce(length(next_row.name),0) NOT BETWEEN 1 AND 200 OR coalesce(length(next_row.code),0) NOT BETWEEN 1 AND 80 THEN RAISE EXCEPTION 'Name and unique code required'; END IF;
 IF next_row.country_code IS NULL OR next_row.country_code !~ '^[A-Z]{2}$' OR next_row.currency IS NULL OR next_row.currency !~ '^[A-Z]{3}$' THEN RAISE EXCEPTION 'Country and currency codes required'; END IF;
 IF next_row.tax_id_type IS NULL OR next_row.tax_id_type NOT IN('CIF','NIF','NIE','VAT','CUIT','CUIL','DNI','OTHER') THEN RAISE EXCEPTION 'Invalid tax-id type'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name=next_row.timezone) THEN RAISE EXCEPTION 'Invalid timezone'; END IF;
 IF nullif(btrim(next_row.contact_email),'') IS NOT NULL AND next_row.contact_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN RAISE EXCEPTION 'Invalid contact email'; END IF;
 IF action='tenant.create' THEN
  INSERT INTO public.eco_organizations(code,name,trade_name,legal_name,tax_id,tax_id_type,business_address,country_code,currency,timezone,contact_email,contact_phone)
  VALUES(next_row.code,next_row.name,nullif(btrim(next_row.trade_name),''),nullif(btrim(next_row.legal_name),''),nullif(btrim(next_row.tax_id),''),next_row.tax_id_type,nullif(btrim(next_row.business_address),''),next_row.country_code,next_row.currency,next_row.timezone,nullif(btrim(next_row.contact_email),''),nullif(btrim(next_row.contact_phone),'')) RETURNING id,to_jsonb(eco_organizations.*) INTO org,result;
 ELSE
  UPDATE public.eco_organizations SET code=next_row.code,name=next_row.name,trade_name=nullif(btrim(next_row.trade_name),''),legal_name=nullif(btrim(next_row.legal_name),''),tax_id=nullif(btrim(next_row.tax_id),''),tax_id_type=next_row.tax_id_type,business_address=nullif(btrim(next_row.business_address),''),country_code=next_row.country_code,currency=next_row.currency,timezone=next_row.timezone,contact_email=nullif(btrim(next_row.contact_email),''),contact_phone=nullif(btrim(next_row.contact_phone),''),updated_at=now() WHERE id=org RETURNING to_jsonb(eco_organizations.*) INTO result;
 END IF;
 INSERT INTO public.eco_access_audit(actor,action,organization_id,change) VALUES(auth.uid(),action,org,jsonb_build_object('before',previous,'after',result));
 RETURN jsonb_build_object('organization_id',org,'result',result);
END; $$;

ALTER TABLE public.eco_operational_units ADD COLUMN IF NOT EXISTS timezone text;

CREATE FUNCTION public.core_unit_admin_snapshot(org uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT (public.core_platform_can('platform.tenants.provision') OR public.can_execute_capability_for_org(org,'opunit.manage')) THEN
  RAISE EXCEPTION 'Unit administration denied' USING ERRCODE='42501';
 END IF;
 RETURN jsonb_build_object('organizations',coalesce((SELECT jsonb_agg(to_jsonb(o)) FROM public.eco_organizations o WHERE o.id=org),'[]'::jsonb), 'units',coalesce((SELECT jsonb_agg(to_jsonb(u) ORDER BY u.name) FROM public.eco_operational_units u WHERE u.organization_id=org),'[]'::jsonb));
END; $$;
REVOKE ALL ON FUNCTION public.core_unit_admin_snapshot(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.core_unit_admin_snapshot(uuid) TO authenticated;

CREATE FUNCTION public.core_manage_operational_unit(org uuid, unit uuid, payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb; previous jsonb; zone text; unit_name text; unit_code text; active boolean;
BEGIN
 IF auth.uid() IS NULL OR NOT (public.core_platform_can('platform.tenants.provision') OR public.can_execute_capability_for_org(org,'opunit.manage')) THEN
  RAISE EXCEPTION 'Unit management denied' USING ERRCODE='42501';
 END IF;
 IF jsonb_typeof(payload) IS DISTINCT FROM 'object' OR EXISTS (SELECT 1 FROM jsonb_object_keys(payload) k WHERE k NOT IN ('name','code','timezone','is_active')) THEN RAISE EXCEPTION 'Invalid unit fields'; END IF;
 unit_name:=btrim(payload->>'name'); unit_code:=btrim(payload->>'code');
 zone:=nullif(btrim(payload->>'timezone'),''); active:=(payload->>'is_active')::boolean;
 IF coalesce(length(unit_name),0) NOT BETWEEN 1 AND 200 OR coalesce(length(unit_code),0) NOT BETWEEN 1 AND 80 OR active IS NULL THEN RAISE EXCEPTION 'Name, code and status required'; END IF;
 IF zone IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name=zone) THEN RAISE EXCEPTION 'Invalid timezone'; END IF;
 IF unit IS NULL THEN
  INSERT INTO public.eco_operational_units(organization_id,code,name,unit_type,timezone,is_active) VALUES(org,unit_code,unit_name,'LOCAL',zone,active) RETURNING to_jsonb(eco_operational_units.*) INTO result;
 ELSE
  SELECT to_jsonb(u) INTO previous FROM public.eco_operational_units u WHERE u.id=unit AND u.organization_id=org FOR UPDATE;
  IF previous IS NULL THEN RAISE EXCEPTION 'Unit unavailable' USING ERRCODE='42501'; END IF;
  UPDATE public.eco_operational_units SET code=unit_code,name=unit_name,timezone=zone,is_active=active,updated_at=now() WHERE id=unit AND organization_id=org RETURNING to_jsonb(eco_operational_units.*) INTO result;
 END IF;
 INSERT INTO public.eco_access_audit(actor,action,organization_id,change) VALUES(auth.uid(),CASE WHEN unit IS NULL THEN 'unit.create' ELSE 'unit.update' END,org,jsonb_build_object('before',previous,'after',result));
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.core_manage_operational_unit(uuid,uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.core_manage_operational_unit(uuid,uuid,jsonb) TO authenticated;
COMMIT;
