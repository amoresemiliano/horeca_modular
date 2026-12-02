export { roleAdminSnapshot, roleAdminCommand, adminReadSnapshot, adminMutate, inspectPermissions } from '../role_governance/service.js';
export async function adminSnapshot() { return { organizations:[{id:'synthetic-org',name:'El Criollo',is_active:true}], members:window.fixtureMembers || [{id:'known',display_name:'Miembro existente',email:'member@example.invalid',role_code:'OWNER',is_active:true}],roles:[{id:'owner',code:'OWNER',name:'Owner'}],capabilities:[],role_grants:[],overrides:[],scopes:[],units:[],entitlements:[],audit:[] }; }
export async function inviteTenantUser() { window.inviteCalls=(window.inviteCalls || 0)+1; return {status:window.nextInviteStatus || 'invited'}; }
export async function unitAdminSnapshot() { return {organizations:[{id:'synthetic-org',name:'El Criollo',timezone:'Europe/Madrid'}],units:[]}; }
export async function manageOperationalUnit() { return {}; }
