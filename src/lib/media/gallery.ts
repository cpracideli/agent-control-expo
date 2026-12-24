// Imagens de uma conversa (anexos e imagens do markdown), na ordem em que aparecem.
import type { Message } from '@/lib/chat/bridge';
import { fileUrl } from '@/lib/chat/bridge';
import { getBaseUrl } from '@/lib/api';
import { mediaKind, type MediaItem } from './kinds';

/** Endereço absoluto de uma imagem do markdown (relativa = painel). */
export function imageUrl(src: string): string {
  const s = String(src || '').trim();
  if (!s || /^(https?:|data:|blob:|file:)/i.test(s)) return s;
  const base = getBaseUrl();
  return base ? base + (s.startsWith('/') ? s : '/' + s) : '';
}

export function conversationImages(messages: Message[]): MediaItem[] {
  const out = new Map<string, MediaItem>();
  for (const m of messages) {
    for (const f of m.files || []) {
      const name = f.name || f.file;
      if (mediaKind(name, f.type, f.voice) !== 'image') continue;
      const url = fileUrl(f.file);
      out.set(url, { url, name, type: f.type, size: f.size });
    }
    if (m.role !== 'assistant') continue;
    for (const x of String(m.text || '').matchAll(/!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?[^)]*\)/g)) {
      const url = imageUrl(x[2]);
      if (/^https?:/i.test(url)) out.set(url, { url, name: x[1] || 'Imagem', type: 'image/*' });
    }
  }
  return [...out.values()];
}
