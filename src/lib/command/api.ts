// Endpoints dos traces ao vivo (mesmos do painel: bridge.traces/trace/clearTraces/tracesEventsUrl)
// + SSE com estado de conexão (o openSSE de ops não expõe "ao vivo / reconectando").
import { AppState } from 'react-native';
import { fetch as streamFetch } from 'expo/fetch';
import { authHeaders, del, get, getBaseUrl, notifyUnauthorized } from '@/lib/api';
import { enc } from '@/lib/ops/util';

export const tracesApi = {
  list: (params: { chatId?: string; limit?: number } = {}) => {
    const q: string[] = [];
    if (params.chatId) q.push('chatId=' + enc(params.chatId));
    if (params.limit) q.push('limit=' + params.limit);
    return get<any>('/bridge/traces' + (q.length ? '?' + q.join('&') : ''));
  },
  get: (id: string) => get<any>('/bridge/traces/' + enc(id)),
  clear: () => del('/bridge/traces'),
  chats: () => get<any[]>('/bridge/chats'),
  bots: () => get<any[]>('/bridge/bots'),
  overview: () => get<any>('/bridge/overview'),
};

export type SseState = 'connecting' | 'live' | 'reconnecting' | 'offline';

// Stream /api/bridge/traces/events com reconexão exponencial (mesma curva do EventSource do painel).
export function openTraceEvents(
  onEvent: (ev: any) => void,
  onState: (s: SseState) => void,
): { close: () => void } {
  let closed = false;
  let ctrl: AbortController | null = null;
  let attempts = 0;
  let retry = 1500;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let gen = 0;

  const fail = (myGen: number) => {
    if (closed || myGen !== gen) return;
    attempts += 1;
    onState(attempts >= 4 ? 'offline' : 'reconnecting');
    const delay = Math.min(15000, Math.round(retry * Math.pow(1.6, Math.min(attempts - 1, 5))));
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
    const myCtrl = new AbortController();
    ctrl = myCtrl;
    try {
      const r = await streamFetch(getBaseUrl() + '/api/bridge/traces/events', {
        headers: { Accept: 'text/event-stream', ...authHeaders() },
        signal: myCtrl.signal,
        credentials: 'omit',
      });
      if (r.status === 401) {
        closed = true;
        sub.remove();
        onState('offline');
        notifyUnauthorized();
        return;
      }
      if (!r.ok || !r.body) throw new Error('SSE ' + r.status);
      attempts = 0;
      retry = 1500;
      if (!closed && myGen === gen) onState('live');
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
          let ev: any;
          try {
            ev = JSON.parse(d);
          } catch {
            continue;
          }
          if (ev && ev.type) onEvent(ev);
        }
      }
    } catch {
      /* cai no fail */
    }
    fail(myGen);
  };

  const sub = AppState.addEventListener('change', (s) => {
    if (s === 'active' && !closed) {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      attempts = 0;
      retry = 1500;
      onState('connecting');
      try {
        ctrl?.abort();
      } catch {}
      void connect();
    }
  });

  onState('connecting');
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
