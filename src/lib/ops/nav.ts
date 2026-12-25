// Helpers de navegação entre abas do Dock (/(app)/(tabs)/<id>) e Stack dinâmico (/(app)/m/[screen]),
// além da conversão de hashes do painel web (#/board/ID, #/chat/ID, #/inbox?draft=X…).
import { useCallback } from 'react';
import { type Href, useRouter } from 'expo-router';
import { DEFAULT_DOCK, useDock } from '@/lib/dock';
import { SCREENS } from '@/lib/screens';

export const ALL_SCREEN_IDS: readonly string[] = [
  'chat',
  'hoje',
  'board',
  ...SCREENS.map((s) => s.id),
];

export const SCREEN_TITLES: Record<string, string> = {
  chat: 'Chat',
  hoje: 'Hoje',
  board: 'Board',
  ...Object.fromEntries(SCREENS.map((s) => [s.id, s.title])),
};

export type ScreenParams = Record<string, string | undefined>;
export type ResolvedScreenHref = Href;

function cleanParams(params?: ScreenParams): Record<string, string> | undefined {
  if (!params) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

export function resolveScreenHref(
  id: string,
  dock: readonly string[],
  params?: ScreenParams,
): Href {
  const cleaned = cleanParams(params);
  if (dock.includes(id)) {
    return (
      cleaned
        ? { pathname: `/(app)/(tabs)/${id}`, params: cleaned }
        : { pathname: `/(app)/(tabs)/${id}` }
    ) as Href;
  }
  return {
    pathname: '/(app)/m/[screen]',
    params: { screen: id, ...(cleaned || {}) },
  } as Href;
}

export function useNavigateScreen() {
  const router = useRouter();
  const { dock } = useDock();

  return useCallback(
    (id: string, params?: ScreenParams) => {
      const href = resolveScreenHref(id, dock, params);
      if (dock.includes(id)) {
        router.navigate(href);
      } else {
        router.push(href);
      }
    },
    [dock, router],
  );
}

// Um '%' solto num link vindo do chat não pode derrubar o app (decodeURIComponent lança URIError).
const safeDecode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

// Converte hashes do painel web (#/board/ID, #/chat/ID, #/inbox?draft=X…) em rotas do Expo Router.
export function hashToRoute(href?: string, dock?: readonly string[]): Href | null {
  const raw = String(href || '');
  const i = raw.indexOf('#');
  const h = (i >= 0 ? raw.slice(i + 1) : raw).replace(/^\/+/, '');
  if (!h) return null;
  const [pathPart, query = ''] = h.split('?');
  const [first, ...rest] = pathPart.split('/').filter(Boolean);
  if (!first) return null;
  const params: Record<string, string> = {};
  query
    .split('&')
    .filter(Boolean)
    .forEach((kv) => {
      const [a, b = ''] = kv.split('=');
      params[safeDecode(a)] = safeDecode(b);
    });
  const id = rest.length ? safeDecode(rest.join('/')) : '';
  const map: Record<string, string> = {
    traces: 'command',
    dashboards: 'dashboards',
    pages: 'dashboards',
  };
  const name = map[first] || first;
  if (first === 'traces') params.tab = params.tab || 'flow';
  if (id) {
    if (name === 'chat') params.chat = id;
    else if (name === 'board') params.ticket = id;
    else params.id = id;
  }
  return resolveScreenHref(name, dock ?? DEFAULT_DOCK, params);
}
