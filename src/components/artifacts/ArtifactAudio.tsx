// Player inline de áudio de artefato (equivalente ao <audio controls> do web). Só um player é montado por vez.
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic } from '@/components/glass';
import { authHeaders } from '@/lib/api';
import { artifactFileUrl } from '@/lib/artifacts/api';
import { mmss } from '@/lib/ops/util';

export default function ArtifactAudio({ name, source, onClose }: { name: string; source?: { uri: string; headers?: Record<string, string> }; onClose: () => void }) {
  const t = useTheme();
  const player = useAudioPlayer(source ?? { uri: artifactFileUrl(name), headers: authHeaders() });
  const st = useAudioPlayerStatus(player);
  const started = useRef(false);
  const [playErr, setPlayErr] = useState('');

  // Configura modo de áudio (tocar no modo silencioso do iOS) e toca assim que carregar.
  useEffect(() => {
    if (started.current) return;
    let alive = true;
    void setAudioModeAsync({ playsInSilentMode: true })
      .catch(() => {})
      .then(() => {
        if (!alive || started.current) return;
        try {
          player.play();
          if (st.isLoaded) started.current = true;
        } catch (e: any) {
          if (st.isLoaded) setPlayErr(e?.message || 'Não foi possível reproduzir o áudio.');
        }
      });
    return () => {
      alive = false;
    };
  }, [player, st.isLoaded]);

  useEffect(() => {
    if (st.didJustFinish) {
      Promise.resolve(player.seekTo(0)).catch(() => {});
    }
  }, [player, st.didJustFinish]);

  const statusError = (st as any)?.error ? String((st as any).error) : '';
  const errMsg = playErr || statusError;
  const pct = st.duration ? Math.min(1, st.currentTime / st.duration) : 0;
  const seek = (dx: number, w: number) => {
    if (st.duration && w > 0) {
      Promise.resolve(player.seekTo(Math.max(0, Math.min(1, dx / w)) * st.duration)).catch(() => {});
    }
  };
  const barW = useRef(0);
  const buffering = st.isBuffering && !st.isLoaded;

  if (errMsg) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: t.danger + '16', borderRadius: 16, padding: 10 }}>
        <NativeIcon sf="exclamationmark.circle.fill" fallback="alert-circle" size={18} color={t.danger} />
        <Text style={{ color: t.danger, fontSize: 13, flex: 1 }} numberOfLines={2}>
          {errMsg}
        </Text>
        <Pressable
          hitSlop={8}
          accessibilityLabel="Fechar player"
          onPress={() => {
            haptic.light();
            onClose();
          }}
        >
          <NativeIcon sf="xmark" fallback="close" size={16} color={t.muted} weight="semibold" />
        </Pressable>
      </View>
    );
  }

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: t.sunken, borderRadius: 16, padding: 10 }}>
      <Pressable
        hitSlop={8}
        accessibilityLabel={st.playing ? 'Pausar' : 'Tocar'}
        onPress={async () => {
          haptic.light();
          try {
            if (st.playing) {
              player.pause();
            } else {
              await setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
              player.play();
            }
          } catch (e: any) {
            setPlayErr(e?.message || 'Não foi possível reproduzir o áudio.');
          }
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
