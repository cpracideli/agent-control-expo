import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SFSymbol } from 'sf-symbols-typescript';
import type { IoniconsName } from '@/components/glass';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { storage } from '@/lib/storage';

export const DEFAULT_DOCK: string[] = ['chat', 'hoje', 'board', 'more'];
export const MIN_DOCK = 1;
export const MAX_DOCK = 5;

const DOCK_STORAGE_KEY = 'acp_dock';
// '1' = o último salvamento não chegou ao servidor; '0' = sincronizado; ausente = versão antiga do app.
const DOCK_PENDING_KEY = 'acp_dock_pending';

export type DockItemDef = {
  id: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  sf: SFSymbol;
  fallback: IoniconsName;
  fallbackOutline: IoniconsName;
  colorKey: 'accent' | 'ok' | 'warn' | 'danger' | 'indigo' | 'purple' | 'teal' | 'pink' | 'gray';
};

export const DOCK_CATALOG: DockItemDef[] = [
  {
    id: 'chat',
    title: 'Chat',
    shortTitle: 'Chat',
    subtitle: 'Conversas ao vivo com bots',
    sf: 'bubble.left.and.bubble.right.fill',
    fallback: 'chatbubbles',
    fallbackOutline: 'chatbubbles-outline',
    colorKey: 'accent',
  },
  {
    id: 'hoje',
    title: 'Hoje',
    shortTitle: 'Hoje',
    subtitle: 'Resumo do dia e ações rápidas',
    sf: 'sun.max.fill',
    fallback: 'sunny',
    fallbackOutline: 'sunny-outline',
    colorKey: 'warn',
  },
  {
    id: 'board',
    title: 'Board',
    shortTitle: 'Board',
    subtitle: 'Tickets, sprints e goals',
    sf: 'rectangle.stack.fill',
    fallback: 'albums',
    fallbackOutline: 'albums-outline',
    colorKey: 'indigo',
  },
  {
    id: 'inbox',
    title: 'Action Inbox',
    shortTitle: 'Inbox',
    subtitle: 'Rascunhos e aprovações em 1 toque',
    sf: 'tray.full.fill',
    fallback: 'mail-unread',
    fallbackOutline: 'mail-unread-outline',
    colorKey: 'warn',
  },
  {
    id: 'command',
    title: 'Command / Fluxo',
    shortTitle: 'Fluxo',
    subtitle: 'Fluxo ao vivo, traces e atalhos',
    sf: 'terminal.fill',
    fallback: 'terminal',
    fallbackOutline: 'terminal-outline',
    colorKey: 'gray',
  },
  {
    id: 'overview',
    title: 'Visão geral',
    shortTitle: 'Visão',
    subtitle: 'Resumo do sistema e métricas',
    sf: 'gauge.with.dots.needle.67percent',
    fallback: 'speedometer',
    fallbackOutline: 'speedometer-outline',
    colorKey: 'accent',
  },
  {
    id: 'status',
    title: 'Status',
    shortTitle: 'Status',
    subtitle: 'Bridge, canais e serviços online',
    sf: 'waveform.path.ecg',
    fallback: 'pulse',
    fallbackOutline: 'pulse-outline',
    colorKey: 'ok',
  },
  {
    id: 'bots',
    title: 'Bots',
    shortTitle: 'Bots',
    subtitle: 'Personas, modelos e instruções',
    sf: 'sparkles',
    fallback: 'sparkles',
    fallbackOutline: 'sparkles-outline',
    colorKey: 'indigo',
  },
  {
    id: 'schedules',
    title: 'Agendamentos',
    shortTitle: 'Rotinas',
    subtitle: 'Cron, webhooks e watch',
    sf: 'alarm.fill',
    fallback: 'alarm',
    fallbackOutline: 'alarm-outline',
    colorKey: 'warn',
  },
  {
    id: 'calls',
    title: 'Ligações',
    shortTitle: 'Voz',
    subtitle: 'Voz ao vivo e ligações com IA',
    sf: 'phone.fill',
    fallback: 'call',
    fallbackOutline: 'call-outline',
    colorKey: 'ok',
  },
  {
    id: 'projects',
    title: 'Projetos',
    shortTitle: 'Projetos',
    subtitle: 'Repositórios ativos e branches',
    sf: 'folder.fill',
    fallback: 'folder-open',
    fallbackOutline: 'folder-open-outline',
    colorKey: 'accent',
  },
  {
    id: 'workflows',
    title: 'Workflows',
    shortTitle: 'Flows',
    subtitle: 'Pipelines e execuções encadeadas',
    sf: 'arrow.triangle.branch',
    fallback: 'git-network',
    fallbackOutline: 'git-network-outline',
    colorKey: 'purple',
  },
  {
    id: 'computer',
    title: 'Computador ao vivo',
    shortTitle: 'Tela',
    subtitle: 'Navegador CDP e tela remota',
    sf: 'desktopcomputer',
    fallback: 'desktop',
    fallbackOutline: 'desktop-outline',
    colorKey: 'teal',
  },
  {
    id: 'dashboards',
    title: 'Páginas / Mini-Apps',
    shortTitle: 'Páginas',
    subtitle: 'Mini-Apps HTML interativos',
    sf: 'rectangle.3.group.fill',
    fallback: 'layers',
    fallbackOutline: 'layers-outline',
    colorKey: 'pink',
  },
  {
    id: 'artifacts',
    title: 'Artefatos',
    shortTitle: 'Arquivos',
    subtitle: 'Relatórios e arquivos gerados',
    sf: 'shippingbox.fill',
    fallback: 'cube',
    fallbackOutline: 'cube-outline',
    colorKey: 'indigo',
  },
  {
    id: 'memory',
    title: 'Memória',
    shortTitle: 'Memória',
    subtitle: 'Wiki persistente e contexto',
    sf: 'books.vertical.fill',
    fallback: 'library',
    fallbackOutline: 'library-outline',
    colorKey: 'purple',
  },
  {
    id: 'skills',
    title: 'Skills',
    shortTitle: 'Skills',
    subtitle: 'Habilidades reutilizáveis',
    sf: 'bolt.fill',
    fallback: 'flash',
    fallbackOutline: 'flash-outline',
    colorKey: 'warn',
  },
  {
    id: 'providers',
    title: 'Providers',
    shortTitle: 'Providers',
    subtitle: 'Provedores de IA e failover',
    sf: 'server.rack',
    fallback: 'server',
    fallbackOutline: 'server-outline',
    colorKey: 'indigo',
  },
  {
    id: 'usage',
    title: 'Consumo',
    shortTitle: 'Consumo',
    subtitle: 'Limites, cotas e custos',
    sf: 'chart.bar.fill',
    fallback: 'stats-chart',
    fallbackOutline: 'stats-chart-outline',
    colorKey: 'teal',
  },
  {
    id: 'mcp',
    title: 'MCP',
    shortTitle: 'MCP',
    subtitle: 'Servidores e ferramentas externas',
    sf: 'puzzlepiece.extension.fill',
    fallback: 'extension-puzzle',
    fallbackOutline: 'extension-puzzle-outline',
    colorKey: 'accent',
  },
  {
    id: 'envs',
    title: 'Variáveis / Deploy',
    shortTitle: 'Envs',
    subtitle: 'Cofre de segredos e deploy',
    sf: 'key.fill',
    fallback: 'key',
    fallbackOutline: 'key-outline',
    colorKey: 'teal',
  },
  {
    id: 'logs',
    title: 'Logs',
    shortTitle: 'Logs',
    subtitle: 'Eventos em tempo real da ponte',
    sf: 'doc.text.fill',
    fallback: 'document-text',
    fallbackOutline: 'document-text-outline',
    colorKey: 'gray',
  },
  {
    id: 'more',
    title: 'Mais',
    shortTitle: 'Mais',
    subtitle: 'Todos os módulos e ajustes',
    sf: 'square.grid.2x2.fill',
    fallback: 'grid',
    fallbackOutline: 'grid-outline',
    colorKey: 'accent',
  },
];

