// SSE de /api/bridge/computer/events (hello, computer_state, computer_cursor) com estado de conexão,
// via expo/fetch streaming (RN não tem EventSource). Reconecta com backoff enquanto o app estiver ativo.
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { fetch as streamFetch } from 'expo/fetch';
import { authHeaders, notifyUnauthorized } from '@/lib/api';
import { computerUrls } from './api';

export type SseState = 'connecting' | 'ok' | 'error';

export function useComputerEvents(onEvent: (ev: any) => void) {
  const [state, setState] = useState<SseState>('connecting');
  const cb = useRef(onEvent);

  useEffect(() => {
    cb.current = onEvent;
  });

  useEffect(() => {
    let closed = false;
    let ctrl: AbortController | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let retry = 1500;
    let gen = 0;

    const scheduleRetry = (myGen: number, delay: number) => {
      if (closed || myGen !== gen) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        if (!closed && myGen === gen) void connect();
      }, delay);
    };

    const connect = async () => {
      if (closed) return;
      const myGen = ++gen;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (AppState.currentState !== 'active') {
        scheduleRetry(myGen, 2000);
        return;
      }
      const myCtrl = new AbortController();
      ctrl = myCtrl;
      try {
        const r = await streamFetch(computerUrls.events(), {
          headers: { Accept: 'text/event-stream', ...authHeaders() },
          signal: myCtrl.signal,
          credentials: 'omit',
        });
        if (r.status === 401) {
          closed = true;
          sub.remove();
          setState('error');
          notifyUnauthorized();
          return;
        }
        if (!r.ok || !r.body) throw new Error('SSE ' + r.status);
        retry = 1500;
        if (!closed && myGen === gen) setState('ok');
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
            if (!d) continue;
            setState('ok');
            try {
              const ev = JSON.parse(d);
              if (ev && typeof ev === 'object') cb.current(ev);
            } catch {
              /* ping */
            }
          }
        }
      } catch {
        /* reconecta */
      }
      if (closed || myGen !== gen) return;
      setState('error');
      const nextDelay = retry;
      retry = Math.min(retry * 2, 20000);
      scheduleRetry(myGen, nextDelay);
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

    return () => {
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
    };
  }, []);

  return state;
}
