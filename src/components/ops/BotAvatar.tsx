import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@/constants/theme';
import { authHeaders, getBaseUrl } from '@/lib/api';

export default function BotAvatar({ bot, size = 30 }: { bot?: any; size?: number }) {
  const [err, setErr] = useState(false);
  useEffect(() => setErr(false), [bot?.avatar]);
  const c = bot?.color || '#8e8e93';
  const uri = bot?.avatar ? (/^https?:|^data:/.test(bot.avatar) ? bot.avatar : getBaseUrl() + (bot.avatar.startsWith('/') ? '' : '/') + bot.avatar) : '';
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c + '33', borderColor: c + '66', borderWidth: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {uri && !err
        ? <Image source={{ uri, headers: uri.startsWith(getBaseUrl()) ? authHeaders() : undefined }} style={{ width: size, height: size }} onError={() => setErr(true)} contentFit="cover" />
        : bot?.emoji ? <Text style={{ fontSize: size * 0.5 }}>{bot.emoji}</Text> : <Ionicons name="sparkles" size={size * 0.5} color={theme.text} />}
    </View>
  );
}
