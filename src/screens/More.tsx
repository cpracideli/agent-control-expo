import React, { useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { SFSymbol } from 'sf-symbols-typescript';
import {
  GroupedList,
  GroupedRow,
  Screen,
  SectionHeader,
  SegmentedControl,
} from '@/components/ui';
import { GlassSurface, NativeIcon, haptic, type IoniconsName } from '@/components/glass';
import { confirmAsk } from '@/components/ops/kit';
import { SCREENS } from '@/lib/screens';
import { useAuth } from '@/lib/auth';
import { DOCK_BY_ID, useDock } from '@/lib/dock';
import { useNavigateScreen } from '@/lib/ops/nav';
import { DockSettingsSheet } from '@/components/DockSettingsSheet';
import { useTheme, type ThemeContextValue, type ThemeMode } from '@/constants/theme';

type SectionKey = 'Operação' | 'Agentes & Automação' | 'Conhecimento' | 'Sistema';

type ModuleMeta = {
  section: SectionKey;
  subtitle: string;
  sf: SFSymbol;
  fallback: IoniconsName;
  color: (t: ThemeContextValue) => string;
};

const PRIMARY_SCREENS = [
  { id: 'chat', title: 'Chat', icon: 'chatbubble-outline', group: 'Operação' },
  { id: 'hoje', title: 'Hoje', icon: 'sunny-outline', group: 'Operação' },
  { id: 'board', title: 'Board', icon: 'checkbox-outline', group: 'Operação' },
] as const;

const MODULE_META: Record<string, ModuleMeta> = {
  chat: {
    section: 'Operação',
    subtitle: 'Conversas ao vivo com os agentes',
    sf: 'bubble.left.and.bubble.right.fill',
    fallback: 'chatbubble-outline',
    color: (t) => t.accent,
  },
  hoje: {
    section: 'Operação',
    subtitle: 'Briefing diário, pendências e execuções',
    sf: 'sun.max.fill',
    fallback: 'sunny-outline',
    color: (t) => t.warn,
  },
  board: {
    section: 'Operação',
    subtitle: 'Quadro Kanban e objetivos contínuos',
    sf: 'checklist',
    fallback: 'checkbox-outline',
    color: (t) => t.ok,
  },
  inbox: {
    section: 'Operação',
    subtitle: 'Rascunhos e aprovações em 1 toque',
    sf: 'tray.full.fill',
    fallback: 'mail-unread-outline',
    color: (t) => t.warn,
  },
  overview: {
    section: 'Operação',
    subtitle: 'Resumo do sistema e métricas',
    sf: 'gauge.with.dots.needle.67percent',
    fallback: 'speedometer-outline',
    color: (t) => t.accent,
  },
  status: {
    section: 'Operação',
    subtitle: 'Bridge, canais e serviços online',
    sf: 'waveform.path.ecg',
    fallback: 'pulse-outline',
    color: (t) => t.ok,
  },
  bots: {
    section: 'Operação',
    subtitle: 'Personas, modelos e instruções',
    sf: 'sparkles',
    fallback: 'sparkles-outline',
    color: (t) => t.indigo,
  },
  schedules: {
    section: 'Operação',
    subtitle: 'Rotinas cron, webhooks e watch',
    sf: 'alarm.fill',
    fallback: 'alarm-outline',
    color: (t) => t.warn,
  },
  calls: {
    section: 'Operação',
    subtitle: 'Voz ao vivo e ligações com IA',
    sf: 'phone.fill',
    fallback: 'call-outline',
    color: (t) => t.ok,
  },
  command: {
    section: 'Agentes & Automação',
    subtitle: 'Fluxo ao vivo, traces e atalhos',
    sf: 'terminal.fill',
    fallback: 'terminal-outline',
    color: (t) => (t.isDark ? '#3a3a3c' : '#1c1c1e'),
  },
  projects: {
    section: 'Agentes & Automação',
    subtitle: 'Repositórios ativos e branches',
    sf: 'folder.fill',
    fallback: 'folder-open-outline',
    color: (t) => t.accent,
  },
  workflows: {
    section: 'Agentes & Automação',
    subtitle: 'Pipelines e execuções encadeadas',
    sf: 'arrow.triangle.branch',
    fallback: 'git-network-outline',
    color: (t) => t.purple,
  },
  computer: {
    section: 'Agentes & Automação',
    subtitle: 'Navegador CDP e tela remota',
    sf: 'desktopcomputer',
    fallback: 'desktop-outline',
    color: (t) => t.teal,
  },
  dashboards: {
    section: 'Conhecimento',
    subtitle: 'Mini-Apps HTML e páginas interativas',
    sf: 'rectangle.3.group.fill',
    fallback: 'albums-outline',
    color: (t) => t.pink,
  },
  artifacts: {
    section: 'Conhecimento',
    subtitle: 'Relatórios e arquivos gerados',
    sf: 'shippingbox.fill',
    fallback: 'cube-outline',
    color: (t) => t.indigo,
  },
  memory: {
    section: 'Conhecimento',
    subtitle: 'Wiki persistente e contexto',
    sf: 'books.vertical.fill',
    fallback: 'library-outline',
    color: (t) => t.purple,
  },
  skills: {
    section: 'Conhecimento',
    subtitle: 'Habilidades reutilizáveis',
    sf: 'bolt.fill',
    fallback: 'flash-outline',
    color: (t) => t.warn,
  },
  providers: {
    section: 'Sistema',
    subtitle: 'Provedores de IA, canais e failover',
    sf: 'server.rack',
    fallback: 'server-outline',
    color: (t) => t.indigo,
  },
  usage: {
    section: 'Sistema',
    subtitle: 'Consumo, limites e custos',
    sf: 'chart.bar.fill',
    fallback: 'stats-chart-outline',
    color: (t) => t.teal,
  },
  mcp: {
    section: 'Sistema',
    subtitle: 'Servidores e ferramentas externas',
    sf: 'puzzlepiece.extension.fill',
    fallback: 'extension-puzzle-outline',
    color: (t) => t.accent,
  },
  envs: {
    section: 'Sistema',
    subtitle: 'Cofre de segredos, variáveis e deploy',
    sf: 'key.fill',
    fallback: 'key-outline',
    color: (t) => t.teal,
  },
  logs: {
    section: 'Sistema',
    subtitle: 'Eventos em tempo real da ponte',
    sf: 'doc.text.fill',
    fallback: 'document-text-outline',
    color: (t) => t.gray,
  },
};

const SECTION_ORDER: SectionKey[] = [
  'Operação',
  'Agentes & Automação',
  'Conhecimento',
  'Sistema',
];

const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: 'system', label: 'Sistema' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
];

