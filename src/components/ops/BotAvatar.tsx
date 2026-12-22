import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useTheme } from '@/constants/theme';
import { NativeIcon } from '@/components/glass';
import { authHeaders, getBaseUrl } from '@/lib/api';

export default function BotAvatar({ bot, size = 30 }: { bot?: any; size?: number }) {
  const t = useTheme();
  const [err, setErr] = useState(false);
  useEffect(() => setErr(false), [bot?.avatar]);
  const c = bot?.color || t.accent;
  const uri = bot?.avatar
    ? /^https?:|^data:/.test(bot.avatar)
      ? bot.avatar
      : getBaseUrl() + (bot.avatar.startsWith('/') ? '' : '/') + bot.avatar
    : '';
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: c + '24',
        borderColor: c + '55',
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {uri && !err ? (
        <Image
          source={{ uri, headers: uri.startsWith(getBaseUrl()) ? authHeaders() : undefined }}
          style={{ width: size, height: size }}
          onError={() => setErr(true)}
          contentFit="cover"
        />
      ) : bot?.emoji ? (
        <Text style={{ fontSize: size * 0.5 }}>{bot.emoji}</Text>
      ) : (
        <NativeIcon sf="sparkles" fallback="sparkles" size={size * 0.48} color={c} weight="semibold" />
      )}
    </View>
  );
}
