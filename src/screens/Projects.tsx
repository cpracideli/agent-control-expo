// Projetos: agrupam conversas por repositório/pasta com instruções e variáveis de ambiente criptografadas.
import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { theme } from '@/constants/theme';
import { projectsApi } from '@/lib/projects/api';
import { matchesProjectQuery, projectBranch, projectRepoFullName } from '@/lib/projects/projects';
import { ops } from '@/lib/ops/bridge';
import { ago, useAction, useLoad } from '@/lib/ops/util';
import { Badge, Chip, Empty, ErrorLine, MenuRow, Sheet, SmallBtn, Skeleton, ToastHost, haptic, kitStyles, useToast } from '@/components/ops/kit';
import { ProjectDeleteSheet, ProjectDetailSheet, ProjectTile } from '@/components/projects/parts';
import ProjectFormSheet from '@/components/projects/ProjectFormSheet';

export default function ProjectsScreen() {
  return <ToastHost><Inner /></ToastHost>;
}

function Inner() {
  const toast = useToast();
  const router = useRouter();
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

  const botsById = useMemo(() => Object.fromEntries((botsL.data || []).map((b: any) => [b.id, b])), [botsL.data]);
  const all = projectsL.data || [];
  const detail = detailId ? all.find((p) => p.id === detailId) || null : null;

  // Deep links: /projects?project=ID abre o detalhe, /projects?new=1 abre o formulário.
  useEffect(() => {
    if (params.new) { setForm({ initial: {} }); router.setParams({ new: '' } as any); }
  }, [params.new]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const id = params.project ? String(params.project) : '';
    if (!id || !projectsL.data) return;
    if (projectsL.data.some((p) => p.id === id)) setDetailId(id); else toast('Projeto não encontrado.', 'err');
    router.setParams({ project: '' } as any);
  }, [params.project, projectsL.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeCount = all.filter((p) => !p.archived).length;
  const archivedCount = all.filter((p) => p.archived).length;
  const filtered = useMemo(() => all.filter((p) => (tab === 'archived' ? Boolean(p.archived) : !p.archived)).filter((p) => matchesProjectQuery(p, query)), [all, tab, query]);

  const startChat = async (p: any) => {
    const c = await run('chat' + p.id, () => projectsApi.newChat({ projectId: p.id }));
    if (c?.id) { haptic('medium'); setDetailId(''); router.push({ pathname: '/chat', params: { chat: String(c.id).replace(/^web:/, '') } } as any); }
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
      <Pressable onPress={() => setDetailId(p.id)} onLongPress={() => { haptic('medium'); setMenuFor(p); }} delayLongPress={350} style={({ pressed }) => [s.card, pressed && { opacity: 0.75 }]}>
        <View style={kitStyles.row}>
          <ProjectTile project={p} size={38} />
          <View style={{ flex: 1, gap: 2 }}>
            <View style={kitStyles.wrap}>
              <Text style={{ color: theme.text, fontWeight: '800', fontSize: 15.5, flexShrink: 1 }} numberOfLines={1}>{p.name}</Text>
              {p.pinned ? <Ionicons name="pin" size={13} color={theme.muted} /> : null}
              {syncing ? <Badge kind="warn">Sincronizando…</Badge> : null}
              {p.exists === false ? <Badge kind="err">Erro git</Badge> : null}
            </View>
            <Text style={kitStyles.muted} numberOfLines={2}>{p.description || 'Sem descrição.'}</Text>
          </View>
          <Pressable hitSlop={8} onPress={() => setMenuFor(p)} accessibilityLabel="Ações"><Ionicons name="ellipsis-horizontal" size={20} color={theme.muted} /></Pressable>
        </View>
        <View style={kitStyles.wrap}>
          {repo || branch ? <View style={s.chip}><Ionicons name="git-branch-outline" size={12} color={theme.muted} /><Text style={s.chipTxt} numberOfLines={1}>{repo ? `${repo}${branch ? ':' + branch : ''}` : branch}</Text></View> : null}
          {!repo && p.workdirRel ? <View style={s.chip}><Text style={s.chipTxt} numberOfLines={1}>{p.workdirRel}</Text></View> : null}
          <View style={s.chip}><Ionicons name="lock-closed-outline" size={11} color={theme.muted} /><Text style={s.chipTxt}>{p.envCount || 0} vars</Text></View>
          <View style={s.chip}><Ionicons name="chatbubble-outline" size={11} color={theme.muted} /><Text style={s.chipTxt}>{p.chatCount || 0}</Text></View>
          {p.updated ? <Text style={kitStyles.muted}>{ago(p.updated)}</Text> : null}
        </View>
        <View style={kitStyles.row}>
          <SmallBtn variant="primary" icon="chatbubble-ellipses-outline" label="Nova conversa" busy={busy === 'chat' + p.id} onPress={() => startChat(p)} />
          <View style={{ flex: 1 }} />
          {repo ? <SmallBtn icon="refresh" busy={syncing} onPress={() => quickSync(p)} /> : null}
          <SmallBtn icon="create-outline" onPress={() => setForm({ initial: p })} />
          <SmallBtn icon={p.archived ? 'arrow-undo-outline' : 'archive-outline'} busy={busy === 'arch' + p.id} onPress={() => toggleArchive(p)} />
        </View>
      </Pressable>
    );
  };

  const header = (
    <View style={{ gap: 10, paddingBottom: 6 }}>
      <Text style={kitStyles.muted}>Agrupe conversas por repositório ou pasta do workspace, com instruções próprias e variáveis de ambiente criptografadas.</Text>
      <ErrorLine error={projectsL.error} onRetry={() => projectsL.reload()} />
      <View style={kitStyles.row}>
        <Chip label={`Ativos (${activeCount})`} on={tab === 'active'} onPress={() => setTab('active')} />
        <Chip label={`Arquivados (${archivedCount})`} on={tab === 'archived'} onPress={() => setTab('archived')} />
        <View style={{ flex: 1 }} />
        <SmallBtn variant="primary" icon="add" label="Novo" onPress={() => setForm({ initial: {} })} />
      </View>
      <View style={s.search}>
        <Ionicons name="search" size={15} color={theme.muted} />
        <TextInput value={query} onChangeText={setQuery} placeholder="Buscar por nome, repo ou pasta…" placeholderTextColor={theme.muted} autoCapitalize="none" style={{ flex: 1, color: theme.text, paddingVertical: 9 }} clearButtonMode="while-editing" />
      </View>
      {projectsL.loading && !projectsL.data ? <Skeleton rows={3} /> : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <FlatList
        data={filtered}
        keyExtractor={(p) => p.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={projectsL.data ? (
          <Empty icon="folder-open-outline" tone="muted" title={tab === 'archived' ? 'Nenhum projeto arquivado.' : 'Nenhum projeto ainda'} text={tab === 'archived' ? undefined : 'Crie um projeto para isolar código, instruções e variáveis de ambiente por repositório ou pasta.'}>
            {tab !== 'archived' ? <SmallBtn variant="primary" icon="add" label="Criar projeto" onPress={() => setForm({ initial: {} })} /> : null}
          </Empty>
        ) : undefined}
        contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={projectsL.refreshing} onRefresh={() => { projectsL.refresh(); chatsL.reload(); }} tintColor={theme.accent} />}
      />
      {form ? <ProjectFormSheet initial={form.initial} initialSection={form.section} bots={botsL.data} providers={providersL.data} onClose={() => setForm(null)} onSaved={() => projectsL.reload()} /> : null}
      {deleting ? <ProjectDeleteSheet project={deleting} onClose={() => setDeleting(null)} onDeleted={() => { if (detailId === deleting.id) setDetailId(''); projectsL.reload(); }} /> : null}
      {detail ? (
        <ProjectDetailSheet project={detail} chats={chatsL.data} botsById={botsById} onClose={() => setDetailId('')} onNewChat={startChat}
          onEdit={(p, section) => setForm({ initial: p, section })} onTogglePin={togglePin} onToggleArchive={toggleArchive} onDelete={setDeleting} onSynced={() => projectsL.reload()} />
      ) : null}
      <Sheet visible={Boolean(menuFor)} title={menuFor?.name || ''} onClose={() => setMenuFor(null)}>
        {menuFor ? (
          <>
            <MenuRow icon="chatbubble-ellipses-outline" label="Nova conversa neste projeto" onPress={() => { const p = menuFor; setMenuFor(null); startChat(p); }} />
            {projectRepoFullName(menuFor) ? <MenuRow icon="refresh" label="Sincronizar / Pull" onPress={() => { const p = menuFor; setMenuFor(null); quickSync(p); }} /> : null}
            <MenuRow icon="create-outline" label="Editar" onPress={() => { const p = menuFor; setMenuFor(null); setForm({ initial: p }); }} />
            <MenuRow icon="pin-outline" label={menuFor.pinned ? 'Desafixar' : 'Fixar'} onPress={() => { const p = menuFor; setMenuFor(null); togglePin(p); }} />
            <MenuRow icon={menuFor.archived ? 'arrow-undo-outline' : 'archive-outline'} label={menuFor.archived ? 'Restaurar' : 'Arquivar'} onPress={() => { const p = menuFor; setMenuFor(null); toggleArchive(p); }} />
            <MenuRow icon="trash-outline" danger label="Excluir" onPress={() => { const p = menuFor; setMenuFor(null); setDeleting(p); }} />
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

const s = StyleSheet.create({
  card: { gap: 10, padding: 12, borderRadius: 16, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: theme.cardAlt, maxWidth: '100%' },
  chipTxt: { color: theme.text, fontSize: 12, fontFamily: 'monospace', flexShrink: 1 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: theme.cardAlt },
});
