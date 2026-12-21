import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { builtinPermissions, type PermissionSet } from '../../../shared/permissions';

const PermissionContext = createContext<PermissionSet>(builtinPermissions('worker'));

export function PermissionProvider({ children }: { children: ReactNode }) {
  const { token, view } = useAuth();
  const [permissions, setPermissions] = useState<PermissionSet>(builtinPermissions(view ?? 'worker'));

  useEffect(() => {
    if (!token || !view) {
      setPermissions(builtinPermissions('worker'));
      return;
    }
    let cancelled = false;
    void api<{ permissions: PermissionSet }>('/api/me/permissions', { token })
      .then((data) => { if (!cancelled) setPermissions(data.permissions); })
      .catch(() => { if (!cancelled) setPermissions(builtinPermissions(view)); });
    return () => { cancelled = true; };
  }, [token, view]);

  return <PermissionContext.Provider value={permissions}>{children}</PermissionContext.Provider>;
}

export function usePermissions(): PermissionSet {
  return useContext(PermissionContext);
}
