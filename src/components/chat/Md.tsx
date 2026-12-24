import React, { memo, useMemo } from 'react';
import { Platform, Pressable, StyleSheet, Text } from 'react-native';
import { Image } from 'expo-image';
import Markdown from 'react-native-markdown-display';
import { useTheme, type ThemeColors } from '@/constants/theme';
import { authHeaders, getBaseUrl } from '@/lib/api';
import { useLinks } from '@/components/links/useLinks';
import { isPanelUrl, markdownParser, onlyUrl } from '@/lib/links';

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

function resolveImageSource(rawSrc: string): { uri: string; headers?: Record<string, string> } | null {
  const src = rawSrc.trim();
  if (!src) return null;
  const base = getBaseUrl();
  if (/^(https?:|data:|blob:|file:)/i.test(src)) {
    return isPanelUrl(src) ? { uri: src, headers: authHeaders() } : { uri: src };
  }
  if (!base) return null;
  const uri = src.startsWith('/') ? `${base}${src}` : `${base}/${src}`;
  return { uri, headers: authHeaders() };
}

export const Md = memo(function Md({ text }: { text: string }) {
  const t = useTheme();
  const styles = useMemo(() => createMdStyles(t), [t]);
  const content = String(text ?? '');

  const { open, longPress, viewer } = useLinks();

  const rules = useMemo(() => {
    const linkProps = (url: string, label?: string) => ({
      accessibilityRole: 'link' as const,
      onPress: () => open(url, label),
      onLongPress: () => longPress(url),
    });
    // Código que é só uma URL também abre ao tocar.
    function renderCode(style: 'code_inline' | 'code_block' | 'fence', node: any, st: any, inherited: any) {
      const content = String(node.content ?? '').replace(/\n$/, '');
      const url = onlyUrl(content);
      return (
        <Text
          key={node.key}
          style={[inherited, st[style], url ? { textDecorationLine: 'underline' } : null]}
          {...(url ? linkProps(url) : null)}
        >
          {content}
        </Text>
      );
    }
    const textOf = (node: any): string => node.content || (node.children || []).map(textOf).join('');
    return {
      code_inline: (node: any, _c: any, _p: any, st: any, inherited: any = {}) => renderCode('code_inline', node, st, inherited),
      code_block: (node: any, _c: any, _p: any, st: any, inherited: any = {}) => renderCode('code_block', node, st, inherited),
      fence: (node: any, _c: any, _p: any, st: any, inherited: any = {}) => renderCode('fence', node, st, inherited),
      link: (node: any, children: any, _p: any, st: any) => (
        <Text key={node.key} style={st.link} {...linkProps(node.attributes.href, textOf(node))}>
          {children}
        </Text>
      ),
      blocklink: (node: any, children: any, _p: any, st: any) => (
        <Pressable key={node.key} style={st.blocklink} {...linkProps(node.attributes.href)}>
          {children}
        </Pressable>
      ),
      image: (node: any) => {
        const rawSrc = typeof node?.attributes?.src === 'string' ? node.attributes.src : '';
        const source = resolveImageSource(rawSrc);
        if (!source) return null;
        const alt = typeof node?.attributes?.alt === 'string' ? node.attributes.alt : undefined;
        return (
          <Image
            key={node.key}
            source={source}
            accessibilityLabel={alt}
            contentFit="contain"
            style={[imgStyles.img, { backgroundColor: t.sunken, borderColor: t.border }]}
          />
        );
      },
    };
  }, [t.border, t.sunken, open, longPress]);

  return (
    <>
      <Markdown style={styles as any} rules={rules as any} markdownit={markdownParser}>
        {content}
      </Markdown>
      {viewer}
    </>
  );
});

const imgStyles = StyleSheet.create({
  img: {
    width: '100%',
    height: 220,
    borderRadius: 12,
    marginVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
