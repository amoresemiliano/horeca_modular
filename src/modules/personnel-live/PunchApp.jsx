import { useEffect, useRef, useState } from 'react';
import { deviceRequest } from './deviceClient';
import './punch.css';

const errors = {
  OFFLINE: 'No hay conexión. No se pudo confirmar la operación.',
  PIN_REJECTED: 'No se ha podido validar el PIN. Compruébalo o consulta con administración.',
  DUPLICATE_PUNCH: 'El fichaje anterior ya está registrado. Espera unos segundos.',
  SERVER_NOT_CONFIGURED: 'El servicio de fichaje aún no está habilitado.',
  PWA_NOT_CONFIGURED: 'El acceso por PIN todavía no está habilitado para esta unidad.'
};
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



// Embedding independent authenticated applications is restricted to explicit test builds
// until a PIN-bound session exchange and sign-out are verified in every module.
const embedPreview = import.meta.env.VITE_PERSONNEL_MODULE_EMBED_PREVIEW === 'true';
const moduleLinks = [
  { key: 'compras', label: 'Compras', icon: 'shopping', href: 'https://vegendigital.com/sistemas/comprasWS/' },
  { key: 'finanzas', label: 'Finanzas', icon: 'finance', href: 'https://ecfinanzas-alpha.vercel.app/' },
  { key: 'personal', label: 'Personal', icon: 'people', href: '/?module=Personal&section=Hoy' }
];
// Embedded finance receives a grant only after a handshake from the exact frame.
const financeEmbeddedUrl = () => {
  if (!embedPreview) return null;
  if (window.location.origin === 'https://horecamodular-git-feature-pwa-mobile-ux-vegen-s-projects.vercel.app')
    return 'https://ecfinanzas-git-feature-pwa-mobile-ux-vegen-s-projects.vercel.app/?pwa=1';
  if (window.location.origin === 'https://horecamodular.vercel.app')
    return 'https://ecfinanzas-alpha.vercel.app/?pwa=1';
  return null;
};
function FinanceFrame({ src }) {
  const frame = useRef(null), [status, setStatus] = useState('loading');
  const origin = new URL(src).origin;
  useEffect(() => {
    let active = true, requested = false, accepted = false;
    const hello = () => frame.current?.contentWindow?.postMessage({type:'maravillas:hello',module:'finanzas'},origin);
    const onMessage = async event => {
      if (!active || event.source !== frame.current?.contentWindow || event.origin !== origin ||
          event.data?.type !== 'maravillas:ready' || event.data?.module !== 'finanzas' || requested) return;
      requested=true;accepted=true;
      try {
        const ticket=await deviceRequest('module.open',{module:'finanzas'});
        if(!active)return;
        frame.current?.contentWindow?.postMessage({type:'maravillas:grant',module:'finanzas',grant:ticket.grant,expiresAt:ticket.expiresAt},origin);
        setStatus('ready');
      }catch{
        if(!active)return;
        frame.current?.contentWindow?.postMessage({type:'maravillas:denied',module:'finanzas'},origin);
        setStatus('denied');
      }
    };
    window.addEventListener('message',onMessage);
    hello();
    const ping=setInterval(()=>{if(!accepted)hello()},1000);
    const timeout=setTimeout(()=>{if(!accepted){clearInterval(ping);setStatus('unavailable')}},15000);
    return ()=>{active=false;clearInterval(ping);clearTimeout(timeout);window.removeEventListener('message',onMessage)};
  },[origin,src]);
  return <>
    {status==='loading'&&<p className="punch-module-status" role="status">Conectando Finanzas…</p>}
    {status==='unavailable'&&<p className="punch-module-status" role="alert">El módulo no está disponible dentro de la app. Volvé a Inicio e inténtalo nuevamente.</p>}
    {status==='denied'&&<p className="punch-module-status" role="alert">No se pudo autorizar el acceso a Finanzas.</p>}
    <iframe ref={frame} title="Finanzas" src={src} hidden={status!=='ready'}
      sandbox="allow-scripts allow-same-origin allow-forms allow-downloads" referrerPolicy="no-referrer" />
  </>;
}

