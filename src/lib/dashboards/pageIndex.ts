// Cache compartilhado da lista de Páginas para os cartões do chat (uma busca por vez para todas as mensagens).
import { useEffect, useSyncExternalStore } from 'react';
import { getBaseUrl } from '@/lib/api';
import { pagesApi, type PageItem } from '@/lib/dashboards/api';

const EMPTY: PageItem[] = [];
let state = { base: '', pages: EMPTY, at: 0 };
let flight: Promise<PageItem[]> | null = null;
const listeners = new Set<() => void>();

/** Busca a lista se o cache for anterior a `after` (ex.: horário de uma mensagem nova). */
export function loadPages(after = Date.now()): Promise<PageItem[]> {
  const base = getBaseUrl();
  if (state.base === base && state.at >= after) return Promise.resolve(state.pages);
  if (flight) return flight;
  const started = Date.now();
  flight = pagesApi
    .list()
    .then((pages) => {
      // Se o relógio do servidor estiver adiantado, `after` evita repetir a busca pela mesma mensagem.
      state = { base, pages, at: Math.max(started, after) };
      listeners.forEach((l) => l());
      return pages;
    })
    .catch(() => (state.base === base ? state.pages : EMPTY))
    .finally(() => {
      flight = null;
    });
  return flight;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const snapshot = () => (state.base === getBaseUrl() ? state.pages : EMPTY);

export function usePageIndex(at?: string) {
  const pages = useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(() => {
    void loadPages((at && Date.parse(at)) || 1);
  }, [at]);
  return pages;
}
