// Miniatura de vídeo na conversa: primeiro quadro via expo-video (um player por vez, com cache em memória).
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { createVideoPlayer, type VideoThumbnail } from 'expo-video';
import { NativeIcon } from '@/components/glass';
import { canonicalUrl, sourceFor } from '@/lib/media/kinds';

const cache = new Map<string, VideoThumbnail>();
let queue: Promise<unknown> = Promise.resolve();

function poster(url: string): Promise<VideoThumbnail | undefined> {
  const run = async () => {
    if (cache.has(url)) return cache.get(url);
    const player = createVideoPlayer(sourceFor(url));
    try {
      const [thumb] = await Promise.race([
        player.generateThumbnailsAsync([0.1], { maxWidth: 640 }),
        new Promise<VideoThumbnail[]>((resolve) => setTimeout(() => resolve([]), 15000)),
      ]);
      if (thumb) cache.set(url, thumb);
      return thumb;
    } finally {
      player.release();
    }
  };
  const next = queue.then(run, run).catch(() => undefined);
  queue = next;
  return next;
}

export default function VideoPoster({ url, name, meta, onPress, onLongPress }: {
  url: string; name: string; meta: string; onPress: () => void; onLongPress?: () => void;
}) {
  const src = canonicalUrl(url);
  const [thumb, setThumb] = useState(() => cache.get(src));
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let alive = true;
    void poster(src).then((x) => alive && setThumb(x));
    return () => {
      alive = false;
    };
  }, [src]);
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} accessibilityLabel={'Reproduzir ' + name} style={s.box}>
      {thumb ? <Image source={thumb} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
      <View style={s.play}>
        <NativeIcon sf="play.fill" fallback="play" size={22} color="#ffffff" />
      </View>
      <Text style={s.label} numberOfLines={1}>{[name, meta].filter(Boolean).join(' · ')}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  box: { width: 240, height: 160, borderRadius: 14, overflow: 'hidden', backgroundColor: '#111111', alignItems: 'center', justifyContent: 'center' },
  play: { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  label: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 10, paddingVertical: 5, fontSize: 11.5, color: '#ffffff', backgroundColor: 'rgba(0,0,0,0.55)' },
});
