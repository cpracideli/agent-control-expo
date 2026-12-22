// Aba ai-memory: projetos, páginas (filtro por grupo + busca), leitura, edição, criação, exclusão e sugestão.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { GlassSurface, NativeIcon, haptic } from '@/components/glass';
import { SectionHeader } from '@/components/ui';
import { Badge, Chip, ErrorLine, MenuRow, Sheet, SmallBtn, confirmAsk, kitStyles, useOpsStyles, useToast } from '@/components/ops/kit';
import { ago, dateTime, useLoad } from '@/lib/ops/util';
import { GROUP_LABEL, Group, KIND_GROUP, SuggestItem, memApi } from '@/lib/memory/api';
import { Code, Editor, SearchBox, SuggestSheet, Viewer, useMemoryPartStyles } from './parts';

export default function AiMemory({ link, onLinkDone }: { link: { project?: string; path?: string } | null; onLinkDone: () => void }) {
  const t = useTheme();
  const ops = useOpsStyles();
  const s = useMemoryPartStyles();
  const toast = useToast();
  const projects = useLoad(() => memApi.projects(), []);
  const [project, setProject] = useState('workspace');
  const pages = useLoad(() => memApi.pages(project), [project]);
  const [q, setQ] = useState('');
  const [group, setGroup] = useState<Group>('fact');
  const [open, setOpen] = useState<{ path: string; page?: any } | null>(null);
  const [editing, setEditing] = useState<any>(null);
  const [suggesting, setSuggesting] = useState<SuggestItem | null>(null);
  const [pickProject, setPickProject] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);
  const openAfterClose = useCallback((fn: () => void) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      fn();
    }, 300);
  }, []);

  const all = useMemo(() => (Array.isArray(pages.data) ? pages.data : []), [pages.data]);
  const list = useMemo(() => all
    .filter((p) => group === 'all' || KIND_GROUP(p.kind) === group)
    .filter((p) => !q || (p.title + ' ' + p.path).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || ''))), [all, group, q]);
  const counts = useMemo(() => all.reduce((a: Record<string, number>, p) => { const g = KIND_GROUP(p.kind); a[g] = (a[g] || 0) + 1; return a; }, {}), [all]);
  const projList: any[] = Array.isArray(projects.data?.projects) ? projects.data.projects : [{ project_name: 'workspace' }];

  const openPage = async (path: string, proj = project) => {
    setOpen({ path });
    try {
      const page = await memApi.page(proj, path);
      setOpen((o) => (o && o.path === path ? { path, page } : o));
    } catch (e: any) { toast(e?.message || 'Erro', 'err'); setOpen(null); }
  };
  const save = async (v: any) => {
    try {
      await memApi.savePage({
        project, path: v.path, title: v.title, body: v.body, kind: v.kind || undefined,
        tags: String(v.tags || '').split(',').map((x) => x.trim()).filter(Boolean), pinned: v.pinned, tier: v.tier,
      });
      toast('Memória salva'); pages.reload(); if (open) openPage(v.path);
    } catch (e: any) { toast(e?.message || 'Erro', 'err'); throw e; }
  };
  const del = async (p: any) => {
    if (!(await confirmAsk(`Apagar "${p.title}"?`, '', 'Apagar'))) return;
    try { await memApi.deletePage(project, p.path); toast('Página apagada (dá para restaurar pelo ai-memory)'); setOpen(null); pages.reload(); }
    catch (e: any) { toast(e?.message || 'Erro', 'err'); }
  };

  // Deep link #/memory/ai/<projeto>/<path>
  useEffect(() => {
    if (!link) return;
    const proj = link.project || project;
    const path = link.path;
    onLinkDone();
    const raf = requestAnimationFrame(() => {
      if (link.project && link.project !== project) setProject(link.project);
      if (path) void openPage(path, proj);
    });
    return () => cancelAnimationFrame(raf);
  }, [link]); // eslint-disable-line react-hooks/exhaustive-deps

  const pg = open?.page;
  const header = (
    <View style={{ gap: 10, paddingBottom: 4 }}>
      <View style={kitStyles.row}>
        <Pressable
          onPress={() => {
            haptic.selection();
            setPickProject(true);
          }}
          accessibilityLabel="Projeto"
          style={({ pressed }) => [{ flex: 1, opacity: pressed ? 0.75 : 1 }]}
        >
          <GlassSurface isInteractive style={localStyles.projectPicker}>
            <NativeIcon sf="folder" fallback="folder-outline" size={16} color={t.accent} weight="semibold" />
            <Text style={{ color: t.text, flex: 1, fontSize: 15, fontWeight: '500' }} numberOfLines={1}>
              {project}
            </Text>
            <NativeIcon sf="chevron.down" fallback="chevron-down" size={14} color={t.muted} weight="semibold" />
          </GlassSurface>
        </Pressable>
        <SmallBtn variant="primary" icon="add" label="Nova" onPress={() => setEditing({ exists: false, path: 'notes/', title: '', kind: 'fact', tags: '', body: '' })} />
      </View>
      <View style={kitStyles.wrap}>
        {(['fact', 'session', 'other', 'all'] as Group[]).map((g) => (
          <Chip key={g} label={GROUP_LABEL[g] + (g !== 'all' && counts[g] ? ' ' + counts[g] : '')} on={group === g} onPress={() => setGroup(g)} />
        ))}
      </View>
      <SearchBox value={q} onChange={setQ} />
      <ErrorLine error={pages.error || projects.error} onRetry={() => { projects.reload(); pages.reload(); }} />
      {list.length > 0 ? <SectionHeader first title={`Páginas (${list.length})`} /> : null}
    </View>
  );

  return (
    <>
      <FlatList
        data={list}
        keyExtractor={(p) => p.path}
        ListHeaderComponent={header}
        renderItem={({ item: p }) => (
          <Pressable
            onPress={() => {
              haptic.selection();
              openPage(p.path);
            }}
            style={({ pressed }) => [s.row, pressed && { opacity: 0.72 }]}
          >
            <View style={{ flex: 1, gap: 3 }}>
              <View style={kitStyles.row}>
                {p.pinned ? <NativeIcon sf="pin.fill" fallback="pin" size={13} color={t.warn} /> : null}
                <Text style={s.title} numberOfLines={1}>{p.title}</Text>
              </View>
              <Text style={ops.muted} numberOfLines={1}>{p.path} · há {ago(p.updated_at)}</Text>
            </View>
            {p.kind ? <Badge>{p.kind}</Badge> : null}
            <NativeIcon sf="chevron.right" fallback="chevron-forward" size={13} color={t.muted} weight="semibold" />
          </Pressable>
        )}
        ListEmptyComponent={pages.data ? <Text style={[ops.muted, { textAlign: 'center', marginTop: 20 }]}>Nada por aqui.</Text> : undefined}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={20}
        refreshControl={
          <RefreshControl
            refreshing={pages.refreshing}
            onRefresh={() => { projects.reload(); pages.refresh(); }}
            tintColor={t.accent}
            colors={[t.accent]}
          />
        }
      />

      <Sheet visible={pickProject} title="Projeto" onClose={() => setPickProject(false)}>
        <View style={{ gap: 6 }}>
          {projList.map((p) => (
            <MenuRow
              key={p.project_id || p.project_name}
              label={p.project_name + (p.page_count != null ? ` (${p.page_count})` : '')}
              on={p.project_name === project}
              onPress={() => { setPickProject(false); setProject(p.project_name); setOpen(null); }}
            />
          ))}
        </View>
      </Sheet>

      <Viewer
        visible={Boolean(open)}
        title={pg?.title || open?.path || ''}
        body={pg ? pg.body_markdown || '' : null}
        meta={pg ? (
          <>
            <Code>{pg.path}</Code>
            <View style={kitStyles.wrap}>
              {pg.kind ? <Badge>{pg.kind}</Badge> : null}
              {pg.tier ? <Badge>{pg.tier}</Badge> : null}
              {pg.pinned ? <Badge kind="ok">pinned</Badge> : null}
            </View>
            {pg.frontmatter?.tags?.length ? <Text style={ops.muted}>#{pg.frontmatter.tags.join(' #')}</Text> : null}
            <Text style={ops.muted}>Atualizada em {dateTime(pg.updated_at)}</Text>
          </>
        ) : undefined}
        onSuggest={pg ? () => {
          const item: SuggestItem = { source: 'ai-memory', label: pg.title, ref: `${project} / ${pg.path}`, content: pg.body_markdown || '' };
          setOpen(null);
          openAfterClose(() => setSuggesting(item));
        } : undefined}
        onEdit={pg ? () => {
          const draft = { exists: true, path: pg.path, title: pg.title, kind: pg.kind, tier: pg.tier, pinned: pg.pinned, tags: (pg.frontmatter?.tags || []).join(', '), body: pg.body_markdown || '' };
          setOpen(null);
          openAfterClose(() => setEditing(draft));
        } : undefined}
        onDelete={pg ? () => del(pg) : undefined}
        onClose={() => setOpen(null)}
      />
      {editing ? <Editor initial={editing} onSave={save} onClose={() => setEditing(null)} /> : null}
      {suggesting ? <SuggestSheet item={suggesting} onClose={() => setSuggesting(null)} /> : null}
    </>
  );
}

const localStyles = StyleSheet.create({
  projectPicker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
});
