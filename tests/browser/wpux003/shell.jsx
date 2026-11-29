import { createRoot } from 'react-dom/client';
import { AuthProvider, useAuth } from '../../../src/context/AuthContext';
import MainLayout from '../../../src/components/MainLayout';
import '../../../src/index.css';
function App() { const {loading,user}=useAuth(); return loading ? <p>Cargando…</p> : user ? <MainLayout /> : <p>Sesión cerrada</p>; }
createRoot(document.getElementById('root')).render(<AuthProvider><App /></AuthProvider>);
