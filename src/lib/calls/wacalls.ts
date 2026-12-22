// WaCalls (ligações WhatsApp): helpers, API e store global (singleton) com SSE.
// O áudio full-duplex ao vivo (AudioWorklet + WebSocket PCM) é do navegador e NÃO existe no nativo:
// aqui ficam sessões/QR, discagem, ligação recebida (atender/recusar), encerrar e histórico.
import { useEffect, useSyncExternalStore } from 'react';
import * as Haptics from 'expo-haptics';
import { api, getBaseUrl } from '@/lib/api';
import { openSSE } from '@/lib/ops/util';

const enc = encodeURIComponent;
const BASE = '/bridge/admin/wacalls';

export function formatPeer(raw?: string) {
  const clean = String(raw || '').replace(/@s\.whatsapp\.net$/i, '').replace(/@lid$/i, '').replace(/:\d+$/, '').trim();
  if (!clean) return 'Desconhecido';
  const digits = clean.replace(/\D/g, '');
  if (digits.length === 13 && digits.startsWith('55')) return `+55 (${digits.slice(2, 4)}) ${digits.slice(4, 9)}-${digits.slice(9)}`;
  if (digits.length === 12 && digits.startsWith('55')) return `+55 (${digits.slice(2, 4)}) ${digits.slice(4, 8)}-${digits.slice(8)}`;
  if (digits.length >= 10 && digits.length <= 15) return '+' + digits;
  return clean;
}

export function normalizeDialPhone(raw?: string, defaultBrazilDdi = true) {
  const trimmed = String(raw || '').trim();
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (trimmed.startsWith('+')) return digits;
  if (defaultBrazilDdi && (digits.length === 10 || digits.length === 11) && !digits.startsWith('55')) return '55' + digits;
  return digits;
}

export function formatDuration(ms: number) {
  const t = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}

export function endReasonLabel(reason?: string) {
  const r = String(reason || '').toLowerCase();
  if (!r) return '';
  if (r.includes('declined') || r.includes('reject')) return 'Recusada';
  if (r.includes('user_ended') || r.includes('local') || r.includes('hangup')) return 'Encerrada';
  if (r.includes('timeout') || r.includes('no_answer') || r.includes('missed')) return 'Perdida';
  if (r.includes('busy')) return 'Ocupado';
  if (r.includes('remote') || r.includes('terminate')) return 'Encerrada pelo outro lado';
  return reason!;
}

const clientId = 'app-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
const H = { 'X-Client-Id': clientId };

export const waApi = {
  status: () => api<any>('GET', BASE + '/status'),
  start: () => api('POST', BASE + '/start', {}),
  stop: () => api('POST', BASE + '/stop', {}),
  sessions: () => api<any>('GET', BASE + '/api/sessions', undefined, H),
  createSession: (name: string) => api<any>('POST', BASE + '/api/sessions', { name }, H),
  deleteSession: (sid: string) => api('DELETE', BASE + '/api/sessions/' + enc(sid), undefined, H),
  logout: (sid: string) => api('POST', BASE + '/api/sessions/' + enc(sid) + '/logout', {}, H),
  pair: (sid: string) => api('POST', BASE + '/api/sessions/' + enc(sid) + '/pair', {}, H),
  startCall: (sid: string, phone: string) => api<any>('POST', BASE + '/api/sessions/' + enc(sid) + '/calls', { phone }, H),
  accept: (sid: string, id: string) => api<any>('POST', BASE + '/api/sessions/' + enc(sid) + '/calls/' + enc(id) + '/accept', {}, H),
  reject: (sid: string, id: string) => api('POST', BASE + '/api/sessions/' + enc(sid) + '/calls/' + enc(id) + '/reject', {}, H),
  end: (sid: string, id: string) => api('DELETE', BASE + '/api/sessions/' + enc(sid) + '/calls/' + enc(id), undefined, H),
  history: (sid: string) => api<any>('GET', BASE + '/api/sessions/' + enc(sid) + '/history', undefined, H),
};

// ---------- store ----------
export type WaState = {
  serviceStatus: { loading: boolean; available: boolean | null; running: boolean; port: number | null; sessions: number; error: string };
  sseConnected: boolean;
  sessions: any[];
  selectedSessionId: string | null;
  qrs: Record<string, string>;
  incoming: { sessionId: string; callId: string; peer: string; offeredAt: number } | null;
  activeCall: { sessionId: string; callId: string; peer: string; direction: 'inbound' | 'outbound'; status: string; startedAt: number; connectedAt: number | null } | null;
  lastCallError: string;
  historyVersion: number;
  notice: string;
};

