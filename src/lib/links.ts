// Links das mensagens: detecção de URLs cruas (linkify) e classificação do destino.
// Espelha o MdLink do painel web: o que é nosso abre no visualizador interno; o resto abre fora.
import { MarkdownIt } from 'react-native-markdown-display';
import { getBaseUrl } from '@/lib/api';

export const markdownParser = MarkdownIt({ typographer: true, linkify: true });
const linkify = (markdownParser as any).linkify;

// Sem "fuzzy": evita que README.md, script.py ou run.sh virem links.
linkify.set({ fuzzyLink: false });
const tail = /^\/\/[^\s<>"'`]*[^\s<>"'`.,;:!?)\]}]/;
const scheme = {
  validate: (text: string, pos: number) => tail.exec(text.slice(pos))?.[0].length ?? 0,
};
linkify.add('exp:', scheme);
linkify.add('exps:', scheme);
linkify.add('www.', {
  validate: (text: string, pos: number) =>
    /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#][^\s<>"'`]*[^\s<>"'`.,;:!?)\]}])?/i.exec(text.slice(pos))?.[0].length ?? 0,
  normalize: (m: { url: string }) => {
    m.url = 'https://' + m.url;
  },
});

export type LinkPart = { text: string; url?: string };

/** Quebra um texto puro em trechos, marcando os que são URL. */
export function splitLinks(text: string): LinkPart[] {
  const matches: { index: number; lastIndex: number; url: string }[] = linkify.match(text) || [];
  const parts: LinkPart[] = [];
  let at = 0;
  for (const m of matches) {
    if (m.index > at) parts.push({ text: text.slice(at, m.index) });
    parts.push({ text: text.slice(m.index, m.lastIndex), url: m.url });
    at = m.lastIndex;
  }
  if (at < text.length) parts.push({ text: text.slice(at) });
  return parts;
}

/** Devolve a URL quando o conteúdo (bloco ou inline code) é só uma URL. */
export function onlyUrl(content: string): string {
  const s = String(content || '').trim();
  return /^(https?|exps?):\/\/[^\s<>"'`]+$/i.test(s) ? s : '';
}

const originOf = (url: string) => /^https?:\/\/[^/?#\\]+/i.exec(url)?.[0].toLowerCase() || '';

/** Só a origem exata do painel recebe o token. */
export const isPanelUrl = (url: string) => {
  const base = originOf(getBaseUrl());
  return Boolean(base) && originOf(url) === base;
};

// A ponte publica as páginas no subdomínio "bridge." do mesmo servidor do painel.
const isBridgeUrl = (url: string) => {
  const host = originOf(getBaseUrl()).replace(/^https?:\/\//, '');
  const rest = host.slice(host.indexOf('.') + 1);
  return Boolean(rest) && originOf(url) === 'https://bridge.' + rest;
};

export type LinkTarget =
  | { kind: 'web'; url: string }
  | { kind: 'system'; url: string }
  | { kind: 'route'; url: string }
  | { kind: 'view'; url: string; name: string; type: string };

const TYPES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  pdf: 'application/pdf', html: 'text/html', htm: 'text/html', txt: 'text/plain', md: 'text/markdown', csv: 'text/csv',
  json: 'application/json', log: 'text/plain', mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', wav: 'audio/wav',
  mp4: 'video/mp4', mov: 'video/quicktime', zip: 'application/zip',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

export function resolveLink(raw: string, label = ''): LinkTarget | null {
  let url = String(raw || '').trim();
  if (!url || /^(javascript|vbscript|data|file|blob):/i.test(url)) return null;
  const base = getBaseUrl().replace(/\/+$/, '');
  if (url.startsWith('//')) url = 'https:' + url;
  else if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) {
    if (url.startsWith('#/')) return { kind: 'route', url };
    if (url.startsWith('#') || !base) return null;
    url = base + '/' + url.replace(/^(\.?\/)+/, '');
  }
  if (!/^https?:/i.test(url)) return { kind: 'system', url };

  const panel = isPanelUrl(url);
  if (!panel && !isBridgeUrl(url)) return { kind: 'web', url };
  if (/^https?:\/\/[^/]+\/?#\//i.test(url)) return { kind: 'route', url };

  const path = url.slice(originOf(url).length).split(/[?#]/)[0];
  const publicPage = /^\/p\/[^/]+\/[^/]+\/?$/.test(path);
  if (!panel && !publicPage) return { kind: 'web', url };
  // Arquivos citados pela rota da ponte são servidos pelo painel em /api/bridge/web/files.
  if (panel) url = url.replace('/admin/web/files/', '/api/bridge/web/files/');

  const file = publicPage ? '' : decode(path.split('/').pop() || '');
  const ext = /\.([a-z0-9]{1,5})$/i.exec(file)?.[1]?.toLowerCase() || '';
  const text = label && !/^[a-z]+:\/\/|^\//i.test(label) ? label : '';
  return {
    kind: 'view',
    url,
    name: ext ? file : text || (publicPage ? 'Página' : file || 'Página'),
    type: ext ? TYPES[ext] || 'application/octet-stream' : 'text/html',
  };
}
