// Avatar com vídeo em loop por estado (idle/thinking/writing/delegating). Cai para o estado idle e depois para a imagem.
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { VideoView, useVideoPlayer } from 'expo-video';
import { useTheme } from '@/constants/theme';
import { authHeaders } from '@/lib/api';
import { resolveAvatarVideo } from '@/lib/bots/api';
import BotAvatar from '@/components/ops/BotAvatar';

function Player({ uri, size, onFail }: { uri: string; size: number; onFail: () => void }) {
  const player = useVideoPlayer({ uri, headers: authHeaders() }, (p) => { p.loop = true; p.muted = true; p.play(); });
  useEffect(() => {
    const sub = player.addListener('statusChange', (e: any) => { if (e?.status === 'error') onFail(); });
    return () => sub.remove();
  }, [player, onFail]);
  return <VideoView player={player} nativeControls={false} contentFit="cover" style={{ width: size, height: size }} />;
}

export default function BotAnimatedAvatar({ bot, size = 76, state = 'idle', video = true }: { bot: any; size?: number; state?: string; video?: boolean }) {
  const t = useTheme();
  const { url, fallbackUrl } = resolveAvatarVideo(bot, state);
  const [failed, setFailed] = useState<string[]>([]);
  const use = [url, fallbackUrl].find((u) => u && !failed.includes(u)) || null;
  useEffect(() => { setFailed([]); }, [bot?.id, bot?.avatarVideo]);
  if (!video || !use) return <BotAvatar bot={bot} size={size} />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: t.sunken }}>
      <BotAvatar bot={bot} size={size} />
      <View style={{ position: 'absolute', inset: 0 }}>
        <Player key={use} uri={use} size={size} onFail={() => setFailed((f) => [...f, use])} />
      </View>
    </View>
  );
}
