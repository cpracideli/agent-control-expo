// Páginas e Mini-Apps: lista com busca/filtros, prévia ao vivo (WebView + window.PageData), criar/editar, modelos,
// histórico de versões, dados persistentes, link público (copiar/compartilhar) e remoção. Deep link: /dashboards?id=ID.
import React, { useEffect, useState } from 'react';
import { FlatList, Linking, Modal, Pressable, RefreshControl, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from '@/constants/theme';
import { PG_FILTERS, filterPages, pagesApi, publicUrlOf, type PageItem } from '@/lib/dashboards/api';
import { MINI_APP_HTML } from '@/lib/dashboards/templates';
import { botsApi } from '@/lib/bots/api';
import { ago, useAction, useLoad } from '@/lib/ops/util';
import { Badge, Chip, Empty, ErrorLine, IconBtn, MenuRow, Sheet, Skeleton, SmallBtn, ToastHost, confirmAsk, haptic, kitStyles, mono, useToast } from '@/components/ops/kit';
import PagePreview from '@/components/dashboards/PagePreview';
import TemplateGallery from '@/components/dashboards/TemplateGallery';
import { PageDataSheet, PageForm, PageHistorySheet } from '@/components/dashboards/sheets';

export default function DashboardsScreen() {
  return <ToastHost><Inner /></ToastHost>;
}

const metaOf = (p: PageItem, withRev = false) => [p.botName || p.bot, withRev ? 'v' + (p.revisions || 1) : '', p.updated ? ago(p.updated) : '', p.public ? 'pública' : 'privada'].filter(Boolean).join(' · ');

function PageIcon({ p, size = 17 }: { p: PageItem; size?: number }) {
  const c = p.hasData ? theme.ok : theme.accent;
  return (
    <View style={[s.ic, { backgroundColor: c + '22' }]}>
      <Ionicons name={p.hasData ? 'sparkles-outline' : 'code-slash-outline'} size={size} color={c} />
    </View>
  );
}

function Inner() {
  const toast = useToast();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const pages = useLoad(() => pagesApi.list(), [], 20000);
  const bots = useLoad(() => botsApi.bots(), []);
  const [busy, run] = useAction(toast);
  const [q, setQ] = useState('');
  const [flt, setFlt] = useState('all');
  const [openId, setOpenId] = useState('');
  const [menuId, setMenuId] = useState('');
  const [fullId, setFullId] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState<Partial<PageItem> | null>(null);
  const [history, setHistory] = useState<PageItem | null>(null);
  const [dataOf, setDataOf] = useState<PageItem | null>(null);
  const [gallery, setGallery] = useState(false);
  const [rev, setRev] = useState(0);

  const all: PageItem[] = Array.isArray(pages.data) ? pages.data : [];
  const list = filterPages(all, flt, q);
  const openPage = all.find((p) => p.id === openId) || null;
  const menuPage = all.find((p) => p.id === menuId) || null;
  const fullPage = all.find((p) => p.id === fullId) || null;
  const botList = bots.data || [];
  const reload = () => pages.reload();

  // Deep link: /dashboards?id=ID abre a Página direto na prévia.
  useEffect(() => {
    const id = params.id ? String(params.id) : '';
    if (!id || !pages.data) return;
    const found = pages.data.find((p) => p.id === id);
    if (found) { setQ(''); setFlt('all'); setOpenId(found.id); }
    else toast('Página não encontrada (pode ter sido apagada).', 'err');
    router.setParams({ id: '' } as any);
  }, [params.id, pages.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const copyLink = async (p: PageItem) => { await Clipboard.setStringAsync(publicUrlOf(p)); haptic('select'); toast('Copiado'); };
  const shareLink = (p: PageItem) => Share.share({ message: publicUrlOf(p), title: p.title }).catch(() => {});
  const openBrowser = (p: PageItem) => Linking.openURL(publicUrlOf(p)).catch(() => toast('Não foi possível abrir o navegador', 'err'));
  const togglePublic = (p: PageItem) => run('pub' + p.id, () => pagesApi.patch(p.id, { public: !p.public }), p.public ? 'Página agora é privada' : 'Página publicada').then(reload);
  const remove = async (p: PageItem) => {
    if (!(await confirmAsk(`Apagar a página "${p.title}"?`, '', 'Remover'))) return;
    const r = await run('d' + p.id, () => pagesApi.remove(p.id), 'Removido');
    if (r !== undefined) { if (openId === p.id) setOpenId(''); if (fullId === p.id) setFullId(''); setMenuId(''); reload(); }
  };
  const newMini = () => setForm({ title: 'Lista Interativa', description: 'Mini-App com estado persistente via window.PageData', html: MINI_APP_HTML });
  const bump = () => { reload(); setRev((n) => n + 1); };

  // Mesmo conjunto de ações do web (barra da prévia + menu de contexto).
  const actions = (p: PageItem, close: () => void) => {
    const pub = publicUrlOf(p);
    const later = (fn: () => void) => () => { close(); setTimeout(fn, 250); };
    return (
      <View style={{ gap: 6 }}>
        {pub ? (
          <>
            <MenuRow icon="copy-outline" label="Copiar link público" sub={pub} onPress={() => copyLink(p)} />
            <MenuRow icon="share-outline" label="Compartilhar link" onPress={() => shareLink(p)} />
            <MenuRow icon="open-outline" label="Abrir no navegador" onPress={() => openBrowser(p)} />
          </>
        ) : null}
        <MenuRow icon="expand-outline" label="Tela cheia" onPress={later(() => setFullId(p.id))} />
        <MenuRow icon="server-outline" label="Dados" sub="Estado JSON do Mini-App (window.PageData)" onPress={later(() => setDataOf(p))} />
        <MenuRow icon="code-slash-outline" label="Editar" onPress={later(() => setForm(p))} />
        <MenuRow icon={p.public ? 'lock-closed-outline' : 'globe-outline'} label={p.public ? 'Tornar privada' : 'Publicar'}
          sub={p.public ? undefined : 'Gera uma URL com token que pode ser aberta sem login'} disabled={busy === 'pub' + p.id} onPress={() => togglePublic(p)} />
        <MenuRow icon="time-outline" label="Histórico" disabled={!p.history?.length && !p.revisions} onPress={later(() => setHistory(p))} />
        <MenuRow danger icon="trash-outline" label="Remover" disabled={busy === 'd' + p.id} onPress={() => remove(p)} />
      </View>
    );
  };

  const renderItem = ({ item: p }: { item: PageItem }) => (
    <Pressable onPress={() => { haptic('select'); setOpenId(p.id); }} onLongPress={() => { haptic('medium'); setMenuId(p.id); }}
      style={({ pressed }) => [s.card, pressed && { opacity: 0.75 }]}>
      <View style={kitStyles.row}>
        <PageIcon p={p} />
        <View style={{ flex: 1, gap: 2 }}>
          <View style={kitStyles.row}>
            <Text style={s.title} numberOfLines={1}>{p.title}</Text>
            {p.hasData ? <Badge kind="ok" small>App</Badge> : null}
          </View>
          <Text style={kitStyles.muted} numberOfLines={1}>{p.description || '/' + p.id}</Text>
          <Text style={kitStyles.muted} numberOfLines={1}>{metaOf(p)}</Text>
        </View>
        <IconBtn icon="ellipsis-horizontal" label="Mais ações" color={theme.muted} onPress={() => setMenuId(p.id)} />
      </View>
    </Pressable>
  );

  const header = (
    <View style={{ gap: 10, paddingBottom: 6 }}>
      <View style={kitStyles.row}>
        <Text style={{ color: theme.text, fontSize: 17, fontWeight: '800', flex: 1 }}>Páginas e Mini-Apps</Text>
        <Badge>{String(all.length)}</Badge>
        <SmallBtn variant="primary" icon="add" label="Nova" onPress={() => setAddOpen(true)} />
      </View>
      <Text style={kitStyles.muted}>Dashboards, relatórios e documentos HTML criados pelos bots ou rotinas. Privados por padrão, com link público opcional.</Text>
      <ErrorLine error={pages.error} onRetry={() => pages.reload()} />
      <View style={s.search}>
        <Ionicons name="search" size={16} color={theme.muted} />
        <TextInput style={{ flex: 1, color: theme.text, fontSize: 15, paddingVertical: 9 }} value={q} onChangeText={setQ}
          placeholder="Buscar páginas e mini-apps…" placeholderTextColor={theme.muted} returnKeyType="search" autoCorrect={false}
          accessibilityLabel="Buscar páginas e mini-apps" />
        {q ? <IconBtn icon="close-circle" size={18} color={theme.muted} label="Limpar busca" onPress={() => setQ('')} /> : null}
      </View>
      <View style={kitStyles.wrap}>
        {PG_FILTERS.map(([k, l]) => <Chip key={k} label={k === 'all' ? `${l} (${all.length})` : l} on={flt === k} onPress={() => setFlt(k)} />)}
      </View>
      {!pages.data && pages.loading ? <Skeleton rows={4} height={70} /> : null}
    </View>
  );

  const empty = pages.data ? (
    <Empty icon="document-text-outline" tone="muted" title={all.length ? 'Nenhuma página encontrada' : 'Nenhuma página publicada ainda.'}
      text={all.length ? undefined : 'Peça no chat: "crie um dashboard HTML com…".'}>
      {all.length ? <SmallBtn label="Limpar filtro" onPress={() => { setQ(''); setFlt('all'); }} /> : null}
    </Empty>
  ) : undefined;

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <FlatList
        data={list}
        keyExtractor={(p) => p.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        contentContainerStyle={{ padding: 14, gap: 8, paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={pages.refreshing} onRefresh={() => { pages.refresh(); setRev((n) => n + 1); }} tintColor={theme.accent} />}
      />

      {/* Criar: página em branco, Mini-App ou modelo */}
      <Sheet visible={addOpen} title="Nova página" onClose={() => setAddOpen(false)}>
        <MenuRow icon="add-circle-outline" label="Nova página" sub="HTML livre (começa com um painel de exemplo)" onPress={() => { setAddOpen(false); setTimeout(() => setForm({}), 250); }} />
        <MenuRow icon="sparkles-outline" label="Novo Mini-App" sub="Lista interativa com estado persistente via window.PageData" onPress={() => { setAddOpen(false); setTimeout(newMini, 250); }} />
        <MenuRow icon="albums-outline" label="Modelos" sub="Viagem, Finanças, Briefing" onPress={() => { setAddOpen(false); setTimeout(() => setGallery(true), 250); }} />
      </Sheet>

      {/* Menu de contexto (toque longo ou ⋯) */}
      <Sheet visible={Boolean(menuPage)} title={menuPage?.title} onClose={() => setMenuId('')}>
        {menuPage ? (
          <>
            <Text style={kitStyles.muted}>{metaOf(menuPage, true)}</Text>
            <MenuRow icon="eye-outline" label="Abrir prévia" onPress={() => { setMenuId(''); setTimeout(() => setOpenId(menuPage.id), 250); }} />
            {actions(menuPage, () => setMenuId(''))}
          </>
        ) : null}
      </Sheet>

      {/* Prévia rápida */}
      <Sheet visible={Boolean(openPage) && !fullId} full title={openPage?.title} onClose={() => setOpenId('')}
        right={openPage ? (
          <View style={kitStyles.row}>
            <IconBtn icon="refresh" label="Recarregar prévia" onPress={() => setRev((n) => n + 1)} />
            <IconBtn icon="expand-outline" label="Tela cheia" onPress={() => setFullId(openPage.id)} />
          </View>
        ) : null}>
        {openPage ? (
          <>
            <Text style={kitStyles.muted}>{metaOf(openPage, true)}</Text>
            <Text style={[kitStyles.muted, { fontFamily: mono }]} numberOfLines={1}>/p/{openPage.id} · {Math.max(1, Math.round((openPage.size || 0) / 1024))} KB</Text>
            {openPage.description ? <Text style={{ color: theme.text, fontSize: 14 }}>{openPage.description}</Text> : null}
            <View style={[kitStyles.row, { marginTop: 2 }]}>
              <View style={s.liveDot} /><Text style={{ color: theme.ok, fontSize: 12, fontWeight: '700' }}>Prévia ao vivo</Text>
            </View>
            <PagePreview page={openPage} rev={rev} onData={reload} style={{ height: 440, flex: 0 }} />
            {actions(openPage, () => setOpenId(''))}
          </>
        ) : null}
      </Sheet>

      <FullPreview page={fullPage} rev={rev} onReload={() => setRev((n) => n + 1)} onData={reload} onClose={() => setFullId('')}
        onCopy={fullPage && publicUrlOf(fullPage) ? () => copyLink(fullPage) : undefined} />

      {form ? <PageForm initial={form} bots={botList} onClose={() => setForm(null)} onSaved={(r) => { bump(); if (r?.id) setOpenId(r.id); }} /> : null}
      {gallery ? <TemplateGallery bots={botList} onClose={() => setGallery(false)} onCreated={reload} /> : null}
      {history ? <PageHistorySheet page={history} onClose={() => setHistory(null)} onRestored={bump} /> : null}
      {dataOf ? <PageDataSheet page={dataOf} onClose={() => setDataOf(null)} onSaved={bump} /> : null}
    </View>
  );
}

// Tela cheia da prévia (equivalente a "abrir em nova aba" do web, mas com sessão e PageData).
function FullPreview({ page, rev, onReload, onData, onClose, onCopy }: { page: PageItem | null; rev: number; onReload: () => void; onData: () => void; onClose: () => void; onCopy?: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={Boolean(page)} animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen" statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top }}>
        <View style={s.fullHead}>
          <IconBtn icon="close" label="Fechar" onPress={onClose} />
          <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800', flex: 1 }} numberOfLines={1}>{page?.title}</Text>
          {onCopy ? <IconBtn icon="link-outline" label="Copiar link público" onPress={onCopy} /> : null}
          <IconBtn icon="refresh" label="Recarregar prévia" onPress={onReload} />
        </View>
        {page ? <PagePreview page={page} rev={rev} onData={onData} style={{ borderRadius: 0, marginBottom: insets.bottom }} /> : null}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  card: { padding: 12, borderRadius: 16, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  ic: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  title: { color: theme.text, fontSize: 15, fontWeight: '700', flexShrink: 1 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.card, borderRadius: 12, paddingHorizontal: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: theme.ok },
  fullHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, backgroundColor: theme.card },
});
