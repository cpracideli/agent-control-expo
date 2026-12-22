// Artefatos: arquivos, imagens, áudios e documentos das conversas — filtros, busca, resumo de armazenamento, prévia,
// player de áudio, compartilhar/baixar (expo-file-system + expo-sharing), abrir com app do sistema, anotar imagem,
// abrir a conversa de origem, remover um / remover todos (ou os filtrados).
import React, { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { theme } from '@/constants/theme';
import { authHeaders } from '@/lib/api';
import { artifactFileUrl, artifactsApi, downloadArtifact, fmtBytes, kindOf, type Artifact } from '@/lib/artifacts/api';
import { ago, useAction, useLoad } from '@/lib/ops/util';
import { Chip, Empty, ErrorLine, IconBtn, MenuRow, Sheet, Skeleton, SmallBtn, ToastHost, confirmAsk, haptic, kitStyles, useToast } from '@/components/ops/kit';
import ArtifactAudio from '@/components/artifacts/ArtifactAudio';
import ArtifactViewer from '@/components/artifacts/ArtifactViewer';
import AnnotateSheet from '@/components/artifacts/AnnotateSheet';

export default function ArtifactsScreen() {
  return <ToastHost><Inner /></ToastHost>;
}

const FILTERS: [string, string][] = [['all', 'Todos'], ['image', 'Imagens'], ['audio', 'Áudios'], ['doc', 'Arquivos']];
const PAGE = 30;

function Inner() {
  const toast = useToast();
  const router = useRouter();
  const arts = useLoad(() => artifactsApi.list(), [], 30000);
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [menuOpen, setMenuOpen] = useState(false);
  const [viewing, setViewing] = useState<Artifact | null>(null);
  const [annotating, setAnnotating] = useState<Artifact | null>(null);
  const [playing, setPlaying] = useState('');
  const [busy, run] = useAction(toast);

  const allItems: Artifact[] = arts.data || [];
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
      if (viewing?.name === a.name) setViewing(null);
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
  const openChat = (a: Artifact) => router.push({ pathname: '/chat', params: { chat: String(a.chatId).slice(4) } } as any);
  const annotate = (a: Artifact) => { setViewing(null); setTimeout(() => setAnnotating(a), 250); };

  const renderItem = ({ item: a }: { item: Artifact }) => {
    const k = kindOf(a);
    const icon = k === 'image' ? 'image-outline' : k === 'audio' ? 'musical-notes-outline' : 'document-text-outline';
    return (
      <View style={s.card}>
        {k === 'image' ? (
          <Pressable onPress={() => setViewing(a)} accessibilityLabel={'Ver ' + a.origName}>
            <Image source={{ uri: artifactFileUrl(a.name), headers: authHeaders() }} style={s.thumb} contentFit="cover" transition={120} recyclingKey={a.name} />
          </Pressable>
        ) : null}
        {k === 'audio' && playing === a.name ? <ArtifactAudio name={a.name} onClose={() => setPlaying('')} /> : null}
        <Pressable style={kitStyles.row} onPress={() => (k === 'audio' ? setPlaying(a.name) : setViewing(a))}>
          <View style={s.ic}>
            <Ionicons name={k === 'audio' && playing !== a.name ? 'play' : icon} size={17} color={theme.accent} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.title} numberOfLines={1}>{a.origName}</Text>
            <Text style={kitStyles.muted} numberOfLines={1}>{[a.chatTitle || a.source, fmtBytes(a.size), a.created ? ago(a.created) : ''].filter(Boolean).join(' · ')}</Text>
          </View>
        </Pressable>
        <View style={kitStyles.row}>
          {a.chatId?.startsWith('web:') ? <SmallBtn icon="chatbubble-outline" label="Ver conversa" onPress={() => openChat(a)} /> : null}
          <View style={{ flex: 1 }} />
          {k === 'image' ? <IconBtn icon="brush-outline" label="Anotar" color={theme.muted} onPress={() => setAnnotating(a)} /> : null}
          {k !== 'image' ? <IconBtn icon="eye-outline" label="Abrir" color={theme.muted} onPress={() => (k === 'audio' ? openWith(a) : setViewing(a))} /> : null}
          <IconBtn icon="share-outline" label="Compartilhar / baixar" color={theme.muted} disabled={busy === 'share' + a.name} onPress={() => share(a)} />
          <IconBtn icon="trash-outline" label="Remover" color={theme.danger} disabled={busy === 'd' + a.name} onPress={() => remove(a)} />
        </View>
      </View>
    );
  };

  const header = (
    <View style={{ gap: 10, paddingBottom: 6 }}>
      <View style={kitStyles.row}>
        <Ionicons name="folder-open-outline" size={18} color={theme.accent} />
        <Text style={{ color: theme.text, fontSize: 17, fontWeight: '800', flex: 1 }}>Artefatos ({list.length})</Text>
        {list.length > 0 ? <IconBtn icon="ellipsis-horizontal" label="Mais ações" onPress={() => setMenuOpen(true)} /> : null}
      </View>
      <Text style={kitStyles.muted}>Todos os arquivos, imagens, áudios e documentos enviados ou gerados nas conversas.</Text>
      <ErrorLine error={arts.error} onRetry={() => arts.reload()} />
      <View style={s.search}>
        <Ionicons name="search" size={16} color={theme.muted} />
        <TextInput style={{ flex: 1, color: theme.text, fontSize: 15, paddingVertical: 9 }} value={q} onChangeText={(v) => { setQ(v); setLimit(PAGE); }}
          placeholder="Filtrar" placeholderTextColor={theme.muted} returnKeyType="search" autoCorrect={false} autoCapitalize="none" />
        {q ? <IconBtn icon="close-circle" size={18} color={theme.muted} label="Limpar busca" onPress={() => setQ('')} /> : null}
      </View>
      <View style={kitStyles.wrap}>
        {FILTERS.map(([k, l]) => <Chip key={k} label={l} on={filter === k} onPress={() => { setFilter(k); setLimit(PAGE); }} />)}
      </View>
      {arts.data ? <Text style={kitStyles.muted}>{summary}</Text> : null}
      {!arts.data && arts.loading ? <Skeleton rows={4} height={80} /> : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <FlatList
        data={vis}
        keyExtractor={(a) => a.name}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={arts.data ? <Empty icon="folder-open-outline" tone="muted" title="Nenhum artefato encontrado." /> : undefined}
        ListFooterComponent={list.length > limit ? <SmallBtn block label={`Ver mais (${list.length - limit})`} onPress={() => setLimit((n) => n + PAGE)} /> : undefined}
        contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={arts.refreshing} onRefresh={() => arts.refresh()} tintColor={theme.accent} />}
      />

      <Sheet visible={menuOpen} title="Mais ações" onClose={() => setMenuOpen(false)}>
        <Text style={kitStyles.muted}>{summary}</Text>
        <MenuRow danger icon="trash-outline" label={isFiltered ? 'Remover filtrados' : 'Remover todos'}
          sub={`${list.length} arquivo(s) · ${fmtBytes(filteredBytes)}`} disabled={busy === 'delAll'} onPress={removeAll} />
      </Sheet>

      {viewing ? (
        <ArtifactViewer key={viewing.name} item={viewing} busy={busy} onClose={() => setViewing(null)} onShare={share} onOpenWith={openWith}
          onAnnotate={annotate} onDelete={(a) => { haptic('medium'); remove(a); }} />
      ) : null}
      {annotating ? <AnnotateSheet item={annotating} onClose={() => setAnnotating(null)} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { padding: 12, gap: 10, borderRadius: 16, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  thumb: { width: '100%', height: 190, borderRadius: 12, backgroundColor: theme.cardAlt },
  ic: { width: 34, height: 34, borderRadius: 10, backgroundColor: theme.accent + '22', alignItems: 'center', justifyContent: 'center' },
  title: { color: theme.text, fontSize: 15, fontWeight: '700' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.card, borderRadius: 12, paddingHorizontal: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
});
