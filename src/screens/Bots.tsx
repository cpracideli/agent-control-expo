// Bots: lista por time, busca, favoritos, ficha com avatar animado, edição, memória, histórico, templates e importação.
import { withStagger } from '@/components/motion';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { File as FsFile, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useTheme } from '@/constants/theme';
import { GlassSurface, NativeIcon, haptic as glassHaptic } from '@/components/glass';
import { GlassPill, SectionHeader } from '@/components/ui';
import { botsApi } from '@/lib/bots/api';
import { useNavigateScreen } from '@/lib/ops/nav';
import { useAction, useLoad } from '@/lib/ops/util';
import { Badge, Chip, ErrorLine, MenuRow, Sheet, SmallBtn, ToastHost, confirmAsk, haptic, kitStyles, useOpsStyles, useToast } from '@/components/ops/kit';
import BotAvatar from '@/components/ops/BotAvatar';
import BotAnimatedAvatar from '@/components/bots/BotAnimatedAvatar';
import { ProvIcon } from '@/components/ProvIcon';
import { APPROVAL_LABEL, BotFormSheet, HistorySheet, ImportSheet, MemorySheet, TemplatesSheet } from '@/components/bots/sheets';

export default function BotsScreen() {
  return <ToastHost><Inner /></ToastHost>;
}

export const BOT_TEAMS = ['Engenharia', 'Pessoal', 'Operação'];
const TEAM_OF: Record<string, string> = {
  po: 'Engenharia', design: 'Engenharia', arquiteto: 'Engenharia', scrum: 'Engenharia', frontend: 'Engenharia', backend: 'Engenharia', qa: 'Engenharia', infra: 'Engenharia',
  default: 'Pessoal', familia: 'Pessoal', viagens: 'Pessoal', tradutor: 'Pessoal', video: 'Pessoal',
  email: 'Operação', arquivista: 'Operação', trabalho: 'Operação', radar: 'Operação',
};
export const botTeam = (b: any): string => (typeof b?.team === 'string' && b.team.trim()) || TEAM_OF[b?.id] || 'Outros';
export function botAutoChip(b: any): string | null {
  const tr = b?.autoTier || '', pr = b?.autoProvider || '';
  if (!tr && !pr) return null;
  if (tr === pr) return tr === 'on' ? 'Auto: ligado' : 'Auto: fixo';
  const part = (v: string, name: string) => (v === 'on' ? name + ' auto' : v === 'off' ? name + ' fixo' : null);
  return [part(tr, 'Modelo'), part(pr, 'Provedor')].filter(Boolean).join(' · ');
}
const FAV_KEY = 'acp_bot_favs';
const LAYOUT_KEY = 'acp_bots_layout';
const FAV_STRIP = 5;

type Row = { key: string; type: 'team' | 'bot'; team?: string; count?: number; bot?: any };

