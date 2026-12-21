import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getBaseUrl, loadConfig, setBaseUrl, setSession, setUnauthorizedHandler } from './api';

type State = { ready: boolean; baseUrl: string; authed: boolean };
type Ctx = State & {
  login: (baseUrl: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};
const AuthCtx = createContext<Ctx>(null as any);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [st, setSt] = useState<State>({ ready: false, baseUrl: '', authed: false });

  useEffect(() => {
    setUnauthorizedHandler(() => setSt((s) => ({ ...s, authed: false })));
    (async () => {
      const { baseUrl, session } = await loadConfig();
      let authed = false;
      if (baseUrl && session) {
        try { await api('GET', '/me'); authed = true; } catch { authed = false; }
      }
      setSt({ ready: true, baseUrl, authed });
    })();
  }, []);

  const login = useCallback(async (url: string, password: string) => {
    await setBaseUrl(url);
    await api('POST', '/login', { password });
    setSt({ ready: true, baseUrl: getBaseUrl(), authed: true });
  }, []);

  const logout = useCallback(async () => {
    try { await api('POST', '/logout'); } catch {}
    await setSession('');
    setSt((s) => ({ ...s, authed: false }));
  }, []);

  return <AuthCtx.Provider value={{ ...st, login, logout }}>{children}</AuthCtx.Provider>;
}
