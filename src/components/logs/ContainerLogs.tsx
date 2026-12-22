// Logs do container (Coolify): N linhas, ao vivo (polling 5s), filtro, copiar e compartilhar .log.
import React, { useMemo, useRef, useState } from 'react';
import { FlatList, Switch, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { File as FsFile, Paths } from 'expo-file-system';
import { theme } from '@/constants/theme';
import { logLevel, logsApi } from '@/lib/logs/api';
import { useLoad } from '@/lib/ops/util';
import { Chip, ErrorLine, SmallBtn, kitStyles, mono, useToast } from '@/components/ops/kit';

const LINES = [100, 300, 1000, 2000];

export default function ContainerLogs() {
  const toast = useToast();
  const [lines, setLines] = useState(300);
  const [auto, setAuto] = useState(true);
  const [filter, setFilter] = useState('');
  const logs = useLoad(() => logsApi.container(lines), [lines], auto ? 5000 : 0);
  const ref = useRef<FlatList>(null);

  const d = logs.data;
  const text = String(typeof d === 'string' ? d : d?.logs ?? '');
  const rows = useMemo(() => {
    const all = text.split('\n');
    const f = filter.trim().toLowerCase();
    return f ? all.filter((l) => l.toLowerCase().includes(f)) : all;
  }, [text, filter]);
  const shown = useMemo(() => rows.join('\n'), [rows]);

  const copy = async () => { await Clipboard.setStringAsync(shown); toast('Copiado'); };
  const share = async () => {
    try {
      const file = new FsFile(Paths.cache, `agent-logs-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.log`);
      if (file.exists) file.delete();
      file.create();
      file.write(shown);
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType: 'text/plain', dialogTitle: 'Logs do agente' });
      else toast('Compartilhamento indisponível', 'err');
    } catch (e: any) { toast(e?.message || 'Falha ao exportar', 'err'); }
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: 14, paddingBottom: 6, gap: 8 }}>
        <TextInput value={filter} onChangeText={setFilter} placeholder="Filtrar…" placeholderTextColor={theme.muted} autoCapitalize="none" autoCorrect={false} style={kitStyles.input} />
        <View style={kitStyles.wrap}>
          {LINES.map((n) => <Chip key={n} label={`${n} linhas`} on={lines === n} onPress={() => setLines(n)} />)}
        </View>
        <View style={kitStyles.row}>
          <Switch value={auto} onValueChange={setAuto} trackColor={{ true: theme.accent, false: theme.border }} />
          <Text style={[kitStyles.text, { flex: 1 }]}>ao vivo</Text>
          <SmallBtn icon="copy-outline" label="Copiar" disabled={!shown} onPress={copy} />
          <SmallBtn icon="share-outline" label=".log" disabled={!shown} onPress={share} />
        </View>
        <ErrorLine error={logs.error} onRetry={() => logs.reload()} />
      </View>
      <FlatList
        ref={ref}
        data={rows}
        keyExtractor={(_, i) => String(i)}
        style={{ flex: 1, backgroundColor: '#0a0f1d' }}
        contentContainerStyle={{ padding: 8 }}
        initialNumToRender={40}
        windowSize={11}
        removeClippedSubviews
        onContentSizeChange={() => { if (auto) ref.current?.scrollToEnd({ animated: false }); }}
        refreshing={logs.refreshing}
        onRefresh={() => logs.refresh()}
        ListEmptyComponent={<Text style={[kitStyles.muted, { textAlign: 'center', marginTop: 20 }]}>{logs.loading ? 'Carregando…' : '(vazio)'}</Text>}
        renderItem={({ item }) => {
          const lv = logLevel(item);
          return <Text selectable style={{ fontFamily: mono, fontSize: 11, lineHeight: 15, color: lv === 'err' ? theme.danger : lv === 'warn' ? theme.warn : theme.text }}>{item}</Text>;
        }}
      />
    </View>
  );
}
