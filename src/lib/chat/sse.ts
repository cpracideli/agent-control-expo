// Cliente SSE (text/event-stream) via expo/fetch (streaming no iOS/Android/Web), com reconexão automática.
// O painel web usa EventSource, que não existe no React Native e não envia o header Authorization manual.
import { AppState } from 'react-native';
import { fetch as streamFetch } from 'expo/fetch';
import { authHeaders, notifyUnauthorized } from '@/lib/api';

export type SSEHandle = { close: () => void };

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
