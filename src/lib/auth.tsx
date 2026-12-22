import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import {
  api,
  getBaseUrl,
  loadConfig,
  setBaseUrl,
  setBaseUrlMemory,
  setSession,
  setUnauthorizedHandler,
} from './api';

WebBrowser.maybeCompleteAuthSession();

export type AuthUser = { email?: string; name?: string; picture?: string } | null;

type MeResponse = {
  ok?: boolean;
  email?: string;
  name?: string;
  picture?: string;
  coolify?: boolean;
};

type State = {
  ready: boolean;
  baseUrl: string;
  authed: boolean;
  user: AuthUser;
  coolify: boolean;
};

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

async function fetchMeBestEffort(fallbackUser: AuthUser): Promise<{ user: AuthUser; coolify: boolean }> {
  try {
    const me = await api<MeResponse>('GET', '/me');
    if (me && me.ok !== false) {
      const user: AuthUser =
        me.email || me.name || me.picture
          ? {
              email: me.email ?? fallbackUser?.email,
              name: me.name ?? fallbackUser?.name,
              picture: me.picture ?? fallbackUser?.picture,
            }
          : fallbackUser;
      return { user, coolify: Boolean(me.coolify) };
    }
  } catch {
    // Best-effort após login: mantém fallback.
  }
  return { user: fallbackUser, coolify: false };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [st, setSt] = useState<State>({
    ready: false,
    baseUrl: '',
    authed: false,
    user: null,
    coolify: false,
  });
  const unauthGuardRef = useRef(false);

  useEffect(() => {
    let alive = true;

    setUnauthorizedHandler(() => {
      if (unauthGuardRef.current) return;
      unauthGuardRef.current = true;
      void setSession('').finally(() => {
        unauthGuardRef.current = false;
      });
      if (alive) {
        setSt((s) =>
          s.authed || s.user || s.coolify ? { ...s, authed: false, user: null, coolify: false } : s,
        );
      }
    });

    (async () => {
      let baseUrl = '';
      let authed = false;
      let user: AuthUser = null;
      let coolify = false;
      try {
        const cfg = await loadConfig();
        baseUrl = cfg.baseUrl;
        if (cfg.baseUrl && cfg.session) {
          try {
            const me = await api<MeResponse>('GET', '/me');
            if (me && me.ok === false) {
              authed = false;
              await setSession('');
            } else {
              authed = true;
              coolify = Boolean(me?.coolify);
              if (me && (me.email || me.name || me.picture)) {
                user = { email: me.email, name: me.name, picture: me.picture };
              }
            }
          } catch (e: any) {
            authed = false;
            if (e?.status === 401) {
              await setSession('');
            }
          }
        }
      } catch {
        authed = false;
      } finally {
        if (alive) {
          setSt({ ready: true, baseUrl, authed, user, coolify });
        }
      }
    })();

    return () => {
      alive = false;
    };
  }, []);

  const login = useCallback(async (url: string, password: string) => {
    const prevUrl = getBaseUrl();
    const normalized = setBaseUrlMemory(url);
    if (!normalized) throw new Error('Informe a URL do servidor.');

    try {
      const res = await api<{
        ok?: boolean;
        token?: string;
        email?: string;
        name?: string;
        picture?: string;
      }>('POST', '/login', { password });
      if (!res?.token) throw new Error('Servidor não retornou token de sessão.');

      await setBaseUrl(normalized, true);
      await setSession(res.token);
      const initialUser: AuthUser =
        res.email || res.name || res.picture
          ? { email: res.email, name: res.name, picture: res.picture }
          : null;
      const { user, coolify } = await fetchMeBestEffort(initialUser);
      setSt({ ready: true, baseUrl: normalized, authed: true, user, coolify });
    } catch (e) {
      setBaseUrlMemory(prevUrl);
      throw e;
    }
  }, []);

  const loginWithGoogle = useCallback(async (url: string): Promise<boolean> => {
    const prevUrl = getBaseUrl();
    const normalized = setBaseUrlMemory(url);
    if (!normalized) throw new Error('Informe a URL do servidor.');

    try {
      const redirectUri = Linking.createURL('auth');
      const authUrl = `${normalized}/api/auth/google?app_redirect=${encodeURIComponent(redirectUri)}`;
      const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUri);

      if (result.type === 'cancel' || result.type === 'dismiss') {
        setBaseUrlMemory(prevUrl);
        return false;
      }
      if (result.type !== 'success' || !result.url) {
        throw new Error('Autenticação com Google não concluída.');
      }

      const { code, error } = parseCallbackParams(result.url);
      if (error) throw new Error(error);
      if (!code) throw new Error('Código de autorização ausente no retorno.');

      const res = await api<{
        ok?: boolean;
        token?: string;
        email?: string;
        name?: string;
        picture?: string;
      }>('POST', '/auth/exchange', { code });
      if (!res?.token) throw new Error('Servidor não retornou token de sessão.');

      await setBaseUrl(normalized, true);
      await setSession(res.token);
      const initialUser: AuthUser =
        res.email || res.name || res.picture
          ? { email: res.email, name: res.name, picture: res.picture }
          : null;
      const { user, coolify } = await fetchMeBestEffort(initialUser);
      setSt({ ready: true, baseUrl: normalized, authed: true, user, coolify });
      return true;
    } catch (e) {
      setBaseUrlMemory(prevUrl);
      throw e;
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await api('POST', '/logout');
    } catch {
      // Ignora erro de rede ao encerrar sessão.
    }
    await setSession('');
    setSt((s) => ({ ...s, authed: false, user: null, coolify: false }));
  }, []);

  return (
    <AuthCtx.Provider value={{ ...st, login, loginWithGoogle, logout }}>
      {children}
    </AuthCtx.Provider>
  );
}
