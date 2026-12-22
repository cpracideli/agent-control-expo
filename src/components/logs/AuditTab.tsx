// Auditoria da ponte: envios, agendamentos, MCP, delegações, páginas e aprovações.
import React, { useMemo, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { SFSymbol } from 'sf-symbols-typescript';
import { useTheme } from '@/constants/theme';
import { AUDIT_ICON, AUDIT_LABEL, auditLabel, logsApi } from '@/lib/logs/api';
import { dateTime, useLoad } from '@/lib/ops/util';
import { NativeIcon } from '@/components/glass';
import { Card, Input, SectionHeader } from '@/components/ui';
import { Chip, Empty, ErrorLine, SmallBtn, kitStyles, useOpsStyles } from '@/components/ops/kit';

const AUDIT_SF: Record<string, SFSymbol> = {
  send: 'paperplane',
  'send-file': 'doc.text',
  'schedule-add': 'calendar.badge.plus',
  'schedule-delete': 'calendar.badge.minus',
  'mcp-add': 'puzzlepiece.extension',
  'mcp-remove': 'xmark.circle',
  'bot-ask': 'sparkles',
  'page-create': 'chevron.left.forwardslash.chevron.right',
  'page-update': 'chevron.left.forwardslash.chevron.right',
  'page-delete': 'chevron.left.forwardslash.chevron.right',
  'prompt-ask': 'questionmark.circle',
  'prompt-answer': 'questionmark.circle.fill',
};

export default function AuditTab() {
  const t = useTheme();
  const ops = useOpsStyles();
  const a = useLoad(() => logsApi.audit(300), [], 30000);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('all');
  const [more, setMore] = useState(false);

  const list = useMemo(
    () =>
      (Array.isArray(a.data) ? a.data : []).filter((e) => {
        if (kind !== 'all' && e.action !== kind) return false;
        const s = q.trim().toLowerCase();
        if (!s) return true;
        return [e.action, e.to, e.name, e.description, e.preview, e.file, e.id]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(s);
      }),
    [a.data, q, kind],
  );
  const vis = more ? list : list.slice(0, 50);

  return (
    <FlatList
      data={vis}
      keyExtractor={(_, i) => String(i)}
      contentContainerStyle={st.listContent}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={a.refreshing}
          onRefresh={() => a.refresh()}
          tintColor={t.accent}
          colors={[t.accent]}
        />
      }
      ListHeaderComponent={(
        <View style={st.header}>
          <SectionHeader title={`Auditoria (${list.length})`} first />
          <View style={[st.searchWrap, { backgroundColor: t.sunken }]}>
            <NativeIcon sf="magnifyingglass" fallback="search" size={16} color={t.muted} />
            <Input
              value={q}
              onChangeText={setQ}
              placeholder="Filtrar eventos…"
              autoCapitalize="none"
              autoCorrect={false}
              style={st.searchInput}
            />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chips}>
            <Chip label="Todas as ações" on={kind === 'all'} onPress={() => setKind('all')} />
            {Object.keys(AUDIT_LABEL).map((k) => (
              <Chip key={k} label={AUDIT_LABEL[k]} on={kind === k} onPress={() => setKind(k)} />
            ))}
          </ScrollView>
          <ErrorLine error={a.error} onRetry={() => a.reload()} />
        </View>
      )}
      ListEmptyComponent={
        a.data ? (
          <Empty
            icon="shield-checkmark"
            tone="muted"
            title="Sem registros"
            text="Nenhum evento de auditoria encontrado."
          />
        ) : undefined
      }
      ListFooterComponent={
        list.length > 50 ? (
          <SmallBtn
            block
            label={more ? 'Mostrar menos' : `Ver todos (${list.length})`}
            onPress={() => setMore(!more)}
          />
        ) : undefined
      }
      renderItem={({ item: e }) => {
        const failed = e.ok === false;
        const sub = [
          e.to && `para ${String(e.to).split('@')[0]}`,
          e.name,
          e.description,
          e.preview && '"' + e.preview + '"',
          e.file,
          e.id && '#' + e.id,
        ]
          .filter(Boolean)
          .join(' · ');
        const iconColor = failed ? t.danger : t.accent;
        return (
          <Card style={st.card}>
            <View style={kitStyles.row}>
              <View style={[st.squircle, { backgroundColor: iconColor + '1c' }]}>
                <NativeIcon
                  sf={AUDIT_SF[e.action] || 'circle.fill'}
                  fallback={AUDIT_ICON[e.action] || 'ellipse-outline'}
                  size={15}
                  color={iconColor}
                  weight="semibold"
                />
              </View>
              <Text style={[st.title, { color: t.text }]} numberOfLines={1}>
                {auditLabel(e.action)}
                {failed ? <Text style={{ color: t.danger }}> (falhou)</Text> : undefined}
              </Text>
              <Text style={[ops.muted, st.time]}>{dateTime(e.at)}</Text>
            </View>
            {sub ? (
              <Text style={ops.muted} numberOfLines={3}>
                {sub}
              </Text>
            ) : undefined}
          </Card>
        );
      }}
    />
  );
}

const st = StyleSheet.create({
  listContent: { padding: 16, gap: 10, paddingBottom: 60 },
  header: { gap: 10, paddingBottom: 4 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    backgroundColor: 'transparent',
    paddingHorizontal: 0,
    paddingVertical: 11,
  },
  chips: { gap: 6 },
  card: { padding: 14, gap: 6 },
  squircle: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { flex: 1, fontSize: 15, fontWeight: '600', letterSpacing: -0.15 },
  time: { fontSize: 12 },
});
