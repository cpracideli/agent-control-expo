// Cópia local de um arquivo (cache) para prévia, texto, compartilhar e Quick Look.
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as Sharing from 'expo-sharing';
import { File as FsFile } from 'expo-file-system';
import { downloadUrl } from '@/lib/artifacts/api';
import { extOf, isFileUrl, sourceFor } from './kinds';

export type LocalFile = { uri: string; size: number; text: () => Promise<string>; file?: FsFile };

const hash = (s: string) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36) + '-' + s.length;
};

export async function fetchLocal(url: string, name: string): Promise<LocalFile> {
  const { headers = {} } = sourceFor(url);
  if (Platform.OS === 'web') {
    const r = await fetch(url, { headers });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const blob = await r.blob();
    return { uri: URL.createObjectURL(blob), size: blob.size, text: () => blob.text() };
  }
  // Arquivos da conversa não mudam (cache por URL); o resto é baixado de novo.
  const key = isFileUrl(url) ? hash(url) : hash(url) + Date.now().toString(36);
  const file = await downloadUrl(url, name, headers, key);
  return { uri: file.uri, size: file.size ?? 0, text: () => file.text(), file };
}

export const errorText = (e: any) => {
  const m = String(e?.message || e || '');
  if (/401/.test(m)) return 'Sessão expirada. Entre de novo.';
  if (/404/.test(m)) return 'Arquivo não encontrado.';
  return m || 'Falha ao baixar o arquivo.';
};

export function useLocalFile(url: string, name: string, enabled = true) {
  const [nonce, setNonce] = useState(0);
  const key = url + '#' + nonce;
  const [state, setState] = useState<{ key: string; file?: LocalFile; error?: string }>({ key: '' });
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    fetchLocal(url, name).then(
      (file) => alive && setState({ key, file }),
      (e) => alive && setState({ key, error: errorText(e) }),
    );
    return () => {
      alive = false;
    };
  }, [url, name, enabled, key]);
  const current = state.key === key ? state : undefined;
  return { file: current?.file, error: current?.error, retry: () => setNonce((n) => n + 1) };
}

// Sem extensão o iOS não oferece "Salvar Imagem" nem escolhe o app certo.
function withExt(url: string, name: string, type = '') {
  if (extOf(name)) return name;
  const ext = extOf(url.split(/[?#]/)[0]) || (type.startsWith('image/') ? 'jpg' : type.includes('pdf') ? 'pdf' : '');
  return ext ? `${name}.${ext}` : name;
}

/** Folha de compartilhar do sistema (no iOS inclui Salvar Imagem/Vídeo e Salvar em Arquivos). */
export async function shareMedia(url: string, rawName: string, type?: string) {
  const name = withExt(url, rawName, type);
  if (Platform.OS === 'web') {
    globalThis.open?.((await fetchLocal(url, name)).uri, '_blank');
    return;
  }
  const f = await fetchLocal(url, name);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Compartilhamento indisponível neste aparelho');
  await Sharing.shareAsync(f.uri, { dialogTitle: name, mimeType: type || undefined });
}

/** Quick Look (iOS) ou app do sistema; se não der, cai na folha de compartilhar. */
export async function previewMedia(url: string, rawName: string, type?: string) {
  const name = withExt(url, rawName, type);
  const f = await fetchLocal(url, name);
  if (f.file) {
    try {
      await f.file.preview();
      return;
    } catch {}
  }
  await shareMedia(url, name, type);
}
