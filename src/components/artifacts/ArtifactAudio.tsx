// Player inline de áudio de artefato (equivalente ao <audio controls> do web). Só um player é montado por vez.
import React, { useEffect, useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { theme } from '@/constants/theme';
import { authHeaders } from '@/lib/api';
import { artifactFileUrl } from '@/lib/artifacts/api';
import { mmss } from '@/lib/ops/util';

export default function ArtifactAudio({ name, onClose }: { name: string; onClose: () => void }) {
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
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: theme.cardAlt, borderRadius: 12, padding: 8 }}>
      <Pressable hitSlop={8} accessibilityLabel={st.playing ? 'Pausar' : 'Tocar'} onPress={() => (st.playing ? player.pause() : player.play())}>
        <Ionicons name={st.playing ? 'pause-circle' : st.isBuffering && !st.isLoaded ? 'hourglass-outline' : 'play-circle'} size={30} color={theme.accent} />
      </Pressable>
      <Pressable style={{ flex: 1, paddingVertical: 8 }} onLayout={(e) => { barW.current = e.nativeEvent.layout.width; }} onPress={(e) => seek(e.nativeEvent.locationX, barW.current)}>
        <View style={{ height: 4, borderRadius: 2, backgroundColor: theme.border }}>
          <View style={{ width: `${pct * 100}%`, height: 4, borderRadius: 2, backgroundColor: theme.accent }} />
        </View>
      </Pressable>
      <Text style={{ color: theme.muted, fontSize: 12, fontVariant: ['tabular-nums'] }}>{mmss(st.currentTime)} / {mmss(st.duration)}</Text>
      <Pressable hitSlop={8} accessibilityLabel="Fechar player" onPress={() => { try { player.pause(); } catch { /* noop */ } onClose(); }}>
        <Ionicons name="close" size={18} color={theme.muted} />
      </Pressable>
    </View>
  );
}
