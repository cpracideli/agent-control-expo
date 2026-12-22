// Endpoints da tela Memória (espelham `mem` de pages/Memory.jsx) + helpers compartilhados.
import { del, get, post, put } from '@/lib/api';

const enc = encodeURIComponent;

export const memApi = {
  projects: () => get<any>('/bridge/memory/projects'),
  pages: (p: string) => get<any[]>('/bridge/memory/pages?project=' + enc(p)),
  page: (p: string, path: string) => get<any>('/bridge/memory/page?project=' + enc(p) + '&path=' + enc(path)),
  savePage: (b: any) => put<any>('/bridge/memory/page', b),
  deletePage: (p: string, path: string) => del<any>('/bridge/memory/page?project=' + enc(p) + '&path=' + enc(path)),
  local: () => get<any>('/bridge/memory/local'),
  saveLocal: (b: any) => put<any>('/bridge/memory/local', b),
  deleteLocal: (file: string) => del<any>('/bridge/memory/local?file=' + enc(file)),
  newWeb: (b: any) => post<any>('/bridge/web', b),
  send: (id: string, text: string) => post<any>('/bridge/web/' + String(id).replace(/^web:/, '') + '/messages', { text, files: [], transcript: '' }),
};

export type Group = 'fact' | 'session' | 'other' | 'all';
export const KIND_GROUP = (k?: string): Exclude<Group, 'all'> => (k === 'session' ? 'session' : k === 'fact' || k === 'note' || k === 'rule' || k === 'decision' || k === 'gotcha' || k === 'procedure' ? 'fact' : 'other');
export const GROUP_LABEL: Record<Group, string> = { fact: 'Fatos', session: 'Sessões', other: 'Outros', all: 'Tudo' };

export const LOCAL_AREAS: [string, string][] = [['', 'Todas'], ['about', 'about'], ['preferences', 'pref'], ['people', 'people'], ['routines', 'routines'], ['lessons', 'lessons']];
export const AREA_OPTIONS: [string, string][] = [
  ['', 'Sem área'], ['about', 'about (quem você é)'], ['preferences', 'preferences (preferências)'], ['people', 'people (contatos)'],
  ['routines', 'routines (rotinas)'], ['lessons', 'lessons (lições aprendidas)'],
];
export const LOCAL_TYPES = ['user', 'feedback', 'project', 'reference'];
export const LOCAL_SOURCE = 'memória interna do Claude Code (~/.claude/projects/-home-node-workspace/memory)';

export type SuggestItem = { source: string; label: string; ref: string; content: string };

// Abre uma conversa nova com a memória como contexto + sugestão do usuário; devolve o id do chat (sem "web:").
export async function suggestChange(item: SuggestItem, text: string): Promise<string> {
  const c = await memApi.newWeb({ title: ('Memória: ' + item.label).slice(0, 60) });
  const prompt = `Sugestão sobre uma memória (${item.source}: ${item.ref}). Avalie e, se fizer sentido, aplique a mudança (atualizar, remover ou criar memórias relacionadas). Antes de apagar algo, confirme comigo.`
    + '\n\n' + text.trim() + '\n\n---\n' + String(item.content || '').slice(0, 6000);
  await memApi.send(c.id, prompt);
  return String(c.id).replace(/^web:/, '');
}

// Deep link: params.id vem de hashToRoute ('local/ARQ', 'ai/PROJ/PATH', 'graph'); também aceita params explícitos.
export type MemLink = { tab: 'ai' | 'local' | 'graph'; file?: string; project?: string; path?: string };
export function parseMemLink(p: { id?: string; tab?: string; file?: string; project?: string; path?: string }): MemLink | null {
  const one = (v: any) => (Array.isArray(v) ? v[0] : v) as string | undefined;
  const id = one(p.id), file = one(p.file), project = one(p.project), path = one(p.path), tab = one(p.tab);
  if (file) return { tab: 'local', file };
  if (project || path) return { tab: 'ai', project, path };
  const src = id || tab || '';
  if (!src) return null;
  const parts = src.split('/').filter(Boolean);
  const head = parts[0];
  if (head === 'local') return { tab: 'local', file: parts.slice(1).join('/') || undefined };
  if (head === 'graph') return { tab: 'graph' };
  if (head === 'ai') return { tab: 'ai', project: parts[1] || undefined, path: parts.slice(2).join('/') || undefined };
  return null;
}
