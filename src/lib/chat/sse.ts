// Cliente SSE (text/event-stream) via expo/fetch (streaming no iOS/Android/Web), com reconexão automática.
// O painel web usa EventSource, que não existe no React Native e não envia o header Authorization manual.
import { AppState } from 'react-native';
import { fetch as streamFetch } from 'expo/fetch';
import { authHeaders, notifyUnauthorized } from '@/lib/api';

export type SSEHandle = {
  close: () => void;
  /** Reconecta se a conexão estiver muda há mais tempo que o ping da ponte (20 s). */
  check: () => void;
};

// A ponte manda ": ping" a cada 20 s. Sem bytes por mais que isso, a conexão morreu sem avisar (troca de rede, proxy).
const STALE_CHECK_MS = 25000;
const STALE_WATCHDOG_MS = 50000;

export function openSSE(
  url: string,
  onEvent: (data: any) => void,
  opts: { onOpen?: () => void; onError?: (e: unknown) => void } = {},
): SSEHandle {
  let closed = false;
  let ctrl: AbortController | null = null;
  let retry = 1500;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let gen = 0;
  let lastByte = Date.now();

  const dispatch = (block: string) => {
    const data = block
      .split('\n')
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).replace(/^ /, ''))
      .join('\n');
    if (!data) return;
    try {
      onEvent(JSON.parse(data));
    } catch {
      /* evento não-JSON (ping) */
    }
  };

  const scheduleRetry = (myGen: number) => {
    if (closed || myGen !== gen) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (!closed && myGen === gen) void connect();
    }, retry);
    retry = Math.min(retry * 2, 15000);
  };

  const connect = async () => {
    if (closed) return;
    const myGen = ++gen;
    lastByte = Date.now();
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    const myCtrl = new AbortController();
    ctrl = myCtrl;
    try {
      const r = await streamFetch(url, {
        headers: { Accept: 'text/event-stream', ...authHeaders() },
        signal: myCtrl.signal,
        credentials: 'omit',
      });
      if (r.status === 401) {
        closed = true;
        sub.remove();
        clearInterval(watchdog);
        opts.onError?.(new Error('SSE 401'));
        notifyUnauthorized();
        return;
      }
      if (!r.ok || !r.body) throw new Error('SSE ' + r.status);
      retry = 1500;
      if (!closed && myGen === gen) opts.onOpen?.();
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      while (!closed && myGen === gen) {
        const { value, done } = await reader.read();
        if (done) break;
        // Leitura que terminou depois de uma reconexão: descarta, senão um evento velho desfaz o estado novo.
        if (closed || myGen !== gen) return;
        lastByte = Date.now();
        buf += dec.decode(value, { stream: true }).replace(/\r\n/g, '\n');
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          dispatch(buf.slice(0, i));
          buf = buf.slice(i + 2);
        }
      }
    } catch (e) {
      if (!closed && myGen === gen) opts.onError?.(e);
    }
    scheduleRetry(myGen);
  };

  const reconnect = () => {
    if (closed) return;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    retry = 1500;
    const old = ctrl;
    void connect();
    try {
      old?.abort();
    } catch {}
  };

  const sub = AppState.addEventListener('change', (s) => {
    if (s === 'active') reconnect();
  });
  const watchdog = setInterval(() => {
    if (AppState.currentState === 'active' && !timer && Date.now() - lastByte > STALE_WATCHDOG_MS) reconnect();
  }, 10000);

  void connect();

  return {
    check: () => {
      if (timer || Date.now() - lastByte > STALE_CHECK_MS) reconnect();
    },
    close: () => {
      closed = true;
      gen += 1;
      sub.remove();
      clearInterval(watchdog);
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
