// Projetos: agrupam conversas por repositório/pasta com instruções e variáveis de ambiente criptografadas.
import { withStagger } from '@/components/motion';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic as glassHaptic } from '@/components/glass';
import { GlassPill, SegmentedControl } from '@/components/ui';
import { projectsApi } from '@/lib/projects/api';
import { matchesProjectQuery, projectBranch, projectRepoFullName } from '@/lib/projects/projects';
import { ops } from '@/lib/ops/bridge';
import { useNavigateScreen } from '@/lib/ops/nav';
import { ago, useAction, useLoad } from '@/lib/ops/util';
import { Badge, Empty, ErrorLine, MenuRow, Sheet, SmallBtn, Skeleton, ToastHost, haptic, kitStyles, mono, useOpsStyles, useToast } from '@/components/ops/kit';
import { ProjectDeleteSheet, ProjectDetailSheet, ProjectTile } from '@/components/projects/parts';
import ProjectFormSheet from '@/components/projects/ProjectFormSheet';

export default function ProjectsScreen() {
  return <ToastHost><Inner /></ToastHost>;
}

function Inner() {
  const t = useTheme();
  const opsStyles = useOpsStyles();
  const toast = useToast();
  const router = useRouter();
  const navigateScreen = useNavigateScreen();
  const params = useLocalSearchParams<{ project?: string; new?: string }>();
  const projectsL = useLoad(() => projectsApi.list(), [], 30000);
  const chatsL = useLoad(() => projectsApi.chats(), [], 30000);
  const botsL = useLoad(() => ops.bots(), []);
  const providersL = useLoad(() => ops.providers(), []);
  const [busy, run] = useAction(toast);

  const [tab, setTab] = useState<'active' | 'archived'>('active');
  const [query, setQuery] = useState('');
  const [detailId, setDetailId] = useState('');
  const [form, setForm] = useState<{ initial: any; section?: string } | null>(null);
  const [deleting, setDeleting] = useState<any>(null);
  const [syncingId, setSyncingId] = useState('');
  const [menuFor, setMenuFor] = useState<any>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);
  const openAfterClose = useCallback((fn: () => void) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      fn();
    }, 300);
  }, []);

  const botsById = useMemo(() => Object.fromEntries((Array.isArray(botsL.data) ? botsL.data : []).map((b: any) => [b.id, b])), [botsL.data]);
  const all = useMemo(() => (Array.isArray(projectsL.data) ? projectsL.data : []), [projectsL.data]);
  const detail = detailId ? all.find((p) => p.id === detailId) || null : null;

  // Deep links: /projects?project=ID abre o detalhe, /projects?new=1 abre o formulário.
  useEffect(() => {
    if (!params.new) return undefined;
    const raf = requestAnimationFrame(() => {
      router.setParams({ new: '' } as any);
      setForm({ initial: {} });
    });
    return () => cancelAnimationFrame(raf);
  }, [params.new]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const id = params.project ? String(params.project) : '';
    if (!id || !projectsL.data) return undefined;
    const exists = all.some((p) => p.id === id);
    const raf = requestAnimationFrame(() => {
      router.setParams({ project: '' } as any);
      if (exists) setDetailId(id);
      else toast('Projeto não encontrado.', 'err');
    });
    return () => cancelAnimationFrame(raf);
  }, [params.project, projectsL.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeCount = all.filter((p) => !p.archived).length;
  const archivedCount = all.filter((p) => p.archived).length;
  const filtered = useMemo(() => all.filter((p) => (tab === 'archived' ? Boolean(p.archived) : !p.archived)).filter((p) => matchesProjectQuery(p, query)), [all, tab, query]);

  const startChat = async (p: any) => {
    const c = await run('chat' + p.id, () => projectsApi.newChat({ projectId: p.id }));
    if (c?.id) {
      haptic('medium');
      setDetailId('');
      navigateScreen('chat', { chat: String(c.id).replace(/^web:/, '') });
    }
  };
  const toggleArchive = async (p: any) => {
    const next = !p.archived;
    const r = await run('arch' + p.id, () => projectsApi.patch(p.id, { archived: next }), next ? 'Projeto arquivado' : 'Projeto restaurado');
    if (r) projectsL.reload();
  };
  const togglePin = async (p: any) => {
    const r = await run('pin' + p.id, () => projectsApi.patch(p.id, { pinned: !p.pinned }), 'Salvo');
    if (r) projectsL.reload();
  };
  const quickSync = async (p: any) => {
    setSyncingId(p.id);
    try { await projectsApi.sync(p.id, {}); haptic('medium'); toast('Repositório atualizado'); projectsL.reload(); }
    catch (e: any) { toast(e.message, 'err'); setDetailId(p.id); }
    finally { setSyncingId(''); }
  };

  const renderItem = ({ item: p }: { item: any }) => {
    const repo = projectRepoFullName(p), branch = projectBranch(p);
    const syncing = syncingId === p.id;
    return (
      <Pressable
        onPress={() => { glassHaptic.selection(); setDetailId(p.id); }}
        onLongPress={() => { haptic('medium'); setMenuFor(p); }}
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
          <ProjectTile project={p} size={40} />
          <View style={{ flex: 1, gap: 2 }}>
            <View style={kitStyles.wrap}>
              <Text style={{ color: t.text, fontWeight: '700', fontSize: 16, flexShrink: 1, letterSpacing: -0.2 }} numberOfLines={1}>{p.name}</Text>
              {p.pinned ? <NativeIcon sf="pin.fill" fallback="pin" size={13} color={t.muted} /> : null}
              {syncing ? <Badge kind="warn">Sincronizando…</Badge> : null}
              {p.exists === false ? <Badge kind="err">Erro git</Badge> : null}
            </View>
            <Text style={opsStyles.muted} numberOfLines={2}>{p.description || 'Sem descrição.'}</Text>
          </View>
          <Pressable hitSlop={8} onPress={() => { glassHaptic.light(); setMenuFor(p); }} accessibilityLabel="Ações">
            <NativeIcon sf="ellipsis" fallback="ellipsis-horizontal" size={19} color={t.muted} />
          </Pressable>
        </View>
        <View style={kitStyles.wrap}>
          {repo || branch ? (
            <View style={[s.chip, { backgroundColor: t.sunken }]}>
              <NativeIcon sf="arrow.triangle.branch" fallback="git-branch-outline" size={12} color={t.muted} />
              <Text style={[s.chipTxt, { color: t.text }]} numberOfLines={1}>{repo ? `${repo}${branch ? ':' + branch : ''}` : branch}</Text>
            </View>
          ) : null}
          {!repo && p.workdirRel ? (
            <View style={[s.chip, { backgroundColor: t.sunken }]}>
              <Text style={[s.chipTxt, { color: t.text }]} numberOfLines={1}>{p.workdirRel}</Text>
            </View>
          ) : null}
          <View style={[s.chip, { backgroundColor: t.sunken }]}>
            <NativeIcon sf="lock.fill" fallback="lock-closed-outline" size={11} color={t.muted} />
            <Text style={[s.chipTxt, { color: t.text }]}>{p.envCount || 0} vars</Text>
          </View>
          <View style={[s.chip, { backgroundColor: t.sunken }]}>
            <NativeIcon sf="bubble.left" fallback="chatbubble-outline" size={11} color={t.muted} />
            <Text style={[s.chipTxt, { color: t.text }]}>{p.chatCount || 0}</Text>
          </View>
          {p.updated ? <Text style={opsStyles.muted}>{ago(p.updated)}</Text> : null}
        </View>
        <View style={kitStyles.row}>
          <SmallBtn variant="primary" icon="chatbubble-ellipses-outline" label="Nova conversa" busy={busy === 'chat' + p.id} onPress={() => startChat(p)} />
          <View style={{ flex: 1 }} />
          {repo ? <SmallBtn icon="refresh" busy={syncing} onPress={() => quickSync(p)} /> : null}
          <SmallBtn icon="create-outline" onPress={() => setForm({ initial: p })} />
          <SmallBtn icon={p.archived ? 'arrow-undo-outline' : 'archive-outline'} sf={p.archived ? 'arrow.uturn.backward' : 'archivebox'} busy={busy === 'arch' + p.id} onPress={() => toggleArchive(p)} />
        </View>
      </Pressable>
    );
  };

  const header = (
    <View style={{ gap: 10, paddingBottom: 6 }}>
      <Text style={opsStyles.muted}>Agrupe conversas por repositório ou pasta do workspace, com instruções próprias e variáveis de ambiente criptografadas.</Text>
      <ErrorLine error={projectsL.error} onRetry={() => projectsL.reload()} />
      <View style={kitStyles.row}>
        <SegmentedControl
          style={{ flex: 1 }}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'active', label: `Ativos (${activeCount})` },
            { value: 'archived', label: `Arquivados (${archivedCount})` },
          ]}
        />
        <GlassPill
          label="Novo"
          icon={{ sf: 'plus', fallback: 'add' }}
          onPress={() => setForm({ initial: {} })}
        />
      </View>
      <View style={[s.search, { backgroundColor: t.sunken }]}>
        <NativeIcon sf="magnifyingglass" fallback="search" size={16} color={t.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Buscar por nome, repo ou pasta…"
          placeholderTextColor={t.muted}
          autoCapitalize="none"
          style={{ flex: 1, color: t.text, paddingVertical: 10, fontSize: 15 }}
          clearButtonMode="while-editing"
        />
        {query ? (
          <Pressable hitSlop={8} onPress={() => setQuery('')} accessibilityLabel="Limpar busca">
            <NativeIcon sf="xmark.circle.fill" fallback="close-circle" size={17} color={t.muted} />
          </Pressable>
        ) : null}
      </View>
      {projectsL.loading && !projectsL.data ? <Skeleton rows={3} /> : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <FlatList
        data={filtered}
        keyExtractor={(p) => p.id}
        renderItem={withStagger(renderItem)}
        ListHeaderComponent={header}
        ListEmptyComponent={projectsL.data ? (
          <Empty icon="folder-open-outline" tone="muted" title={tab === 'archived' ? 'Nenhum projeto arquivado.' : 'Nenhum projeto ainda'} text={tab === 'archived' ? undefined : 'Crie um projeto para isolar código, instruções e variáveis de ambiente por repositório ou pasta.'}>
            {tab !== 'archived' ? <SmallBtn variant="primary" icon="add" label="Criar projeto" onPress={() => setForm({ initial: {} })} /> : null}
          </Empty>
        ) : undefined}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 44 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={projectsL.refreshing} onRefresh={() => { projectsL.refresh(); chatsL.reload(); }} tintColor={t.accent} colors={[t.accent]} />}
      />
      {form ? <ProjectFormSheet initial={form.initial} initialSection={form.section} bots={botsL.data} providers={providersL.data} onClose={() => setForm(null)} onSaved={() => projectsL.reload()} /> : null}
      {deleting ? <ProjectDeleteSheet project={deleting} onClose={() => setDeleting(null)} onDeleted={() => { if (detailId === deleting.id) setDetailId(''); projectsL.reload(); }} /> : null}
      {detail ? (
        <ProjectDetailSheet project={detail} chats={chatsL.data} botsById={botsById} onClose={() => setDetailId('')} onNewChat={startChat}
          onEdit={(p, section) => openAfterClose(() => setForm({ initial: p, section }))} onTogglePin={togglePin} onToggleArchive={toggleArchive}
          onDelete={(p) => openAfterClose(() => setDeleting(p))} onSynced={() => projectsL.reload()} />
      ) : null}
      <Sheet visible={Boolean(menuFor)} title={menuFor?.name || ''} onClose={() => setMenuFor(null)}>
        {menuFor ? (
          <>
            <MenuRow icon="chatbubble-ellipses-outline" label="Nova conversa neste projeto" onPress={() => { const p = menuFor; setMenuFor(null); startChat(p); }} />
            {projectRepoFullName(menuFor) ? <MenuRow icon="refresh" label="Sincronizar / Pull" onPress={() => { const p = menuFor; setMenuFor(null); quickSync(p); }} /> : null}
            <MenuRow icon="create-outline" label="Editar" onPress={() => { const p = menuFor; setMenuFor(null); openAfterClose(() => setForm({ initial: p })); }} />
            <MenuRow icon="pin-outline" label={menuFor.pinned ? 'Desafixar' : 'Fixar'} onPress={() => { const p = menuFor; setMenuFor(null); togglePin(p); }} />
            <MenuRow icon={menuFor.archived ? 'arrow-undo-outline' : 'archive-outline'} label={menuFor.archived ? 'Restaurar' : 'Arquivar'} onPress={() => { const p = menuFor; setMenuFor(null); toggleArchive(p); }} />
            <MenuRow icon="trash-outline" danger label="Excluir" onPress={() => { const p = menuFor; setMenuFor(null); openAfterClose(() => setDeleting(p)); }} />
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

const s = StyleSheet.create({
  card: { gap: 10, padding: 15, borderWidth: StyleSheet.hairlineWidth },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 9, maxWidth: '100%' },
  chipTxt: { fontSize: 12, fontFamily: mono, flexShrink: 1 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderRadius: 14 },
});
