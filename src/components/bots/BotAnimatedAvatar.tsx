// Avatar com vídeo em loop por estado (idle/thinking/writing/delegating). Cai para o estado idle e depois para a imagem.
import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { VideoView, useVideoPlayer } from 'expo-video';
import { useTheme } from '@/constants/theme';
import { authHeaders } from '@/lib/api';
import { resolveAvatarVideo } from '@/lib/bots/api';
import BotAvatar from '@/components/ops/BotAvatar';

function Player({ uri, size, onFail }: { uri: string; size: number; onFail: () => void }) {
  const onFailRef = useRef(onFail);
  useEffect(() => {
    onFailRef.current = onFail;
  }, [onFail]);

  const player = useVideoPlayer({ uri, headers: authHeaders() }, (p) => {
    p.loop = true;
    p.muted = true;
    p.audioMixingMode = 'mixWithOthers';
    p.play();
  });

  useEffect(() => {
    if (player.status === 'error') {
      onFailRef.current();
      return undefined;
    }
    const sub = player.addListener('statusChange', (e: any) => {
      if (e?.status === 'error') onFailRef.current();
    });
    return () => sub.remove();
  }, [player]);

  return <VideoView player={player} nativeControls={false} contentFit="cover" style={{ width: size, height: size }} />;
}

export default function BotAnimatedAvatar({ bot, size = 76, state = 'idle', video = true }: { bot: any; size?: number; state?: string; video?: boolean }) {
  const t = useTheme();
  const { url, fallbackUrl } = resolveAvatarVideo(bot, state);
  const botKey = `${bot?.id || ''}|${typeof bot?.avatarVideo === 'string' ? bot.avatarVideo : JSON.stringify(bot?.avatarVideo || '')}`;
  const [failedState, setFailedState] = useState<{ key: string; urls: string[] }>({ key: botKey, urls: [] });
  const failed = failedState.key === botKey ? failedState.urls : [];
  const use = [url, fallbackUrl].find((u) => u && !failed.includes(u)) || null;

  const handleFail = () => {
    if (!use) return;
    setFailedState((prev) => ({
      key: botKey,
      urls: prev.key === botKey ? [...prev.urls, use] : [use],
    }));
  };

  if (!video || !use) return <BotAvatar bot={bot} size={size} />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: t.sunken }}>
      <BotAvatar bot={bot} size={size} />
      <View style={{ position: 'absolute', inset: 0 }}>
        <Player key={use} uri={use} size={size} onFail={handleFail} />
      </View>
    </View>
  );
}