function ModuleIcon({ kind }) {
  return <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {kind === 'shopping' ? <><path d="M3 3h2l2.3 12h12l2-8H6"/><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/></> :
      kind === 'finance' ? <><path d="M3 3v18h18M7 15l4-4 4 3 5-7M16 7h4v4"/></> :
      <><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6M17 15a4 4 0 0 1 4 4v1"/></>}
  </svg>;
}
function messageFor(result) {
  if (result.varianceMinutes === null || result.varianceMinutes === undefined) return 'No hay un horario programado asociado a este fichaje.';
  const difference = result.varianceMinutes;
  if (difference === 0) return 'Has fichado en el horario correcto.';
  const amount = Math.abs(difference);
  return `Has fichado ${amount} ${amount === 1 ? 'minuto' : 'minutos'} ${difference < 0 ? 'antes' : 'después'} del horario previsto.`;
}
export default function PunchApp() {
  const [pin, setPin] = useState(''), [identity, setIdentity] = useState(null), [result, setResult] = useState(null);
  const [activeModule, setActiveModule] = useState('inicio');
  const [openedModules, setOpenedModules] = useState([]);
  function openModule(key) {
    setActiveModule(key);
    if (key !== 'inicio') setOpenedModules(previous => previous.includes(key) ? previous : [...previous, key]);
  }
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const input = useRef(null), pending = useRef(false), epoch = useRef(0);
  const requestId = useRef(null);
  function lock() {
    epoch.current += 1;
    // Clear the visible state immediately; server-side logout revokes every grant.
    void deviceRequest('module.logout').catch(() => {});
    setActiveModule('inicio'); setOpenedModules([]); setPin(''); setIdentity(null); setResult(null); setError('');
    input.current?.focus();
  }
  useEffect(() => {
    // Strip legacy activation fragments; the common PWA link no longer needs one.
    if (location.hash) history.replaceState(null, '', '/personal/fichaje/');
  }, []);
  useEffect(() => {
    if (!identity) return;
    // Preserve the open view while switching apps, but enforce the absolute,
    // server-issued session expiration even after a suspended mobile tab resumes.
    const deadline = Date.now() + Math.min((identity.sessionExpiresIn || 120) * 1000, 900000);
    const expire = () => { if (Date.now() >= deadline) lock(); };
    const timer = setTimeout(lock, deadline - Date.now());
    document.addEventListener('visibilitychange', expire);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', expire); };
  }, [identity]);
  const fail = err => setError(errors[err.message] || 'No se pudo confirmar la operación. Vuelve a intentarlo.');
  async function identify(digits) {
    if (pending.current) return;
    const current = epoch.current;
    pending.current = true; setBusy(true); setError('');
    try {
      const verified = await deviceRequest('identify', { pin: digits });
      if (current === epoch.current) setIdentity(verified);
      else await deviceRequest('module.logout').catch(() => {});
    } catch (err) {
      if (current === epoch.current) { setPin(''); fail(err); }
    } finally { pending.current = false; setBusy(false); }
  }
  function enter(value) {
    if (pending.current || identity) return;
    const digits = value.replace(/\D/g, '').slice(0,4);
    setPin(digits); setError('');
    if (digits.length === 4) void identify(digits);
  }
  async function punch() {
    if (!identity || result || pin.length !== 4 || pending.current) return;
    const current = epoch.current;
    pending.current = true; setBusy(true); setError('');
    if (!requestId.current) {
      requestId.current = sessionStorage.getItem('personnel-pwa-pending') || crypto.randomUUID();
      sessionStorage.setItem('personnel-pwa-pending', requestId.current);
    }
    try {
      const answer = await deviceRequest('pwaPunch', { pin, requestId: requestId.current });
      sessionStorage.removeItem('personnel-pwa-pending'); requestId.current = null;
      if (current === epoch.current) { setResult(answer); setPin(''); }
    } catch (err) {
      if (['PIN_REJECTED','DUPLICATE_PUNCH','DENIED','INVALID_INPUT','PWA_NOT_CONFIGURED','SERVER_NOT_CONFIGURED'].includes(err.message)) {
        sessionStorage.removeItem('personnel-pwa-pending'); requestId.current = null;
      }
      if (current === epoch.current) {
        if (err.message === 'PIN_REJECTED') lock();
        fail(err);
      }
    } finally { pending.current = false; setBusy(false); }
  }
  const formatTime = instant => new Intl.DateTimeFormat('es-ES',{timeZone: result?.timeZone || identity?.timeZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(instant));
  const permittedModules = moduleLinks.filter(m=>identity?.modules?.includes(m.key));
  const embedded = !!identity && activeModule !== 'inicio';
  return <main className={'punch-app' + (identity ? ' punch-authenticated' : '') + (embedded ? ' punch-embedded' : '')}>
    <div hidden={embedded} className="punch-brand punch-brand-maravillas"><img src="/personal/fichaje/maravillas-logo.png" alt="Taquería Maravillas" width="720" height="454" /></div>
    {!embedded && <InstallPwa />}
    <section hidden={embedded} className="punch-panel" aria-label={identity ? 'Menú personal' : 'Acceso de personal'}>
      {!identity ? <>
        <h1>Bienvenido</h1>
        <h2 className="punch-caption">Introduce tu PIN</h2>
        <label className="punch-hidden" htmlFor="punch-pin">PIN de cuatro dígitos</label>
        <input ref={input} id="punch-pin" type="password" inputMode="numeric" autoComplete="off" disabled={busy} maxLength={4} value={pin} onChange={e=>enter(e.target.value)} />
        <div className="punch-dots" aria-hidden="true">{[0,1,2,3].map(i=><span className={pin.length>i?'filled':''} key={i}/>)}</div>
        <div className="punch-keypad">{['1','2','3','4','5','6','7','8','9','Borrar','0','←'].map(key=><button type="button" disabled={busy} key={key} aria-label={key==='←'?'Borrar último dígito':key} onClick={()=>enter(key==='Borrar'?'':key==='←'?pin.slice(0,-1):pin+key)}>{key}</button>)}</div>
        {busy&&<p role="status" className="punch-caption">Comprobando PIN…</p>}
      </> : <>
        <h1>Hola, {identity.firstName}</h1>
        {!result ? <button type="button" className="punch-primary punch-clock" disabled={busy} onClick={punch}><svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9"/><path strokeLinecap="round" d="M12 7v5l3 2"/></svg>{busy?'Registrando…':'Fichar'}</button> :
        <div className="punch-success" role="status"><span className="punch-success-icon" aria-hidden="true">✓</span><h2>{result.kind==='IN'?'Entrada registrada':'Salida registrada'}</h2><p className="punch-time">{formatTime(result.occurredAt)}</p><p className="punch-variance">{messageFor(result)}</p>{result.expectedAt&&<p className="punch-caption">Horario previsto: {formatTime(result.expectedAt)}</p>}</div>}
        <div className="punch-menu">{permittedModules.map(m=><button key={m.key} type="button" onClick={()=>openModule(m.key)}><ModuleIcon kind={m.icon}/><span>{m.label}</span><span aria-hidden="true" className="punch-chevron">›</span></button>)}</div>
        <button type="button" className="punch-secondary" disabled={busy} onClick={lock}>Cerrar sesión</button>
      </>}
      {error&&<p className="punch-error" role="alert">{error}</p>}
      {!identity && error && <a className="punch-secondary" href="/personal/fichaje/?legacy=1">Usar acceso anterior</a>}
    </section>
    {identity && permittedModules.filter(m => openedModules.includes(m.key)).map(m => <section key={m.key} className="punch-module" hidden={activeModule !== m.key} aria-label={m.label}>
      {m.key === 'finanzas' && financeEmbeddedUrl() ? <FinanceFrame src={financeEmbeddedUrl()} /> : <div className="punch-module-notice"><h2>{m.label}</h2><p>El acceso integrado todavía está en preparación. Puedes abrir el módulo con su acceso habitual.</p></div>}
      <a className="punch-module-fallback" href={m.href} target="_blank" rel="noopener noreferrer">Abrir {m.label} si no se muestra correctamente</a>
    </section>)}
    {identity && permittedModules.length > 0 && <nav className="punch-bottom-nav" aria-label="Navegación de Maravillas">
      <button type="button" aria-current={activeModule === 'inicio' ? 'page' : undefined} onClick={()=>openModule('inicio')}><span aria-hidden="true">⌂</span>Inicio</button>
      {permittedModules.map(m=><button key={m.key} type="button" aria-current={activeModule === m.key ? 'page' : undefined} onClick={()=>openModule(m.key)}><ModuleIcon kind={m.icon}/>{m.label}</button>)}
    </nav>}
  </main>;
}