function Inner() {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const router = useRouter();
  const navigateScreen = useNavigateScreen();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id?: string }>();
  const bots = useLoad(() => botsApi.bots(), [], 30000);
  const providers = useLoad(() => botsApi.providers(), []);
  const mcp = useLoad(() => botsApi.mcp(), []);
  const ov = useLoad(() => botsApi.overview(), [], 15000);
  const [form, setForm] = useState<any>(null);
  const [memory, setMemory] = useState<any>(null);
  const [history, setHistory] = useState<any>(null);
  const [tplOpen, setTplOpen] = useState(false);
  const [impOpen, setImpOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<any>(null);
  const [q, setQ] = useState('');
  const [team, setTeam] = useState('all');
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [favIds, setFavIds] = useState<string[] | null>(null);
  const [busy, run] = useAction(toast);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);
  const openAfterClose = useCallback((fn: () => void) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      fn();
    }, 300);
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(LAYOUT_KEY).then((v) => { if (v === 'list') setLayout('list'); }).catch(() => {});
    AsyncStorage.getItem(FAV_KEY).then((v) => { try { const a = JSON.parse(v || 'null'); if (Array.isArray(a)) setFavIds(a); } catch {} }).catch(() => {});
  }, []);
  const setLayoutPref = (v: 'grid' | 'list') => {
    glassHaptic.selection();
    setLayout(v);
    AsyncStorage.setItem(LAYOUT_KEY, v).catch(() => {});
  };

  const botList: any[] = Array.isArray(bots.data) ? bots.data : [];
  const defaultBot = botList.find((b) => b.isDefault || b.id === 'default') || null;
  const anyGenerating = botList.some((b) => b.avatarGenerating);
  useEffect(() => {
    if (!anyGenerating) return undefined;
    const id = setInterval(() => bots.reload(), 5000);
    return () => clearInterval(id);
  }, [anyGenerating]); // eslint-disable-line react-hooks/exhaustive-deps

  const mcpNames = useMemo(() => {
    const m = mcp.data;
    if (!m) return [] as string[];
    return [...new Set<string>([
      ...['user', 'local', 'project'].flatMap((sc) => Object.keys(m.claude?.[sc] || {})),
      ...Object.keys(m.copilot?.servers || {}),
      ...Object.keys(m.copilot?.workspace || {}),
    ])].sort();
  }, [mcp.data]);

  const provLabel = (b: any) => {
    const effP = b.provider || (!b.isDefault && defaultBot?.provider) || providers.data?.defaultProvider || 'claude';
    const p = (providers.data?.providers || []).find((x: any) => x.id === b.provider);
    const agyMode = effP === 'antigravity';
    const dsMode = effP === 'deepseek';
    const model = agyMode ? b.agyModel : (dsMode ? (b.dsModel || b.model) : b.model);
    const effort = agyMode ? b.agyEffort : b.effort;
    return [p ? p.name : '', model, effort].filter(Boolean).join(' · ');
  };
  const chips = (b: any) => [
    provLabel(b) || 'modelo padrão',
    b.memory === 'own' ? `memória própria (${b.memorySize} B)` : 'memória geral',
    b.approvalMode && b.approvalMode !== 'auto' ? APPROVAL_LABEL[b.approvalMode] || b.approvalMode : null,
    Array.isArray(b.mcp) ? `${b.mcp.length} MCP` : null,
    botAutoChip(b),
    b.instructions ? 'instruções próprias' : null,
    `${b.chats} conversas · ${b.routines} rotinas`,
  ].filter(Boolean) as string[];

  const runningBots = new Set<string>((ov.data?.running || []).map((r: any) => r.bot).filter(Boolean));
  const byUse = [...botList].sort((a, b) => (b.chats || 0) - (a.chats || 0));
  const effFavs = favIds || byUse.slice(0, FAV_STRIP).map((b) => b.id);
  const isFav = (b: any) => effFavs.includes(b.id);
  const toggleFav = (b: any) => {
    haptic('select');
    const next = effFavs.includes(b.id) ? effFavs.filter((x) => x !== b.id) : [...effFavs, b.id];
    setFavIds(next);
    AsyncStorage.setItem(FAV_KEY, JSON.stringify(next)).catch(() => {});
  };
  const favStrip = botList.filter(isFav).sort((a, b) => (b.chats || 0) - (a.chats || 0)).slice(0, 8);
  const teams = [...BOT_TEAMS, ...[...new Set(botList.map(botTeam))].filter((x) => !BOT_TEAMS.includes(x)).sort()];
  const teamCount = (tm: string) => botList.filter((b) => botTeam(b) === tm).length;
  const ql = q.trim().toLowerCase();
  const filtered = botList.filter((b) => (team === 'all' || botTeam(b) === team) && (!ql || `${b.name} ${b.id} ${botTeam(b)} ${b.description || ''} ${provLabel(b)}`.toLowerCase().includes(ql)));
  const groups = teams.filter((tm) => team === 'all' || tm === team)
    .map((tm) => [tm, filtered.filter((b) => botTeam(b) === tm).sort((a, b) => Number(isFav(b)) - Number(isFav(a)) || (b.chats || 0) - (a.chats || 0))] as [string, any[]])
    .filter(([, items]) => items.length);
  const showFavs = !ql && team === 'all' && favStrip.length > 0;
  const rows: Row[] = groups.flatMap(([tm, items]) => [{ key: 't' + tm, type: 'team' as const, team: tm, count: items.length }, ...items.map((b) => ({ key: b.id, type: 'bot' as const, bot: b }))]);

  // Deep link /bots?id=ID abre a ficha.
  useEffect(() => {
    const id = params.id ? String(params.id) : '';
    if (!id || !bots.data) return;
    const exists = botList.some((b) => b.id === id);
    const raf = requestAnimationFrame(() => {
      router.setParams({ id: '' } as any);
      if (exists) setDetailId(id);
      else toast('Bot não encontrado.', 'err');
    });
    return () => cancelAnimationFrame(raf);
  }, [params.id, bots.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const chatWith = async (b: any) => {
    const c = await run('chat' + b.id, () => botsApi.newWeb({ bot: b.id, title: `Conversa com ${b.name}` }));
    if (c) {
      setDetailId(null);
      navigateScreen('chat', { chat: String((c as any).id || '').replace(/^web:/, '') });
    }
  };
  const exportBot = async (b: any) => {
    const data = await run('exp' + b.id, () => botsApi.exportBot(b.id));
    if (!data) return;
    try {
      const file = new FsFile(Paths.cache, b.id + '-bot-recipe.json');
      if (file.exists) file.delete();
      file.create();
      await file.write(JSON.stringify(data, null, 2));
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Receita do bot' });
      toast('Receita do bot exportada');
    } catch (e: any) { toast(e?.message || 'Falha ao exportar', 'err'); }
  };
  const removeBot = async (b: any) => {
    if (!(await confirmAsk('Apagar bot?', `Apagar o bot ${b.name}? As conversas dele voltam para o bot padrão.`, 'Apagar'))) return;
    const r = await run('d' + b.id, () => botsApi.remove(b.id), 'Removido');
    if (r) { setDetailId(null); bots.reload(); }
  };

  const sel = botList.find((b) => b.id === detailId);
  const botMenu = (b: any) => setMenuFor(b);

  const renderBot = (b: any) => (
    <Pressable
      onPress={() => { glassHaptic.selection(); setDetailId(b.id); }}
      onLongPress={() => { haptic('medium'); botMenu(b); }}
      delayLongPress={350}
      style={({ pressed }) => [
        s.card,
        {
          backgroundColor: t.card,
          borderRadius: t.radius,
          borderColor: t.border,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <View style={kitStyles.row}>
        <View>
          <BotAvatar bot={b} size={layout === 'list' ? 36 : 44} />
          {runningBots.has(b.id) ? <View style={[s.live, { backgroundColor: t.ok, borderColor: t.card }]} /> : null}
        </View>
        <View style={{ flex: 1 }}>
          <View style={kitStyles.row}>
            <Text style={[s.name, { color: t.text }]} numberOfLines={1}>{b.name}</Text>
            {b.isDefault ? <Badge small>padrão</Badge> : null}
            {b.avatarGenerating ? <Badge kind="warn" small>Gerando…</Badge> : null}
          </View>
          <Text style={ops.muted}>{b.chats || 0} conversas</Text>
        </View>
        <Pressable hitSlop={10} onPress={() => toggleFav(b)} accessibilityLabel={(isFav(b) ? 'Remover dos favoritos: ' : 'Fixar nos favoritos: ') + b.name}>
          <NativeIcon
            sf={isFav(b) ? 'star.fill' : 'star'}
            fallback={isFav(b) ? 'star' : 'star-outline'}
            size={20}
            color={isFav(b) ? t.warn : t.muted}
          />
        </Pressable>
      </View>
      {layout === 'grid' ? (
        <>
          <Text style={ops.muted} numberOfLines={2}>{b.description || 'Sem descrição.'}</Text>
          <View style={kitStyles.wrap}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <ProvIcon id={b.provider || (!b.isDefault && defaultBot?.provider) || providers.data?.defaultProvider || 'claude'} size={13} />
              <Badge small>{provLabel(b) || 'modelo padrão'}</Badge>
            </View>
            {botAutoChip(b) ? <Badge small>{botAutoChip(b)}</Badge> : null}
            {runningBots.has(b.id) ? <Badge kind="ok" small>Ativo</Badge> : null}
          </View>
          <View style={kitStyles.row}>
            <SmallBtn variant="primary" icon="chatbubble-ellipses-outline" label="Conversar" busy={busy === 'chat' + b.id} onPress={() => chatWith(b)} />
            <View style={{ flex: 1 }} />
            <SmallBtn label="Detalhes" onPress={() => setDetailId(b.id)} />
          </View>
        </>
      ) : null}
    </Pressable>
  );

  const header = (
    <View style={{ gap: 10, paddingBottom: 6 }}>
      <ErrorLine error={bots.error} onRetry={() => bots.reload()} />
      <View style={[s.search, { backgroundColor: t.sunken }]}>
        <NativeIcon sf="magnifyingglass" fallback="search" size={16} color={t.muted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={`Buscar entre ${botList.length} bots…`}
          placeholderTextColor={t.muted}
          style={{ flex: 1, color: t.text, paddingVertical: 10, fontSize: 15 }}
          autoCapitalize="none"
          clearButtonMode="while-editing"
        />
        {q ? (
          <Pressable hitSlop={8} onPress={() => setQ('')} accessibilityLabel="Limpar busca">
            <NativeIcon sf="xmark.circle.fill" fallback="close-circle" size={17} color={t.muted} />
          </Pressable>
        ) : null}
      </View>
      <View style={kitStyles.row}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} style={{ flex: 1 }}>
          <Chip label={`Todos (${botList.length})`} on={team === 'all'} onPress={() => setTeam('all')} />
          {teams.filter((tm) => teamCount(tm)).map((tm) => <Chip key={tm} label={`${tm} (${teamCount(tm)})`} on={team === tm} onPress={() => setTeam(tm)} />)}
        </ScrollView>
        <GlassPill
          icon={layout === 'grid' ? { sf: 'list.bullet', fallback: 'list', color: t.text } : { sf: 'square.grid.2x2', fallback: 'grid-outline', color: t.text }}
          onPress={() => setLayoutPref(layout === 'grid' ? 'list' : 'grid')}
          style={{ minHeight: 34, paddingHorizontal: 10, paddingVertical: 6 }}
        />
      </View>
      {showFavs ? (
        <View style={{ gap: 6 }}>
          <SectionHeader
            first
            title="Favoritos e mais usados"
            right={<Badge small>{String(favStrip.length)}</Badge>}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
            {favStrip.map((b) => (
              <Pressable
                key={b.id}
                onPress={() => { glassHaptic.selection(); setDetailId(b.id); }}
                style={({ pressed }) => [
                  s.fav,
                  {
                    backgroundColor: t.card,
                    borderRadius: 18,
                    borderColor: t.border,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <View style={kitStyles.row}>
                  <BotAvatar bot={b} size={30} />
                  <View style={{ flex: 1 }} />
                  <Text style={ops.muted}>{b.chats || 0}</Text>
                </View>
                <Text style={{ color: t.text, fontWeight: '700', fontSize: 14.5 }} numberOfLines={1}>{b.name}</Text>
                <Text style={ops.muted} numberOfLines={1}>{botTeam(b)}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        ListHeaderComponent={header}
        renderItem={withStagger(({ item: r }: { item: (typeof rows)[number] }) => r.type === 'team'
          ? <SectionHeader title={r.team} right={<Badge small>{String(r.count)}</Badge>} />
          : renderBot(r.bot))}
        ListEmptyComponent={bots.data ? (
          <View style={{ alignItems: 'center', gap: 8, marginTop: 30 }}>
            <Text style={{ color: t.text, fontWeight: '700', fontSize: 15 }}>{ql ? `Nenhum bot encontrado para "${q}"` : 'Nenhum bot neste time'}</Text>
            <Text style={ops.muted}>Tente buscar por nome, time ({BOT_TEAMS.join(', ')}) ou tarefa.</Text>
            <SmallBtn label="Limpar busca" onPress={() => { setQ(''); setTeam('all'); }} />
          </View>
        ) : undefined}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 104 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={bots.refreshing} onRefresh={() => { bots.refresh(); ov.reload(); }} tintColor={t.accent} colors={[t.accent]} />}
      />
      <Pressable
        accessibilityLabel="Adicionar bot"
        onPress={() => { glassHaptic.light(); setAddOpen(true); }}
        style={({ pressed }) => [s.fabWrap, { bottom: Math.max(24, insets.bottom + 12), opacity: pressed ? 0.84 : 1, transform: [{ scale: pressed ? 0.94 : 1 }] }]}
      >
        <GlassSurface isInteractive tintColor={t.accent} style={[s.fab, { borderColor: t.accent + '66' }]}>
          <NativeIcon sf="plus" fallback="add" size={24} color={t.accent} weight="bold" />
        </GlassSurface>
      </Pressable>

      <Sheet visible={addOpen} title="Novo bot" onClose={() => setAddOpen(false)}>
        <MenuRow icon="add" label="Novo bot" onPress={() => { setAddOpen(false); openAfterClose(() => setForm({})); }} />
        <MenuRow icon="sparkles-outline" label="Templates" onPress={() => { setAddOpen(false); openAfterClose(() => setTplOpen(true)); }} />
        <MenuRow icon="cloud-upload-outline" label="Importar" onPress={() => { setAddOpen(false); openAfterClose(() => setImpOpen(true)); }} />
      </Sheet>

      <Sheet visible={Boolean(menuFor)} title={menuFor?.name} onClose={() => setMenuFor(null)}>
        {menuFor ? (
          <>
            <MenuRow icon="chatbubble-ellipses-outline" label="Conversar" onPress={() => { const b = menuFor; setMenuFor(null); chatWith(b); }} />
            <MenuRow icon={isFav(menuFor) ? 'star' : 'star-outline'} label={isFav(menuFor) ? 'Remover dos favoritos' : 'Fixar nos favoritos'} onPress={() => { const b = menuFor; setMenuFor(null); toggleFav(b); }} />
            <MenuRow icon="create-outline" label="Editar" onPress={() => { const b = menuFor; setMenuFor(null); openAfterClose(() => setForm(b)); }} />
            <MenuRow icon="download-outline" label="Exportar receita" onPress={() => { const b = menuFor; setMenuFor(null); exportBot(b); }} />
            {!menuFor.isDefault ? <MenuRow danger icon="trash-outline" label="Remover" onPress={() => { const b = menuFor; setMenuFor(null); removeBot(b); }} /> : null}
          </>
        ) : null}
      </Sheet>

      <Sheet visible={Boolean(sel)} full onClose={() => setDetailId(null)} title={sel?.name}>
        {sel ? (
          <>
            <View style={{ alignItems: 'center', gap: 8 }}>
              <BotAnimatedAvatar bot={sel} size={96} state={runningBots.has(sel.id) ? 'thinking' : 'idle'} />
              <View style={kitStyles.row}>
                <Text style={{ color: t.text, fontSize: 20, fontWeight: '700', letterSpacing: -0.3 }}>{sel.name}</Text>
                {sel.isDefault ? <Badge>padrão</Badge> : null}
              </View>
              <Text style={[ops.muted, { textAlign: 'center' }]}>{sel.description || 'Sem descrição.'}</Text>
              <View style={[kitStyles.wrap, { justifyContent: 'center' }]}>
                <Badge kind="info">{botTeam(sel)}</Badge>
                {runningBots.has(sel.id) ? <Badge kind="ok">Ativo</Badge> : null}
                {chips(sel).map((c) => <Badge key={c}>{c}</Badge>)}
              </View>
            </View>
            <SmallBtn block variant="primary" icon="chatbubble-ellipses-outline" label="Conversar" busy={busy === 'chat' + sel.id} onPress={() => chatWith(sel)} />
            <MenuRow icon={isFav(sel) ? 'star' : 'star-outline'} label={isFav(sel) ? 'Remover dos favoritos' : 'Fixar nos favoritos'} onPress={() => toggleFav(sel)} />
            <MenuRow icon="create-outline" label="Editar" onPress={() => { const b = sel; setDetailId(null); openAfterClose(() => setForm(b)); }} />
            {sel.memory === 'own' ? <MenuRow icon="hardware-chip-outline" label="Memória" onPress={() => { const b = sel; setDetailId(null); openAfterClose(() => setMemory(b)); }} /> : null}
            <MenuRow icon="time-outline" label="Histórico de instruções" disabled={!sel.history?.length} onPress={() => { const b = sel; setDetailId(null); openAfterClose(() => setHistory(b)); }} />
            <MenuRow icon="download-outline" label="Exportar receita" onPress={() => exportBot(sel)} />
            {!sel.isDefault ? <MenuRow danger icon="trash-outline" label="Remover" onPress={() => removeBot(sel)} /> : null}
          </>
        ) : null}
      </Sheet>

      {form ? <BotFormSheet initial={form} defaultBot={defaultBot} providers={providers.data} mcpNames={mcpNames} onClose={() => setForm(null)} onSaved={() => bots.reload()} /> : null}
      {memory ? <MemorySheet bot={memory} onClose={() => { setMemory(null); bots.reload(); }} /> : null}
      {history ? <HistorySheet bot={history} onClose={() => setHistory(null)} onRestored={() => bots.reload()} /> : null}
      {tplOpen ? <TemplatesSheet onClose={() => setTplOpen(false)} onCreated={() => bots.reload()} /> : null}
      {impOpen ? <ImportSheet onClose={() => setImpOpen(false)} onImported={() => bots.reload()} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { gap: 10, padding: 15, borderWidth: StyleSheet.hairlineWidth },
  name: { fontSize: 16, fontWeight: '700', flexShrink: 1, letterSpacing: -0.2 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderRadius: 14 },
  fav: { width: 134, gap: 4, padding: 12, borderWidth: StyleSheet.hairlineWidth },
  live: { position: 'absolute', right: -1, bottom: -1, width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
  fabWrap: { position: 'absolute', right: 18, bottom: 24 },
  fab: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
});
