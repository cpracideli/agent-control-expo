// Visualizador de mídia em tela cheia: imagens (zoom e galeria), vídeo, áudio, PDF/Office, HTML, texto/markdown/CSV
// e, no resto, "Abrir com…" (Quick Look) ou compartilhar/salvar.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Modal, Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTheme } from '@/constants/theme';
import { GlassSurface, NativeIcon, haptic } from '@/components/glass';
import { artifactFileUrl, fmtBytes, type Artifact } from '@/lib/artifacts/api';
import { IconBtn, useOpsStyles } from '@/components/ops/kit';
import { canonicalUrl, mediaKind, playableUrl, sourceFor, type MediaItem } from '@/lib/media/kinds';
import { errorText, previewMedia, shareMedia, useLocalFile } from '@/lib/media/local';
import { Busy, Notice, type Action } from '@/components/media/common';
import DocStage from '@/components/media/DocStage';
import ImagePager from '@/components/media/ImagePager';
import TextStage from '@/components/media/TextStage';
import VideoStage from '@/components/media/VideoStage';
import ArtifactAudio from './ArtifactAudio';

export default function ArtifactViewer({ item, url: linkUrl, gallery, onClose, onAnnotate, onDelete }: {
  item: Artifact | null; onClose: () => void;
  onAnnotate?: (a: Artifact) => void; onDelete?: (a: Artifact) => void;
  /** Endereço aberto a partir de um link ou anexo (em vez de um artefato salvo). */
  url?: string;
  /** Imagens navegáveis (a aberta precisa estar entre elas). */
  gallery?: MediaItem[];
}) {
  const t = useTheme();
  const ops = useOpsStyles();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const itemKey = item?.name || '';
  const first = useMemo<MediaItem>(
    () => ({ url: linkUrl || artifactFileUrl(item?.name || ''), name: item?.origName || '', type: item?.type, size: item?.size, voice: item?.voice }),
    [item, linkUrl],
  );
  const [images] = useState<MediaItem[]>(() => {
    const at = (gallery || []).findIndex((g) => canonicalUrl(g.url) === canonicalUrl(first.url));
    return at < 0 ? [first] : gallery!;
  });
  const [index, setIndex] = useState(() => Math.max(0, images.findIndex((g) => canonicalUrl(g.url) === canonicalUrl(first.url))));
  const [chrome, setChrome] = useState(true);
  const [busy, setBusy] = useState('');
  const offscreenY = Math.max(height, 640);

  const translateY = useSharedValue(offscreenY);
  const startY = useSharedValue(0);
  const closing = useSharedValue(false);
  const didEnd = useSharedValue(false);

  useEffect(() => {
    if (!itemKey) return;
    cancelAnimation(translateY);
    closing.set(false);
    didEnd.set(false);
    translateY.set(reducedMotion ? 24 : offscreenY);
    translateY.set(
      reducedMotion
        ? withTiming(0, { duration: 150 })
        : withSpring(0, { damping: 28, stiffness: 320, mass: 0.85 }),
    );
  }, [itemKey, closing, didEnd, offscreenY, reducedMotion, translateY]);

  const finishClose = useCallback(() => {
    onClose();
  }, [onClose]);

  const dismissImage = useCallback(
    (velocity: number) => {
      closing.set(true);
      haptic.light();
      translateY.set(
        withSpring(offscreenY, { velocity: Math.max(velocity, 800), damping: 30, stiffness: 320, mass: 0.75, overshootClamping: true }, (finished) => {
          if (finished) scheduleOnRN(finishClose);
        }),
      );
    },
    [closing, finishClose, offscreenY, translateY],
  );

  const dismissWithHaptic = useCallback(() => {
    haptic.light();
    onClose();
  }, [onClose]);

  const requestClose = useCallback(() => {
    if (closing.get()) return;
    closing.set(true);
    haptic.light();
    translateY.set(
      withTiming(
        offscreenY,
        { duration: reducedMotion ? 120 : 180 },
        (finished) => {
          if (finished) scheduleOnRN(finishClose);
        },
      ),
    );
  }, [closing, finishClose, offscreenY, reducedMotion, translateY]);

  const headerSwipe = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY(10)
        .failOffsetX([-24, 24])
        .onBegin(() => {
          cancelAnimation(translateY);
          closing.set(false);
          didEnd.set(false);
          startY.set(translateY.get());
        })
        .onUpdate((e) => {
          const next = startY.get() + e.translationY;
          translateY.set(next >= 0 ? next : next * 0.14);
        })
        .onEnd((e) => {
          didEnd.set(true);
          if (translateY.get() > 100 || e.velocityY > 600) {
            closing.set(true);
            translateY.set(
              reducedMotion
                ? withTiming(offscreenY, { duration: 130 }, (finished) => {
                    if (finished) scheduleOnRN(dismissWithHaptic);
                  })
                : withSpring(
                    offscreenY,
                    {
                      velocity: Math.max(e.velocityY, 600),
                      damping: 30,
                      stiffness: 320,
                      mass: 0.75,
                      overshootClamping: true,
                    },
                    (finished) => {
                      if (finished) scheduleOnRN(dismissWithHaptic);
                    },
                  ),
            );
          } else {
            translateY.set(
              reducedMotion
                ? withTiming(0, { duration: 130 })
                : withSpring(0, { velocity: e.velocityY, damping: 24, stiffness: 320, mass: 0.85 }),
            );
          }
        })
        .onFinalize(() => {
          if (!didEnd.get() && !closing.get() && translateY.get() !== 0) {
            translateY.set(
              reducedMotion
                ? withTiming(0, { duration: 130 })
                : withSpring(0, { damping: 24, stiffness: 320, mass: 0.85 }),
            );
          }
        }),
    [closing, didEnd, dismissWithHaptic, offscreenY, reducedMotion, startY, translateY],
  );

  const scrimAnimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateY.get(), [0, 420], [1, 0], Extrapolation.CLAMP),
  }));

  const modalAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.get() }],
  }));

  if (!item) return null;
  const image = mediaKind(first.name, first.type, first.voice) === 'image';
  const current = image ? images[index] || first : first;
  const kind = mediaKind(current.name, current.type, current.voice);
  const source = canonicalUrl(current.url);
  const isPage = /\/p\/[^/]+\/[^/]+/.test(current.url);
  const act = async (what: 'share' | 'open') => {
    setBusy(what);
    try {
      await (what === 'open' ? previewMedia : shareMedia)(source, current.name, kind === 'other' ? undefined : current.type);
    } catch (e: any) {
      Alert.alert('Falha no arquivo', errorText(e));
    } finally {
      setBusy('');
    }
  };
  const fileActions: Action[] = [
    { label: 'Abrir com…', icon: 'open-outline', sf: 'arrow.up.forward.app', onPress: () => act('open') },
    { label: 'Compartilhar / salvar', icon: 'share-outline', sf: 'square.and.arrow.up', onPress: () => act('share') },
  ];
  // Artefato salvo (para anotar/apagar) correspondente à imagem em foco.
  const saved: Artifact = current === first ? item : { name: current.url, origName: current.name, type: current.type };
  const dark = kind === 'image' || kind === 'video';
  const rootBg = dark ? '#000000' : t.bg;
  const subtitle = [
    images.length > 1 && image ? `${index + 1} de ${images.length}` : '',
    current.name.includes('.') ? current.name.split('.').pop()!.toUpperCase() : '',
    current.size ? fmtBytes(current.size) : '',
  ].filter(Boolean).join(' · ');

  return (
    <Modal visible transparent animationType="none" onRequestClose={requestClose} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }, scrimAnimStyle]} />
        <Animated.View style={[{ flex: 1, backgroundColor: rootBg, paddingTop: insets.top }, modalAnimStyle]}>
          <GestureDetector gesture={headerSwipe}>
            <View collapsable={false} pointerEvents={chrome ? 'auto' : 'none'} style={{ paddingHorizontal: 10, paddingVertical: 6, opacity: chrome ? 1 : 0 }}>
              <GlassSurface style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 999 }}>
                <IconBtn icon="close" sf="xmark" label="Fechar" onPress={requestClose} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: t.text, fontWeight: '700', fontSize: 15 }} numberOfLines={1}>{current.name}</Text>
                  {subtitle ? <Text style={ops.muted} numberOfLines={1}>{subtitle}</Text> : null}
                </View>
                {kind === 'image' && onAnnotate ? <IconBtn icon="brush-outline" sf="pencil.tip" label="Anotar" onPress={() => onAnnotate(saved)} /> : null}
                {!isPage ? (
                  <>
                    <IconBtn icon="open-outline" sf="arrow.up.forward.app" label="Abrir com…" disabled={busy === 'open'} onPress={() => act('open')} />
                    <IconBtn icon="share-outline" sf="square.and.arrow.up" label="Compartilhar / salvar" disabled={busy === 'share'} onPress={() => act('share')} />
                  </>
                ) : null}
                {onDelete ? <IconBtn icon="trash-outline" sf="trash" color={t.danger} label="Remover" onPress={() => onDelete(saved)} /> : null}
              </GlassSurface>
            </View>
          </GestureDetector>
          {kind === 'image' ? (
            <ImagePager items={images} index={index} onIndex={setIndex} onTap={() => setChrome((v) => !v)} onDismiss={dismissImage} dismissY={translateY} errorActions={fileActions} />
          ) : kind === 'video' ? (
            <VideoStage key={source} item={current} errorActions={fileActions} />
          ) : kind === 'audio' ? (
            <AudioStage item={current} onClose={requestClose} actions={fileActions} />
          ) : kind === 'pdf' || kind === 'office' || kind === 'html' ? (
            <DocStage item={current} kind={kind} errorActions={fileActions} />
          ) : kind === 'markdown' || kind === 'csv' || kind === 'text' ? (
            <TextStage item={current} kind={kind} errorActions={fileActions} />
          ) : (
            <Notice sf="doc" icon="document-outline" title={current.name} text="Sem prévia aqui. Abra com o sistema ou salve o arquivo." actions={fileActions} />
          )}
          {busy ? <View pointerEvents="none" style={{ position: 'absolute', alignSelf: 'center', top: '45%', height: 80, width: 80, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.6)' }}><Busy dark /></View> : null}
          <View style={{ height: Math.min(insets.bottom, 20), backgroundColor: rootBg }} />
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

function AudioStage({ item, onClose, actions }: { item: MediaItem; onClose: () => void; actions: Action[] }) {
  const t = useTheme();
  const play = playableUrl(item, Platform.OS === 'ios');
  // Fora de /web/files (sem Range) o player usa a cópia local.
  const local = !play.unsupported && play.url.includes('/api/bridge/artifacts/file/');
  const dl = useLocalFile(play.url, play.name, local);
  const source = local ? (dl.file ? { uri: dl.file.uri } : null) : sourceFor(play.url);
  if (play.unsupported) {
    return <Notice sf="waveform" icon="musical-notes-outline" title={item.name} text="O iPhone não toca este formato (Ogg/WebM) aqui. Compartilhe com um app que o reproduza." actions={[actions[1], actions[0]]} />;
  }
  return (
    <View style={{ flex: 1, justifyContent: 'center', gap: 16, padding: 20 }}>
      <View style={{ alignItems: 'center', gap: 10 }}>
        <NativeIcon sf="waveform" fallback="musical-notes-outline" size={56} color={t.accent} />
        <Text style={{ color: t.text, fontWeight: '700', fontSize: 16, textAlign: 'center' }} numberOfLines={3}>{item.name}</Text>
      </View>
      {source ? <ArtifactAudio source={source} onClose={onClose} /> : dl.error ? <View style={{ height: 220 }}><Notice sf="exclamationmark.circle" icon="alert-circle-outline" text={dl.error} actions={actions} /></View> : <View style={{ height: 60 }}><Busy /></View>}
    </View>
  );
}
