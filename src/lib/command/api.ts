// Endpoints dos traces ao vivo (mesmos do painel: bridge.traces/trace/clearTraces/tracesEventsUrl)
// + SSE com estado de conexão (o openSSE de ops não expõe "ao vivo / reconectando").
import { fetch as streamFetch } from 'expo/fetch';
import { authHeaders, del, get, getBaseUrl } from '@/lib/api';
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
export function openTraceEvents(onEvent: (ev: any) => void, onState: (s: SseState) => void): { close: () => void } {
  let closed = false;
  let ctrl: AbortController | null = null;
  let attempts = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const fail = () => {
    if (closed) return;
    attempts += 1;
    onState(attempts >= 4 ? 'offline' : 'reconnecting');
    const delay = Math.min(15000, 2500 * Math.pow(1.6, Math.min(attempts, 5)));
    timer = setTimeout(connect, delay);
  };
  const connect = async () => {
    if (closed) return;
    ctrl = new AbortController();
    try {
      const r = await streamFetch(getBaseUrl() + '/api/bridge/traces/events', { headers: { Accept: 'text/event-stream', ...authHeaders() }, signal: ctrl.signal });
      if (!r.ok || !r.body) throw new Error('SSE ' + r.status);
      attempts = 0;
      onState('live');
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      while (!closed) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true }).replace(/\r\n/g, '\n');
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i + 2);
          const d = block.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).replace(/^ /, '')).join('\n');
          if (!d) continue;
          let ev: any;
          try { ev = JSON.parse(d); } catch { continue; }
          if (ev && ev.type) onEvent(ev);
        }
      }
    } catch { /* cai no fail */ }
    fail();
  };
  onState('connecting');
  connect();
  return { close: () => { closed = true; if (timer) clearTimeout(timer); try { ctrl?.abort(); } catch {} } };
}
