// Visualizador em tela cheia de um artefato: imagem com zoom, HTML/texto/PDF em WebView (com sessão) e demais arquivos via
// "Abrir com…" (Quick Look / intent do sistema) ou compartilhar. Equivale ao imageLink/docLink do viewer.jsx do web.
import React, { useState } from 'react';
import { ActivityIndicator, Modal, Platform, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { WebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/constants/theme';
import { GlassSurface, NativeIcon } from '@/components/glass';
import { authHeaders } from '@/lib/api';
import { artifactFileUrl, fmtBytes, isHtml, isPdf, isTextLike, kindOf, type Artifact } from '@/lib/artifacts/api';
import { IconBtn, SmallBtn, useOpsStyles } from '@/components/ops/kit';

export default function ArtifactViewer({ item, busy, onClose, onShare, onOpenWith, onAnnotate, onDelete }: {
  item: Artifact | null; busy?: string; onClose: () => void; onShare: (a: Artifact) => void; onOpenWith: (a: Artifact) => void;
  onAnnotate: (a: Artifact) => void; onDelete: (a: Artifact) => void;
}) {
  const t = useTheme();
  const ops = useOpsStyles();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [loading, setLoading] = useState(true);
  if (!item) return null;
  const k = kindOf(item);
  const url = artifactFileUrl(item.name);
  // WebView renderiza HTML/texto em ambas as plataformas; PDF só no iOS (Android WebView não tem leitor de PDF).
  const inWeb = k === 'doc' && (isHtml(item) || isTextLike(item) || (isPdf(item) && Platform.OS === 'ios'));
  const rootBg = k === 'image' ? '#000000' : t.bg;

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} presentationStyle="fullScreen" statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: rootBg, paddingTop: insets.top }}>
        <View style={{ paddingHorizontal: 10, paddingVertical: 6 }}>
          <GlassSurface style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 999 }}>
            <IconBtn icon="close" sf="xmark" label="Fechar" onPress={onClose} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: t.text, fontWeight: '700', fontSize: 15 }} numberOfLines={1}>{item.origName}</Text>
              <Text style={ops.muted} numberOfLines={1}>{[item.type, fmtBytes(item.size)].filter(Boolean).join(' · ')}</Text>
            </View>
            {k === 'image' ? <IconBtn icon="brush-outline" sf="pencil.tip" label="Anotar" onPress={() => onAnnotate(item)} /> : null}
            <IconBtn icon="open-outline" sf="arrow.up.forward.app" label="Abrir com…" disabled={busy === 'open' + item.name} onPress={() => onOpenWith(item)} />
            <IconBtn icon="share-outline" sf="square.and.arrow.up" label="Compartilhar / baixar" disabled={busy === 'share' + item.name} onPress={() => onShare(item)} />
            <IconBtn icon="trash-outline" sf="trash" color={t.danger} label="Remover" onPress={() => onDelete(item)} />
          </GlassSurface>
        </View>
        {k === 'image' ? (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center' }}
            maximumZoomScale={5} minimumZoomScale={1} centerContent bouncesZoom showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}>
            <Image source={{ uri: url, headers: authHeaders() }} style={{ width, height: height - insets.top - Math.min(insets.bottom, 34) - 72 }} contentFit="contain"
              onLoadEnd={() => setLoading(false)} transition={150} accessibilityLabel={item.origName} />
            {loading ? <ActivityIndicator color={t.accent} style={{ position: 'absolute' }} /> : null}
          </ScrollView>
        ) : inWeb ? (
          <WebView source={{ uri: url, headers: authHeaders() }} originWhitelist={['*']} style={{ flex: 1, backgroundColor: '#ffffff' }}
            startInLoadingState javaScriptEnabled={isHtml(item)} setSupportMultipleWindows={false} />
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
      </View>
    </Modal>
  );
}
