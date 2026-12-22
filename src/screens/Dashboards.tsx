// Páginas e Mini-Apps: lista com busca/filtros, prévia ao vivo (WebView + window.PageData), criar/editar, modelos,
// histórico de versões, dados persistentes, link público (copiar/compartilhar) e remoção. Deep link: /dashboards?id=ID.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Linking, Modal, Pressable, RefreshControl, Share, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  cancelAnimation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useTheme, type ThemeColors } from '@/constants/theme';
import { GlassSurface, NativeIcon, haptic as glassHaptic } from '@/components/glass';
import { Card, SegmentedControl } from '@/components/ui';
import { PG_FILTERS, filterPages, pagesApi, publicUrlOf, type PageItem } from '@/lib/dashboards/api';
import { MINI_APP_HTML } from '@/lib/dashboards/templates';
import { botsApi } from '@/lib/bots/api';
import { ago, useAction, useLoad } from '@/lib/ops/util';
import { Badge, Empty, ErrorLine, IconBtn, MenuRow, Sheet, Skeleton, SmallBtn, ToastHost, confirmAsk, haptic, kitStyles, mono, useOpsStyles, useToast } from '@/components/ops/kit';
import PagePreview from '@/components/dashboards/PagePreview';
import TemplateGallery from '@/components/dashboards/TemplateGallery';
import { PageDataSheet, PageForm, PageHistorySheet } from '@/components/dashboards/sheets';

export default function DashboardsScreen() {
  return <ToastHost><Inner /></ToastHost>;
}

const metaOf = (p: PageItem, withRev = false) => [p.botName || p.bot, withRev ? 'v' + (p.revisions || 1) : '', p.updated ? ago(p.updated) : '', p.public ? 'pública' : 'privada'].filter(Boolean).join(' · ');

function PageIcon({ p, size = 17 }: { p: PageItem; size?: number }) {
  const t = useTheme();
  const c = p.hasData ? t.ok : t.accent;
  return (
    <View style={[base.ic, { backgroundColor: c + '1f' }]}>
      <NativeIcon
        sf={p.hasData ? 'sparkles' : 'chevron.left.forwardslash.chevron.right'}
        fallback={p.hasData ? 'sparkles-outline' : 'code-slash-outline'}
        size={size}
        color={c}
        weight="semibold"
      />
    </View>
  );
}

