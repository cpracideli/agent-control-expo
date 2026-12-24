// Endpoints usados pela tela de Chat (equivalentes a `bridge.*` em agent-control-panel/src/api.js).
import { api, del, get, getBaseUrl, patch, post, put } from '@/lib/api';
import { sourceFor } from '@/lib/media/kinds';

const wid = (id: string) => id.replace(/^web:/, '');
const enc = encodeURIComponent;

export type ChatFile = { file: string; name: string; type: string; size?: number; voice?: boolean };
export type Tool = { id?: string; name: string; input?: string; result?: string; isError?: boolean; ms?: number; t0?: number };
export type Delegation = { id: string; bot: string; botName?: string; byBot?: string; question?: string; answer?: string; error?: string; status?: string; ms?: number };
export type PromptOption = string | { label: string; description?: string; recommended?: boolean };
export type PromptCard = {
  id: string; status: 'pending' | 'answered' | string; kind?: string; title?: string; question?: string; secretName?: string;
  options?: PromptOption[]; optionItems?: { label: string; description?: string; recommended?: boolean }[];
  multiSelect?: boolean; questions?: { question: string; options?: PromptOption[]; optionItems?: any[]; multiSelect?: boolean }[];
  requirePin?: boolean; answer?: string; note?: string;
};
export type Message = {
  id: string; role: 'user' | 'assistant'; text?: string; transcript?: string; transcriptEngine?: string; transcriptFailed?: boolean;
  at?: string; files?: ChatFile[]; tools?: Tool[]; delegations?: Delegation[]; prompts?: PromptCard[];
  provider?: string; bot?: string; error?: boolean; stopped?: boolean; injected?: boolean; tts?: string;
  usage?: { ms?: number; turns?: number; cost?: number; estimated?: boolean };
  meta?: any; suggestions?: { label: string; description?: string; prompt?: string }[]; corrected?: boolean; correctionNote?: string; traceId?: string;
};
export type Chat = {
  id: string; kind?: string; title: string; provider?: string; model?: string; effort?: string; agyModel?: string; agyEffort?: string; dsModel?: string;
  effModel?: string; effEffort?: string; bot?: string; pinned?: boolean; archived?: boolean; unread?: boolean; pendingPrompt?: any;
  /** Execução em andamento (started = relógio do servidor) e quantas mensagens esperam na fila. */
  running?: { started: number; prompt?: string } | null; queued?: number;
  channel?: string; live?: boolean; projectId?: string; project?: any; totals?: { runs: number; cost?: number }; updated?: string; created?: string;
  autoLock?: boolean; tierLock?: boolean; providerLock?: boolean;
};
export type Bot = { id: string; name: string; emoji?: string; avatar?: string; color?: string; description?: string; isDefault?: boolean; autoTier?: string; autoProvider?: string };

export const chatApi = {
  chats: () => get<Chat[]>('/bridge/chats'),
  providers: () => get<any>('/bridge/providers'),
  usage: () => get<any>('/bridge/usage'),
  bots: () => get<Bot[]>('/bridge/bots'),
  skills: () => get<any[]>('/bridge/skills'),
  settings: () => get<any>('/bridge/settings'),
  projects: () => get<any[]>('/bridge/projects'),
  computerStatus: () => get<any>('/bridge/computer/status'),
  patchChat: (id: string, b: any) => patch<Chat>('/bridge/chats/' + enc(id), b),
  stopChat: (id: string) => post('/bridge/chats/' + enc(id) + '/stop'),
  deleteChat: (id: string) => del('/bridge/chats/' + enc(id)),
  newWeb: (b: any = {}) => post<Chat>('/bridge/web', b),
  messages: (id: string) => get<{ chat: Chat; messages: Message[] }>('/bridge/web/' + wid(id) + '/messages'),
  send: (id: string, text: string, files: any[], transcript?: string) => post<{ ahead?: number; injected?: boolean }>('/bridge/web/' + wid(id) + '/messages', { text, files: files || [], transcript: transcript || '' }),
  tts: (id: string, msgId: string) => post<{ file: string }>('/bridge/web/' + wid(id) + '/tts', { id: msgId }),
  forkChat: (id: string, b: any) => post<{ chat: Chat }>('/bridge/web/' + wid(id) + '/fork', b || {}),
  tasks: (chatId: string) => get<any[]>('/bridge/tasks?chatId=' + enc(chatId)),
  startTask: (b: any) => post('/bridge/tasks', b),
  stopTask: (id: string) => post('/bridge/tasks/' + enc(id) + '/stop'),
  answerPrompt: (id: string, answer: string, note?: string, secretValue?: string, pin?: string, answers?: any) =>
    post<PromptCard>('/bridge/prompts/' + enc(id) + '/answer', { answer, note: note || '', ...(secretValue ? { secretValue } : {}), ...(pin ? { pin } : {}), ...(answers !== undefined ? { answers } : {}) }),
  council: (prompt: string, providers?: string[], bot?: string) => post<any>('/bridge/council', { prompt, ...(providers?.length ? { providers } : {}), ...(bot ? { bot } : {}) }),
  correctFeedback: (b: any) => post('/bridge/feedback/correct', b),
  undoList: () => get<any[]>('/bridge/undo'),
  undoSnapshot: (b: any) => post('/bridge/undo/snapshot', b || {}),
  undoRestore: (id: string) => post('/bridge/undo/' + enc(id) + '/restore'),
  traces: (chatId: string) => api<any>('GET', '/bridge/traces?chatId=' + enc(chatId) + '&limit=100', undefined, {}),
  addTicket: (b: any) => post('/bridge/tickets', b),
  addDraft: (b: any) => post('/bridge/drafts', b),
  saveLocalMemory: (b: any) => put('/bridge/memory/local', b),
  callSummaryAction: (id: string, action: string, body: any = {}) => post<any>('/bridge/call-summaries/' + enc(id) + '/actions/' + enc(action), body),
  voiceStatus: () => api<{ realtime: boolean; voice?: string; reason?: string }>('GET', '/bridge/voice/status'),
  aiCalls: () => api<any>('GET', '/bridge/calls/ai', undefined, {}),
  aiCallStart: (b: any) => post<any>('/bridge/calls/ai', b),
  aiCallEnd: (id: string) => del('/bridge/calls/ai/' + enc(id)),
};

// URLs absolutas + headers de sessão (imagens/áudio/arquivos e SSE precisam do cookie).
export const fileUrl = (file: string) => getBaseUrl() + '/api/bridge/web/files/' + enc(file);
export const eventsUrl = (id: string) => getBaseUrl() + '/api/bridge/web/' + wid(id) + '/events';
// O token só vai para a origem do painel (avatar/imagem externos vão sem header).
export const mediaSource = (uri: string) => sourceFor(uri);
