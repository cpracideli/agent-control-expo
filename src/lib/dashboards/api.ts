// Endpoints de Páginas / Mini-Apps (espelham bridge.pages* de agent-control-panel/src/api.js).
import { api, del, get, getBaseUrl, patch, post, put } from '@/lib/api';

const enc = encodeURIComponent;

export type PageItem = {
  id: string; title: string; description?: string; bot?: string; botName?: string; public?: boolean; shareToken?: string;
  hasData?: boolean; updated?: string; revisions?: number; size?: number; history?: { at: string; title?: string; html?: string }[]; html?: string;
};

export const pagesApi = {
  list: () => get<PageItem[]>('/bridge/pages'),
  get: (id: string) => get<PageItem>('/bridge/pages/' + enc(id)),
  add: (b: any) => post<PageItem>('/bridge/pages', b),
  patch: (id: string, b: any) => patch<PageItem>('/bridge/pages/' + enc(id), b),
  remove: (id: string) => del('/bridge/pages/' + enc(id)),
  restore: (id: string, at: string) => post<any>('/bridge/pages/' + enc(id) + '/restore', { at }),
  data: (id: string) => get<any>('/bridge/pages/' + enc(id) + '/data'),
  setData: (id: string, data: any) => put<any>('/bridge/pages/' + enc(id) + '/data', data),
  patchData: (id: string, data: any) => patch<any>('/bridge/pages/' + enc(id) + '/data', data),
  // Atende uma chamada do window.PageData da prévia (GET/PUT/PATCH em /pages/<id>/data da própria página).
  dataRpc: (id: string, method: string, body?: any) => {
    const m = String(method || '').toUpperCase();
    if (!['GET', 'PUT', 'PATCH'].includes(m)) return Promise.reject(new Error('método inválido'));
    const path = '/bridge/pages/' + enc(id) + '/data';
    return m === 'GET' ? api('GET', path) : api(m, path, body && typeof body === 'object' ? body : {});
  },
  chats: () => get<any[]>('/bridge/chats'),
  startTask: (b: any) => post<any>('/bridge/tasks', b),
};

export const previewUrl = (p: PageItem, rev = 0) =>
  getBaseUrl() + '/api/page-preview/' + enc(p.id) + '?v=' + enc(p.updated || '') + '-' + rev;

export function publicUrlOf(p?: PageItem | null) {
  if (!p?.public || !p?.shareToken) return '';
  return getBaseUrl() + '/p/' + enc(p.id) + '/' + enc(p.shareToken);
}

export const PG_FILTERS: [string, string][] = [['all', 'Todas'], ['mini', 'Mini-Apps'], ['pub', 'Públicas']];

export function filterPages(all: PageItem[], flt: string, q: string) {
  const ql = q.trim().toLowerCase();
  return all.filter((p) => {
    if (flt === 'mini' && !p.hasData) return false;
    if (flt === 'pub' && !p.public) return false;
    if (ql && !`${p.title} ${p.description || ''} ${p.botName || ''} ${p.bot || ''} ${p.id}`.toLowerCase().includes(ql)) return false;
    return true;
  });
}