let state: WaState = {
  serviceStatus: { loading: true, available: null, running: false, port: null, sessions: 0, error: '' },
  sseConnected: false, sessions: [], selectedSessionId: null, qrs: {}, incoming: null, activeCall: null,
  lastCallError: '', historyVersion: 0, notice: '',
};
const listeners = new Set<() => void>();
const set = (patch: Partial<WaState> | ((s: WaState) => Partial<WaState>)) => {
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

const pickSelected = (list: any[], cur: string | null) => {
  if (!list.length) return null;
  if (cur && list.some((s) => s.id === cur)) return cur;
  return (list.find((s) => s.paired) || list[0]).id;
};

export async function refreshStatus() {
  try {
    const st = await waApi.status();
    set({ serviceStatus: { loading: false, available: st?.available !== false, running: Boolean(st?.running), port: st?.port || null, sessions: Array.isArray(st?.sessions) ? st.sessions.length : (typeof st?.sessions === 'number' ? st.sessions : 0), error: st?.error || '' } });
    return st;
  } catch (e: any) {
    set((s) => ({ serviceStatus: { ...s.serviceStatus, loading: false, available: false, running: false, error: e?.message || 'WaCalls indisponível' } }));
    return null;
  }
}
export async function refreshSessions() {
  try {
    const data = await waApi.sessions();
    const list = Array.isArray(data?.sessions) ? data.sessions : [];
    set((s) => ({ sessions: list, selectedSessionId: pickSelected(list, s.selectedSessionId) }));
    return list;
  } catch { return null; }
}

function onEvent(msg: any) {
  if (!msg || typeof msg !== 'object') return;
  switch (msg.type) {
    case 'session-list': {
      const list = Array.isArray(msg.sessions) ? msg.sessions : [];
      const ids = new Set(list.map((s: any) => s.id));
      set((s) => ({ sessions: list, selectedSessionId: pickSelected(list, s.selectedSessionId), qrs: Object.fromEntries(Object.entries(s.qrs).filter(([k]) => ids.has(k))) }));
      break;
    }
    case 'session-qr':
      if (msg.sessionId && msg.qr) set((s) => ({ qrs: { ...s.qrs, [msg.sessionId]: msg.qr } }));
      break;
    case 'auth-state': {
      const sid = msg.sessionId; if (!sid) break;
      set((s) => {
        const qrs = { ...s.qrs };
        if (msg.paired) delete qrs[sid]; else if (msg.qr) qrs[sid] = msg.qr;
        return { qrs, sessions: s.sessions.map((x) => (x.id === sid ? { ...x, state: msg.state ?? x.state, paired: Boolean(msg.paired) } : x)) };
      });
      if (msg.paired) refreshSessions();
      break;
    }
    case 'call-list':
    case 'call-status': {
      const row = msg.type === 'call-status' ? { callId: msg.id, status: msg.status, peer: msg.peer, startedAt: msg.startedAt }
        : (Array.isArray(msg.calls) ? msg.calls.find((c: any) => c.callId === state.activeCall?.callId) : null);
      const cur = state.activeCall;
      if (cur && row && row.callId === cur.callId) {
        set({ activeCall: { ...cur, status: row.status || cur.status, peer: row.peer || cur.peer, startedAt: row.startedAt || cur.startedAt, connectedAt: row.status === 'connected' && !cur.connectedAt ? Date.now() : cur.connectedAt } });
      }
      break;
    }
    case 'call-ended': {
      const wasActive = state.activeCall?.callId === msg.id;
      set((s) => ({
        incoming: s.incoming?.callId === msg.id ? null : s.incoming,
        activeCall: wasActive ? null : s.activeCall,
        historyVersion: s.historyVersion + 1,
        notice: wasActive && msg.reason && msg.reason !== 'user_ended' ? `Chamada encerrada (${msg.reason})` : s.notice,
      }));
      break;
    }
    case 'incoming':
      set({ incoming: { sessionId: msg.sessionId, callId: msg.id, peer: msg.peer, offeredAt: msg.offeredAt || Date.now() } });
      break;
    case 'incoming-claimed':
      set((s) => ({ incoming: s.incoming?.callId === msg.id ? null : s.incoming }));
      break;
  }
}

// Conexão SSE com contagem de referências (Calls e WaCallsGlobal compartilham a mesma).
let refs = 0;
let sse: { close: () => void } | null = null;
let connectedFor = false;
function syncConnection() {
  const want = refs > 0 && state.serviceStatus.running;
  if (want && !sse) {
    refreshSessions();
    sse = openSSE(
      () => getBaseUrl() + '/api' + BASE + '/api/events?clientId=' + enc(clientId),
      (m) => {
        if (!state.sseConnected) set({ sseConnected: true });
        onEvent(m);
      },
      {
        onOpen: () => set({ sseConnected: true }),
        onError: () => set({ sseConnected: false }),
      },
    );
  } else if (!want && sse) {
    sse.close(); sse = null; set({ sseConnected: false });
  }
}
listeners.add(() => { if (connectedFor !== state.serviceStatus.running) { connectedFor = state.serviceStatus.running; syncConnection(); } });

export const waActions = {
  refreshStatus, refreshSessions,
  setSelectedSessionId: (id: string) => set({ selectedSessionId: id }),
  setLastCallError: (m: string) => set({ lastCallError: m }),
  clearNotice: () => set({ notice: '' }),
  async startService() { const r = await waApi.start(); await refreshStatus(); return r; },
  async stopService() {
    set({ activeCall: null, incoming: null });
    const r = await waApi.stop(); await refreshStatus();
    set({ sessions: [], qrs: {} });
    return r;
  },
  async createSession(name: string) {
    const res = await waApi.createSession(String(name || '').trim() || 'WhatsApp');
    await refreshSessions();
    if (res?.id) set({ selectedSessionId: res.id });
    return res;
  },
  pairSession: (sid: string) => waApi.pair(sid),
  async logoutSession(sid: string) { await waApi.logout(sid); set((s) => { const q = { ...s.qrs }; delete q[sid]; return { qrs: q }; }); await refreshSessions(); },
  async deleteSession(sid: string) { await waApi.deleteSession(sid); set((s) => { const q = { ...s.qrs }; delete q[sid]; return { qrs: q }; }); await refreshSessions(); },
  async startCall(sid: string, phone: string) {
    set({ lastCallError: '' });
    if (!sid) throw new Error('Selecione uma sessão WhatsApp conectada.');
    if (!String(phone || '').trim()) throw new Error('Informe um número de telefone.');
    if (state.activeCall) throw new Error('Já existe uma chamada ativa.');
    try {
      const res = await waApi.startCall(sid, String(phone).trim());
      const callId = res?.call?.callId || res?.callId;
      if (!callId) throw new Error('Resposta inválida ao iniciar chamada.');
      set({ activeCall: { sessionId: sid, callId, peer: String(phone).trim(), direction: 'outbound', status: 'ringing', startedAt: Date.now(), connectedAt: null } });
    } catch (e: any) {
      const m = e?.status === 403 ? (e.message || 'Número bloqueado pela política de chamadas.') : (e?.message || 'Não foi possível iniciar a chamada.');
      set({ lastCallError: m }); throw e;
    }
  },
  async acceptIncoming() {
    const inc = state.incoming; if (!inc) return;
    try {
      const res = await waApi.accept(inc.sessionId, inc.callId);
      set({ incoming: null, activeCall: { sessionId: inc.sessionId, callId: res?.call?.callId || inc.callId, peer: inc.peer, direction: 'inbound', status: 'connected', startedAt: inc.offeredAt, connectedAt: Date.now() } });
    } catch (e: any) { set({ incoming: null, notice: e?.message || 'Não foi possível atender a chamada.' }); }
  },
  async rejectIncoming() {
    const inc = state.incoming; if (!inc) return;
    set({ incoming: null });
    try { await waApi.reject(inc.sessionId, inc.callId); set((s) => ({ historyVersion: s.historyVersion + 1 })); }
    catch (e: any) { set({ notice: e?.message || 'Erro ao recusar chamada.' }); }
  },
  async hangupCall() {
    const cur = state.activeCall; set({ activeCall: null });
    if (!cur) return;
    try { await waApi.end(cur.sessionId, cur.callId); } catch { /* ignore */ }
    set((s) => ({ historyVersion: s.historyVersion + 1 }));
  },
  async loadHistory(sid: string) {
    if (!sid) return [];
    const d = await waApi.history(sid);
    return Array.isArray(d?.rows) ? d.rows : [];
  },
};

// Hook: estado global + (opcional) mantém a conexão SSE enquanto montado.
export function useWaCalls(connect = true): WaState {
  useEffect(() => {
    if (!connect) return undefined;
    refs += 1;
    if (state.serviceStatus.loading) refreshStatus();
    syncConnection();
    return () => { refs -= 1; syncConnection(); };
  }, [connect]);
  return useSyncExternalStore(subscribe, () => state, () => state);
}

// Toque de "chamando": pulsos hápticos enquanto há ligação recebida.
export function useRingHaptics(active: boolean) {
  useEffect(() => {
    if (!active) return undefined;
    const buzz = () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {}); };
    buzz();
    const id = setInterval(buzz, 2600);
    return () => clearInterval(id);
  }, [active]);
}
