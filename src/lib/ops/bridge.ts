// Endpoints usados pelas telas Hoje / Board / Inbox / Overview / Status (espelham `bridge.*` e `coolify.*` de api.js).
import { ApiError, api, del, get, patch, post, put } from '@/lib/api';
import { enc } from './util';

export const BRIEFING_PAGE_ID = 'briefing-diario';

export const ops = {
  overview: () => get<any>('/bridge/overview'),
  chats: () => get<any[]>('/bridge/chats'),
  bots: () => get<any[]>('/bridge/bots'),
  providers: () => get<any>('/bridge/providers'),
  usage: () => get<any>('/bridge/usage'),
  activity: () => api<any>('GET', '/bridge/activity'),
  tasks: () => get<any[]>('/bridge/tasks'),
  schedules: () => get<any[]>('/bridge/schedules'),
  runSchedule: (id: string) => post('/bridge/schedules/' + enc(id) + '/run'),
  stopChat: (id: string) => post('/bridge/chats/' + enc(id) + '/stop'),
  sendWhatsApp: (to: string, text: string) => post('/bridge/send', { to, text }),
  // tickets
  tickets: () => get<any[]>('/bridge/tickets'),
  addTicket: (b: any) => post<any>('/bridge/tickets', b),
  patchTicket: (id: string, b: any) => patch<any>('/bridge/tickets/' + enc(id), b),
  deleteTicket: (id: string) => del('/bridge/tickets/' + enc(id)),
  commentTicket: (id: string, text: string) => post<any>('/bridge/tickets/' + enc(id) + '/comment', { text }),
  runTicket: (id: string) => post<any>('/bridge/tickets/' + enc(id) + '/run'),
  resumeTicket: (id: string) => post<any>('/bridge/tickets/' + enc(id) + '/resume'),
  ticketRunner: () => get<any>('/bridge/tickets/runner'),
  saveTicketRunner: (b: any) => put<any>('/bridge/tickets/runner', b),
  tickTicketRunner: () => post<any>('/bridge/tickets/runner/tick'),
  // inbox / drafts / prompts
  inbox: () => get<any>('/bridge/inbox'),
  draft: (id: string) => get<any>('/bridge/drafts/' + enc(id)),
  addDraft: (b: any) => post<any>('/bridge/drafts', b),
  patchDraft: (id: string, b: any) => patch<any>('/bridge/drafts/' + enc(id), b),
  approveDraft: (id: string, body: any = {}) => {
    const key = (body && body.idempotencyKey) || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    return api<any>('POST', '/bridge/drafts/' + enc(id) + '/approve', { ...(body || {}), idempotencyKey: key }, { 'Idempotency-Key': key });
  },
  cancelDraft: (id: string, body: any = {}) => post<any>('/bridge/drafts/' + enc(id) + '/cancel', body || {}),
  answerPrompt: (id: string, answer: string) => post<any>('/bridge/prompts/' + enc(id) + '/answer', { answer, note: '' }),
  // briefing (página viva)
  briefing: () => api<any>('GET', '/bridge/pages/' + BRIEFING_PAGE_ID + '/data').catch((e) => {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }),
  // coolify
  coolifyStatus: () => get<any>('/coolify/status'),
  coolifyRestart: () => post('/coolify/restart'),
  coolifyDeploy: () => post('/coolify/deploy'),
  // confiabilidade
  snooze: (id: string, hours = 6) => post<any>('/bridge/reliability/snooze', { id, hours }),
  me: () => get<any>('/me'),
};