function Inner() {
  const t = useTheme();
  const ops = useOpsStyles();
  const s = useMemo(() => makeStyles(t), [t]);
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

  const filterOptions = useMemo(
    () => PG_FILTERS.map(([k, l]) => ({ value: k, label: k === 'all' ? `${l} (${all.length})` : l })),
    [all.length],
  );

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
    <Pressable
      onPress={() => { haptic('select'); setOpenId(p.id); }}
      onLongPress={() => { haptic('medium'); setMenuId(p.id); }}
      style={({ pressed }) => ({ opacity: pressed ? 0.78 : 1 })}
    >
      <Card style={{ padding: 14 }}>
        <View style={kitStyles.row}>
          <PageIcon p={p} />
          <View style={{ flex: 1, gap: 2 }}>
            <View style={kitStyles.row}>
              <Text style={s.title} numberOfLines={1}>{p.title}</Text>
              {p.hasData ? <Badge kind="ok" small>App</Badge> : null}
            </View>
            <Text style={ops.muted} numberOfLines={1}>{p.description || '/' + p.id}</Text>
            <Text style={ops.muted} numberOfLines={1}>{metaOf(p)}</Text>
          </View>
          <IconBtn icon="ellipsis-horizontal" sf="ellipsis" label="Mais ações" color={t.muted} onPress={() => setMenuId(p.id)} />
        </View>
      </Card>
    </Pressable>
  );

  const header = (
    <View style={{ gap: 12, paddingBottom: 6 }}>
      <View style={kitStyles.row}>
        <Text style={{ color: t.text, fontSize: 20, fontWeight: '700', letterSpacing: -0.3, flex: 1 }}>Páginas e Mini-Apps</Text>
        <Badge>{String(all.length)}</Badge>
        <SmallBtn variant="primary" icon="add" sf="plus" label="Nova" onPress={() => setAddOpen(true)} />
      </View>
      <Text style={ops.muted}>Dashboards, relatórios e documentos HTML criados pelos bots ou rotinas. Privados por padrão, com link público opcional.</Text>
      <ErrorLine error={pages.error} onRetry={() => pages.reload()} />
      <GlassSurface style={s.search}>
        <NativeIcon sf="magnifyingglass" fallback="search" size={16} color={t.muted} />
        <TextInput
          style={{ flex: 1, color: t.text, fontSize: 15, paddingVertical: 10 }}
          value={q}
          onChangeText={setQ}
          placeholder="Buscar páginas e mini-apps…"
          placeholderTextColor={t.muted}
          returnKeyType="search"
          autoCorrect={false}
          accessibilityLabel="Buscar páginas e mini-apps"
        />
        {q ? <IconBtn icon="close-circle" sf="xmark.circle.fill" size={17} color={t.muted} label="Limpar busca" onPress={() => setQ('')} /> : null}
      </GlassSurface>
      <SegmentedControl value={flt} onChange={setFlt} options={filterOptions} />
      {!pages.data && pages.loading ? <Skeleton rows={4} height={76} /> : null}
    </View>
  );

  const empty = pages.data ? (
    <Empty icon="document-text-outline" tone="muted" title={all.length ? 'Nenhuma página encontrada' : 'Nenhuma página publicada ainda.'}
      text={all.length ? undefined : 'Peça no chat: "crie um dashboard HTML com…".'}>
      {all.length ? <SmallBtn label="Limpar filtro" onPress={() => { setQ(''); setFlt('all'); }} /> : null}
    </Empty>
  ) : undefined;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <FlatList
        data={list}
        keyExtractor={(p) => p.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 64 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={pages.refreshing} onRefresh={() => { pages.refresh(); setRev((n) => n + 1); }} tintColor={t.accent} colors={[t.accent]} />}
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
            <Text style={ops.muted}>{metaOf(menuPage, true)}</Text>
            <MenuRow icon="eye-outline" label="Abrir prévia" onPress={() => { setMenuId(''); setTimeout(() => setOpenId(menuPage.id), 250); }} />
            {actions(menuPage, () => setMenuId(''))}
          </>
        ) : null}
      </Sheet>

      {/* Prévia rápida */}
      <Sheet visible={Boolean(openPage) && !fullId} full title={openPage?.title} onClose={() => setOpenId('')}
        right={openPage ? (
          <View style={kitStyles.row}>
            <IconBtn icon="refresh" sf="arrow.clockwise" label="Recarregar prévia" onPress={() => setRev((n) => n + 1)} />
            <IconBtn icon="expand-outline" sf="arrow.up.left.and.arrow.down.right" label="Tela cheia" onPress={() => setFullId(openPage.id)} />
          </View>
        ) : null}>
        {openPage ? (
          <>
            <Text style={ops.muted}>{metaOf(openPage, true)}</Text>
            <Text style={[ops.muted, { fontFamily: mono }]} numberOfLines={1}>/p/{openPage.id} · {Math.max(1, Math.round((openPage.size || 0) / 1024))} KB</Text>
            {openPage.description ? <Text style={{ color: t.text, fontSize: 14, lineHeight: 20 }}>{openPage.description}</Text> : null}
            <View style={[kitStyles.row, { marginTop: 2 }]}>
              <View style={[base.liveDot, { backgroundColor: t.ok }]} /><Text style={{ color: t.ok, fontSize: 12, fontWeight: '700' }}>Prévia ao vivo</Text>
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
  const t = useTheme();
  const s = useMemo(() => makeStyles(t), [t]);
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const translateY = useSharedValue(0);
  const startY = useSharedValue(0);
  const closing = useSharedValue(false);
  const didEnd = useSharedValue(false);

  useEffect(() => {
    if (!page) return;
    cancelAnimation(translateY);
    translateY.value = 0;
    closing.value = false;
    didEnd.value = false;
  }, [page, closing, didEnd, translateY]);

  const dismissWithHaptic = useCallback(() => {
    glassHaptic.light();
    onClose();
  }, [onClose]);

  const headerSwipe = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY(10)
        .failOffsetX([-24, 24])
        .onBegin(() => {
          cancelAnimation(translateY);
          closing.value = false;
          didEnd.value = false;
          startY.value = translateY.value;
        })
        .onUpdate((e) => {
          const next = startY.value + e.translationY;
          translateY.value = next >= 0 ? next : next * 0.14;
        })
        .onEnd((e) => {
          didEnd.value = true;
          if (translateY.value > 100 || e.velocityY > 600) {
            closing.value = true;
            const target = Math.max(height, 640);
            translateY.value = reducedMotion
              ? withTiming(target, { duration: 130 }, (finished) => {
                  if (finished) runOnJS(dismissWithHaptic)();
                })
              : withSpring(
                  target,
                  {
                    velocity: Math.max(e.velocityY, 600),
                    damping: 30,
                    stiffness: 320,
                    mass: 0.75,
                    overshootClamping: true,
                  },
                  (finished) => {
                    if (finished) runOnJS(dismissWithHaptic)();
                  },
                );
          } else {
            translateY.value = reducedMotion
              ? withTiming(0, { duration: 130 })
              : withSpring(0, { velocity: e.velocityY, damping: 24, stiffness: 320, mass: 0.85 });
          }
        })
        .onFinalize(() => {
          if (!didEnd.value && !closing.value && translateY.value !== 0) {
            translateY.value = reducedMotion
              ? withTiming(0, { duration: 130 })
              : withSpring(0, { damping: 24, stiffness: 320, mass: 0.85 });
          }
        }),
    [closing, didEnd, dismissWithHaptic, height, reducedMotion, startY, translateY],
  );

  const modalAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
    opacity: interpolate(translateY.value, [0, 420], [1, 0.35], Extrapolation.CLAMP),
  }));

  return (
    <Modal visible={Boolean(page)} animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen" statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }}>
        <Animated.View style={[{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top }, modalAnimStyle]}>
          <GestureDetector gesture={headerSwipe}>
            <View collapsable={false} style={{ paddingHorizontal: 10, paddingVertical: 8 }}>
              <GlassSurface style={s.fullHead}>
                <IconBtn icon="close" sf="xmark" label="Fechar" onPress={onClose} />
                <Text style={{ color: t.text, fontSize: 16, fontWeight: '700', flex: 1 }} numberOfLines={1}>{page?.title}</Text>
                {onCopy ? <IconBtn icon="link-outline" sf="link" label="Copiar link público" onPress={onCopy} /> : null}
                <IconBtn icon="refresh" sf="arrow.clockwise" label="Recarregar prévia" onPress={onReload} />
              </GlassSurface>
            </View>
          </GestureDetector>
          {page ? <PagePreview page={page} rev={rev} onData={onData} style={{ borderRadius: 0, borderWidth: 0 }} /> : null}
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const base = StyleSheet.create({
  ic: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
});

const makeStyles = (t: ThemeColors) =>
  StyleSheet.create({
    title: { color: t.text, fontSize: 15.5, fontWeight: '600', letterSpacing: -0.15, flexShrink: 1 },
    search: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      borderRadius: 999,
      paddingHorizontal: 14,
    },
    fullHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 8,
      paddingVertical: 6,
      borderRadius: 999,
    },
  });
