// Classificação e origem das mídias: o que o visualizador sabe abrir e de onde cada arquivo vem.
import { authHeaders, getBaseUrl } from '@/lib/api';
import { isPanelUrl } from '@/lib/links';

export type MediaKind = 'image' | 'video' | 'audio' | 'pdf' | 'office' | 'html' | 'markdown' | 'csv' | 'text' | 'other';

export type MediaItem = { url: string; name: string; type?: string; size?: number; voice?: boolean };

const BY_EXT: Record<string, MediaKind> = {};
const EXTS: [MediaKind, string][] = [
  ['image', 'png jpg jpeg gif webp heic heif bmp avif svg'],
  ['video', 'mp4 mov m4v'],
  ['audio', 'mp3 m4a aac wav ogg oga opus flac caf'],
  ['pdf', 'pdf'],
  ['office', 'doc docx xls xlsx ppt pptx rtf pages numbers key'],
  ['html', 'html htm'],
  ['markdown', 'md markdown'],
  ['csv', 'csv tsv'],
  ['text', 'txt log json jsonl xml yaml yml toml ini conf env js jsx ts tsx mjs cjs py sh bash rb go rs java kt swift c h cpp hpp cs php sql css scss diff patch srt vtt ics vcf'],
];
for (const [kind, list] of EXTS) for (const e of list.split(' ')) BY_EXT[e] = kind;

export const extOf = (name?: string) => /\.([a-z0-9]{1,8})$/i.exec(String(name || '').split(/[?#]/)[0])?.[1]?.toLowerCase() || '';

export function mediaKind(name?: string, type?: string, voice?: boolean): MediaKind {
  const t = String(type || '').toLowerCase();
  if (voice) return 'audio';
  // A extensão vem primeiro: a lista de artefatos da ponte marca .mp4 como audio/mp4.
  const ext = extOf(name);
  if (ext === 'webm') return t.startsWith('video/') ? 'video' : 'audio';
  if (BY_EXT[ext]) return BY_EXT[ext];
  if (t.startsWith('image/')) return 'image';
  if (t.startsWith('video/')) return 'video';
  if (t.startsWith('audio/')) return 'audio';
  if (t.includes('pdf')) return 'pdf';
  if (/officedocument|msword|ms-excel|ms-powerpoint|rtf/.test(t)) return 'office';
  if (t.includes('html')) return 'html';
  if (t.includes('markdown')) return 'markdown';
  if (t.includes('csv')) return 'csv';
  if (t.startsWith('text/') || /json|xml|javascript|yaml/.test(t)) return 'text';
  return 'other';
}

/** Arquivo enviado numa conversa (e não uma página). */
export const isFileUrl = (url: string) => isPanelUrl(url) && /\/api\/bridge\/(web\/files|artifacts\/file)\//.test(url);

// A rota /web/files responde Range (exigido pelo player do iOS); a de artefatos não. Os nomes "web-" valem nas duas.
export const canonicalUrl = (url: string) =>
  isPanelUrl(url) ? url.replace('/api/bridge/artifacts/file/web-', '/api/bridge/web/files/web-') : url;

/** O iOS não toca Ogg/Opus/WebM: a rota /web/files converte para AAC com ?as=m4a; fora dela não há conversão. */
export function playableUrl(item: MediaItem, ios: boolean): { url: string; name: string; unsupported?: boolean } {
  const url = canonicalUrl(item.url);
  const needs = /^(ogg|oga|opus|webm)$/.test(extOf(item.name) || extOf(url)) || /audio\/(ogg|opus|webm)/i.test(item.type || '');
  if (ios && needs && url.includes('/api/bridge/web/files/')) return { url: url.split('?')[0] + '?as=m4a', name: item.name.replace(/\.\w+$/, '') + '.m4a' };
  return { url, name: item.name, unsupported: ios && needs };
}

/** Fonte para Image/Video/Audio/WebView: o token só vai para a própria origem do painel. */
export const sourceFor = (url: string): { uri: string; headers?: Record<string, string> } =>
  Boolean(getBaseUrl()) && isPanelUrl(url) ? { uri: url, headers: authHeaders() } : { uri: url };
