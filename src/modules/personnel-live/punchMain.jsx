import { createRoot } from 'react-dom/client';
// Preserve existing activation links and the legacy attendance path while transitioning to PIN-only enrollment.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/personal/fichaje/sw.js', { scope: '/personal/fichaje/' }).catch(() => {});
const legacy = new URLSearchParams(location.search).get('legacy') === '1' || new URLSearchParams(location.hash.slice(1)).has('activate');
const Entry = legacy ? import('./LegacyPunchApp') : import('./PunchApp');
Entry.then(({ default: App }) => createRoot(document.getElementById('root')).render(<App />));
