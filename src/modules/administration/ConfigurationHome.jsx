import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { TENANT_ADMIN_CAPS } from '../../application/tenancy/accessNavigation';
import TenantAdministration from './TenantAdministration';
import AdminReadView from './AdminReadView';
import RoleGovernance from './RoleGovernance';

export default function ConfigurationHome({ profileOnly = false }) {
  const { can, platformCan, activeOrganization, profile, user, updateDisplayName } = useAuth();
  const [selection, setSelection] = useState(null);
  const [displayName, setDisplayName] = useState(() => user?.user_metadata?.display_name || (profile?.display_name !== user?.email ? profile?.display_name : '') || '');
  const [profileMessage, setProfileMessage] = useState('');
  const tenantAllowed = !!activeOrganization && TENANT_ADMIN_CAPS.some(code => can(code));
  const platformAllowed = platformCan('platform.tenants.provision');
  const cards = [
    ...(tenantAllowed ? [{label:'Organización', description:'Información y datos de la organización.', page:'general'}, {label:'Usuarios y accesos', description:'Membresías, perfiles y permisos.', page:'users'}] : []),
    ...(activeOrganization && can('org.users.view') ? [{label:'Usuarios', description:'Consulta las membresías.', page:'users', read:true}] : []),
    ...(platformAllowed ? [{label:'Roles y permisos', description:'Gestiona las plantillas de roles.', page:'roles', governance:true}] : activeOrganization && can('org.roles.view') ? [{label:'Roles y permisos', description:'Consulta las definiciones de roles.', page:'roles', read:true}] : []),
    ...(activeOrganization && can('org.audit.view') ? [{label:'Auditoría de la organización', description:'Consulta los cambios administrativos.', page:'audit', read:true}] : []),
    ...(platformAllowed ? [{label:'Tenants', description:'Administración de organizaciones.', page:'tenants', platform:true}, {label:'Módulos', description:'Disponibilidad de módulos por organización.', page:'modules', platform:true}, {label:'Usuarios / accesos', description:'Consulta y gestiona usuarios por organización.', page:'users', platform:true}] : []),
    ...(tenantAllowed || platformAllowed ? [{label:'Auditoría', description:'Consulta los cambios administrativos.', page:'audit', platform:!tenantAllowed}] : []),
  ];
  if (profileOnly) return <section className="space-y-4"><h1 className="text-xl font-semibold">Perfil</h1><p>{user?.email}</p>{profile?.display_name && profile.display_name.toLowerCase() !== user?.email?.toLowerCase() ? <p>Nombre visible: {profile.display_name}</p> : <form className="space-y-2" onSubmit={async e=>{e.preventDefault();try{await updateDisplayName(displayName);setProfileMessage('Nombre visible actualizado.');}catch{setProfileMessage('No se pudo actualizar el nombre visible.');}}}><label>Nombre visible <input className="block border rounded p-2" required maxLength={120} value={displayName} onChange={e=>setDisplayName(e.target.value)}/></label><button className="border rounded p-2">Guardar nombre</button></form>}{profileMessage && <p role="status">{profileMessage}</p>}</section>;
  if (selection) return <div className="space-y-3"><button className="text-sm text-emerald-800 underline" onClick={()=>setSelection(null)}>← Configuración</button>{selection.governance ? <RoleGovernance/> : selection.read ? <AdminReadView organizationId={activeOrganization?.id} section={selection.page}/> : <TenantAdministration platform={!!selection.platform} initialPage={selection.page}/>}</div>;
  return <section className="space-y-4"><p className="text-sm text-gray-600">Administra la organización y los accesos disponibles para tu perfil.</p><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{cards.map(card=><button key={card.label} onClick={()=>setSelection(card)} className="rounded-lg border border-gray-200 p-4 text-left hover:border-emerald-600 focus-visible:outline-emerald-700"><strong className="block text-sm">{card.label}</strong><span className="block mt-1 text-xs text-gray-600">{card.description}</span><span className="block mt-3 text-xs font-semibold text-emerald-800">Abrir →</span></button>)}</div></section>;
}
