// Auditoria da ponte: envios, agendamentos, MCP, delegações, páginas e aprovações.
import React, { useMemo, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@/constants/theme';
import { AUDIT_ICON, AUDIT_LABEL, auditLabel, logsApi } from '@/lib/logs/api';
import { dateTime, useLoad } from '@/lib/ops/util';
import { Chip, ErrorLine, kitStyles } from '@/components/ops/kit';

export default function AuditTab() {
  const a = useLoad(() => logsApi.audit(300), [], 30000);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('all');
  const [more, setMore] = useState(false);
  const list = useMemo(() => (a.data || []).filter((e) => {
    if (kind !== 'all' && e.action !== kind) return false;
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return [e.action, e.to, e.name, e.description, e.preview, e.file, e.id].filter(Boolean).join(' ').toLowerCase().includes(s);
  }), [a.data, q, kind]);
  const vis = more ? list : list.slice(0, 50);

  return (
    <FlatList
      data={vis}
      keyExtractor={(_, i) => String(i)}
      contentContainerStyle={{ padding: 14, gap: 8, paddingBottom: 60 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={a.refreshing} onRefresh={() => a.refresh()} tintColor={theme.accent} />}
      ListHeaderComponent={(
        <View style={{ gap: 8, paddingBottom: 4 }}>
          <Text style={{ color: theme.text, fontSize: 17, fontWeight: '800' }}>Auditoria (envios, agendamentos, MCP)</Text>
          <TextInput value={q} onChangeText={setQ} placeholder="Filtrar…" placeholderTextColor={theme.muted} autoCapitalize="none" autoCorrect={false} style={kitStyles.input} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            <Chip label="Todas as ações" on={kind === 'all'} onPress={() => setKind('all')} />
            {Object.keys(AUDIT_LABEL).map((k) => <Chip key={k} label={AUDIT_LABEL[k]} on={kind === k} onPress={() => setKind(k)} />)}
          </ScrollView>
          <ErrorLine error={a.error} onRetry={() => a.reload()} />
        </View>
      )}
      ListEmptyComponent={a.data ? <Text style={[kitStyles.muted, { textAlign: 'center', marginTop: 20 }]}>Nada registrado.</Text> : undefined}
      ListFooterComponent={list.length > 50 ? <Chip label={more ? 'Mostrar menos' : `Ver todos (${list.length})`} onPress={() => setMore(!more)} /> : undefined}
      renderItem={({ item: e }) => {
        const failed = e.ok === false;
        const sub = [e.to && `para ${String(e.to).split('@')[0]}`, e.name, e.description, e.preview && '"' + e.preview + '"', e.file, e.id && '#' + e.id].filter(Boolean).join(' · ');
        return (
          <View style={kitStyles.card}>
            <View style={kitStyles.row}>
              <Ionicons name={AUDIT_ICON[e.action] || 'ellipse-outline'} size={16} color={failed ? theme.danger : theme.accent} />
              <Text style={{ color: theme.text, fontWeight: '700', flex: 1 }} numberOfLines={1}>
                {auditLabel(e.action)}{failed ? <Text style={{ color: theme.danger }}> (falhou)</Text> : undefined}
              </Text>
              <Text style={kitStyles.muted}>{dateTime(e.at)}</Text>
            </View>
            {sub ? <Text style={kitStyles.muted} numberOfLines={3}>{sub}</Text> : undefined}
          </View>
        );
      }}
    />
  );
}