function normalizeSearch(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function hostFromUrl(raw: string): string {
  if (!raw) return 'Sem servidor configurado';
  try {
    return new URL(raw).host || raw;
  } catch {
    return raw.replace(/^https?:\/\//, '');
  }
}

export default function MoreScreen() {
  const { logout, baseUrl, user } = useAuth();
  const { dock } = useDock();
  const navigateScreen = useNavigateScreen();
  const t = useTheme();
  const [query, setQuery] = useState('');
  const [dockOpen, setDockOpen] = useState(false);
  const [failedPic, setFailedPic] = useState('');

  const dockSummary = useMemo(
    () => dock.map((id) => DOCK_BY_ID[id]?.shortTitle || id).join(' · '),
    [dock],
  );

  const grouped = useMemo(() => {
    const q = normalizeSearch(query.trim());
    type Item = { id: string; title: string; icon: string; group: string };
    const map: Record<SectionKey, Item[]> = {
      Operação: [],
      'Agentes & Automação': [],
      Conhecimento: [],
      Sistema: [],
    };

    const allModules: Item[] = [...PRIMARY_SCREENS, ...SCREENS];
    for (const sc of allModules) {
      const meta = MODULE_META[sc.id];
      const section: SectionKey = meta?.section ?? 'Sistema';
      const subtitle = meta?.subtitle ?? sc.group;
      if (q) {
        const hay = normalizeSearch(`${sc.title} ${subtitle} ${section} ${sc.id}`);
        if (!hay.includes(q)) continue;
      }
      map[section].push(sc);
    }

    return SECTION_ORDER.map((section) => ({
      section,
      items: map[section],
    })).filter((g) => g.items.length > 0);
  }, [query]);

  const displayName = user?.name || user?.email?.split('@')[0] || 'Sessão ativa';
  const displaySub = user?.email || hostFromUrl(baseUrl);
  const initial = displayName.trim().charAt(0).toUpperCase() || 'A';
  const showPicture = Boolean(user?.picture && failedPic !== user.picture);

  const handleLogout = async () => {
    if (await confirmAsk('Sair da conta?', 'Você precisará entrar novamente neste aparelho.', 'Sair')) {
      await logout();
    }
  };

  return (
    <Screen contentContainerStyle={s.content}>
      {/* Cabeçalho estilo Ajustes iOS */}
      <View style={s.headerBlock}>
        <Text style={[s.largeTitle, { color: t.text }]}>Mais</Text>
        <Text style={[s.largeSub, { color: t.muted }]}>
          Módulos e preferências do Agent Control
        </Text>
      </View>

      {/* Busca inline estilo iOS */}
      <GlassSurface style={s.searchBar}>
        <NativeIcon
          sf="magnifyingglass"
          fallback="search"
          size={16}
          color={t.muted}
          weight="medium"
        />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Buscar módulo ou ajuste..."
          placeholderTextColor={t.muted}
          selectionColor={t.accent}
          autoCapitalize="none"
          autoCorrect={false}
          style={[s.searchInput, { color: t.text }]}
        />
        {query.length > 0 ? (
          <Pressable
            onPress={() => {
              haptic.light();
              setQuery('');
            }}
            hitSlop={8}
          >
            <NativeIcon
              sf="xmark.circle.fill"
              fallback="close-circle"
              size={16}
              color={t.muted}
            />
          </Pressable>
        ) : null}
      </GlassSurface>

      {/* Cartão de perfil e aparência (oculto só durante busca ativa) */}
      {!query.trim() ? (
        <>
          <GroupedList noIcon>
            <View style={s.profileRow}>
              {showPicture && user?.picture ? (
                <Image
                  source={{ uri: user.picture }}
                  style={s.avatarImg}
                  onError={() => setFailedPic(user.picture || '')}
                />
              ) : (
                <View style={[s.avatarFallback, { backgroundColor: t.accent }]}>
                  <Text style={s.avatarInitial}>{initial}</Text>
                </View>
              )}
              <View style={s.profileBody}>
                <Text style={[s.profileName, { color: t.text }]} numberOfLines={1}>
                  {displayName}
                </Text>
                <Text style={[s.profileEmail, { color: t.muted }]} numberOfLines={1}>
                  {displaySub}
                </Text>
              </View>
              <View style={[s.onlinePill, { backgroundColor: t.sunken }]}>
                <View style={[s.onlineDot, { backgroundColor: t.ok }]} />
                <Text style={[s.onlineLabel, { color: t.text }]}>Online</Text>
              </View>
            </View>
          </GroupedList>

          <SectionHeader title="Aparência e Navegação" />
          <View
            style={[
              s.themeCard,
              {
                backgroundColor: t.card,
                borderRadius: t.radius,
                borderColor: t.border,
              },
            ]}
          >
            <View style={s.themeHead}>
              <View style={[s.themeIcon, { backgroundColor: t.indigo }]}>
                <NativeIcon
                  sf="circle.lefthalf.filled"
                  fallback="contrast-outline"
                  size={16}
                  color="#ffffff"
                  weight="semibold"
                />
              </View>
              <View style={s.profileBody}>
                <Text style={[s.themeTitle, { color: t.text }]}>Tema do aplicativo</Text>
                <Text style={[s.themeSub, { color: t.muted }]}>
                  Segue o sistema ou força Claro/Escuro
                </Text>
              </View>
            </View>
            <SegmentedControl
              options={THEME_OPTIONS}
              value={t.mode}
              onChange={(next) => t.setMode(next)}
            />
          </View>

          <GroupedList>
            <GroupedRow
              title="Personalizar barra inferior"
              subtitle={dockSummary}
              icon={{
                sf: 'dock.rectangle',
                fallback: 'apps-outline',
                color: t.accent,
              }}
              onPress={() => setDockOpen(true)}
            />
          </GroupedList>
        </>
      ) : null}

      {/* Grupos de módulos */}
      {grouped.length === 0 ? (
        <View style={s.emptyWrap}>
          <NativeIcon sf="magnifyingglass" fallback="search" size={28} color={t.muted} />
          <Text style={[s.emptyTitle, { color: t.text }]}>Nenhum módulo encontrado</Text>
          <Text style={[s.emptySub, { color: t.muted }]}>
            Tente buscar por outro nome ou categoria.
          </Text>
        </View>
      ) : (
        grouped.map((g) => (
          <View key={g.section} style={s.sectionBlock}>
            <SectionHeader title={g.section} />
            <GroupedList>
              {g.items.map((item) => {
                const meta = MODULE_META[item.id];
                const sf: SFSymbol = meta?.sf ?? 'square.grid.2x2.fill';
                const fallback: IoniconsName = (meta?.fallback ?? item.icon) as IoniconsName;
                const color = meta ? meta.color(t) : t.accent;
                return (
                  <GroupedRow
                    key={item.id}
                    title={item.title}
                    subtitle={meta?.subtitle ?? item.group}
                    icon={{ sf, fallback, color }}
                    onPress={() => navigateScreen(item.id)}
                  />
                );
              })}
            </GroupedList>
          </View>
        ))
      )}

      {/* Sessão e Sair */}
      {!query.trim() ? (
        <View style={s.sectionBlock}>
          <SectionHeader title="Sessão" />
          <GroupedList>
            <GroupedRow
              title="Servidor bridge"
              subtitle={hostFromUrl(baseUrl)}
              icon={{
                sf: 'network',
                fallback: 'globe-outline',
                color: t.gray,
              }}
              chevron={false}
            />
            <GroupedRow
              title="Sair da conta"
              subtitle="Encerrar sessão neste aparelho"
              icon={{
                sf: 'rectangle.portrait.and.arrow.right',
                fallback: 'log-out-outline',
                color: t.danger,
              }}
              destructive
              chevron={false}
              onPress={handleLogout}
            />
          </GroupedList>
        </View>
      ) : null}
      <DockSettingsSheet visible={dockOpen} onClose={() => setDockOpen(false)} />
    </Screen>
  );
}

const s = StyleSheet.create({
  content: {
    paddingBottom: 40,
    gap: 10,
  },
  headerBlock: {
    paddingHorizontal: 4,
    paddingTop: 4,
    paddingBottom: 2,
    gap: 2,
  },
  largeTitle: {
    fontSize: 32,
    fontWeight: '700',
    letterSpacing: -0.7,
  },
  largeSub: {
    fontSize: 13.5,
  },
  searchBar: {
    height: 42,
    borderRadius: 999,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    gap: 12,
  },
  avatarImg: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  avatarFallback: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    color: '#ffffff',
    fontSize: 20,
    fontWeight: '700',
  },
  profileBody: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  profileName: {
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.25,
  },
  profileEmail: {
    fontSize: 13,
  },
  onlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  onlineDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  onlineLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  themeCard: {
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    gap: 12,
  },
  themeHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  themeIcon: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeTitle: {
    fontSize: 15.5,
    fontWeight: '500',
  },
  themeSub: {
    fontSize: 12.5,
  },
  sectionBlock: {
    gap: 2,
  },
  emptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    gap: 6,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginTop: 4,
  },
  emptySub: {
    fontSize: 13.5,
    textAlign: 'center',
  },
});
