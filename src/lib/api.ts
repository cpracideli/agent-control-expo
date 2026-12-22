import { storage } from './storage';

// Cliente da API do bridge: `${baseUrl}/api/...`, autenticado via `Authorization: Bearer <token>`.
// O token de sessão (HMAC assinado) vem de POST /api/auth/exchange ou POST /api/login e fica no SecureStore.
export class ApiError extends Error {
  status: number;
  data: any;
  constructor(message: string, status: number, data: any = null) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

const TOKEN_KEY = 'acp_token';
const LEGACY_SESSION_KEY = 'acp_session';

let baseUrl = '';
let session = '';
let onUnauthorized: () => void = () => {};
let unauthorizedInFlight = false;

export const setUnauthorizedHandler = (fn: () => void) => {
  onUnauthorized = fn;
};

export function notifyUnauthorized() {
  if (unauthorizedInFlight) return;
  unauthorizedInFlight = true;
  try {
    onUnauthorized();
  } finally {
    unauthorizedInFlight = false;
  }
}

export const getBaseUrl = () => baseUrl;
export const getSession = () => session;
export const getToken = () => session;

function normalizeBaseUrl(url: string): string {
  let out = url.trim().replace(/\/+$/, '');
  if (out && !/^https?:\/\//.test(out)) out = 'https://' + out;
  return out;
}

export async function loadConfig() {
  baseUrl = (await storage.get('acp_base_url')) || '';
  session = (await storage.get(TOKEN_KEY)) || '';
  if (!session) {
    // Migração suave de instalações antigas que salvavam em acp_session.
    const legacy = await storage.get(LEGACY_SESSION_KEY);
    if (legacy) {
      session = legacy;
      await storage.set(TOKEN_KEY, legacy);
      await storage.del(LEGACY_SESSION_KEY);
    }
  }
  return { baseUrl, session };
}

export function setBaseUrlMemory(url: string): string {
  baseUrl = normalizeBaseUrl(url);
  return baseUrl;
}

export async function setBaseUrl(url: string, persist = true): Promise<string> {
  baseUrl = normalizeBaseUrl(url);
  if (persist) await storage.set('acp_base_url', baseUrl);
  return baseUrl;
}

export async function setSession(value: string) {
  session = value;
  if (value) {
    await storage.set(TOKEN_KEY, value);
  } else {
    await storage.del(TOKEN_KEY);
    await storage.del(LEGACY_SESSION_KEY);
  }
}

export const setToken = setSession;

export const authHeaders = (): Record<string, string> =>
  session ? { Authorization: `Bearer ${session}` } : {};

// Anexa `?token=` (ou `&token=`) para conexões WebSocket que não aceitam header Authorization no cliente.
export function appendTokenQuery(url: string, token: string = session): string {
  if (!token) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}token=${encodeURIComponent(token)}`;
}

// Monta URL WebSocket absoluta (ws:// ou wss://) sobre o baseUrl já com `?token=`.
export function wsUrl(path: string, token: string = session): string {
  const wsBase = baseUrl.replace(/^http/i, 'ws');
  const full = path.startsWith('/') ? `${wsBase}${path}` : `${wsBase}/${path}`;
  return appendTokenQuery(full, token);
}

export async function api<T = any>(
  method: string,
  path: string,
  body?: unknown,
  extra?: Record<string, string>,
): Promise<T> {
  const headers: Record<string, string> = { ...authHeaders(), ...(extra || {}) };
  if (body !== undefined && body !== null) headers['Content-Type'] = 'application/json';
  const r = await fetch(baseUrl + '/api' + path, {
    method,
    headers,
    body: body !== undefined && body !== null ? JSON.stringify(body) : undefined,
    credentials: 'omit',
  });
  const text = await r.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (r.status === 401 && path !== '/login' && path !== '/auth/exchange') notifyUnauthorized();
  if (!r.ok) throw new ApiError((data && data.error) || `Erro ${r.status}`, r.status, data);
  return data as T;
}

export const get = <T = any>(p: string) => api<T>('GET', p);
export const post = <T = any>(p: string, b?: unknown) => api<T>('POST', p, b ?? {});
export const patch = <T = any>(p: string, b?: unknown) => api<T>('PATCH', p, b);
export const put = <T = any>(p: string, b?: unknown) => api<T>('PUT', p, b);
export const del = <T = any>(p: string, b?: unknown) => api<T>('DELETE', p, b);
