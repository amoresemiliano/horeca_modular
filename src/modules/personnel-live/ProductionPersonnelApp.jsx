import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Attendance, AttendanceDetail } from '../personal/Attendance';
import { Empty, Field } from '../personal/ui';
import { normalizeSnapshot, personnelCommand, todayIn } from './adminClient';
import LiveEditor from './LiveEditor';
import EmployeeDirectory from './employees/EmployeeDirectory';
import ScheduleView from './schedule/ScheduleView';
import ScheduleEditor from './schedule/ScheduleEditor';
import HrAdmin from './hr/HrAdmin';
import { hrRequest } from './hr/client';
import { addDays } from '../personal/domain';
import { personnelTabAllowed } from '../../application/tenancy/accessNavigation';
import '../personal/personal.css';
import './density.css';
import Pagination, { usePagedList } from './Pagination';

function Session({ org, activeUnit, units, tab, can }) {
  const unitId = activeUnit?.id || '';
  const [state, setState] = useState(null), [error, setError] = useState(''), [loading, setLoading] = useState(false), [modal, setModal] = useState(null), [row, setRow] = useState(null), [search, setSearch] = useState('');
  const [refreshWarning, setRefreshWarning] = useState(false);
  const [hrAvailable, setHrAvailable] = useState(false), [hrTab, setHrTab] = useState('');
  const devices = usePagedList(state?.devices || [], 'devices');
  const command = useCallback((action, payload) => personnelCommand(org.id, unitId, action, payload), [org.id, unitId]);
  const [from, setFrom] = useState(addDays(todayIn(org.timezone || 'UTC'), -31)), [to, setTo] = useState(addDays(todayIn(org.timezone || 'UTC'), 31));
  const requestVersion = useRef(null), requestInFlight = useRef(false);
  const onRange = useCallback((start, end) => { setFrom(start); setTo(end); }, []);
  const refresh = useCallback(async (background = false) => {
    if (!unitId) return;
    if (background && requestInFlight.current) return;
    if (!from || !to || to < from || (Date.parse(to) - Date.parse(from)) / 86400000 > 93) { setError('Selecciona un periodo válido de hasta 93 días.'); return; }
    const version = Symbol(); requestVersion.current = version; requestInFlight.current = true;
    if (!background) { setLoading(true); setError(''); }
    try {
      // First fetch uses organization zone only as a bounded query anchor; server
      // returns the canonical unit timezone and validates authority itself.
      const raw = await command('snapshot', { from, to });
      const zone = raw.units.find(u => u.id === unitId)?.timeZone;
      if (!zone) throw new Error('La unidad ya no está disponible.');
      const normalized = normalizeSnapshot(raw, todayIn(zone));
      if (hrAvailable) {
        try { normalized.approvedLeave = await hrRequest(org.id, unitId, 'leave.context', { from, to }); }
        catch (err) { if (background) throw err; normalized.approvedLeave = []; }
      }
      if (version === requestVersion.current) { setState(normalized); setError(''); setRefreshWarning(false); }
    } catch (err) { if (version === requestVersion.current) { if (background) setRefreshWarning(true); else { setState(null); setError(err.message); } } } finally { if (version === requestVersion.current) { requestInFlight.current = false; if (!background) setLoading(false); } }
  }, [command, org.id, unitId, from, to, hrAvailable]);
  useEffect(() => { refresh(); return () => { requestVersion.current = Symbol(); }; }, [refresh]);
  useEffect(() => {
    setModal(null); setRow(null);
    setHrTab('');
    const anchor = todayIn(org.timezone || 'UTC'), span = tab === 'Hoy' ? 2 : 31;
    setFrom(addDays(anchor, -span)); setTo(addDays(anchor, span));
  }, [tab, org.timezone]);
  useEffect(() => {
    let current = true;
    if (!unitId || !can('personnel.employees.manage')) { setHrAvailable(false); return () => { current = false; }; }
    hrRequest(org.id, unitId, 'snapshot').then(() => { if (current) setHrAvailable(true); }).catch(() => { if (current) setHrAvailable(false); });
    return () => { current = false; };
  }, [org.id, unitId, can]);
  useEffect(() => { const timer = setInterval(() => { if (!document.hidden) refresh(true); }, 60000); return () => clearInterval(timer); }, [refresh]);
  const unit = state?.units.find(u => u.id === unitId);
  const open = m => { if (m.kind === 'incident') { setError('Las incidencias siguen pendientes de una entrega posterior.'); return; } if (m.kind === 'correction' && !can('personnel.fichajes.audit')) { setError('La corrección requiere permiso de auditoría de fichajes.'); return; } setRow(null); setModal(m); };
  const employees = state?.employees.filter(e => e.unitIds.includes(unitId) && e.name.toLowerCase().includes(search.toLowerCase())) || [];
  async function revoke(deviceId) { try { await command('device.revoke', { deviceId }); await refresh(); } catch (err) { setError(err.message); } }
  const canSchedule = can('personnel.schedules.view') && can('personnel.schedules.manage');
  return <section className="personnel personnel-dense"><div className="per-context"><strong>{org.name} · Personal</strong><button onClick={() => refresh()}>Actualizar</button></div>
    {hrAvailable && <nav className="per-tabs per-hr-tabs" aria-label="Personal HR">{['Incidencias', ...(can('sensitivedata.salaries.read') ? ['Nóminas'] : []), 'Permisos'].map(name => <button key={name} aria-current={hrTab === name ? 'page' : undefined} onClick={() => setHrTab(name)}>{name}</button>)}{hrTab && <button onClick={() => setHrTab('')}>Volver a {tab}</button>}</nav>}
    {error && <p role="alert" className="per-error">{error}</p>}{refreshWarning && <p role="status" className="per-refresh-warning">No se pudo actualizar. Se muestran los últimos datos disponibles.</p>}{loading && <p role="status">Cargando personal…</p>}
    {!unitId && <Empty title={units.length ? 'Selecciona una unidad operativa' : 'No hay unidades operativas disponibles'} description={units.length ? 'Selecciona el local cuyo equipo quieres gestionar.' : undefined} />}
    {unitId && !hrTab && tab === 'Horarios' && <div className="per-toolbar"><Field label="Historial desde"><input type="date" value={from} onChange={e => setFrom(e.target.value)} /></Field><Field label="Hasta"><input type="date" value={to} min={from} onChange={e => setTo(e.target.value)} /></Field><small>Consulta hasta 93 días por periodo.</small></div>}{state && unit && <><p className="per-muted">{state.date} · {unit.timeZone} · Horario local de la unidad</p>
      {hrAvailable && hrTab && <HrAdmin key={hrTab} orgId={org.id} unitId={unitId} employees={state.employees.filter(e => e.unitIds.includes(unitId))} section={hrTab} />}
      {!hrTab && <>
      {['Hoy', 'Asistencia'].includes(tab) && <Attendance {...{ state, unit, open }} canSchedule={canSchedule} now={new Date().toISOString()} today={tab === 'Hoy'} detail={setRow} onRange={onRange} live />}
      {tab === 'Empleados' && <><Field label="Buscar empleado"><input type="search" value={search} onChange={e => setSearch(e.target.value)} /></Field>{can('personnel.employees.manage') ? <EmployeeDirectory {...{ employees, state, unit, open, command, refresh, onRange, hrAvailable }} orgId={org.id} canPayroll={can('sensitivedata.salaries.read')} canSchedule={canSchedule} canAttendance={can('personnel.attendance.view')} canViewSchedules={can('personnel.schedules.view')} detail={setRow} onError={setError} /> : <div className="per-record-grid">{employees.map(e => <article className="per-record" key={e.id}><strong>{e.name}</strong><p>{e.status}</p></article>)}</div>}</>}
      {tab === 'Horarios' && <ScheduleView {...{ state, unit, open, command, refresh, onRange }} canManage={canSchedule} onError={setError} />}
      {tab === 'Fichaje' && <><div className="per-section-heading"><div><h2>Dispositivos de fichaje</h2><p>Un dispositivo, una unidad. Sin acceso al directorio ni administración.</p></div><button className="per-primary" onClick={() => open({ kind: 'activate' })}>Activar dispositivo</button></div>{devices.items.map(d => <article className="per-record" key={d.id}><strong>{d.label}</strong><p>{d.revoked_at ? 'Revocado' : new Date(d.expires_at) < new Date() ? 'Caducado' : 'Activo'}</p>{!d.revoked_at && <button onClick={() => revoke(d.id)}>Revocar dispositivo</button>}</article>)}<Pagination list={devices} label="Dispositivos" />{!state.devices.length && <Empty title="No hay dispositivos activados" />}</>}
      {modal && (['rule', 'exception'].includes(modal.kind) ? <ScheduleEditor key={`${modal.kind}-${modal.record?.id || modal.employeeId || ''}`} {...{ modal, state, unit, command, refresh }} close={() => setModal(null)} /> : <LiveEditor key={`${modal.kind}-${modal.record?.id || modal.employeeId || ''}`} {...{ modal, state, unit, command, refresh }} close={() => setModal(null)} />)}
      {row && <AttendanceDetail {...{ row, state, open }} canCorrect={can('personnel.fichajes.audit')} zone={row.schedule.timeZone || unit.timeZone} close={() => setRow(null)} />}
      </>}
    </>}
    {!hrAvailable && <details className="per-info"><summary>Funciones futuras</summary><p>Incidencias, ausencias, documentos, nóminas y WhatsApp: próximamente. No guardan datos en esta versión.</p></details>}
  </section>;
}
export default function ProductionPersonnelApp({ tabActiva = 'Hoy' }) {
  const { activeOrganization, activeOperationalUnit, availableOperationalUnits, can, switchOperationalUnit } = useAuth();
  const requestedUnit = useRef('');
  useEffect(() => {
    if (!activeOrganization || activeOperationalUnit || availableOperationalUnits?.length !== 1) return;
    const key = `${activeOrganization.id}:${availableOperationalUnits[0].id}`;
    if (requestedUnit.current === key) return;
    requestedUnit.current = key;
    switchOperationalUnit(availableOperationalUnits[0].id);
  }, [activeOrganization, activeOperationalUnit, availableOperationalUnits, switchOperationalUnit]);
  if (!activeOrganization || !personnelTabAllowed(tabActiva, can)) return <p role="alert">Acceso restringido a esta sección de Personal.</p>;
  return <Session key={`${activeOrganization.id}:${activeOperationalUnit?.id || ''}`} org={activeOrganization} activeUnit={activeOperationalUnit} units={availableOperationalUnits || []} tab={tabActiva} can={can} />;
}
