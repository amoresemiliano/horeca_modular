import { useEffect, useRef, useState } from 'react';
import { deviceRequest } from './deviceClient';
import HrEmployee from './hr/HrEmployee';
import PushOptIn from './notifications/PushOptIn';
import './punch.css';

const errors = { OFFLINE: 'No hay conexión. No se pudo registrar el fichaje.', PIN_REJECTED: 'No se ha podido validar el PIN. Compruébalo o espera un minuto.', INVALID_DEVICE: 'Este dispositivo no está activado o ha sido revocado. Solicita una nueva activación.', DUPLICATE_PUNCH: 'El fichaje anterior ya está registrado. Espera unos segundos.', SERVER_NOT_CONFIGURED: 'El servicio de fichaje aún no está habilitado.' };
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function InstallPwa() {
  const [installed, setInstalled] = useState(isStandalone);
  const [install, setInstall] = useState(null);
  const [showHelp, setShowHelp] = useState(false);
  const [prompting, setPrompting] = useState(false);
  useEffect(() => {
    const mode = window.matchMedia('(display-mode: standalone)');
    const onPrompt = event => { event.preventDefault(); setInstall(event); };
    const onInstalled = () => { setInstalled(true); setInstall(null); setShowHelp(false); };
    const onModeChange = () => { if (isStandalone()) onInstalled(); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    mode.addEventListener?.('change', onModeChange);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      mode.removeEventListener?.('change', onModeChange);
    };
  }, []);
  async function download() {
    if (!install) { setShowHelp(value => !value); return; }
    setPrompting(true); setInstall(null);
    try {
      await install.prompt();
      const choice = await install.userChoice;
      if (choice?.outcome !== 'accepted') setShowHelp(true);
    } catch { setShowHelp(true); }
    finally { setPrompting(false); }
  }
  if (installed) return null;
  return <div className="punch-install">
    <button className="punch-install-button" type="button" disabled={prompting} onClick={download}
      aria-expanded={install ? undefined : showHelp} aria-controls="punch-install-help">
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>
      Descargar aplicación
    </button>
    <div id="punch-install-help" className="punch-install-help" hidden={!showHelp}>
      <p><strong>iPhone:</strong> abre el enlace en Safari, toca Compartir y elige Añadir a pantalla de inicio.</p>
      <p><strong>Android:</strong> abre el enlace en Chrome, toca el menú ⋮ y elige Instalar aplicación o Añadir a pantalla de inicio.</p>
      <p>Si recibiste el enlace por WhatsApp, ábrelo en el navegador indicado.</p>
    </div>
  </div>;
}


