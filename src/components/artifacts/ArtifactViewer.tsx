// Visualizador em tela cheia de um artefato: imagem com zoom, HTML/texto/PDF em WebView (com sessão) e demais arquivos via
// "Abrir com…" (Quick Look / intent do sistema) ou compartilhar. Equivale ao imageLink/docLink do viewer.jsx do web.
import React, { useState } from 'react';
import { ActivityIndicator, Modal, Platform, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from '@/constants/theme';
import { authHeaders } from '@/lib/api';
import { artifactFileUrl, fmtBytes, isHtml, isPdf, isTextLike, kindOf, type Artifact } from '@/lib/artifacts/api';
import { IconBtn, SmallBtn, kitStyles } from '@/components/ops/kit';

export default function ArtifactViewer({ item, busy, onClose, onShare, onOpenWith, onAnnotate, onDelete }: {
  item: Artifact | null; busy?: string; onClose: () => void; onShare: (a: Artifact) => void; onOpenWith: (a: Artifact) => void;
  onAnnotate: (a: Artifact) => void; onDelete: (a: Artifact) => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [loading, setLoading] = useState(true);
  if (!item) return null;
  const k = kindOf(item);
  const url = artifactFileUrl(item.name);
  // WebView renderiza HTML/texto em ambas as plataformas; PDF só no iOS (Android WebView não tem leitor de PDF).
  const inWeb = k === 'doc' && (isHtml(item) || isTextLike(item) || (isPdf(item) && Platform.OS === 'ios'));

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} presentationStyle="fullScreen" statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: '#000', paddingTop: insets.top }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: theme.card }}>
          <IconBtn icon="close" label="Fechar" onPress={onClose} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.text, fontWeight: '800', fontSize: 15 }} numberOfLines={1}>{item.origName}</Text>
            <Text style={kitStyles.muted} numberOfLines={1}>{[item.type, fmtBytes(item.size)].filter(Boolean).join(' · ')}</Text>
          </View>
          {k === 'image' ? <IconBtn icon="brush-outline" label="Anotar" onPress={() => onAnnotate(item)} /> : null}
          <IconBtn icon="open-outline" label="Abrir com…" disabled={busy === 'open' + item.name} onPress={() => onOpenWith(item)} />
          <IconBtn icon="share-outline" label="Compartilhar / baixar" disabled={busy === 'share' + item.name} onPress={() => onShare(item)} />
          <IconBtn icon="trash-outline" color={theme.danger} label="Remover" onPress={() => onDelete(item)} />
        </View>
        {k === 'image' ? (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center' }}
            maximumZoomScale={5} minimumZoomScale={1} centerContent bouncesZoom showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}>
            <Image source={{ uri: url, headers: authHeaders() }} style={{ width, height: height - insets.top - insets.bottom - 60 }} contentFit="contain"
              onLoadEnd={() => setLoading(false)} transition={150} accessibilityLabel={item.origName} />
            {loading ? <ActivityIndicator color={theme.accent} style={{ position: 'absolute' }} /> : null}
          </ScrollView>
        ) : inWeb ? (
          <WebView source={{ uri: url, headers: authHeaders() }} originWhitelist={['*']} style={{ flex: 1, backgroundColor: '#fff' }}
            startInLoadingState javaScriptEnabled={isHtml(item)} setSupportMultipleWindows={false} />
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, backgroundColor: theme.bg }}>
            <Ionicons name={k === 'audio' ? 'musical-notes-outline' : 'document-text-outline'} size={48} color={theme.muted} />
            <Text style={{ color: theme.text, fontWeight: '700', textAlign: 'center' }}>{item.origName}</Text>
            <Text style={[kitStyles.muted, { textAlign: 'center' }]}>Este tipo de arquivo abre no app do sistema.</Text>
            <SmallBtn variant="primary" icon="open-outline" label="Abrir com…" busy={busy === 'open' + item.name} onPress={() => onOpenWith(item)} />
            <SmallBtn icon="share-outline" label="Compartilhar / salvar" busy={busy === 'share' + item.name} onPress={() => onShare(item)} />
          </View>
        )}
        <View style={{ height: insets.bottom, backgroundColor: theme.card }} />
      </View>
    </Modal>
  );
}
