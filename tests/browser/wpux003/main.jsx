import { createRoot } from 'react-dom/client';
import { AuthProvider, useAuth } from '../../../src/context/AuthContext';
function Probe() {
  const a = useAuth();
  window.authProbe = a;
  return <div><span data-testid="user">{a.user?.id || '-'}</span><span data-testid="org">{a.activeOrganization?.id || '-'}</span><span data-testid="unit">{a.activeOperationalUnit?.id || '-'}</span><span data-testid="scope">{a.navigationScope}</span><button onClick={() => a.switchOrganization('org')}>Org</button><button onClick={() => a.switchOperationalUnit('unit')}>Unit</button><button onClick={() => a.switchOrganization('')}>Platform</button><button onClick={() => a.logout()}>Logout</button></div>;
}
createRoot(document.getElementById('root')).render(<AuthProvider><Probe /></AuthProvider>);
