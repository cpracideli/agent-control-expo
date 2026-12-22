// Logs do container (Coolify): N linhas, ao vivo (polling 5s), filtro, copiar e compartilhar .log.
import React, { useMemo, useRef, useState } from 'react';
import { FlatList, Platform, RefreshControl, StyleSheet, Switch, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { File as FsFile, Paths } from 'expo-file-system';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/constants/theme';
import { logLevel, logsApi } from '@/lib/logs/api';
import { useLoad } from '@/lib/ops/util';
import { GlassSurface, NativeIcon, haptic } from '@/components/glass';
import { GlassPill, Input, SegmentedControl } from '@/components/ui';
import { ErrorLine, kitStyles, mono, useToast } from '@/components/ops/kit';

const LINE_OPTIONS: { value: string; label: string }[] = [
  { value: '100', label: '100 linhas' },
  { value: '300', label: '300' },
  { value: '1000', label: '1000' },
  { value: '2000', label: '2000' },
];

export default function ContainerLogs() {
  const t = useTheme();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [lines, setLines] = useState(300);
  const [auto, setAuto] = useState(true);
  const [filter, setFilter] = useState('');
  const logs = useLoad(() => logsApi.container(lines), [lines], auto ? 5000 : 0);
  const ref = useRef<FlatList>(null);

  const d = logs.data;
  const text = String(typeof d === 'string' ? d : d?.logs ?? '');
  const rows = useMemo(() => {
    const all = text ? text.split('\n') : [];
    const f = filter.trim().toLowerCase();
    return f ? all.filter((l) => l.toLowerCase().includes(f)) : all;
  }, [text, filter]);
  const shown = useMemo(() => rows.join('\n'), [rows]);

  const copy = async () => {
    await Clipboard.setStringAsync(shown);
    haptic.success();
    toast('Copiado');
  };
  const share = async () => {
    try {
      const file = new FsFile(Paths.cache, `agent-logs-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.log`);
      if (file.exists) file.delete();
      file.create();
      await file.write(shown);
      if (await Sharing.isAvailableAsync()) {
        haptic.light();
        await Sharing.shareAsync(file.uri, { mimeType: 'text/plain', dialogTitle: 'Logs do agente' });
      } else {
        toast('Compartilhamento indisponível', 'err');
      }
    } catch (e: any) {
      toast(e?.message || 'Falha ao exportar', 'err');
    }
  };

  const termBg = t.isDark ? '#111113' : '#1c1c1e';

  return (
    <View style={s.root}>
      <View style={s.controls}>
        <View style={[s.searchWrap, { backgroundColor: t.sunken }]}>
          <NativeIcon sf="magnifyingglass" fallback="search" size={16} color={t.muted} />
          <Input
            value={filter}
            onChangeText={setFilter}
            placeholder="Filtrar linhas…"
            autoCapitalize="none"
            autoCorrect={false}
            style={s.searchInput}
          />
        </View>
        <SegmentedControl
          options={LINE_OPTIONS}
          value={String(lines)}
          onChange={(v) => setLines(Number(v))}
        />
        <GlassSurface style={s.toolbar}>
          <View style={[kitStyles.row, { flex: 1 }]}>
            <View style={[s.liveDot, { backgroundColor: auto ? t.ok : t.muted }]} />
            <Switch
              value={auto}
              onValueChange={(val) => {
                haptic.selection();
                setAuto(val);
              }}
              trackColor={{ true: t.ok, false: t.sunken }}
              thumbColor={Platform.OS === 'android' ? '#ffffff' : undefined}
            />
            <Text style={[s.liveLabel, { color: t.text }]}>Ao vivo</Text>
          </View>
          <View style={kitStyles.row}>
            <GlassPill
              label="Copiar"
              icon={{ sf: 'doc.on.doc', fallback: 'copy-outline' }}
              onPress={shown ? copy : undefined}
              style={[s.pillBtn, !shown && s.pillDisabled]}
            />
            <GlassPill
              label=".log"
              icon={{ sf: 'square.and.arrow.up', fallback: 'share-outline' }}
              onPress={shown ? share : undefined}
              style={[s.pillBtn, !shown && s.pillDisabled]}
            />
          </View>
        </GlassSurface>
        <ErrorLine error={logs.error} onRetry={() => logs.reload()} />
      </View>

      <View style={[s.terminalWrap, { backgroundColor: termBg, borderColor: t.border, marginBottom: Math.max(16, insets.bottom + 8) }]}>
        <FlatList
          ref={ref}
          data={rows}
          keyExtractor={(_, i) => String(i)}
          style={s.terminalList}
          contentContainerStyle={s.terminalContent}
          initialNumToRender={40}
          windowSize={11}
          removeClippedSubviews
          onContentSizeChange={() => {
            if (auto) ref.current?.scrollToEnd({ animated: false });
          }}
          refreshControl={
            <RefreshControl
              refreshing={logs.refreshing}
              onRefresh={() => logs.refresh()}
              tintColor="#0a84ff"
              colors={['#0a84ff']}
            />
          }
          ListEmptyComponent={
            <Text style={s.emptyText}>{logs.loading ? 'Carregando…' : '(vazio)'}</Text>
          }
          renderItem={({ item }) => {
            const lv = logLevel(item);
            const color = lv === 'err' ? '#ff453a' : lv === 'warn' ? '#ff9f0a' : '#f2f2f7';
            return (
              <Text selectable style={[s.logLine, { color }]}>
                {item}
              </Text>
            );
          }}
        />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  controls: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 10, gap: 10 },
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
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
  },
  liveDot: { width: 8, height: 8, borderRadius: 4 },
  liveLabel: { fontSize: 14, fontWeight: '600' },
  pillBtn: { minHeight: 34, paddingHorizontal: 12, paddingVertical: 6 },
  pillDisabled: { opacity: 0.45 },
  terminalWrap: {
    flex: 1,
    marginHorizontal: 16,
    marginBottom: 16,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  terminalList: { flex: 1 },
  terminalContent: { padding: 12 },
  emptyText: { color: '#8e8e93', textAlign: 'center', marginTop: 20, fontSize: 13 },
  logLine: { fontFamily: mono, fontSize: 11.5, lineHeight: 16 },
});
