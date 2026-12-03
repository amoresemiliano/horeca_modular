import { useState, useRef, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
const storageKey = userId => `horeca-personnel-ui-v1:${userId}`;
function readContext(userId) {
  try { return userId ? JSON.parse(localStorage.getItem(storageKey(userId)) || '{}') : {}; } catch { return {}; }
}
function saveContext(userId, patch) {
  if (!userId) return;
  try { localStorage.setItem(storageKey(userId), JSON.stringify({ ...readContext(userId), ...patch })); } catch { /* Storage may be unavailable. */ }
}

// UI preferences only. Mounted only after normal organization/unit authorization.
export function usePersonnelUi(name, initial) {
  const { user, activeOrganization, activeOperationalUnit } = useAuth();
  const key = `${activeOrganization?.id || ''}:${activeOperationalUnit?.id || ''}:${name}`;
  const load = () => readContext(user?.id).personnelUi?.[key] ?? (typeof initial === 'function' ? initial() : initial);
  const [stored, setStored] = useState(() => ({ key, value: load() }));
  const value = stored.key === key ? stored.value : load();
  const current = useRef(null);
  current.current = { key, value, userId:user?.id };
  const setValue = useCallback(update => {
    const {key,value,userId} = current.current;
    const next = typeof update === 'function' ? update(value) : update;
    if (Object.is(next,value)) return;
    current.current.value = next;
    setStored({ key, value: next });
    saveContext(userId, { personnelUi: { ...readContext(userId).personnelUi, [key]: next } });
  },[]);
  return [value, setValue];
}
