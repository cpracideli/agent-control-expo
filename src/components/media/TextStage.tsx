// Texto, código, markdown e CSV lidos do arquivo baixado.
import React, { useEffect, useState } from 'react';
import { FlatList, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Markdown from 'react-native-markdown-display';
import * as WebBrowser from 'expo-web-browser';
import { useTheme } from '@/constants/theme';
import { SegmentedControl } from '@/components/ui';
import { createMdStyles } from '@/components/chat/mdStyles';
import { markdownParser } from '@/lib/links';
import { canonicalUrl, extOf, type MediaItem, type MediaKind } from '@/lib/media/kinds';
import { useLocalFile } from '@/lib/media/local';
import { csvRows, textLines } from '@/lib/media/text';
import { Busy, Notice, type Action } from './common';

const MAX_BYTES = 2 * 1024 * 1024;
const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

export default function TextStage({ item, kind, errorActions }: { item: MediaItem; kind: MediaKind; errorActions: Action[] }) {
  const t = useTheme();
  const dl = useLocalFile(canonicalUrl(item.url), item.name);
  const [body, setBody] = useState<{ uri: string; text?: string; error?: string }>({ uri: '' });
  const [mode, setMode] = useState('view');
  const file = dl.file;
  const tooBig = Boolean(file && file.size > MAX_BYTES);

  useEffect(() => {
    if (!file || file.size > MAX_BYTES) return;
    let alive = true;
    file.text().then(
      (text) => alive && setBody({ uri: file.uri, text }),
      () => alive && setBody({ uri: file.uri, error: 'Não foi possível ler o arquivo como texto.' }),
    );
    return () => {
      alive = false;
    };
  }, [file]);

  if (dl.error) return <Notice sf="exclamationmark.circle" icon="alert-circle-outline" text={dl.error} actions={[{ label: 'Tentar de novo', icon: 'refresh', sf: 'arrow.clockwise', onPress: dl.retry }]} />;
  if (tooBig) return <Notice sf="doc.text" icon="document-text-outline" title={item.name} text="Arquivo grande demais para a prévia." actions={errorActions} />;
  if (file && body.uri === file.uri && body.error) return <Notice sf="doc" icon="document-outline" text={body.error} actions={errorActions} />;
  if (!file || body.uri !== file.uri) return <Busy label="Abrindo…" />;
  const text = body.text || '';
  const rich = kind === 'markdown' || kind === 'csv';
  return (
    <View style={{ flex: 1 }}>
      {rich ? (
        <View style={{ paddingHorizontal: 12, paddingBottom: 6 }}>
          <SegmentedControl value={mode} onChange={setMode} options={[{ value: 'view', label: kind === 'csv' ? 'Tabela' : 'Leitura' }, { value: 'raw', label: 'Texto' }]} />
        </View>
      ) : null}
      {rich && mode === 'view' ? (
        kind === 'csv' ? (
          <Table text={text} tab={extOf(item.name) === 'tsv'} />
        ) : (
          <ScrollView contentContainerStyle={{ padding: 16 }}>
            <Markdown style={createMdStyles(t) as any} markdownit={markdownParser}
              onLinkPress={(url) => {
                if (/^https?:/i.test(url)) WebBrowser.openBrowserAsync(url).catch(() => {});
                return false;
              }}
              rules={{ image: () => null }}>
              {text}
            </Markdown>
          </ScrollView>
        )
      ) : (
        <FlatList
          data={textLines(text)}
          keyExtractor={(_, i) => String(i)}
          contentContainerStyle={{ padding: 12 }}
          initialNumToRender={60}
          windowSize={9}
          renderItem={({ item: line }) => <Text selectable style={{ fontFamily: mono, fontSize: 12.5, lineHeight: 18, color: t.text }}>{line || ' '}</Text>}
        />
      )}
    </View>
  );
}

function Table({ text, tab }: { text: string; tab: boolean }) {
  const t = useTheme();
  const { rows, truncated } = csvRows(text, tab ? '\t' : undefined);
  const cols = rows.reduce((n, r) => Math.max(n, r.length), 0);
  const widths = Array.from({ length: cols }, (_, c) => Math.min(240, Math.max(64, 16 + 7.5 * rows.slice(0, 60).reduce((n, r) => Math.max(n, (r[c] || '').length), 0))));
  return (
    <ScrollView horizontal style={{ flex: 1 }}>
      <FlatList
        data={rows}
        style={{ width: widths.reduce((a, b) => a + b, 0) }}
        keyExtractor={(_, i) => String(i)}
        stickyHeaderIndices={[0]}
        initialNumToRender={40}
        ListFooterComponent={truncated ? <Text style={{ color: t.muted, padding: 10, fontSize: 12 }}>Prévia cortada. Compartilhe para ver tudo.</Text> : undefined}
        renderItem={({ item: row, index }) => (
          <View style={{ flexDirection: 'row', backgroundColor: index === 0 ? t.sunken : t.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.border }}>
            {widths.map((w, c) => (
              <Text key={c} selectable numberOfLines={4} style={{ width: w, padding: 8, fontSize: 12.5, color: t.text, fontWeight: index === 0 ? '700' : '400' }}>{row[c] || ''}</Text>
            ))}
          </View>
        )}
      />
    </ScrollView>
  );
}
