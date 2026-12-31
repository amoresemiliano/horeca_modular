import InventarioApp  from '../modules/inventario/InventarioApp';
import ExtractosApp   from '../modules/extractos/ExtractosApp';
import VentasApp      from '../modules/ventas/VentasApp';
import PedidosApp     from '../modules/pedidos/PedidosApp';
import KpisApp        from '../modules/kpis/KpisApp';
import PrediccionApp  from '../modules/prediccion/PrediccionApp';
import EscandallosApp from '../modules/escandallos/EscandallosApp';
import ProductionPersonnelApp from '../modules/personnel-live/ProductionPersonnelApp';
import ProduccionApp  from '../modules/produccion/ProduccionApp';
import ConfigurationHome from '../modules/administration/ConfigurationHome';
import TenantAdministration from '../modules/administration/TenantAdministration';
import AdminReadView from '../modules/administration/AdminReadView';
import RoleGovernance from '../modules/administration/RoleGovernance';
import { navigationAllowed, banksSectionAllowed, visibleModules, personnelTabAllowed } from '../application/tenancy/accessNavigation';
import { useState, useEffect, useRef } from 'react';
import { LayoutDashboard, Landmark, ShoppingCart, ChartNoAxesCombined, Boxes, CookingPot, ShoppingBasket, Factory, Users, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import platformLogo from '../assets/vegen-digital.png';
import './MainLayout.css';

/* ─── ESTRUCTURA MAESTRA ──────────────────────────────────────────────────── */
const MODULOS = {
  Dashboard:   { icon: '⌂',  label: 'Dashboard',   tabs: ['Inicio', 'Métricas Rápidas'],                                           group: 'principal' },
  Bancos:      { icon: '🏦', label: 'Bancos',       tabs: ['Consolidado', 'Resumen', 'Gráficas'],                                   group: 'finanzas'  },
  Ventas:      { icon: '💳', label: 'Ventas',       tabs: ['Productos', 'Gráficos', 'Tickets', 'Mesas'],                            group: 'finanzas'  },
  KPI:         { icon: '📈', label: 'KPIs',         tabs: ['DashBoard', 'Análisis', 'Productos', 'Predicción', 'Acciones'],         group: 'finanzas'  },
  Inventario:  { icon: '📦', label: 'Inventario',   tabs: ['DashBoard', 'Inventario', 'Producción', 'Movimientos', 'Planificación'],group: 'operaciones'},
  Escandallos: { icon: '🥘', label: 'Escandallos',  tabs: ['Preparación', 'Platos', 'Productos'],                                  group: 'operaciones'},
  Compras:     { icon: '🛒', label: 'Compras',      tabs: ['Orden', 'Historial'],                                                  group: 'operaciones'},
  Producción:  { icon: '🍳', label: 'Producción',   tabs: ['Registro', 'Historial', 'Resumen'],                                    group: 'operaciones'},
  Personal:    { icon: '👤', label: 'Personal',     tabs: ['Hoy', 'Asistencia', 'Horarios', 'Empleados', 'Fichaje'],                     group: 'rrhh'       },
  Predicción:  { icon: '🔮', label: 'Predicción',   tabs: ['Carga', 'Stock', 'Predicciones'],                                       group: 'analytics' },
  PlatformAdmin: { icon: '⚙', label: 'Plataforma', tabs: ['Tenants', 'Módulos', 'Roles y permisos', 'Usuarios', 'Auditoría'], group: 'sistema' },
  Config:      { icon: '⚙',  label: 'Organización', tabs: ['Información', 'Unidades', 'Usuarios', 'Auditoría', 'Perfil'], group: 'sistema' },
};

const GRUPOS = {
  principal:   { label: 'Principal',    color: '#6B7280' },
  finanzas:    { label: 'Finanzas',     color: '#F59E0B' },
  operaciones: { label: 'Operaciones',  color: '#10B981' },
  rrhh:        { label: 'Personal',     color: '#3B82F6' },
  analytics:   { label: 'Analytics',   color: '#8B5CF6' },
  sistema:     { label: 'Sistema',      color: '#6B7280' },
};
const MODULE_DESCRIPTIONS = { Bancos:'Consulta movimientos y clasifica tus operaciones.', Ventas:'Sigue la actividad comercial.', KPI:'Consulta indicadores del negocio.', Inventario:'Controla existencias y movimientos.', Escandallos:'Gestiona recetas y costes.', Compras:'Organiza pedidos y proveedores.', Producción:'Consulta y registra la producción.', Personal:'Gestiona el equipo y sus jornadas.', Predicción:'Consulta previsiones de la operación.' };
const MODULE_ICONS = { Dashboard: LayoutDashboard, Bancos: Landmark, Ventas: ShoppingCart, KPI: ChartNoAxesCombined, Inventario: Boxes, Escandallos: CookingPot, Compras: ShoppingBasket, Producción: Factory, Personal: Users, Predicción: Sparkles };

const NAV_KEY = 'horeca.shell.navigation';
function readNavigation() {
  const params = new URLSearchParams(window.location.search);
  if (params.has('module') || params.has('section')) return { module: params.get('module'), section: params.get('section') };
  try { return JSON.parse(sessionStorage.getItem(NAV_KEY)) || {}; } catch { return {}; }
}
function writeNavigation(module, section, replace = false) {
  const url = new URL(window.location.href);
  url.searchParams.set('module', module);
  url.searchParams.set('section', section);
  window.history[replace ? 'replaceState' : 'pushState'](null, '', url);
  try { sessionStorage.setItem(NAV_KEY, JSON.stringify({ module, section })); } catch { /* storage can be disabled */ }
}

/* ─── RENDER DE CONTENIDO ────────────────────────────────────────────────── */
const renderModulo = (modulo, tab, user, onPersonnelNavigate, adminContext) => {
  switch (modulo) {
    case 'Bancos':      return <ExtractosApp    tabActiva={tab} />;
    case 'Inventario':  return <InventarioApp   tabActiva={tab} />;
    case 'Ventas':      return <VentasApp       tabActiva={tab} />;
    case 'Compras':     return <PedidosApp      tabActiva={tab} />;
    case 'KPI':         return <KpisApp         tabActiva={tab} />;
    case 'Predicción':  return <PrediccionApp   tabActiva={tab} />;
    case 'Escandallos': return <EscandallosApp  tabActiva={tab} />;
    case 'Personal':    return <ProductionPersonnelApp tabActiva={tab} onNavigate={onPersonnelNavigate} />;
    case 'Producción':  return <ProduccionApp   tabActiva={tab} />;
    case 'Config':
      if (tab === 'Perfil') return <ConfigurationHome profileOnly />;
      if (tab === 'Usuarios' && !adminContext.manage) return <AdminReadView organizationId={adminContext.organizationId} section="users" />;
      if (tab === 'Auditoría' && !adminContext.manage) return <AdminReadView organizationId={adminContext.organizationId} section="audit" />;
      return <div className="shell-admin"><TenantAdministration key={tab} initialPage={{Información:'general', Unidades:'units', Usuarios:'users', Auditoría:'audit'}[tab]} embedded /></div>;
    case 'PlatformAdmin':
      if (tab === 'Roles y permisos') return <RoleGovernance />;
      return <div className="shell-admin"><TenantAdministration key={tab} platform initialPage={{Tenants:'tenants', Módulos:'modules', Usuarios:'users', Auditoría:'audit'}[tab]} embedded /></div>;
    default:
      return (
        <div className="flex flex-col items-center justify-center py-24 text-center select-none">
          <span style={{ fontSize: '3.5rem', lineHeight: 1 }}>{MODULOS[modulo]?.icon}</span>
          <p className="mt-4 text-lg font-semibold" style={{ color: 'var(--c-text-2)' }}>{tab}</p>
          <p className="text-sm mt-1" style={{ color: 'var(--c-text-4)' }}>Módulo en desarrollo · {user?.email}</p>
        </div>
      );
  }
};

/* ─── ACCESO RESTRINGIDO ─────────────────────────────────────────────────── */
const AccesoRestringido = ({ modulo }) => (
  <div className="flex flex-col items-center justify-center py-24 text-center">
    <div className="w-16 h-16 rounded-2xl flex items-center justify-center text-3xl mb-4"
         style={{ background: 'var(--c-brand-light)' }}>
      🔒
    </div>
    <h3 className="heading-section text-xl mb-2">Acceso restringido</h3>
    <p style={{ color: 'var(--c-text-3)', maxWidth: '360px', fontSize: '0.9rem' }}>
      No tenés permisos para el módulo <strong>{modulo}</strong>. Contactá al administrador.
    </p>
  </div>
);

/* ─── COMPONENTE PRINCIPAL ───────────────────────────────────────────────── */
const MainLayout = ({ user: propsUser }) => {
  const { user: authUser, profile, role, can, isModuleEnabled, platformCan, navigationScope, setNavigationScope, availableOrganizations, availableOperationalUnits, activeOperationalUnit, switchOperationalUnit, activeOrganization, switchOrganization, logout, updatePassword } = useAuth();
  const user = authUser || propsUser;
  const [initialNavigation] = useState(readNavigation);
  const [moduloActivo,      setModuloActivo]      = useState(() => initialNavigation.module || (activeOrganization ? 'Dashboard' : 'PlatformAdmin'));
  const [tabActiva,         setTabActiva]          = useState(() => initialNavigation.section || (activeOrganization ? 'Inicio' : 'Tenants'));
  const lastSections = useRef({});
  const [banksVisited, setBanksVisited] = useState(() => initialNavigation.module === 'Bancos');
  const [banksTab, setBanksTab] = useState(() => initialNavigation.module === 'Bancos' ? initialNavigation.section || 'Consolidado' : 'Consolidado');
  const [sidebarOpen,       setSidebarOpen]        = useState(true);
  const modulosPermitidos = visibleModules(Object.keys(MODULOS), can, isModuleEnabled, platformCan, activeOrganization ? 'organization' : navigationScope);
  if (activeOrganization && !modulosPermitidos.includes('Dashboard')) modulosPermitidos.unshift('Dashboard');
  const tenantManage = ['membership.users.invite','membership.roles.assign','membership.users.remove','org.config.write','opunit.manage'].some(code => can(code)) || platformCan('platform.tenants.provision');
  const permittedTabs = mod => {
    if (mod === 'Config') return MODULOS[mod].tabs.filter(tab => tab === 'Perfil' || !!activeOrganization && (tenantManage || tab === 'Usuarios' && can('org.users.view') || tab === 'Auditoría' && can('org.audit.view')));
    return !activeOrganization && platformCan('platform.tenants.provision') ? MODULOS[mod].tabs : MODULOS[mod].tabs.filter(tab => (mod !== 'Bancos' || banksSectionAllowed(tab, can)) && (mod !== 'Personal' || personnelTabAllowed(tab, can)));
  };

  // Change password modal state
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [newPasswordInput, setNewPasswordInput]   = useState('');
  const [passwordStatus, setPasswordStatus]       = useState('idle'); // 'idle' | 'loading' | 'success' | 'error'
  const [passwordMsg, setPasswordMsg]             = useState('');

  const handlePasswordChangeSubmit = async (e) => {
    e.preventDefault();
    if (!newPasswordInput || newPasswordInput.length < 6) {
      setPasswordMsg('La contraseña debe tener al menos 6 caracteres.');
      setPasswordStatus('error');
      return;
    }
    setPasswordStatus('loading');
    setPasswordMsg('');
    try {
      await updatePassword(newPasswordInput);
      setPasswordStatus('success');
      setPasswordMsg('¡Contraseña actualizada correctamente!');
      setTimeout(() => {
        setShowPasswordModal(false);
        setPasswordStatus('idle');
        setNewPasswordInput('');
        setPasswordMsg('');
      }, 1500);
    } catch (err) {
      setPasswordStatus('error');
      setPasswordMsg(err.message || 'Error al actualizar la contraseña.');
    }
  };

  const navigationKey = Object.keys(MODULOS).filter(mod => (!activeOrganization && platformCan('platform.tenants.provision') && MODULOS[mod].group !== 'sistema') || ((mod === 'Dashboard' && activeOrganization || navigationAllowed(mod, can, isModuleEnabled, platformCan)) && (mod === 'PlatformAdmin' || mod === 'Config' && platformCan('platform.tenants.provision') || !!activeOrganization))).map(mod => mod + ':' + permittedTabs(mod).join(',')).join('|');
  useEffect(() => {
    lastSections.current[moduloActivo] = tabActiva;
    if (moduloActivo === 'Bancos') { setBanksVisited(true); setBanksTab(tabActiva); }
  }, [moduloActivo, tabActiva]);

  useEffect(() => {
    // Never replace the saved destination while authorization is unresolved.
    // The render/data gates still deny access until the profile is verified.
    if (!profile) return;
    const current = navigationKey.split('|').find(entry => entry.startsWith(moduloActivo + ':'));
    const tabs = current?.split(':')[1].split(',') || [];
    if (!current || !tabs.includes(tabActiva)) {
      const entries = navigationKey.split('|');
      const first = (entries.find(entry => entry.startsWith(activeOrganization ? 'Dashboard:' : 'PlatformAdmin:')) || entries[0] || '').split(':');
      setModuloActivo(first[0] || 'Dashboard');
      setTabActiva(first[1]?.split(',')[0] || 'Sin acceso');
      if (first[0]) writeNavigation(first[0], first[1]?.split(',')[0] || 'Sin acceso', true);
    } else {
      writeNavigation(moduloActivo, tabActiva, true);
    }
  }, [navigationKey, moduloActivo, tabActiva, activeOrganization, profile]);

  useEffect(() => {
    const restore = () => {
      const route = readNavigation();
      setModuloActivo(route.module || 'Dashboard');
      setTabActiva(route.section || 'Inicio');
    };
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);

  const cambiarTab = tab => { writeNavigation(moduloActivo, tab); setTabActiva(tab); };
  const abrirAdministracion = (mod, tab) => { writeNavigation(mod, tab); setModuloActivo(mod); setTabActiva(tab); };

  const cambiarModulo = (mod) => {
    if (mod === 'PlatformAdmin') setNavigationScope('platform');
    if (mod === 'Config') setNavigationScope(activeOrganization ? 'organization' : 'platform');
    if (mod !== 'PlatformAdmin' && activeOrganization) setNavigationScope('organization');
    const section = permittedTabs(mod).includes(lastSections.current[mod]) ? lastSections.current[mod] : permittedTabs(mod)[0];
    writeNavigation(mod, section);
    setModuloActivo(mod);
    setTabActiva(section);
  };

  const cerrarSesion = async () => {
    try { await logout(); } catch (e) { console.error(e); }
  };

  const tabActual = MODULOS[moduloActivo];

  return (
    <div className={moduloActivo === 'Personal' ? 'shell-personnel-prototype' : undefined} style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: 'var(--c-bg)', fontFamily: 'var(--font-body)', overflow: 'hidden' }}>

      {/* ══════════════════════════════════════════════════
          TOPBAR
      ══════════════════════════════════════════════════ */}
      <header className="shell-header" style={{
        minHeight: '60px',
        flexShrink: 0,
        background: 'rgba(255,255,255,0.92)',
        backdropFilter: 'blur(12px)',
        borderBottom: '1px solid var(--c-border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 1.5rem',
        zIndex: 30,
        position: 'sticky',
        top: 0,
        boxShadow: 'var(--shadow-xs)',
      }}>
        {/* Logo + Organization Switcher + Nav */}
        <div className="shell-identity-navigation">
          <div style={{display:"flex",alignItems:"center",flexShrink:0}}><img src={platformLogo} alt="Vegen Digital" style={{width:82,height:36,objectFit:'cover'}}/></div>

          <nav aria-label="Módulos operativos" className="shell-module-navigation">
            {Object.entries(MODULOS).filter(([key, mod]) => activeOrganization && mod.group !== 'sistema' && modulosPermitidos.includes(key)).map(([key, mod]) => {
              const Icon = MODULE_ICONS[key];
              return <button key={key} aria-current={moduloActivo === key ? 'page' : undefined} onClick={() => cambiarModulo(key)}><Icon size={15} aria-hidden="true" /> {mod.label}</button>;
            })}
          </nav>
        </div>

        {/* Perfil */}
        <div className="shell-profile" style={{ display: 'flex', alignItems: 'center', gap: '0.875rem' }}>
          <div style={{ textAlign: 'right', display: 'none' }}>
            {/* Desktop only label */}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
            <img
              src={user?.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(user?.displayName || user?.email || 'U')}&background=E2231A&color=fff&bold=true&size=64`}
              alt="avatar"
              style={{ width: '34px', height: '34px', borderRadius: '50%', border: '2px solid var(--c-border)', objectFit: 'cover' }}
            />
            <div className="shell-profile-identity" style={{ lineHeight: 1.2 }}>
              <p style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--c-text-1)', margin: 0 }}>
                {(profile?.display_name && profile.display_name.toLowerCase() !== user?.email?.toLowerCase() ? profile.display_name : null) || user?.user_metadata?.display_name || user?.user_metadata?.full_name || user?.displayName || user?.email?.split('@')[0] || 'Usuario'}
              </p>
              <p style={{ fontSize: '0.6875rem', color: 'var(--c-text-4)', margin: 0 }}>
                {user?.email}
              </p>
            </div>
          </div>
          <div style={{ width: '1px', height: '24px', background: 'var(--c-border)' }} />
          <button
            onClick={() => setShowPasswordModal(true)}
            title="Cambiar contraseña"
            style={{
              padding: '0.35rem 0.65rem',
              borderRadius: 'var(--r-lg)',
              border: '1px solid var(--c-border)',
              background: 'var(--c-surface-2)',
              color: 'var(--c-text-2)',
              fontSize: '0.75rem',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              transition: 'all var(--t-fast)',
              fontFamily: 'var(--font-body)',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = 'var(--c-brand-light)'; e.currentTarget.style.color = 'var(--c-brand)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'var(--c-surface-2)'; e.currentTarget.style.color = 'var(--c-text-2)'; }}
          >
            <span>🔑</span>
            <span style={{ display: 'none' }} className="md:inline">Cambiar contraseña</span>
          </button>
          <button
            onClick={cerrarSesion}
            title="Cerrar sesión"
            style={{
              width: '34px', height: '34px',
              borderRadius: 'var(--r-lg)',
              border: '1px solid var(--c-border)',
              background: 'transparent',
              cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--c-text-3)',
              transition: 'all var(--t-fast)',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = 'var(--c-danger-bg)'; e.currentTarget.style.color = 'var(--c-danger)'; e.currentTarget.style.borderColor = 'var(--c-danger)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--c-text-3)'; e.currentTarget.style.borderColor = 'var(--c-border)'; }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>
            </svg>
          </button>
        </div>
      </header>

      {/* ══════════════════════════════════════════════════
          BODY (sidebar + main)
      ══════════════════════════════════════════════════ */}
      <div className="shell-workspace" style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>

        {/* ── SIDEBAR ───────────────────────────────────── */}
        <aside className="shell-sidebar" style={{
          width: sidebarOpen ? '196px' : '56px',
          background: '#0F172A',
          borderRight: '1px solid rgba(255,255,255,0.05)',
          transition: 'width 300ms cubic-bezier(0.4,0,0.2,1)',
          display: 'flex',
          flexDirection: 'column',
          zIndex: 20,
          flexShrink: 0,
        }}>
          <div className="shell-context">
            <label htmlFor="shell-organization">Organización</label>
            <select id="shell-organization" aria-label="Tenant activo" value={activeOrganization?.id || ''} onChange={e => { const id = e.target.value; const mod = id ? 'Dashboard' : 'PlatformAdmin'; const tab = id ? 'Inicio' : 'Tenants'; writeNavigation(mod, tab); setModuloActivo(mod); setTabActiva(tab); switchOrganization(id); }}>
              <option value="" disabled={!platformCan('platform.tenants.provision')}>{platformCan('platform.tenants.provision') ? 'Sin organización · Plataforma' : 'Seleccionar organización'}</option>
              {availableOrganizations?.map(org => <option key={org.id} value={org.id}>{org.name || org.legalName || 'Organización'}</option>)}
            </select>
            <span>{activeOrganization ? (role || activeOrganization.role || 'Organización') : 'Plataforma'}</span>
          </div>
          {platformCan('platform.tenants.provision') && !activeOrganization && <nav aria-label="Plataforma" className="shell-destinations"><strong>Plataforma</strong>{MODULOS.PlatformAdmin.tabs.map(tab => <button key={tab} aria-current={moduloActivo === 'PlatformAdmin' && tabActiva === tab ? 'page' : undefined} onClick={() => abrirAdministracion('PlatformAdmin', tab)}>{tab}</button>)}</nav>}
          {platformCan('platform.tenants.provision') && activeOrganization && <div className="shell-destinations"><button onClick={()=>{writeNavigation('PlatformAdmin','Tenants');setModuloActivo('PlatformAdmin');setTabActiva('Tenants');switchOrganization('');}}>← Volver a Plataforma</button></div>}
          {activeOrganization && modulosPermitidos.includes('Config') && <nav aria-label="Organización" className="shell-destinations"><strong>Organización</strong>{permittedTabs('Config').filter(tab => tab !== 'Perfil').map(tab => <button key={tab} aria-current={moduloActivo === 'Config' && tabActiva === tab ? 'page' : undefined} onClick={() => abrirAdministracion('Config', tab)}>{tab}</button>)}</nav>}
          {/* Módulo header */}
          <div className="shell-sidebar-heading" style={{
            padding: '1rem 0.875rem 0.75rem',
            borderBottom: '1px solid rgba(255,255,255,0.07)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.625rem',
            minHeight: '56px',
          }}>
            <div style={{
              width: '30px', height: '30px',
              borderRadius: 'var(--r-md)',
              background: 'rgba(226,35,26,0.2)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '1rem',
              flexShrink: 0,
            }}>
              {tabActual?.icon}
            </div>
            {sidebarOpen && (
              <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'rgba(255,255,255,0.9)', letterSpacing: '0.02em', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
                {tabActual?.label}
              </span>
            )}
          </div>

          {/* Nav tabs */}
          <nav className="shell-section-navigation" style={{ flex: 1, padding: '0.625rem', overflowY: 'auto', overflowX: 'hidden' }}>
            {(tabActual && !['PlatformAdmin','Config'].includes(moduloActivo) ? permittedTabs(moduloActivo) : []).map((tab, i) => {
              const isActive = tabActiva === tab;
              return (
                <button
                  key={tab}
                  onClick={() => cambiarTab(tab)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    padding: '0.5rem 0.625rem',
                    borderRadius: 'var(--r-md)',
                    border: 'none',
                    cursor: 'pointer',
                    transition: 'all var(--t-fast)',
                    background:  isActive ? 'rgba(226,35,26,0.15)' : 'transparent',
                    color:       isActive ? '#FCA5A5' : 'rgba(255,255,255,0.5)',
                    fontFamily:  'var(--font-body)',
                    fontSize:    '0.8125rem',
                    fontWeight:  isActive ? 600 : 400,
                    textAlign:   'left',
                    marginBottom: '0.125rem',
                    animation:   `fadeIn ${100 + i * 50}ms ease both`,
                  }}
                  onMouseEnter={e => {
                    if (!isActive) {
                      e.currentTarget.style.background = 'rgba(255,255,255,0.06)';
                      e.currentTarget.style.color = 'rgba(255,255,255,0.85)';
                    }
                  }}
                  onMouseLeave={e => {
                    if (!isActive) {
                      e.currentTarget.style.background = 'transparent';
                      e.currentTarget.style.color = 'rgba(255,255,255,0.5)';
                    }
                  }}
                  title={!sidebarOpen ? (moduloActivo === 'Bancos' && tab === 'Gráficas' ? 'Métricas' : tab) : undefined}
                >
                  {/* Dot indicator */}
                  <span style={{
                    width: '5px', height: '5px',
                    borderRadius: '50%',
                    background:  isActive ? '#F87171' : 'rgba(255,255,255,0.2)',
                    flexShrink:  0,
                    transition:  'all var(--t-fast)',
                  }} />
                  {sidebarOpen && (
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {moduloActivo === 'Bancos' && tab === 'Gráficas' ? 'Métricas' : tab}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <nav aria-label="Administración" style={{ padding: '0.625rem', borderTop: '1px solid rgba(255,255,255,0.12)' }}>
            {['Config'].filter(key => modulosPermitidos.includes(key)).map(key => (
              <button key={key} aria-label="Configuración" aria-current={moduloActivo === key && tabActiva === 'Perfil' ? 'page' : undefined}
                title="Configuración" onClick={() => abrirAdministracion('Config', 'Perfil')} className="shell-admin-link"
                style={{ background: moduloActivo === key ? 'rgba(255,255,255,0.15)' : 'transparent' }}>
                <span aria-hidden="true">{MODULOS[key].icon}</span>
                {sidebarOpen && <span>Configuración</span>}
              </button>
            ))}
          </nav>

          {/* Toggle + versión */}
          <div className="shell-sidebar-toggle" style={{ borderTop: '1px solid rgba(255,255,255,0.07)', padding: '0.625rem' }}>
            <button
              onClick={() => setSidebarOpen(s => !s)}
              style={{
                width: '100%', padding: '0.5rem',
                borderRadius: 'var(--r-md)',
                border: 'none',
                background: 'transparent',
                color: 'rgba(255,255,255,0.3)',
                cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: sidebarOpen ? 'flex-end' : 'center',
                gap: '0.5rem',
                transition: 'all var(--t-fast)',
                fontFamily: 'var(--font-body)',
                fontSize: '0.75rem',
              }}
              onMouseEnter={e => { e.currentTarget.style.color = 'rgba(255,255,255,0.7)'; }}
              onMouseLeave={e => { e.currentTarget.style.color = 'rgba(255,255,255,0.3)'; }}
            >
              {sidebarOpen && <span>Colapsar</span>}
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
                   style={{ transform: sidebarOpen ? 'none' : 'rotate(180deg)', transition: 'transform var(--t-base)' }}>
                <path d="M15 18l-6-6 6-6"/>
              </svg>
            </button>
          </div>
        </aside>

        {/* ── CONTENIDO PRINCIPAL ───────────────────────── */}
        <main className="shell-main" style={{
          flex: 1,
          overflowY: 'auto',
          padding: '1.25rem',
          background: 'var(--c-bg)',
        }}>
          <div style={{ maxWidth: '1280px', margin: '0 auto' }}>

            {/* Page header */}
            {!['PlatformAdmin','Config'].includes(moduloActivo) && <div style={{ marginBottom: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.375rem' }}>
                <span style={{ fontSize: '0.6875rem', fontWeight: 700, color: 'var(--c-text-4)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                  {MODULOS[moduloActivo]?.label}
                </span>
                <span style={{ color: 'var(--c-border)', fontSize: '0.75rem' }}>›</span>
                <span style={{ fontSize: '0.6875rem', fontWeight: 600, color: 'var(--c-brand)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  {moduloActivo === 'Bancos' && tabActiva === 'Gráficas' ? 'Métricas' : tabActiva}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.875rem' }}>
                <h1 className="heading-display" style={{ fontSize: '1.75rem', margin: 0 }}>
                  {moduloActivo === 'Bancos' && tabActiva === 'Gráficas' ? 'Métricas' : tabActiva}
                </h1>
                <div style={{
                  height: '6px', width: '6px', borderRadius: '50%',
                  background: 'var(--c-brand)', marginTop: '2px', flexShrink: 0,
                }} />
              </div>
            </div>}

            {/* Panel de contenido */}
            <div className="shell-content-panel" style={{
              background: 'var(--c-surface)',
              borderRadius: 'var(--r-2xl)',
              border: '1px solid var(--c-border)',
              boxShadow: 'var(--shadow-sm)',
              minHeight: '480px',
              padding: '1.25rem',
              animation: 'fadeIn 200ms ease',
            }}>
              {activeOrganization && ['Bancos','Personal'].includes(moduloActivo) && availableOperationalUnits?.length > 0 && <label className="shell-unit">Unidad operativa <select aria-label="Unidad operativa activa" value={activeOperationalUnit?.id || ''} onChange={e => switchOperationalUnit(e.target.value || null)}><option value="">Contexto de organización</option>{availableOperationalUnits.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>}
              {activeOrganization && banksVisited && navigationAllowed('Bancos', can, isModuleEnabled, platformCan) && <div hidden={moduloActivo !== 'Bancos'}><ExtractosApp key={activeOrganization.id} tabActiva={moduloActivo === 'Bancos' ? tabActiva : banksTab} /></div>}
              {moduloActivo !== 'PlatformAdmin' && !(moduloActivo === 'Config' && platformCan('platform.tenants.provision')) && !activeOrganization ? <div role="status"><h2 className="heading-section">Selecciona una organización</h2><p>Elige un tenant en el selector para abrir {MODULOS[moduloActivo]?.label || 'sus módulos'}. El contexto de plataforma no concede acceso a sus datos.</p></div>
                : ((moduloActivo !== 'Dashboard' && !navigationAllowed(moduloActivo, can, isModuleEnabled, platformCan)) || (moduloActivo === 'Bancos' && !banksSectionAllowed(tabActiva, can)))
                ? <AccesoRestringido modulo={moduloActivo} />
                : moduloActivo === 'Dashboard' ? <div className="space-y-4"><p className="text-sm text-gray-600">Accede a los módulos disponibles de tu organización.</p><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Object.entries(MODULOS).filter(([key, mod]) => mod.group !== 'sistema' && key !== 'Dashboard' && navigationAllowed(key, can, isModuleEnabled, platformCan)).map(([key, mod]) => <button key={key} onClick={() => cambiarModulo(key)} className="rounded-xl border border-gray-200 bg-white p-4 text-left shadow-sm hover:border-emerald-600 focus-visible:outline-emerald-700"><span aria-hidden="true">{mod.icon}</span><strong className="block mt-2">{mod.label}</strong><span className="block mt-1 text-xs text-gray-600">{MODULE_DESCRIPTIONS[key]}</span><span className="block mt-3 text-xs font-semibold text-emerald-800">Disponible · Abrir →</span></button>)}</div></div>
                : moduloActivo === 'Bancos' ? null : renderModulo(moduloActivo, tabActiva, user, cambiarTab, {manage:tenantManage, organizationId:activeOrganization?.id})
              }
            </div>
          </div>
        </main>
      </div>

      {/* ── MODAL CAMBIAR CONTRASEÑA ────────────────────── */}
      {showPasswordModal && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 50,
          background: 'rgba(15,23,42,0.6)',
          backdropFilter: 'blur(4px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '1rem',
        }}>
          <div style={{
            background: 'var(--c-surface)',
            borderRadius: 'var(--r-2xl)',
            border: '1px solid var(--c-border)',
            boxShadow: 'var(--shadow-xl)',
            width: '100%', maxWidth: '400px',
            padding: '2rem',
            animation: 'fadeIn 150ms ease-out',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem' }}>
              <h3 style={{ fontSize: '1.125rem', fontWeight: 800, color: 'var(--c-text-1)', margin: 0 }}>
                🔑 Cambiar contraseña
              </h3>
              <button
                onClick={() => { setShowPasswordModal(false); setPasswordStatus('idle'); setPasswordMsg(''); }}
                style={{ background: 'none', border: 'none', color: 'var(--c-text-4)', cursor: 'pointer', fontSize: '1.25rem' }}
              >
                ✕
              </button>
            </div>

            <p style={{ fontSize: '0.8125rem', color: 'var(--c-text-3)', marginBottom: '1.25rem', lineHeight: 1.5 }}>
              Ingresá tu nueva contraseña para reemplazar la contraseña temporal de tu usuario (<strong>{user?.email}</strong>).
            </p>

            <form onSubmit={handlePasswordChangeSubmit}>
              <div style={{ marginBottom: '1.25rem' }}>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--c-text-3)', textTransform: 'uppercase', marginBottom: '0.5rem' }}>
                  Nueva Contraseña
                </label>
                <input
                  type="password"
                  value={newPasswordInput}
                  onChange={(e) => setNewPasswordInput(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  required
                  minLength={6}
                  style={{
                    width: '100%', padding: '0.65rem 1rem',
                    border: '1.5px solid var(--c-border)',
                    borderRadius: 'var(--r-lg)',
                    background: 'var(--c-bg)',
                    color: 'var(--c-text-1)',
                    fontSize: '0.875rem',
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              {passwordStatus === 'error' && (
                <div style={{ padding: '0.75rem', borderRadius: 'var(--r-md)', background: 'var(--c-brand-light)', color: 'var(--c-brand)', fontSize: '0.8125rem', marginBottom: '1rem', fontWeight: 600 }}>
                  ⚠️ {passwordMsg}
                </div>
              )}

              {passwordStatus === 'success' && (
                <div style={{ padding: '0.75rem', borderRadius: 'var(--r-md)', background: 'rgba(16,185,129,0.1)', color: '#059669', fontSize: '0.8125rem', marginBottom: '1rem', fontWeight: 600 }}>
                  ✅ {passwordMsg}
                </div>
              )}

              <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => { setShowPasswordModal(false); setPasswordStatus('idle'); setPasswordMsg(''); }}
                  style={{
                    padding: '0.625rem 1rem',
                    borderRadius: 'var(--r-xl)',
                    border: '1px solid var(--c-border)',
                    background: 'transparent',
                    color: 'var(--c-text-3)',
                    fontSize: '0.8125rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={passwordStatus === 'loading'}
                  style={{
                    padding: '0.625rem 1.25rem',
                    borderRadius: 'var(--r-xl)',
                    border: 'none',
                    background: '#006847',
                    color: '#fff',
                    fontSize: '0.8125rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    opacity: passwordStatus === 'loading' ? 0.6 : 1,
                  }}
                >
                  {passwordStatus === 'loading' ? 'Guardando…' : 'Guardar nueva contraseña'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default MainLayout;
