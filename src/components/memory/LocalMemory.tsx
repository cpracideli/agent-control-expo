// Aba Memória interna: arquivos do Claude Code (MEMORY.md + um .md por fato) — listar, filtrar por área, ler, editar, criar e apagar.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic } from '@/components/glass';
import { SectionHeader } from '@/components/ui';
import { Badge, Chip, ErrorLine, SmallBtn, confirmAsk, kitStyles, useOpsStyles, useToast } from '@/components/ops/kit';
import { ago } from '@/lib/ops/util';
import { LOCAL_AREAS, LOCAL_SOURCE, SuggestItem, memApi } from '@/lib/memory/api';
import { Code, Editor, SearchBox, SuggestSheet, Viewer, useMemoryPartStyles } from './parts';

export default function LocalMemory({ data, link, onLinkDone }: {
  data: { data: any; error: string; refreshing: boolean; reload: () => any; refresh: () => any };
  link: { file?: string } | null; onLinkDone: () => void;
}) {
  const t = useTheme();
  const ops = useOpsStyles();
  const s = useMemoryPartStyles();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [area, setArea] = useState('');
  const [open, setOpen] = useState<any>(null);
  const [editing, setEditing] = useState<any>(null);
  const [suggesting, setSuggesting] = useState<SuggestItem | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);
  const openAfterClose = useCallback((fn: () => void) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      fn();
    }, 300);
  }, []);
  const all: any[] = useMemo(() => (Array.isArray(data.data?.items) ? data.data.items : []), [data.data]);
  const items = useMemo(() => all.filter((x) => (!area || x.area === area)
    && (!q || (x.name + ' ' + x.description + ' ' + x.body).toLowerCase().includes(q.toLowerCase()))), [all, area, q]);

  const save = async (v: any) => {
    try {
      await memApi.saveLocal(v.exists ? { file: v.file, raw: v.raw } : { name: v.name, title: v.title, description: v.description, type: v.type, area: v.area || '', body: v.body });
      toast('Memória salva'); setOpen(null); data.reload();
    } catch (e: any) { toast(e?.message || 'Erro', 'err'); throw e; }
  };
  const del = async (x: any) => {
    if (!(await confirmAsk(`Apagar "${x.name}"?`, '', 'Apagar'))) return;
    try { await memApi.deleteLocal(x.file); toast('Memória apagada (cópia guardada na lixeira da ponte)'); setOpen(null); data.reload(); }
    catch (e: any) { toast(e?.message || 'Erro', 'err'); }
  };

  // Deep link #/memory/local/<arquivo>
  useEffect(() => {
    if (!link || !data.data) return;
    const file = link.file;
    onLinkDone();
    if (!file) return;
    const found = all.find((x) => x.file === file);
    const raf = requestAnimationFrame(() => {
      if (found) setOpen(found);
      else toast('Nada por aqui.', 'err');
    });
    return () => cancelAnimationFrame(raf);
  }, [link, data.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const header = (
    <View style={{ gap: 10, paddingBottom: 4 }}>
      <View style={kitStyles.row}>
        <View style={{ flex: 1 }}>{data.data?.dir ? <Code>{data.data.dir}</Code> : null}</View>
        <SmallBtn variant="primary" icon="add" label="Nova" onPress={() => setEditing({ exists: false, name: '', title: '', description: '', type: 'project', area: area || '', body: '' })} />
      </View>
      <View style={kitStyles.wrap}>
        {LOCAL_AREAS.map(([k, l]) => <Chip key={k || 'all'} label={l} on={area === k} onPress={() => setArea(k)} />)}
      </View>
      <SearchBox value={q} onChange={setQ} />
      <ErrorLine error={data.error} onRetry={() => data.reload()} />
      {items.length > 0 ? <SectionHeader first title={`Arquivos (${items.length})`} /> : null}
    </View>
  );

  return (
    <>
      <FlatList
        data={items}
        keyExtractor={(x) => x.file}
        ListHeaderComponent={header}
        renderItem={({ item: x }) => (
          <Pressable
            onPress={() => {
              haptic.selection();
              setOpen(x);
            }}
            style={({ pressed }) => [s.row, pressed && { opacity: 0.72 }]}
          >
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={s.title} numberOfLines={1}>{x.name}</Text>
              {x.description ? <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18 }} numberOfLines={2}>{x.description}</Text> : null}
              <Text style={ops.muted} numberOfLines={1}>
                {x.file} · há {ago(x.updated_at)}
                {!x.indexed ? <Text style={{ color: t.danger }}> · fora do MEMORY.md</Text> : null}
              </Text>
            </View>
            <View style={{ gap: 4, alignItems: 'flex-end' }}>
              {x.area ? <Badge kind="ok">{x.area}</Badge> : null}
              {x.type ? <Badge>{x.type}</Badge> : null}
            </View>
            <NativeIcon sf="chevron.right" fallback="chevron-forward" size={13} color={t.muted} weight="semibold" />
          </Pressable>
        )}
        ListEmptyComponent={data.data ? <Text style={[ops.muted, { textAlign: 'center', marginTop: 20 }]}>Nada por aqui.</Text> : undefined}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={20}
        refreshControl={
          <RefreshControl
            refreshing={data.refreshing}
            onRefresh={() => data.refresh()}
            tintColor={t.accent}
            colors={[t.accent]}
          />
        }
      />
      <Viewer
        visible={Boolean(open)}
        title={open?.name || ''}
        body={open ? open.body || '' : null}
        meta={open ? (
          <>
            <Code>{open.file}</Code>
            {open.type ? <View style={kitStyles.wrap}><Badge>{open.type}</Badge>{open.area ? <Badge kind="ok">{open.area}</Badge> : null}</View> : null}
            {open.description ? <Text style={ops.muted}>{open.description}</Text> : null}
          </>
        ) : undefined}
        onSuggest={open ? () => {
          const item: SuggestItem = { source: LOCAL_SOURCE, label: open.name, ref: open.file, content: open.raw || '' };
          setOpen(null);
          openAfterClose(() => setSuggesting(item));
        } : undefined}
        onEdit={open ? () => {
          const draft = { exists: true, file: open.file, raw: open.raw || '' };
          setOpen(null);
          openAfterClose(() => setEditing(draft));
        } : undefined}
        onDelete={open ? () => del(open) : undefined}
        onClose={() => setOpen(null)}
      />
      {editing ? <Editor local initial={editing} onSave={save} onClose={() => setEditing(null)} /> : null}
      {suggesting ? <SuggestSheet item={suggesting} onClose={() => setSuggesting(null)} /> : null}
    </>
  );
}
