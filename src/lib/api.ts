import { storage } from './storage';

// Mesma API do painel web: `${baseUrl}/api/...`, sessão por cookie `acp_session`.
// No nativo guardamos o cookie manualmente (SecureStore) e o enviamos no header Cookie.
export class ApiError extends Error {
  status: number;
  data: any;
  constructor(message: string, status: number, data: any = null) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

let baseUrl = '';
let session = '';
let onUnauthorized: () => void = () => {};

export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };
export const getBaseUrl = () => baseUrl;
export const getSession = () => session;

export async function loadConfig() {
  baseUrl = (await storage.get('acp_base_url')) || '';
  session = (await storage.get('acp_session')) || '';
  return { baseUrl, session };
}
export async function setBaseUrl(url: string) {
  baseUrl = url.trim().replace(/\/+$/, '');
  if (baseUrl && !/^https?:\/\//.test(baseUrl)) baseUrl = 'https://' + baseUrl;
  await storage.set('acp_base_url', baseUrl);
}
export async function setSession(value: string) {
  session = value;
  if (value) await storage.set('acp_session', value); else await storage.del('acp_session');
}

export const authHeaders = (): Record<string, string> => (session ? { Cookie: `acp_session=${session}` } : {});

export async function api<T = any>(method: string, path: string, body?: unknown, extra?: Record<string, string>): Promise<T> {
  const headers: Record<string, string> = { ...authHeaders(), ...(extra || {}) };
  if (body !== undefined && body !== null) headers['Content-Type'] = 'application/json';
  const r = await fetch(baseUrl + '/api' + path, {
    method,
    headers,
    body: body !== undefined && body !== null ? JSON.stringify(body) : undefined,
    credentials: 'omit',
  });
  const sc = r.headers.get('set-cookie');
  const m = sc && /acp_session=([^;,\s]*)/.exec(sc);
  if (m) await setSession(/Max-Age=0/i.test(sc!) ? '' : m[1]);
  const text = await r.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (r.status === 401 && path !== '/login') onUnauthorized();
  if (!r.ok) throw new ApiError((data && data.error) || `Erro ${r.status}`, r.status, data);
  return data as T;
}

export const get = <T = any>(p: string) => api<T>('GET', p);
export const post = <T = any>(p: string, b?: unknown) => api<T>('POST', p, b ?? {});
export const patch = <T = any>(p: string, b?: unknown) => api<T>('PATCH', p, b);
export const put = <T = any>(p: string, b?: unknown) => api<T>('PUT', p, b);
export const del = <T = any>(p: string, b?: unknown) => api<T>('DELETE', p, b);
