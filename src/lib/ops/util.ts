// Utilitários compartilhados das telas operacionais (Hoje, Board, Inbox, Overview, Status).
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { fetch as streamFetch } from 'expo/fetch';
import { api, authHeaders, get, getBaseUrl, notifyUnauthorized } from '@/lib/api';

export const enc = encodeURIComponent;

// ---------- formatação ----------
export const hhmm = (iso?: string) => {
  try {
    return iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
  } catch {
    return '';
  }
};
export const dateTime = (iso?: string) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
export const mmss = (s: number) => {
  const v = Math.max(0, Math.floor(s || 0));
  return Math.floor(v / 60) + ':' + String(v % 60).padStart(2, '0');
};
export const sameDay = (iso?: string) =>
  Boolean(iso) && new Date(iso!).toDateString() === new Date().toDateString();
export const localDay = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const dur = (ms: number) =>
  !ms
    ? '0 s'
    : ms >= 60000
      ? (ms / 60000).toFixed(1).replace(/[.,]0$/, '') + ' min'
      : Math.round(ms / 1000) + ' s';
export const ago = (t?: string | number) => {
  if (!t) return '';
  const s = Math.round((Date.now() - new Date(t).getTime()) / 1000);
  if (s < 60) return s + ' s';
  if (s < 3600) return Math.round(s / 60) + ' min';
  if (s < 86400) return Math.round(s / 3600) + ' h';
  return Math.round(s / 86400) + ' d';
};
export const agoLong = (iso?: string) => {
  if (!iso) return 'nunca';
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 60
    ? m + ' min atrás'
    : m < 2880
      ? Math.round(m / 60) + ' h atrás'
      : Math.round(m / 1440) + ' d atrás';
};
export const usd = (n: any) => {
  const v = Number(n) || 0;
  if (v > 0 && v < 0.0001) return '< $0.0001';
  return '$' + v.toFixed(v >= 1 ? 2 : 4);
};
export const chatIdParam = (chatId?: string) =>
  typeof chatId === 'string' && chatId.startsWith('web:') ? chatId.slice(4) : '';

// ---------- carregamento com polling ----------
// Equivalente ao useLoad do painel (interval em ms). Só faz polling com o app em primeiro plano.
export function useLoad<T>(fn: (() => Promise<T>) | null, deps: unknown[] = [], interval = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(Boolean(fn));
  const [refreshing, setRefreshing] = useState(false);
  const fnRef = useRef(fn);
  const alive = useRef(true);

  useEffect(() => {
    fnRef.current = fn;
  });

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const reload = useCallback(async (silent = true) => {
    if (!fnRef.current) return;
    if (!silent) setRefreshing(true);
    try {
      const r = await fnRef.current();
      if (alive.current) {
        setData(r);
        setError('');
      }
    } catch (e: any) {
      if (alive.current) setError(e?.message || 'Erro');
    } finally {
      if (alive.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    setLoading(Boolean(fnRef.current));
    void reload();
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!interval || interval <= 0) return undefined;
    const x = setInterval(() => {
      if (AppState.currentState === 'active') void reload();
    }, interval);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void reload();
    });
    return () => {
      clearInterval(x);
      sub.remove();
    };
  }, [reload, interval]);

  return { data, error, loading, refreshing, reload, refresh: () => reload(false), setData };
}

// Executa uma ação com estado "ocupado" por chave (útil para botões por item).
export function useAction(toast?: (t: string, k?: 'ok' | 'err') => void) {
  const [busy, setBusy] = useState('');
  const run = useCallback(
    async <R,>(key: string, fn: () => Promise<R>, okMsg?: string): Promise<R | undefined> => {
      setBusy(key);
      try {
        const r = await fn();
        if (okMsg) toast?.(okMsg, 'ok');
        return r === undefined ? (true as any) : r;
      } catch (e: any) {
        toast?.(e?.message || 'Erro', 'err');
        return undefined;
      } finally {
        setBusy('');
      }
    },
    [toast],
  );
  return [busy, run] as const;
}

// ---------- SSE (eventos globais da ponte: rascunhos, prompts, tarefas…) ----------
export type OpenSSEOptions = {
  onOpen?: () => void;
  onError?: () => void;
};

export function openSSE(
  url: string | (() => string),
  onEvent: (data: any) => void,
  opts?: OpenSSEOptions,
): { close: () => void } {
  let closed = false;
  let ctrl: AbortController | null = null;
  let retry = 1500;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let gen = 0;

  const scheduleRetry = (myGen: number) => {
    if (closed || myGen !== gen) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (!closed && myGen === gen) void connect();
    }, retry);
    retry = Math.min(retry * 2, 20000);
  };

  const connect = async () => {
    if (closed) return;
    const myGen = ++gen;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    const myCtrl = new AbortController();
    ctrl = myCtrl;
    try {
      const targetUrl = typeof url === 'function' ? url() : url;
      const r = await streamFetch(targetUrl, {
        headers: { Accept: 'text/event-stream', ...authHeaders() },
        signal: myCtrl.signal,
        credentials: 'omit',
      });
      if (r.status === 401) {
        closed = true;
        sub.remove();
        opts?.onError?.();
        notifyUnauthorized();
        return;
      }
      if (!r.ok || !r.body) throw new Error('SSE ' + r.status);
      retry = 1500;
      if (!closed && myGen === gen) opts?.onOpen?.();
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      while (!closed && myGen === gen) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true }).replace(/\r\n/g, '\n');
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const d = block
            .split('\n')
            .filter((l) => l.startsWith('data:'))
            .map((l) => l.slice(5).replace(/^ /, ''))
            .join('\n');
          if (d) {
            try {
              onEvent(JSON.parse(d));
            } catch {
              /* ping */
            }
          }
        }
      }
    } catch {
      if (!closed && myGen === gen) opts?.onError?.();
    }
    if (!closed && myGen === gen) {
      opts?.onError?.();
      scheduleRetry(myGen);
    }
  };

  const sub = AppState.addEventListener('change', (s) => {
    if (s === 'active' && !closed) {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      retry = 1500;
      try {
        ctrl?.abort();
      } catch {}
      void connect();
    }
  });

  void connect();

  return {
    close: () => {
      closed = true;
      gen += 1;
      sub.remove();
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      try {
        ctrl?.abort();
      } catch {}
    },
  };
}

// Assina o stream global (/bridge/web/events) e chama cb para tipos relevantes.
export function useBridgeEvents(types: string[], cb: (ev: any) => void) {
  const cbRef = useRef(cb);
  useEffect(() => {
    cbRef.current = cb;
  });
  const key = types.join(',');
  useEffect(() => {
    const set = new Set(key.split(','));
    const h = openSSE(
      () => getBaseUrl() + '/api/bridge/web/events',
      (ev) => {
        if (ev && set.has(ev.type)) cbRef.current(ev);
      },
    );
    return () => h.close();
  }, [key]);
}

export const reliabilityGet = async (fresh = false) => {
  try {
    const d = await get<any>('/reliability' + (fresh ? '?fresh=1' : ''));
    return d && Array.isArray(d.alerts)
      ? d
      : { available: false, healthy: true, severity: 'ok', alerts: [] };
  } catch {
    return { available: false, healthy: true, severity: 'ok', alerts: [] };
  }
};

export { api };
