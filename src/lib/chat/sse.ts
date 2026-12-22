// Cliente SSE (text/event-stream) via expo/fetch (streaming no iOS/Android/Web), com reconexão automática.
// O painel web usa EventSource, que não existe no React Native e não envia o cookie de sessão manual.
import { fetch as streamFetch } from 'expo/fetch';
import { authHeaders } from '@/lib/api';

export type SSEHandle = { close: () => void };

export function openSSE(url: string, onEvent: (data: any) => void, opts: { onOpen?: () => void; onError?: (e: unknown) => void } = {}): SSEHandle {
  let closed = false;
  let ctrl: AbortController | null = null;
  let retry = 1000;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const dispatch = (block: string) => {
    const data = block.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).replace(/^ /, '')).join('\n');
    if (!data) return;
    try { onEvent(JSON.parse(data)); } catch { /* evento não-JSON (ping) */ }
  };

  const connect = async () => {
    if (closed) return;
    ctrl = new AbortController();
    try {
      const r = await streamFetch(url, { headers: { Accept: 'text/event-stream', ...authHeaders() }, signal: ctrl.signal });
      if (!r.ok || !r.body) throw new Error('SSE ' + r.status);
      retry = 1000;
      opts.onOpen?.();
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      while (!closed) {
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
      if (!closed) opts.onError?.(e);
    }
    if (!closed) {
      timer = setTimeout(connect, retry);
      retry = Math.min(retry * 2, 15000);
    }
  };
  connect();
  return {
    close: () => {
      closed = true;
      if (timer) clearTimeout(timer);
      try { ctrl?.abort(); } catch {}
    },
  };
}
