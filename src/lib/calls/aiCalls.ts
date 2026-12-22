import { api } from '@/lib/api';

export const OWNER_PHONE = '5511984691018';
export const VOICES = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Aoede', 'Leda', 'Orus', 'Zephyr'];
const LIVE = new Set(['starting', 'ringing', 'active']);

export const aiCalls = {
  list: () => api<any>('GET', '/bridge/calls/ai'),
  start: (body: any) => api<any>('POST', '/bridge/calls/ai', body),
  end: (id: string) => api<any>('DELETE', '/bridge/calls/ai/' + encodeURIComponent(id)),
};

export const isLiveAiCall = (c: any) => Boolean(c && LIVE.has(c.status) && !c.endedAt);

export function aiStatus(c: any): { kind: 'ok' | 'warn' | 'err' | 'muted'; label: string } {
  switch (c.status) {
    case 'starting': return { kind: 'warn', label: 'Iniciando' };
    case 'ringing': return { kind: 'warn', label: 'Chamando' };
    case 'active': return { kind: 'ok', label: 'Em andamento' };
    case 'completed': return { kind: 'ok', label: 'Concluída' };
    case 'no_answer': return { kind: 'muted', label: 'Sem resposta' };
    case 'cancelled': return { kind: 'muted', label: 'Cancelada' };
    case 'error': return { kind: 'err', label: 'Erro' };
    default: return { kind: 'muted', label: c.status || '—' };
  }
}

export function aiReason(r?: string) {
  const m: Record<string, string> = { hangup: 'Encerrada', user_hangup: 'Encerrada pelo usuário', remote: 'Encerrada pelo outro lado', timeout: 'Tempo esgotado', max_duration: 'Duração máxima atingida', no_answer: 'Sem resposta', declined: 'Recusada', busy: 'Ocupado', ai_ended: 'IA encerrou' };
  return r ? (m[r] || r) : '';
}

export function elapsedSec(c: any, now: number) {
  if (c.durationSec) return c.durationSec;
  if (!c.connectedAt) return 0;
  const end = c.endedAt ? new Date(c.endedAt).getTime() : now;
  return Math.max(0, Math.round((end - new Date(c.connectedAt).getTime()) / 1000));
}
