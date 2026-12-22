import React, { memo, useMemo } from 'react';
import { Linking, Platform, StyleSheet } from 'react-native';
import Markdown from 'react-native-markdown-display';
import { useTheme, type ThemeColors } from '@/constants/theme';

const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

function createMdStyles(t: ThemeColors & { isDark: boolean }) {
  const codeBg = t.isDark ? t.cardAlt : t.sunken;
  return StyleSheet.create({
    body: { color: t.text, fontSize: 15.5, lineHeight: 22 },
    paragraph: { marginTop: 0, marginBottom: 8 },
    heading1: { color: t.text, fontSize: 21, fontWeight: '700', marginVertical: 6, letterSpacing: -0.3 },
    heading2: { color: t.text, fontSize: 18.5, fontWeight: '700', marginVertical: 6, letterSpacing: -0.2 },
    heading3: { color: t.text, fontSize: 16.5, fontWeight: '600', marginVertical: 4 },
    strong: { fontWeight: '700', color: t.text },
    link: { color: t.accent, textDecorationLine: 'underline' },
    blockquote: {
      backgroundColor: t.sunken,
      borderLeftColor: t.accent,
      borderLeftWidth: 3,
      borderRadius: 6,
      paddingHorizontal: 10,
      paddingVertical: 5,
      marginVertical: 4,
    },
    code_inline: {
      fontFamily: mono,
      backgroundColor: codeBg,
      color: t.pink,
      borderRadius: 6,
      paddingHorizontal: 5,
      paddingVertical: 1,
      fontSize: 13.5,
    },
    code_block: {
      fontFamily: mono,
      backgroundColor: codeBg,
      color: t.text,
      borderRadius: 12,
      padding: 10,
      fontSize: 12.5,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.border,
    },
    fence: {
      fontFamily: mono,
      backgroundColor: codeBg,
      color: t.text,
      borderRadius: 12,
      padding: 10,
      fontSize: 12.5,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.border,
      marginVertical: 6,
    },
    bullet_list: { marginBottom: 6 },
    ordered_list: { marginBottom: 6 },
    list_item: { marginVertical: 2 },
    hr: { backgroundColor: t.border, height: StyleSheet.hairlineWidth, marginVertical: 10 },
    table: { borderColor: t.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, marginVertical: 6, overflow: 'hidden' },
    thead: { backgroundColor: t.sunken },
    th: { padding: 6, borderColor: t.border, color: t.text },
    td: { padding: 6, borderColor: t.border, color: t.text },
    tr: { borderColor: t.border, borderBottomWidth: StyleSheet.hairlineWidth },
  });
}

export const Md = memo(function Md({ text }: { text: string }) {
  const t = useTheme();
  const styles = useMemo(() => createMdStyles(t), [t]);
  return (
    <Markdown
      style={styles as any}
      onLinkPress={(url) => {
        Linking.openURL(url).catch(() => {});
        return false;
      }}
    >
      {text || ''}
    </Markdown>
  );
});
