import React, { memo } from 'react';
import { Linking, Platform, StyleSheet } from 'react-native';
import Markdown from 'react-native-markdown-display';
import { theme } from '@/constants/theme';

const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

const styles = StyleSheet.create({
  body: { color: theme.text, fontSize: 15.5, lineHeight: 22 },
  paragraph: { marginTop: 0, marginBottom: 8 },
  heading1: { color: theme.text, fontSize: 22, fontWeight: '800', marginVertical: 6 },
  heading2: { color: theme.text, fontSize: 19, fontWeight: '800', marginVertical: 6 },
  heading3: { color: theme.text, fontSize: 17, fontWeight: '700', marginVertical: 4 },
  strong: { fontWeight: '700' },
  link: { color: theme.accent, textDecorationLine: 'underline' },
  blockquote: { backgroundColor: theme.cardAlt, borderLeftColor: theme.accent, borderLeftWidth: 3, paddingHorizontal: 10, paddingVertical: 4, marginVertical: 4 },
  code_inline: { fontFamily: mono, backgroundColor: theme.cardAlt, color: '#fbcfe8', borderRadius: 5, paddingHorizontal: 4, fontSize: 13.5 },
  code_block: { fontFamily: mono, backgroundColor: '#0a0f1d', color: theme.text, borderRadius: 10, padding: 10, fontSize: 12.5, borderWidth: 0 },
  fence: { fontFamily: mono, backgroundColor: '#0a0f1d', color: theme.text, borderRadius: 10, padding: 10, fontSize: 12.5, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border, marginVertical: 6 },
  bullet_list: { marginBottom: 6 },
  ordered_list: { marginBottom: 6 },
  list_item: { marginVertical: 2 },
  hr: { backgroundColor: theme.border, height: StyleSheet.hairlineWidth, marginVertical: 10 },
  table: { borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, marginVertical: 6 },
  thead: { backgroundColor: theme.cardAlt },
  th: { padding: 6, borderColor: theme.border },
  td: { padding: 6, borderColor: theme.border },
  tr: { borderColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth },
});

export const Md = memo(function Md({ text }: { text: string }) {
  return (
    <Markdown style={styles as any} onLinkPress={(url) => { Linking.openURL(url).catch(() => {}); return false; }}>
      {text || ''}
    </Markdown>
  );
});