export const DOCK_BY_ID: Record<string, DockItemDef> = Object.fromEntries(
  DOCK_CATALOG.map((item) => [item.id, item]),
);

export const VALID_DOCK_IDS: string[] = DOCK_CATALOG.map((item) => item.id);

export function normalizeDock(list: unknown, validIds: readonly string[] = VALID_DOCK_IDS): string[] {
  const valid = new Set(validIds);
  const raw = Array.isArray(list) ? list.map((x) => String(x || '').trim()) : [];
  const seen = new Set<string>();
  const screens: string[] = [];
  for (const id of raw) {
    if (!valid.has(id) || id === 'more' || seen.has(id)) continue;
    seen.add(id);
    screens.push(id);
  }
  if (!screens.length) return [...DEFAULT_DOCK];
  const out = screens.slice(0, MAX_DOCK - 1);
  out.push('more');
  return out;
}

export function isSameDock(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

type DockContextValue = {
  dock: string[];
  ready: boolean;
  saving: boolean;
  catalog: DockItemDef[];
  saveDock: (next: string[]) => Promise<{ synced: boolean; dock: string[] }>;
  resetDock: () => Promise<{ synced: boolean; dock: string[] }>;
  getItem: (id: string) => DockItemDef | undefined;
};

const DockCtx = createContext<DockContextValue>({
  dock: DEFAULT_DOCK,
  ready: false,
  saving: false,
  catalog: DOCK_CATALOG,
  saveDock: async (next) => ({ synced: false, dock: normalizeDock(next) }),
  resetDock: async () => ({ synced: false, dock: [...DEFAULT_DOCK] }),
  getItem: (id) => DOCK_BY_ID[id],
});

// true só quando o servidor confirmou que gravou (o painel responde synced:false se a ponte não tem /prefs).
async function pushDock(dock: string[]): Promise<boolean> {
  try {
    const r = await api<{ synced?: boolean }>('PUT', '/prefs', { dock });
    return r?.synced !== false;
  } catch {
    return false;
  }
}

export function DockProvider({ children }: { children: React.ReactNode }) {
  const { authed } = useAuth();
  const [dock, setDock] = useState<string[]>(DEFAULT_DOCK);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const localDockRef = useRef<string[] | null>(null);

  // Carrega cache local imediatamente (AsyncStorage com migração suave do SecureStore legado).
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        let raw = await AsyncStorage.getItem(DOCK_STORAGE_KEY);
        if (!raw) {
          const legacy = await storage.get(DOCK_STORAGE_KEY);
          if (legacy) {
            raw = legacy;
            await AsyncStorage.setItem(DOCK_STORAGE_KEY, legacy).catch(() => {});
            await storage.del(DOCK_STORAGE_KEY).catch(() => {});
          }
        }
        if (alive && raw) {
          const parsed = JSON.parse(raw);
          const normalized = normalizeDock(parsed);
          localDockRef.current = normalized;
          setDock(normalized);
        }
      } catch {
        // Ignora cache corrompido.
      } finally {
        if (alive) setReady(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Sincroniza com GET /prefs após carregar o cache local e autenticar.
  useEffect(() => {
    if (!authed || !ready) return;
    let alive = true;
    const atStart = localDockRef.current;
    (async () => {
      const local = atStart;
      const flag = await AsyncStorage.getItem(DOCK_PENDING_KEY).catch(() => null);
      // Servidores antigos recusavam 'hoje'/'projects': um dock local com essas abas e sem marca nunca foi enviado.
      const pending = flag === '1' || (flag === null && Boolean(local && (local.includes('hoje') || local.includes('projects'))));
      if (!alive || localDockRef.current !== atStart) return;
      if (local && pending) {
        const ok = await pushDock(local);
        if (localDockRef.current === atStart) await AsyncStorage.setItem(DOCK_PENDING_KEY, ok ? '0' : '1').catch(() => {});
        return;
      }
      const res = await api<{ dock?: unknown }>('GET', '/prefs');
      // Se o usuário salvou outro dock enquanto a resposta vinha, o dele vence.
      if (!alive || localDockRef.current !== atStart || !Array.isArray(res?.dock) || !res.dock.length) return;
      const remote = normalizeDock(res.dock);
      if (local && isSameDock(local, remote)) return;
      localDockRef.current = remote;
      setDock((prev) => (isSameDock(prev, remote) ? prev : remote));
      AsyncStorage.setItem(DOCK_STORAGE_KEY, JSON.stringify(remote)).catch(() => {});
    })().catch(() => {
      // Offline ou servidor antigo sem /prefs: mantém cache local.
    });
    return () => {
      alive = false;
    };
  }, [authed, ready]);

  const saveDock = useCallback(async (next: string[]) => {
    const normalized = normalizeDock(next);
    setSaving(true);
    localDockRef.current = normalized;
    setDock(normalized);
    await AsyncStorage.setItem(DOCK_STORAGE_KEY, JSON.stringify(normalized)).catch(() => {});
    const synced = await pushDock(normalized);
    if (localDockRef.current === normalized) await AsyncStorage.setItem(DOCK_PENDING_KEY, synced ? '0' : '1').catch(() => {});
    setSaving(false);
    return { synced, dock: normalized };
  }, []);

  const resetDock = useCallback(() => saveDock(DEFAULT_DOCK), [saveDock]);
  const getItem = useCallback((id: string) => DOCK_BY_ID[id], []);

  const value = useMemo<DockContextValue>(
    () => ({
      dock,
      ready,
      saving,
      catalog: DOCK_CATALOG,
      saveDock,
      resetDock,
      getItem,
    }),
    [dock, ready, saving, saveDock, resetDock, getItem],
  );

  return <DockCtx.Provider value={value}>{children}</DockCtx.Provider>;
}

export const useDock = () => useContext(DockCtx);
