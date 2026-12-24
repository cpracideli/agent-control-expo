// Visualizador em tela cheia de um artefato: imagem com zoom, HTML/texto/PDF em WebView (com sessão) e demais arquivos via
// "Abrir com…" (Quick Look / intent do sistema) ou compartilhar. Equivale ao imageLink/docLink do viewer.jsx do web.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { WebView } from 'react-native-webview';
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
import { authHeaders } from '@/lib/api';
import { isPanelUrl } from '@/lib/links';
import { artifactFileUrl, fmtBytes, isHtml, isPdf, isTextLike, kindOf, type Artifact } from '@/lib/artifacts/api';
import { IconBtn, SmallBtn, useOpsStyles } from '@/components/ops/kit';

export default function ArtifactViewer({ item, url: linkUrl, busy, onClose, onShare, onOpenWith, onAnnotate, onDelete }: {
  item: Artifact | null; busy?: string; onClose: () => void; onShare: (a: Artifact) => void; onOpenWith: (a: Artifact) => void;
  onAnnotate?: (a: Artifact) => void; onDelete?: (a: Artifact) => void;
  /** Endereço aberto a partir de um link (em vez de um artefato salvo). */
  url?: string;
}) {
  const t = useTheme();
  const ops = useOpsStyles();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const itemKey = item?.name || '';
  const [loadedKey, setLoadedKey] = useState('');
  const [webErrState, setWebErrState] = useState<{ key: string; msg: string }>({ key: '', msg: '' });
  const [webNonce, setWebNonce] = useState(0);

  const loading = Boolean(itemKey) && loadedKey !== itemKey;
  const webErr = webErrState.key === itemKey ? webErrState.msg : '';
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
  const k = kindOf(item);
  const url = linkUrl || artifactFileUrl(item.name);
  // O token só vai para a própria origem do painel.
  const headers: Record<string, string> = !linkUrl || isPanelUrl(linkUrl) ? authHeaders() : {};
  const urlPrefix = url.split('?')[0];
  // WebView renderiza HTML/texto em ambas as plataformas; PDF só no iOS (Android WebView não tem leitor de PDF).
  const inWeb = k === 'doc' && (isHtml(item) || isTextLike(item) || (isPdf(item) && Platform.OS === 'ios'));
  const rootBg = k === 'image' ? '#000000' : t.bg;

  return (
    <Modal visible transparent animationType="none" onRequestClose={requestClose} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }, scrimAnimStyle]} />
        <Animated.View style={[{ flex: 1, backgroundColor: rootBg, paddingTop: insets.top }, modalAnimStyle]}>
          <GestureDetector gesture={headerSwipe}>
            <View collapsable={false} style={{ paddingHorizontal: 10, paddingVertical: 6 }}>
              <GlassSurface style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 999 }}>
                <IconBtn icon="close" sf="xmark" label="Fechar" onPress={requestClose} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: t.text, fontWeight: '700', fontSize: 15 }} numberOfLines={1}>{item.origName}</Text>
                  <Text style={ops.muted} numberOfLines={1}>{[item.type, item.size != null ? fmtBytes(item.size) : ''].filter(Boolean).join(' · ')}</Text>
                </View>
                {k === 'image' && onAnnotate ? <IconBtn icon="brush-outline" sf="pencil.tip" label="Anotar" onPress={() => onAnnotate(item)} /> : null}
                <IconBtn icon="open-outline" sf="arrow.up.forward.app" label="Abrir com…" disabled={busy === 'open' + item.name} onPress={() => onOpenWith(item)} />
                <IconBtn icon="share-outline" sf="square.and.arrow.up" label="Compartilhar / baixar" disabled={busy === 'share' + item.name} onPress={() => onShare(item)} />
                {onDelete ? <IconBtn icon="trash-outline" sf="trash" color={t.danger} label="Remover" onPress={() => onDelete(item)} /> : null}
              </GlassSurface>
            </View>
          </GestureDetector>
          {k === 'image' ? (
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center' }}
              maximumZoomScale={5} minimumZoomScale={1} centerContent bouncesZoom showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}>
              <Image source={{ uri: url, headers }} style={{ width, height: height - insets.top - Math.min(insets.bottom, 34) - 72 }} contentFit="contain"
                onLoadEnd={() => setLoadedKey(itemKey)} transition={150} accessibilityLabel={item.origName} />
              {loading ? <ActivityIndicator color={t.accent} style={{ position: 'absolute' }} /> : null}
            </ScrollView>
          ) : inWeb ? (
            webErr ? (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, backgroundColor: t.bg }}>
                <NativeIcon sf="exclamationmark.circle" fallback="alert-circle-outline" size={40} color={t.danger} />
                <Text style={{ color: t.danger, textAlign: 'center', fontWeight: '500' }}>{webErr}</Text>
                <SmallBtn
                  variant="primary"
                  icon="refresh"
                  sf="arrow.clockwise"
                  label="Tentar de novo"
                  onPress={() => {
                    setWebErrState({ key: '', msg: '' });
                    setWebNonce((n) => n + 1);
                  }}
                />
              </View>
            ) : (
              <WebView
                key={item.name + '#' + webNonce}
                source={{ uri: url, headers }}
                originWhitelist={['*']}
                style={{ flex: 1, backgroundColor: '#ffffff' }}
                startInLoadingState
                javaScriptEnabled={isHtml(item)}
                domStorageEnabled
                setSupportMultipleWindows={false}
                onError={(e) => setWebErrState({ key: itemKey, msg: e.nativeEvent.description || 'Falha ao carregar o arquivo.' })}
                onHttpError={(e) => {
                  if (e.nativeEvent.url?.startsWith(urlPrefix)) {
                    setWebErrState({
                      key: itemKey,
                      msg: e.nativeEvent.statusCode === 401 ? 'Sessão expirada — entre de novo.' : `Arquivo indisponível (HTTP ${e.nativeEvent.statusCode}).`,
                    });
                  }
                }}
                onShouldStartLoadWithRequest={(r) => {
                  if (r.url.startsWith(urlPrefix) || r.url === 'about:blank' || r.url.startsWith('data:') || r.url.startsWith('blob:')) return true;
                  if ((r as any).isTopFrame === false) return true;
                  if (/^(https?|mailto|tel):/i.test(r.url)) {
                    Linking.openURL(r.url).catch(() => {});
                    return false;
                  }
                  return false;
                }}
              />
            )
          ) : (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, backgroundColor: t.bg }}>
              <NativeIcon sf={k === 'audio' ? 'music.note' : 'doc.text'} fallback={k === 'audio' ? 'musical-notes-outline' : 'document-text-outline'} size={48} color={t.muted} />
              <Text style={{ color: t.text, fontWeight: '700', fontSize: 16, textAlign: 'center' }}>{item.origName}</Text>
              <Text style={[ops.muted, { textAlign: 'center' }]}>Este tipo de arquivo abre no app do sistema.</Text>
              <SmallBtn variant="primary" icon="open-outline" sf="arrow.up.forward.app" label="Abrir com…" busy={busy === 'open' + item.name} onPress={() => onOpenWith(item)} />
              <SmallBtn icon="share-outline" sf="square.and.arrow.up" label="Compartilhar / salvar" busy={busy === 'share' + item.name} onPress={() => onShare(item)} />
            </View>
          )}
          <View style={{ height: Math.min(insets.bottom, 20), backgroundColor: rootBg }} />
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}
