// Artefatos: arquivos, imagens, áudios e documentos das conversas — filtros, busca, resumo de armazenamento, prévia,
// player de áudio, compartilhar/baixar (expo-file-system + expo-sharing), abrir com app do sistema, anotar imagem,
// abrir a conversa de origem, remover um / remover todos (ou os filtrados).
import { withStagger } from '@/components/motion';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import { useTheme, type ThemeColors } from '@/constants/theme';
import { GlassSurface, NativeIcon } from '@/components/glass';
import { Card, SegmentedControl } from '@/components/ui';
import { authHeaders } from '@/lib/api';
import { artifactFileUrl, artifactsApi, downloadArtifact, fmtBytes, kindOf, type Artifact } from '@/lib/artifacts/api';
import { useNavigateScreen } from '@/lib/ops/nav';
import { ago, useAction, useLoad } from '@/lib/ops/util';
import { Empty, ErrorLine, IconBtn, MenuRow, Sheet, Skeleton, SmallBtn, ToastHost, confirmAsk, haptic, kitStyles, useOpsStyles, useToast } from '@/components/ops/kit';
import ArtifactAudio from '@/components/artifacts/ArtifactAudio';
import ArtifactViewer from '@/components/artifacts/ArtifactViewer';
import AnnotateSheet from '@/components/artifacts/AnnotateSheet';
import VideoPoster from '@/components/media/VideoPoster';

export default function ArtifactsScreen() {
  return <ToastHost><Inner /></ToastHost>;
}

const FILTER_OPTIONS = [
  { value: 'all', label: 'Todos' },
  { value: 'image', label: 'Imagens' },
  { value: 'video', label: 'Vídeos' },
  { value: 'audio', label: 'Áudios' },
  { value: 'doc', label: 'Arquivos' },
];
const PAGE = 30;