export default function PunchApp() {
  const [session, setSession] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(true);
  const [pin, setPin] = useState(''), [result, setResult] = useState(null), [note, setNote] = useState(null), [hrAvailable, setHrAvailable] = useState(false);
  const pinReady = pin.length === 4;
  const input = useRef(null), pending = useRef(false), requestId = useRef(sessionStorage.getItem('personnel-pending-request')), lastPin = useRef(null);
  const fail = err => setError(errors[err.message] || 'No se pudo completar la operación. Vuelve a intentarlo.');
  useEffect(() => {
    let active = true;
    const token = new URLSearchParams(location.hash.slice(1)).get('activate');
    if (location.hash) history.replaceState(null, '', '/personal/fichaje/');
    const ready = async () => {
      try { if (token) await deviceRequest('activate', { token }); const context = await deviceRequest('session'); if (active) setSession(context); }
      catch (err) { if (active) fail(err); }
      finally { if (active) setBusy(false); }
    };
    ready(); return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    if (!session || (!result && !pinReady)) return () => { active = false; };
    fetch('/api/personnel-hr', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'support' }) })
      .then(r => r.ok ? r.json() : null).then(value => { if (active) setHrAvailable(value?.available === true); }).catch(() => { if (active) setHrAvailable(false); });
    return () => { active = false; };
  }, [session, result, pinReady]);
  useEffect(() => {
    if (!result && pin.length !== 4) return;
    const timeout = setTimeout(() => { if (pending.current) return; setResult(null); setNote(null); setPin(''); setError(''); setHrAvailable(false); input.current?.focus(); }, 120000);
    return () => clearTimeout(timeout);
  }, [result, pin]);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) { setPin(''); setResult(null); setNote(null); setHrAvailable(false); setError(''); }
    };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, []);
  function lock() { setPin(''); setResult(null); setNote(null); setHrAvailable(false); setError(''); input.current?.focus(); }
  function enter(value) {
    if (pending.current || result || !session) return;
    setPin(value.replace(/\D/g, '').slice(0, 4)); setError('');
  }
  async function punch() {
    if (pending.current || result || !session || pin.length !== 4) return;
    const digits = pin;
    pending.current = true; setBusy(true); setError('');
    if (!requestId.current || (lastPin.current && lastPin.current !== digits)) requestId.current = crypto.randomUUID();
    sessionStorage.setItem('personnel-pending-request', requestId.current);
    lastPin.current = digits;
    try {
      const response = await deviceRequest('punch', { pin: digits, requestId: requestId.current });
      setResult(response); requestId.current = null; lastPin.current = null; sessionStorage.removeItem('personnel-pending-request');
    } catch (err) {
      fail(err);
      if (err.message === 'INVALID_DEVICE') setSession(null);
      if (['PIN_REJECTED', 'INVALID_DEVICE', 'DUPLICATE_PUNCH', 'DENIED', 'INVALID_INPUT', 'SERVER_NOT_CONFIGURED', 'METHOD_NOT_ALLOWED'].includes(err.message)) { requestId.current = null; lastPin.current = null; sessionStorage.removeItem('personnel-pending-request'); }
    } finally { setPin(''); pending.current = false; setBusy(false); }
  }
  const formatTime = instant => new Intl.DateTimeFormat('es-ES', { timeZone: session.timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(instant));
  return <main className="punch-app">
    <div className="punch-brand"><img src="/personal/fichaje/maravillas-logo.png" alt="Taquería Maravillas by El Criollo" width="720" height="454" /></div>
    <InstallPwa />
    <section className="punch-panel" aria-label={result ? 'Fichaje registrado' : 'Acceso de personal'}>
      {result ? <>
        <div className="punch-success" role="status"><span className="punch-success-icon" aria-hidden="true">✓</span><h1>Hola, {result.firstName}</h1><h2>{result.kind === 'IN' ? 'Entrada registrada' : 'Salida registrada'}</h2><p className="punch-time">{formatTime(result.occurredAt)}</p></div>
        {note === null ? <button className="punch-secondary" onClick={() => setNote('')}>Añadir observación</button> : <form onSubmit={async e => { e.preventDefault(); if (pending.current) return; pending.current = true; try { await deviceRequest('observe', { punchId: result.id, observation: note }); setNote(null); } catch (err) { fail(err); } finally { pending.current = false; } }}><label>Observación<textarea autoFocus required maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></label><div className="punch-actions"><button type="submit">Guardar observación</button><button type="button" onClick={() => setNote(null)}>Cancelar</button></div></form>}
        <div className="punch-tools">{hrAvailable && <HrEmployee />}<PushOptIn /></div>
        <button className="punch-secondary" onClick={lock}>Cerrar sesión</button>
      </> : <>
        <h1>Bienvenido</h1>
        {session && !pinReady ? <h2 className="punch-caption">Introduce tu PIN</h2> : !session ? <p className="punch-caption">{busy ? 'Comprobando dispositivo…' : 'Este móvil necesita vincularse antes de fichar.'}</p> : null}
        {session && !pinReady && <>
          <label className="punch-hidden" htmlFor="punch-pin">PIN de cuatro dígitos</label>
          <input ref={input} id="punch-pin" type="password" inputMode="numeric" autoComplete="off" disabled={busy} maxLength={4} value={pin} onChange={e => enter(e.target.value)} />
          <div className="punch-dots" aria-hidden="true">{[0,1,2,3].map(i => <span className={pin.length > i ? 'filled' : ''} key={i} />)}</div>
          <div className="punch-keypad">{['1','2','3','4','5','6','7','8','9','Borrar','0','←'].map(key => <button type="button" disabled={busy} key={key} aria-label={key === '←' ? 'Borrar último dígito' : key} onClick={() => enter(key === 'Borrar' ? '' : key === '←' ? pin.slice(0,-1) : pin+key)}>{key}</button>)}</div>
        </>}
        {session && pinReady && <div className="punch-confirm">
          <button type="button" className="punch-primary" disabled={busy} onClick={punch}>{busy ? 'Registrando…' : 'Fichar'}</button>
          <p>El PIN se validará cuando pulses Fichar.</p>
          <button className="punch-secondary" disabled={busy} onClick={lock}>Cambiar PIN</button>
          <div className="punch-tools">{hrAvailable && <HrEmployee />}<PushOptIn /></div>
        </div>}
      </>}
      {error && <p className="punch-error" role="alert">{error}</p>}
    </section>
  </main>;
}
