// Cartões das Páginas citadas/criadas numa mensagem; tocar abre em tela cheia dentro do app.
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic } from '@/components/glass';
import PageViewer from '@/components/dashboards/PageViewer';
import type { PageItem } from '@/lib/dashboards/api';
import { usePageIndex } from '@/lib/dashboards/pageIndex';
import { findPageRefs, type PageRefSource } from '@/lib/dashboards/pageRefs';

export function PageCards({ text, chatId, at, ms }: PageRefSource) {
  const t = useTheme();
  const pages = usePageIndex(at);
  const refs = useMemo(() => findPageRefs(pages, { text, chatId, at, ms }), [pages, text, chatId, at, ms]);
  const [open, setOpen] = useState<PageItem | null>(null);
  if (!refs.length && !open) return null;
  const show = (p: PageItem) => {
    haptic.light();
    setOpen(p);
  };
  return (
    <View style={{ gap: 6, alignSelf: 'stretch' }}>
      {refs.map((p) => (
        <Pressable
          key={p.id}
          accessibilityRole="button"
          accessibilityLabel={'Abrir página ' + p.title}
          onPress={() => show(p)}
          style={({ pressed }) => [s.card, { backgroundColor: t.sunken, borderColor: t.border }, pressed && { opacity: 0.75 }]}
        >
          <View style={[s.icon, { backgroundColor: t.accent + '1f' }]}>
            <NativeIcon
              sf={p.hasData ? 'sparkles' : 'doc.richtext'}
              fallback={p.hasData ? 'sparkles-outline' : 'document-text-outline'}
              size={17}
              color={t.accent}
              weight="semibold"
            />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
            <Text style={{ color: t.text, fontWeight: '600', fontSize: 14 }} numberOfLines={2}>{p.title}</Text>
            <Text style={{ color: t.muted, fontSize: 12 }} numberOfLines={2}>
              {p.description || (p.hasData ? 'Mini-App' : 'Página') + (p.public ? ' pública' : ' privada')}
            </Text>
          </View>
          <View style={[s.btn, { backgroundColor: t.accent + '1f' }]}>
            <Text style={{ color: t.accent, fontWeight: '700', fontSize: 13 }}>Abrir</Text>
          </View>
        </Pressable>
      ))}
      {open ? <PageViewer page={open} onClose={() => setOpen(null)} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  icon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  btn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
});
