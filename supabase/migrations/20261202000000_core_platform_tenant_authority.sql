BEGIN;
CREATE OR REPLACE FUNCTION public.can_execute_capability_for_org(
  requested_organization_id uuid,
  required_capability_code text,
  requested_operational_unit_id uuid DEFAULT NULL
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
  SELECT auth.uid() IS NOT NULL
    AND requested_organization_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.eco_capabilities c
      JOIN public.eco_organizations o ON o.id = requested_organization_id AND o.is_active IS TRUE
      WHERE c.code = required_capability_code AND c.is_active IS TRUE
        AND c.scope IN ('ORGANIZATION', 'OPERATIONAL_UNIT')
        AND (
          (c.scope = 'ORGANIZATION' AND requested_operational_unit_id IS NULL)
          OR (c.scope = 'OPERATIONAL_UNIT' AND EXISTS (
            SELECT 1 FROM public.eco_operational_units u
            WHERE u.id = requested_operational_unit_id AND u.organization_id = o.id AND u.is_active IS TRUE
          ))
        )
        AND (c.required_module_key IS NULL OR EXISTS (
          SELECT 1 FROM public.eco_organization_module_entitlements e
          WHERE e.organization_id = o.id AND e.module_key = c.required_module_key AND e.is_enabled IS TRUE
        ))
        AND (public.core_platform_can('platform.tenants.provision') OR (
        -- Explicit applicable REVOKE always wins, even over another grant/membership.
        NOT EXISTS (
          SELECT 1 FROM public.eco_member_capability_overrides ov
          JOIN public.eco_organization_members rm ON rm.id = ov.membership_id
          JOIN public.eco_user_profiles rp ON rp.id = coalesce(rm.user_id, rm.user_profile_id)
          WHERE rp.auth_user_id = auth.uid() AND rp.is_active IS TRUE
            AND rm.organization_id = o.id AND rm.is_active IS TRUE
            AND ov.capability_id = c.id AND ov.effect = 'REVOKE'
            AND (c.scope = 'ORGANIZATION' OR ov.operational_unit_id IS NULL
                 OR ov.operational_unit_id = requested_operational_unit_id)
        )
        AND EXISTS (
          SELECT 1 FROM public.eco_organization_members m
          JOIN public.eco_user_profiles p ON p.id = coalesce(m.user_id, m.user_profile_id)
          JOIN public.eco_role_templates r ON r.id = m.role_template_id AND r.is_active IS TRUE
          WHERE p.auth_user_id = auth.uid() AND p.is_active IS TRUE
            AND m.organization_id = o.id AND m.is_active IS TRUE
            -- Transitional identity columns must not point at different users.
            AND (m.user_id IS NULL OR m.user_profile_id IS NULL OR m.user_id = m.user_profile_id)
            AND (m.is_organization_wide IS TRUE OR (
              c.scope = 'OPERATIONAL_UNIT' AND EXISTS (
                SELECT 1 FROM public.eco_membership_operational_unit_scopes s
                WHERE s.membership_id = m.id AND s.operational_unit_id = requested_operational_unit_id
              )
            ))
            AND (
              EXISTS (SELECT 1 FROM public.eco_role_template_capabilities rc
                      WHERE rc.role_template_id = r.id AND rc.capability_id = c.id)
              OR EXISTS (
                SELECT 1 FROM public.eco_member_capability_overrides ov
                WHERE ov.membership_id = m.id AND ov.capability_id = c.id AND ov.effect = 'GRANT'
                  AND (ov.operational_unit_id IS NULL OR
                    (c.scope = 'OPERATIONAL_UNIT' AND ov.operational_unit_id = requested_operational_unit_id))
              )
            )
        )))
    );
$function$;

-- Unit visibility is also used by Personnel's existing authorization boundary.
CREATE OR REPLACE FUNCTION public.core_can_read_unit(target_org uuid, target_unit uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
 SELECT (public.core_platform_can('platform.tenants.provision') AND EXISTS (
  SELECT 1 FROM public.eco_organizations o JOIN public.eco_operational_units u ON u.organization_id=o.id
  WHERE o.id=target_org AND o.is_active AND u.id=target_unit AND u.is_active
 )) OR (public.core_is_org_member(target_org) AND EXISTS (
  SELECT 1 FROM public.eco_organization_members m
  JOIN public.eco_user_profiles p ON p.id=m.user_id
  JOIN public.eco_operational_units u ON u.organization_id=m.organization_id AND u.id=target_unit
  WHERE p.auth_user_id=auth.uid() AND p.is_active AND m.is_active AND u.is_active
    AND m.organization_id=target_org AND (m.is_organization_wide OR EXISTS (
      SELECT 1 FROM public.eco_membership_operational_unit_scopes s
      WHERE s.membership_id=m.id AND s.operational_unit_id=u.id
    ))
 ));
$$;
COMMIT;