function Inner() {
  const t = useTheme();
  const ops = useOpsStyles();
  const s = useMemo(() => makeStyles(t), [t]);
  const toast = useToast();
  const navigateScreen = useNavigateScreen();
  const arts = useLoad(() => artifactsApi.list(), [], 30000);
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [menuOpen, setMenuOpen] = useState(false);
  const [viewing, setViewing] = useState<Artifact | null>(null);
  const [annotating, setAnnotating] = useState<Artifact | null>(null);
  const [playing, setPlaying] = useState('');
  const [busy, run] = useAction(toast);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  const allItems: Artifact[] = Array.isArray(arts.data) ? arts.data : [];
  const ql = q.trim().toLowerCase();
  const list = allItems.filter((a) => {
    if (filter !== 'all' && kindOf(a) !== filter) return false;
    if (ql && !(a.origName + ' ' + a.name + ' ' + (a.chatTitle || '')).toLowerCase().includes(ql)) return false;
    return true;
  });
  const vis = list.slice(0, limit);
  const totalBytes = allItems.reduce((acc, a) => acc + (Number(a.size) || 0), 0);
  const filteredBytes = list.reduce((acc, a) => acc + (Number(a.size) || 0), 0);
  const isFiltered = filter !== 'all' || Boolean(ql);
  const summary = isFiltered
    ? `${list.length} de ${allItems.length} arquivos · ${fmtBytes(filteredBytes)} (total: ${fmtBytes(totalBytes)})`
    : `${allItems.length} arquivos · ${fmtBytes(totalBytes)}`;

  const removeAll = async () => {
    setMenuOpen(false);
    if (!list.length) return;
    const title = isFiltered ? 'Remover artefatos filtrados' : 'Remover todos os artefatos';
    if (!(await confirmAsk(title, `Apagar permanentemente ${list.length} arquivo(s) e liberar ${fmtBytes(filteredBytes)} de disco?`, 'Remover todos'))) return;
    const res = await run('delAll', () => artifactsApi.removeMany(isFiltered ? { names: list.map((a) => a.name) } : {}));
    if (res && typeof res === 'object') {
      toast(`${res.deleted ?? 0} arquivo(s) removido(s) · ${fmtBytes(res.freedBytes)} liberados`);
      arts.reload();
    }
  };
  const remove = async (a: Artifact) => {
    if (!(await confirmAsk(`Apagar o arquivo "${a.origName}"?`, '', 'Remover'))) return;
    const r = await run('d' + a.name, () => artifactsApi.remove(a.name), 'Removido');
    if (r !== undefined) {
      setViewing(null); // a galeria do visualizador ficaria com o arquivo apagado
      if (playing === a.name) setPlaying('');
      arts.setData((cur) => (cur || []).filter((x) => x.name !== a.name));
      arts.reload();
    }
  };
  const share = (a: Artifact) => run('share' + a.name, async () => {
    const f = await downloadArtifact(a);
    if (!(await Sharing.isAvailableAsync())) throw new Error('Compartilhamento indisponível neste dispositivo');
    await Sharing.shareAsync(f.uri, { dialogTitle: a.origName, mimeType: a.type || undefined });
  });
  const openWith = (a: Artifact) => run('open' + a.name, async () => {
    const f = await downloadArtifact(a);
    try { await f.preview(); } catch {
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(f.uri, { dialogTitle: a.origName, mimeType: a.type || undefined });
      else throw new Error('Nenhum app disponível para abrir este arquivo');
    }
  });
  // Ao navegar na galeria o visualizador devolve a URL da imagem: volta para o artefato salvo.
  const byRef = (a: Artifact) => allItems.find((x) => x.name === a.name || artifactFileUrl(x.name) === a.name) || a;
  const openChat = (a: Artifact) => navigateScreen('chat', { chat: String(a.chatId || '').slice(4) });
  const annotate = (a: Artifact) => {
    setViewing(null);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setAnnotating(a);
    }, 300);
  };

  const renderItem = ({ item: a }: { item: Artifact }) => {
    const k = kindOf(a);
    const icon = k === 'image' ? 'image-outline' : k === 'audio' ? 'musical-notes-outline' : k === 'video' ? 'videocam-outline' : 'document-text-outline';
    const sf = k === 'audio' && playing !== a.name ? 'play.fill' : k === 'image' ? 'photo' : k === 'audio' ? 'music.note' : k === 'video' ? 'video' : 'doc.text';
    return (
      <Card style={{ padding: 14, gap: 10 }}>
        {k === 'image' ? (
          <Pressable onPress={() => { haptic('select'); setViewing(a); }} accessibilityLabel={'Ver ' + a.origName}>
            <Image source={{ uri: artifactFileUrl(a.name), headers: authHeaders() }} style={s.thumb} contentFit="cover" transition={120} recyclingKey={a.name} />
          </Pressable>
        ) : null}
        {k === 'video' ? (
          <View style={{ alignItems: 'center' }}>
            <VideoPoster url={artifactFileUrl(a.name)} name={a.origName} meta={fmtBytes(a.size)} onPress={() => { haptic('select'); setViewing(a); }} />
          </View>
        ) : null}
        {k === 'audio' && playing === a.name ? <ArtifactAudio name={a.name} onClose={() => setPlaying('')} /> : null}
        <Pressable style={kitStyles.row} onPress={() => { haptic('select'); if (k === 'audio') setPlaying(a.name); else setViewing(a); }}>
          <View style={s.ic}>
            <NativeIcon sf={sf} fallback={k === 'audio' && playing !== a.name ? 'play' : icon} size={17} color={t.accent} weight="semibold" />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.title} numberOfLines={1}>{a.origName}</Text>
            <Text style={ops.muted} numberOfLines={1}>{[a.chatTitle || a.source, fmtBytes(a.size), a.created ? ago(a.created) : ''].filter(Boolean).join(' · ')}</Text>
          </View>
        </Pressable>
        <View style={kitStyles.row}>
          {a.chatId?.startsWith('web:') ? <SmallBtn icon="chatbubble-outline" sf="bubble.left" label="Ver conversa" onPress={() => openChat(a)} /> : null}
          <View style={{ flex: 1 }} />
          {k === 'image' ? <IconBtn icon="brush-outline" sf="pencil.tip" label="Anotar" color={t.muted} onPress={() => setAnnotating(a)} /> : null}
          {k !== 'image' ? <IconBtn icon="eye-outline" sf="eye" label="Abrir" color={t.muted} onPress={() => (k === 'audio' ? openWith(a) : setViewing(a))} /> : null}
          <IconBtn icon="share-outline" sf="square.and.arrow.up" label="Compartilhar / baixar" color={t.muted} disabled={busy === 'share' + a.name} onPress={() => share(a)} />
          <IconBtn icon="trash-outline" sf="trash" label="Remover" color={t.danger} disabled={busy === 'd' + a.name} onPress={() => remove(a)} />
        </View>
      </Card>
    );
  };

  const header = (
    <View style={{ gap: 12, paddingBottom: 6 }}>
      <View style={kitStyles.row}>
        <NativeIcon sf="folder.fill" fallback="folder-open-outline" size={20} color={t.accent} weight="semibold" />
        <Text style={{ color: t.text, fontSize: 20, fontWeight: '700', letterSpacing: -0.3, flex: 1 }}>Artefatos ({list.length})</Text>
        {list.length > 0 ? <IconBtn icon="ellipsis-horizontal" sf="ellipsis" label="Mais ações" onPress={() => setMenuOpen(true)} /> : null}
      </View>
      <Text style={ops.muted}>Todos os arquivos, imagens, áudios e documentos enviados ou gerados nas conversas.</Text>
      <ErrorLine error={arts.error} onRetry={() => arts.reload()} />
      <GlassSurface style={s.search}>
        <NativeIcon sf="magnifyingglass" fallback="search" size={16} color={t.muted} />
        <TextInput
          style={{ flex: 1, color: t.text, fontSize: 15, paddingVertical: 10 }}
          value={q}
          onChangeText={(v) => { setQ(v); setLimit(PAGE); }}
          placeholder="Filtrar"
          placeholderTextColor={t.muted}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
        />
        {q ? <IconBtn icon="close-circle" sf="xmark.circle.fill" size={17} color={t.muted} label="Limpar busca" onPress={() => setQ('')} /> : null}
      </GlassSurface>
      <SegmentedControl
        value={filter}
        onChange={(v) => { setFilter(v); setLimit(PAGE); }}
        options={FILTER_OPTIONS}
      />
      {arts.data ? <Text style={ops.muted}>{summary}</Text> : null}
      {!arts.data && arts.loading ? <Skeleton rows={4} height={80} /> : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <FlatList
        data={vis}
        keyExtractor={(a) => a.name}
        renderItem={withStagger(renderItem)}
        ListHeaderComponent={header}
        ListEmptyComponent={arts.data ? <Empty icon="folder-open-outline" tone="muted" title="Nenhum artefato encontrado." /> : undefined}
        ListFooterComponent={list.length > limit ? <SmallBtn block label={`Ver mais (${list.length - limit})`} onPress={() => setLimit((n) => n + PAGE)} /> : undefined}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 64 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={arts.refreshing} onRefresh={() => arts.refresh()} tintColor={t.accent} colors={[t.accent]} />}
      />

      <Sheet visible={menuOpen} title="Mais ações" onClose={() => setMenuOpen(false)}>
        <Text style={ops.muted}>{summary}</Text>
        <MenuRow danger icon="trash-outline" label={isFiltered ? 'Remover filtrados' : 'Remover todos'}
          sub={`${list.length} arquivo(s) · ${fmtBytes(filteredBytes)}`} disabled={busy === 'delAll'} onPress={removeAll} />
      </Sheet>

      {viewing ? (
        <ArtifactViewer key={viewing.name} item={viewing} onClose={() => setViewing(null)}
          gallery={list.filter((a) => kindOf(a) === 'image').map((a) => ({ url: artifactFileUrl(a.name), name: a.origName, type: a.type, size: a.size }))}
          onAnnotate={(a) => annotate(byRef(a))} onDelete={(a) => { haptic('medium'); remove(byRef(a)); }} />
      ) : null}
      {annotating ? <AnnotateSheet item={annotating} onClose={() => setAnnotating(null)} /> : null}
    </View>
  );
}

const makeStyles = (t: ThemeColors) =>
  StyleSheet.create({
    thumb: { width: '100%', height: 190, borderRadius: 14, backgroundColor: t.sunken },
    ic: { width: 38, height: 38, borderRadius: 11, backgroundColor: t.accent + '1f', alignItems: 'center', justifyContent: 'center' },
    title: { color: t.text, fontSize: 15.5, fontWeight: '600', letterSpacing: -0.15 },
    search: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      borderRadius: 999,
      paddingHorizontal: 14,
    },
  });
