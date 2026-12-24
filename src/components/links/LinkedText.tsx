// Texto puro (mensagens do usuário) com URLs clicáveis.
import React, { useMemo } from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';
import { splitLinks } from '@/lib/links';
import { useLinks } from './useLinks';

export function LinkedText({ text, style }: { text: string; style?: StyleProp<TextStyle> }) {
  const parts = useMemo(() => splitLinks(text), [text]);
  const { open, longPress, viewer } = useLinks();
  return (
    <>
      <Text style={style}>
        {parts.map((p, i) =>
          p.url ? (
            <Text
              key={i}
              accessibilityRole="link"
              style={{ textDecorationLine: 'underline' }}
              onPress={() => open(p.url!)}
              onLongPress={() => longPress(p.url!)}
            >
              {p.text}
            </Text>
          ) : (
            p.text
          ),
        )}
      </Text>
      {viewer}
    </>
  );
}
