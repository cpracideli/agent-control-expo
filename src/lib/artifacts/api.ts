// Endpoints e utilitários de Artefatos (espelham bridge.artifacts* de agent-control-panel/src/api.js).
import { Directory, File as FsFile, Paths } from 'expo-file-system';
import { authHeaders, del, get, getBaseUrl, post } from '@/lib/api';
import { mediaKind } from '@/lib/media/kinds';

const enc = encodeURIComponent;

export type Artifact = {
  name: string; origName: string; type?: string; voice?: boolean; size?: number; created?: string;
  chatId?: string; chatTitle?: string; source?: string;
};
export type ArtKind = 'image' | 'video' | 'audio' | 'doc';

export const artifactsApi = {
  list: () => get<Artifact[]>('/bridge/artifacts'),
  remove: (name: string) => del('/bridge/artifacts/' + enc(name)),
  removeMany: (opts: { kind?: string; names?: string[] }) => {
    const q = opts?.kind && opts.kind !== 'all' ? '?kind=' + enc(opts.kind) : '';
    const body = opts?.names?.length ? { names: opts.names } : (opts?.kind && opts.kind !== 'all' ? { kind: opts.kind } : {});
    return del<{ deleted: number; freedBytes: number }>('/bridge/artifacts' + q, body);
  },
  chats: () => get<any[]>('/bridge/chats'),
  send: (chatId: string, text: string, files: { name: string; type: string; data: string }[]) =>
    post<any>('/bridge/web/' + chatId.replace(/^web:/, '') + '/messages', { text, files, transcript: '' }),
};

export const artifactFileUrl = (name: string) => getBaseUrl() + '/api/bridge/artifacts/file/' + enc(name);

export function kindOf(a: Artifact): ArtKind {
  const k = mediaKind(a.origName || a.name, a.type, a.voice);
  return k === 'image' || k === 'video' || k === 'audio' ? k : 'doc';
}

export function fmtBytes(bytes?: number) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (Math.round((n / 1024) * 10) / 10).toLocaleString('pt-BR') + ' KB';
  if (n < 1024 * 1024 * 1024) return (Math.round((n / (1024 * 1024)) * 10) / 10).toLocaleString('pt-BR') + ' MB';
  return (Math.round((n / (1024 * 1024 * 1024)) * 100) / 100).toLocaleString('pt-BR') + ' GB';
}

// Baixa uma URL para o cache local e devolve o arquivo.
export async function downloadUrl(url: string, name: string, headers: Record<string, string>, key = String(Date.now())): Promise<FsFile> {
  const dir = new Directory(Paths.cache, 'artifacts');
  try { dir.create({ idempotent: true, intermediates: true }); } catch { /* já existe */ }
  const safe = (name || 'arquivo').replace(/[^\w.\-() ]+/g, '_').slice(-120) || 'arquivo';
  const dest = new FsFile(dir, key.replace(/[^\w.\-]+/g, '_').slice(0, 40) + '-' + safe);
  if (dest.exists) return dest;
  return FsFile.downloadFileAsync(url, dest, { headers, idempotent: true });
}

// Baixa o artefato (com o cookie de sessão).
export const downloadArtifact = (a: Artifact) => downloadUrl(artifactFileUrl(a.name), a.origName || a.name, authHeaders(), a.name);
