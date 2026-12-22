// Player inline de áudio de artefato (equivalente ao <audio controls> do web). Só um player é montado por vez.
import React, { useEffect, useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic } from '@/components/glass';
import { authHeaders } from '@/lib/api';
import { artifactFileUrl } from '@/lib/artifacts/api';
import { mmss } from '@/lib/ops/util';

export default function ArtifactAudio({ name, onClose }: { name: string; onClose: () => void }) {
  const t = useTheme();
  const player = useAudioPlayer({ uri: artifactFileUrl(name), headers: authHeaders() });
  const st = useAudioPlayerStatus(player);
  const started = useRef(false);
  // Toca assim que carregar (play() antes do load pode ser ignorado em algumas plataformas).
  useEffect(() => {
    if (started.current) return;
    try { player.play(); if (st.isLoaded) started.current = true; } catch { /* ainda carregando */ }
  }, [player, st.isLoaded]);
  useEffect(() => { if (st.didJustFinish) { try { player.seekTo(0); } catch { /* noop */ } } }, [st.didJustFinish]); // eslint-disable-line react-hooks/exhaustive-deps
  const pct = st.duration ? Math.min(1, st.currentTime / st.duration) : 0;
  const seek = (dx: number, w: number) => { if (st.duration && w > 0) player.seekTo(Math.max(0, Math.min(1, dx / w)) * st.duration); };
  const barW = useRef(0);
  const buffering = st.isBuffering && !st.isLoaded;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: t.sunken, borderRadius: 16, padding: 10 }}>
      <Pressable
        hitSlop={8}
        accessibilityLabel={st.playing ? 'Pausar' : 'Tocar'}
        onPress={() => {
          haptic.light();
          if (st.playing) player.pause();
          else player.play();
        }}
      >
        <NativeIcon
          sf={st.playing ? 'pause.circle.fill' : buffering ? 'hourglass' : 'play.circle.fill'}
          fallback={st.playing ? 'pause-circle' : buffering ? 'hourglass-outline' : 'play-circle'}
          size={30}
          color={t.accent}
        />
      </Pressable>
      <Pressable style={{ flex: 1, paddingVertical: 8 }} onLayout={(e) => { barW.current = e.nativeEvent.layout.width; }} onPress={(e) => seek(e.nativeEvent.locationX, barW.current)}>
        <View style={{ height: 4, borderRadius: 2, backgroundColor: t.border }}>
          <View style={{ width: `${pct * 100}%`, height: 4, borderRadius: 2, backgroundColor: t.accent }} />
        </View>
      </Pressable>
      <Text style={{ color: t.muted, fontSize: 12, fontVariant: ['tabular-nums'] }}>{mmss(st.currentTime)} / {mmss(st.duration)}</Text>
      <Pressable
        hitSlop={8}
        accessibilityLabel="Fechar player"
        onPress={() => {
          haptic.light();
          try { player.pause(); } catch { /* noop */ }
          onClose();
        }}
      >
        <NativeIcon sf="xmark" fallback="close" size={16} color={t.muted} weight="semibold" />
      </Pressable>
    </View>
  );
}
