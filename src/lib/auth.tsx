import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { api, getBaseUrl, loadConfig, setBaseUrl, setSession, setUnauthorizedHandler } from './api';

WebBrowser.maybeCompleteAuthSession();

export type AuthUser = { email?: string; name?: string; picture?: string } | null;

type State = { ready: boolean; baseUrl: string; authed: boolean; user: AuthUser };
type Ctx = State & {
  login: (baseUrl: string, password: string) => Promise<void>;
  loginWithGoogle: (baseUrl: string) => Promise<boolean>;
  logout: () => Promise<void>;
};

const AuthCtx = createContext<Ctx>(null as any);
export const useAuth = () => useContext(AuthCtx);

function parseCallbackParams(rawUrl: string): { code: string; error: string } {
  try {
    const u = new URL(rawUrl);
    return {
      code: u.searchParams.get('code') || '',
      error: u.searchParams.get('error') || '',
    };
  } catch {
    const parsed = Linking.parse(rawUrl);
    const qp = parsed.queryParams || {};
    const pick = (v: unknown) => (Array.isArray(v) ? String(v[0] || '') : v ? String(v) : '');
    return { code: pick(qp.code), error: pick(qp.error) };
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [st, setSt] = useState<State>({ ready: false, baseUrl: '', authed: false, user: null });

  useEffect(() => {
    setUnauthorizedHandler(() => setSt((s) => ({ ...s, authed: false, user: null })));
    (async () => {
      const { baseUrl, session } = await loadConfig();
      let authed = false;
      let user: AuthUser = null;
      if (baseUrl && session) {
        try {
          const me = await api<{ email?: string; name?: string; picture?: string }>('GET', '/me');
          authed = true;
          if (me && (me.email || me.name || me.picture)) {
            user = { email: me.email, name: me.name, picture: me.picture };
          }
        } catch {
          authed = false;
        }
      }
      setSt({ ready: true, baseUrl, authed, user });
    })();
  }, []);

  const login = useCallback(async (url: string, password: string) => {
    await setBaseUrl(url);
    const res = await api<{ ok?: boolean; token?: string; email?: string; name?: string; picture?: string }>('POST', '/login', { password });
    if (!res?.token) throw new Error('Servidor não retornou token de sessão.');
    await setSession(res.token);
    const user: AuthUser = res.email || res.name ? { email: res.email, name: res.name, picture: res.picture } : null;
    setSt({ ready: true, baseUrl: getBaseUrl(), authed: true, user });
  }, []);

  const loginWithGoogle = useCallback(async (url: string): Promise<boolean> => {
    await setBaseUrl(url);
    const normalized = getBaseUrl();
    if (!normalized) throw new Error('Informe a URL do servidor.');

    const redirectUri = Linking.createURL('auth');
    const authUrl = `${normalized}/api/auth/google?app_redirect=${encodeURIComponent(redirectUri)}`;
    const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUri);

    if (result.type === 'cancel' || result.type === 'dismiss') return false;
    if (result.type !== 'success' || !result.url) {
      throw new Error('Autenticação com Google não concluída.');
    }

    const { code, error } = parseCallbackParams(result.url);
    if (error) throw new Error(error);
    if (!code) throw new Error('Código de autorização ausente no retorno.');

    const res = await api<{ ok?: boolean; token?: string; email?: string; name?: string; picture?: string }>(
      'POST',
      '/auth/exchange',
      { code },
    );
    if (!res?.token) throw new Error('Servidor não retornou token de sessão.');

    await setSession(res.token);
    const user: AuthUser = res.email || res.name ? { email: res.email, name: res.name, picture: res.picture } : null;
    setSt({ ready: true, baseUrl: normalized, authed: true, user });
    return true;
  }, []);

  const logout = useCallback(async () => {
    try { await api('POST', '/logout'); } catch {}
    await setSession('');
    setSt((s) => ({ ...s, authed: false, user: null }));
  }, []);

  return <AuthCtx.Provider value={{ ...st, login, loginWithGoogle, logout }}>{children}</AuthCtx.Provider>;
}
