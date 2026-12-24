// Abre os links das mensagens: navegador in-app, apps do sistema, telas do app ou visualizador interno.
import React, { useCallback, useMemo, useState } from 'react';
import { Alert, Linking, Platform, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import { useRouter } from 'expo-router';
import ArtifactViewer from '@/components/artifacts/ArtifactViewer';
import { haptic } from '@/components/glass';
import { useGallery } from '@/components/media/gallery';
import { mediaKind } from '@/lib/media/kinds';
import PageViewer from '@/components/dashboards/PageViewer';
import { loadPages } from '@/lib/dashboards/pageIndex';
import { pageIdOfLink } from '@/lib/dashboards/pageRefs';
import type { PageItem } from '@/lib/dashboards/api';
import { type Artifact } from '@/lib/artifacts/api';
import { useDock } from '@/lib/dock';
import { resolveLink, type LinkTarget } from '@/lib/links';
import { hashToRoute } from '@/lib/ops/nav';

type ViewTarget = Extract<LinkTarget, { kind: 'view' }>;

const isMediaLink = (url: string) => ['image', 'video', 'audio', 'pdf'].includes(mediaKind(url.replace(/^https?:\/\/[^/]+/i, '')));

const fail = (msg = 'Não foi possível abrir o link') => Alert.alert(msg);

export function useLinks() {
  const router = useRouter();
  const { dock } = useDock();
  const [view, setView] = useState<ViewTarget | null>(null);
  const [page, setPage] = useState<PageItem | null>(null);

  const open = useCallback(
    (raw: string, label?: string) => {
      const target = resolveLink(raw, label);
      if (!target) return;
      haptic.light();
      const fallback = () => {
        if (target.kind === 'view') setView(target);
        else if (target.kind === 'route') {
          const href = hashToRoute(target.url, dock);
          if (href) router.push(href);
        }
      };
      // Link para uma Página nossa: abre em tela cheia com sessão e PageData (vale para as privadas).
      const pageId = target.kind === 'view' || target.kind === 'route' ? pageIdOfLink(target.url) : '';
      if (pageId) {
        loadPages().then((all) => {
          const found = all.find((p) => p.id === pageId);
          if (found) setPage(found);
          else fallback();
        });
      } else if (target.kind === 'view' || target.kind === 'route') fallback();
      else if (target.kind === 'web' && isMediaLink(target.url)) {
        // Mídia externa abre no visualizador (sem o token do painel).
        const file = target.url.split(/[?#]/)[0].split('/').pop() || 'arquivo';
        setView({ kind: 'view', url: target.url, name: file, type: '' });
      } else if (target.kind === 'web') {
        WebBrowser.openBrowserAsync(target.url).catch(() => Linking.openURL(target.url).catch(() => fail()));
      } else Linking.openURL(target.url).catch(() => fail());
    },
    [dock, router],
  );

  const longPress = useCallback((raw: string) => {
    const target = resolveLink(raw);
    const url = !target || target.kind === 'route' ? raw : target.url;
    haptic.medium();
    const copy = () => {
      Clipboard.setStringAsync(url).catch(() => {});
    };
    if (Platform.OS === 'web') return copy();
    Alert.alert('Link', url, [
      { text: 'Copiar', onPress: copy },
      { text: 'Compartilhar', onPress: () => Share.share(Platform.OS === 'ios' ? { url } : { message: url }).catch(() => {}) },
      { text: 'Cancelar', style: 'cancel' },
    ]);
  }, []);

  const item = useMemo<Artifact | null>(
    () => (view ? { name: view.url, origName: view.name, type: view.type } : null),
    [view],
  );
  const gallery = useGallery();

  /** Arquivo da conversa no visualizador interno. */
  const openFile = useCallback((url: string, name: string, type: string) => {
    haptic.light();
    setView({ kind: 'view', url, name, type });
  }, []);

  const viewer = page ? (
    <PageViewer page={page} onClose={() => setPage(null)} />
  ) : view && item ? (
    <ArtifactViewer item={item} url={view.url} gallery={gallery()} onClose={() => setView(null)} />
  ) : null;

  return { open, openFile, longPress, viewer };
}
