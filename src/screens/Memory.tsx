// Memória: ai-memory (páginas por projeto), memória interna do Claude Code (MEMORY.md + arquivos) e grafo.
// Deep links: /memory?id=ai/PROJ/PATH · /memory?id=local/ARQ · /memory?id=graph (ou params tab/file/project/path).
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTheme } from '@/constants/theme';
import { SegmentedControl } from '@/components/ui';
import { ToastHost } from '@/components/ops/kit';
import { useLoad } from '@/lib/ops/util';
import { MemLink, memApi, parseMemLink } from '@/lib/memory/api';
import AiMemory from '@/components/memory/AiMemory';
import LocalMemory from '@/components/memory/LocalMemory';
import MemoryGraph from '@/components/memory/MemoryGraph';

type Tab = 'ai' | 'local' | 'graph';

export default function MemoryScreen() {
  return <ToastHost><Inner /></ToastHost>;
}

function Inner() {
  const t = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; tab?: string; file?: string; project?: string; path?: string }>();
  const [tab, setTab] = useState<Tab>(() => parseMemLink(params)?.tab || 'ai');
  const [link, setLink] = useState<MemLink | null>(null);
  const local = useLoad(() => memApi.local(), []);
  const [lockScroll, setLockScroll] = useState(false);

  useEffect(() => {
    const l = parseMemLink(params);
    if (!l) return;
    const raf = requestAnimationFrame(() => {
      router.setParams({ id: '', tab: '', file: '', project: '', path: '' } as any);
      setTab(l.tab);
      if (l.tab !== 'graph' && (l.file || l.path || l.project)) setLink(l);
    });
    return () => cancelAnimationFrame(raf);
  }, [params.id, params.tab, params.file, params.project, params.path]); // eslint-disable-line react-hooks/exhaustive-deps

  const clearLink = useCallback(() => setLink(null), []);
  const tabLink = link && link.tab === tab ? link : null;
  const onGesture = useCallback((on: boolean) => setLockScroll(on), []);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 }}>
        <SegmentedControl
          value={tab}
          onChange={setTab}
          options={[
            { value: 'ai', label: 'ai-memory' },
            { value: 'local', label: 'Interna' },
            { value: 'graph', label: 'Grafo' },
          ]}
        />
      </View>
      {tab === 'ai' ? (
        <AiMemory link={tabLink} onLinkDone={clearLink} />
      ) : tab === 'local' ? (
        <LocalMemory data={local} link={tabLink} onLinkDone={clearLink} />
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          scrollEnabled={!lockScroll}
          contentContainerStyle={{ padding: 16, paddingBottom: 60 }}
          refreshControl={
            <RefreshControl
              refreshing={local.refreshing}
              onRefresh={() => local.refresh()}
              tintColor={t.accent}
              colors={[t.accent]}
            />
          }
        >
          <MemoryGraph
            data={local}
            onGesture={onGesture}
            onOpen={(file) => { setTab('local'); setLink({ tab: 'local', file }); }}
          />
        </ScrollView>
      )}
    </View>
  );
}
