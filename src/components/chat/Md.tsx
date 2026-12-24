import React, { memo, useMemo } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Image } from 'expo-image';
import Markdown from 'react-native-markdown-display';
import { useTheme } from '@/constants/theme';
import { createMdStyles } from './mdStyles';
import { imageUrl } from '@/lib/media/gallery';
import { sourceFor } from '@/lib/media/kinds';
import { useLinks } from '@/components/links/useLinks';
import { markdownParser, onlyUrl } from '@/lib/links';

export const Md = memo(function Md({ text }: { text: string }) {
  const t = useTheme();
  const styles = useMemo(() => createMdStyles(t), [t]);
  const content = String(text ?? '');

  const { open, openFile, longPress, viewer } = useLinks();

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
        const url = imageUrl(rawSrc);
        if (!url) return null;
        const alt = typeof node?.attributes?.alt === 'string' ? node.attributes.alt : undefined;
        return (
          <Pressable key={node.key} style={{ width: '100%' }} onPress={() => openFile(url, alt || 'Imagem', 'image/*')} onLongPress={() => longPress(url)}>
            <Image
              source={sourceFor(url)}
              accessibilityLabel={alt}
              contentFit="contain"
              style={[imgStyles.img, { backgroundColor: t.sunken, borderColor: t.border }]}
            />
          </Pressable>
        );
      },
    };
  }, [t.border, t.sunken, open, openFile, longPress]);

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
