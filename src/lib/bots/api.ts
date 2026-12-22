// Endpoints das telas Bots / Schedules / Workflows (espelham `bridge.*` de api.js).
import { del, get, patch, post, put } from '@/lib/api';
import { getBaseUrl } from '@/lib/api';

const enc = encodeURIComponent;

export const botsApi = {
  bots: () => get<any[]>('/bridge/bots'),
  providers: () => get<any>('/bridge/providers'),
  mcp: () => get<any>('/bridge/mcp'),
  overview: () => get<any>('/bridge/overview'),
  chats: () => get<any[]>('/bridge/chats'),
  newWeb: (b: any) => post<any>('/bridge/web', b),
  templates: () => get<any[]>('/bridge/bots/templates'),
  fromTemplate: (templateId: string, chatId?: string) => post<any>('/bridge/bots/from-template', { templateId, chatId }),
  exportBot: (id: string) => get<any>('/bridge/bots/' + enc(id) + '/export'),
  importBot: (recipe: string, chatId?: string) => post<any>('/bridge/bots/import', { recipe, chatId }),
  add: (b: any) => post<any>('/bridge/bots', b),
  patch: (id: string, b: any) => patch<any>('/bridge/bots/' + enc(id), b),
  remove: (id: string) => del('/bridge/bots/' + enc(id)),
  genAvatar: (b: any) => post<any>('/bridge/bots/generate-avatar', b),
  genAvatarFor: (id: string, b: any) => post<any>('/bridge/bots/' + enc(id) + '/generate-avatar', b),
  memory: (id: string) => get<any>('/bridge/bots/' + enc(id) + '/memory'),
  saveMemory: (id: string, content: string) => put<any>('/bridge/bots/' + enc(id) + '/memory', { content }),
  restore: (id: string, at: string) => post<any>('/bridge/bots/' + enc(id) + '/restore', { at }),
};

export const schedApi = {
  list: () => get<any[]>('/bridge/schedules'),
  add: (b: any) => post<any>('/bridge/schedules', b),
  patch: (id: string, b: any) => patch<any>('/bridge/schedules/' + enc(id), b),
  run: (id: string) => post<any>('/bridge/schedules/' + enc(id) + '/run'),
  remove: (id: string) => del('/bridge/schedules/' + enc(id)),
  runs: (id: string) => get<any[]>('/bridge/schedules/' + enc(id) + '/runs'),
  workflows: () => get<any[]>('/bridge/workflows'),
  addWorkflow: (b: any) => post<any>('/bridge/workflows', b),
  patchWorkflow: (id: string, b: any) => patch<any>('/bridge/workflows/' + enc(id), b),
  deleteWorkflow: (id: string) => del('/bridge/workflows/' + enc(id)),
  runWorkflow: (id: string, trigger = 'manual') => post<any>('/bridge/workflows/' + enc(id) + '/run', { trigger }),
  workflowRuns: () => get<any[]>('/bridge/workflows/runs'),
  resumeWorkflowRun: (runId: string, fromStep?: number) => post<any>('/bridge/workflows/runs/' + enc(runId) + '/resume', fromStep !== undefined ? { fromStep } : {}),
  morningBriefing: (b: any) => post<any>('/bridge/workflows/preset/morning-briefing', b || {}),
};

export const hookUrl = (s: any) => getBaseUrl() + '/hooks/' + s.id + '/' + s.hookToken;

// ---------- vídeo do avatar (estados) ----------
const STATES = ['idle', 'thinking', 'writing', 'delegating'] as const;
export type AvatarState = (typeof STATES)[number];

export function normalizeAvatarState(state?: string): AvatarState {
  const s = String(state || '').trim().toLowerCase();
  if (['thinking', 'running', 'tool', 'working', 'processing', 'loading'].includes(s)) return 'thinking';
  if (['writing', 'responding', 'typing', 'streaming'].includes(s)) return 'writing';
  if (['delegating', 'delegation', 'asking'].includes(s)) return 'delegating';
  return 'idle';
}

function normPath(v: any): string | null {
  if (typeof v !== 'string' || !v) return null;
  if (v.startsWith('/api/bridge/') || /^https?:\/\//i.test(v)) return v;
  if (v.startsWith('/bots/')) return '/api/bridge' + v;
  if (v.startsWith('/admin/')) return '/api/bridge/' + v.slice('/admin/'.length);
  return null;
}

export function resolveAvatarVideo(bot: any, state: string = 'idle'): { url: string | null; fallbackUrl: string | null } {
  const urls: Record<string, string> = {};
  const map = bot?.avatarVideos && typeof bot.avatarVideos === 'object' ? bot.avatarVideos : null;
  if (map) for (const st of STATES) { const u = normPath(map[st]); if (u) urls[st] = u; }
  if (!urls.idle) { const u = normPath(bot?.avatarVideo); if (u) urls.idle = u; }
  const want = urls[normalizeAvatarState(state)] || null;
  const idle = urls.idle || null;
  const url = want || idle;
  const abs = (u: string | null) => (u ? (/^https?:/i.test(u) ? u : getBaseUrl() + u) : null);
  return { url: abs(url), fallbackUrl: abs(idle && idle !== url ? idle : null) };
}
