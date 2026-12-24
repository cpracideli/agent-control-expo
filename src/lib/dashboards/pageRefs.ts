// Referências a Páginas nas mensagens do chat: links /p/ID/TOKEN, #/pages/ID, /pages/ID, o próprio ID
// e páginas gravadas nesta conversa durante a execução que gerou a resposta.
import type { PageItem } from '@/lib/dashboards/api';

const PATTERNS = [
  /\/p\/([a-z0-9-]+)\/[a-f0-9]{16,}/gi,
  /(?:#\/|\/)(?:pages|dashboards)(?:\/|\?id=)([a-z0-9-]+)/gi,
];
const SLUG = /[a-z0-9-]/i;
const MAX = 4;

/** ID citado como palavra inteira (só IDs longos e com hífen, para não casar palavras comuns). */
function mentions(text: string, id: string) {
  if (id.length < 10 || !id.includes('-')) return -1;
  for (let i = text.indexOf(id); i >= 0; i = text.indexOf(id, i + 1)) {
    if (!SLUG.test(text[i - 1] || '') && !SLUG.test(text[i + id.length] || '')) return i;
  }
  return -1;
}

export type PageRefSource = { text?: string; chatId?: string; at?: string; ms?: number };

export function findPageRefs(pages: PageItem[], { text = '', chatId = '', at, ms }: PageRefSource): PageItem[] {
  if (!pages.length) return [];
  const byId = new Map(pages.map((p) => [p.id, p]));
  const found = new Map<string, number>();
  const add = (id: string, pos: number) => {
    if (byId.has(id) && !found.has(id)) found.set(id, pos);
  };
  for (const re of PATTERNS) for (const m of text.matchAll(re)) add(m[1], m.index ?? 0);
  for (const p of pages) {
    const pos = mentions(text, p.id);
    if (pos >= 0) add(p.id, pos);
  }
  // Criada ou atualizada nesta conversa enquanto a resposta era produzida (mesmo sem link no texto).
  const end = at ? Date.parse(at) : NaN;
  const chat = chatId.replace(/^web:/, '');
  if (chat && ms && !Number.isNaN(end)) {
    const inRun = (d?: string) => {
      const x = d ? Date.parse(d) : NaN;
      return x >= end - ms - 5000 && x <= end + 5000;
    };
    for (const p of pages) {
      if (String(p.chatId || '').replace(/^web:/, '') !== chat) continue;
      if (inRun(p.created) || inRun(p.updated) || p.history?.some((h) => inRun(h.at))) add(p.id, text.length);
    }
  }
  return [...found].sort((a, b) => a[1] - b[1]).slice(0, MAX).map(([id]) => byId.get(id)!);
}

/** ID da página apontada por um link (público ou rota do painel). */
export function pageIdOfLink(url: string) {
  for (const re of PATTERNS) {
    const m = new RegExp(re.source, 'i').exec(url);
    if (m) return m[1];
  }
  return '';
}
