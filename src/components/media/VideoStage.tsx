// Vídeo com os controles nativos. Arquivos da conversa tocam em streaming; se falhar (ou a rota não aceitar Range),
// baixa para o cache e toca o arquivo local.
import React, { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { useEvent } from 'expo';
import { VideoView, useVideoPlayer } from 'expo-video';
import { setAudioModeAsync } from 'expo-audio';
import { canonicalUrl, isFileUrl, sourceFor, type MediaItem } from '@/lib/media/kinds';
import { useLocalFile } from '@/lib/media/local';
import { Busy, Notice, type Action } from './common';

export default function VideoStage({ item, errorActions }: { item: MediaItem; errorActions: Action[] }) {
  const url = canonicalUrl(item.url);
  // Rota de artefatos não responde Range: precisa da cópia local.
  const [local, setLocal] = useState(Platform.OS === 'web' ? isFileUrl(url) : url.includes('/api/bridge/artifacts/file/'));
  const dl = useLocalFile(url, item.name, local);
  if (!local) return <Player source={sourceFor(url)} onError={() => setLocal(true)} />;
  if (dl.error) return <Notice dark sf="film" icon="videocam-outline" text={dl.error} actions={[{ label: 'Tentar de novo', icon: 'refresh', sf: 'arrow.clockwise', onPress: dl.retry }, ...errorActions]} />;
  if (!dl.file) return <Busy dark label="Baixando o vídeo…" />;
  return <Player source={{ uri: dl.file.uri }} errorActions={errorActions} />;
}

function Player({ source, onError, errorActions }: { source: { uri: string; headers?: Record<string, string> }; onError?: () => void; errorActions?: Action[] }) {
  const player = useVideoPlayer(source, (p) => {
    p.play();
  });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  useEffect(() => {
    void setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  }, []);
  useEffect(() => {
    if (status === 'error') onError?.();
  }, [status, onError]);
  if (status === 'error' && errorActions) return <Notice dark sf="film" icon="videocam-outline" text="Este vídeo não toca aqui." actions={errorActions} />;
  return (
    <View style={{ flex: 1 }}>
      <VideoView player={player} style={{ flex: 1 }} contentFit="contain" nativeControls fullscreenOptions={{ enable: true }} />
      {status === 'loading' ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }}><Busy dark /></View> : null}
    </View>
  );
}
