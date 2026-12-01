import { supabase } from './supabase.js';
async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
}
export const adminSnapshot = (organizationId, platform = false) => rpc('core_admin_snapshot', { requested_organization_id: organizationId || null, platform });
export const adminReadSnapshot = (organizationId, section) => rpc('core_admin_read_snapshot', { requested_organization_id: organizationId, section });
export const roleAdminSnapshot = () => rpc('core_role_admin_snapshot', {});
export const roleAdminCommand = (action, roleId, payload) => rpc('core_role_admin_command', { action, role_id: roleId || null, payload });
export const inspectPermissions = (organizationId, membershipId, unitId) => rpc('core_inspect_permissions', { requested_organization_id: organizationId, membership_id: membershipId, unit_id: unitId || null });
export const adminMutate = (action, organizationId, payload) => rpc('core_admin_mutate', { action, requested_organization_id: organizationId || null, payload });
export const manageOperationalUnit = (org, unit, payload) => rpc('core_manage_operational_unit', { org, unit: unit || null, payload });
export const unitAdminSnapshot = org => rpc('core_unit_admin_snapshot', { org });
export async function inviteTenantUser(organizationId, email, role) {
  const { data, error } = await supabase.functions.invoke('tenant-user-invite', { body: { organization_id: organizationId, email, role } });
  if (error || data?.error) {
    let detail = data?.error || '';
    if (error?.context && typeof error.context.json === 'function') {
      try { detail = (await error.context.json())?.error || detail; } catch { /* no readable response */ }
    }
    const text = String(detail).toLowerCase();
    let message = 'No se pudo completar la invitación. Inténtalo de nuevo.';
    if (/existing_member|already.*member|existing member/.test(text)) message = 'Este usuario ya pertenece a la organización.';
    else if (/self_provisioning/.test(text)) message = 'Este es tu usuario actual. Adminístralo desde Usuarios.';
    else if (/unconfirmed_account/.test(text)) message = 'La cuenta existente aún no ha confirmado su correo electrónico.';
    else if (/invalid_recipient/.test(text)) message = 'Revisa el correo electrónico del destinatario.';
    else if (/unauthorized/.test(text)) message = 'No tienes autorización para invitar a este usuario.';
    else if (/delivery_failed/.test(text)) message = 'No se pudo entregar la invitación. No se creó ninguna membresía.';
    else if (/pending_completion/.test(text)) message = 'La invitación está pendiente de revisión por un administrador.';
    else if (/origin_denied/.test(text)) message = 'Las invitaciones solo están disponibles desde un entorno autorizado.';
    else if (/invalid invitation recipient/.test(text)) message = 'Revisa el correo electrónico del destinatario.';
    else if (/not authorized|authentication required|provisioning denied/.test(text)) message = 'No tienes autorización para invitar a este usuario.';
    else if (/delivery failed/.test(text)) message = 'No se pudo entregar la invitación. No se creó ninguna membresía.';
    else if (/pending|membership was not activated/.test(text)) message = 'La invitación está pendiente de revisión por un administrador.';
    else if (/origin denied/.test(text)) message = 'Las invitaciones solo están disponibles desde un entorno autorizado.';
    throw new Error(message);
  }
  return data;
}
